/* Kinship, dates and narrative rendering. Pure functions, shared by the browser and the builder. */
(() => {
  const GRADES = ['Proven', 'Probable', 'Possible', 'Unresolved', 'Disproven'];
  const rank = (g) => GRADES.indexOf(g);
  const worst = (a, b) => (rank(a) >= rank(b) ? a : b);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* Dates: "1881", "1881-04", "1881-04-12", with prefix ~ (about), < (before), > (after), or "1880/1885" (between). */
  const DATE_RE = /^(?:[~<>]?\d{4}(?:-\d{2}(?:-\d{2})?)?|\d{4}\/\d{4})$/;
  const year = (d) => { const m = /\d{4}/.exec(d || ''); return m ? +m[0] : null; };
  const sortKey = (d) => (d || '9999').replace(/^[~<>]/, '');
  function fmtDate(d) {
    if (!d) return 'date unknown';
    if (d.includes('/')) return 'between ' + d.replace('/', ' and ');
    const pre = { '~': 'about ', '<': 'before ', '>': 'after ' }[d[0]] || '';
    const [y, m, day] = d.replace(/^[~<>]/, '').split('-');
    return pre + [day && +day, m && MONTHS[+m - 1], y].filter(Boolean).join(' ');
  }

  const isLiving = (p) => p.living !== false; // unknown counts as living
  const principals = (e) => (e.people || []).filter((x) => !x.role || x.role === 'principal').map((x) => x.id);

  function index(a) {
    const by = (list) => new Map((list || []).map((x) => [x.id, x]));
    const ix = { a, people: by(a.people), sources: by(a.sources), places: by(a.places), events: by(a.events), leads: by(a.leads),
      parents: new Map(), children: new Map(), eventsOf: new Map(), leadsAt: new Map() };
    for (const l of a.links || []) {
      if (!ix.parents.has(l.child)) ix.parents.set(l.child, {});
      ix.parents.get(l.child)[l.role] = l;
      if (!ix.children.has(l.parent)) ix.children.set(l.parent, []);
      ix.children.get(l.parent).push(l);
    }
    for (const e of a.events || []) for (const p of e.people || []) {
      if (!ix.eventsOf.has(p.id)) ix.eventsOf.set(p.id, []);
      ix.eventsOf.get(p.id).push(e);
    }
    for (const l of ix.eventsOf.values()) l.sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)));
    for (const l of a.leads || []) {
      const k = l.child + '|' + l.role;
      if (!ix.leadsAt.has(k)) ix.leadsAt.set(k, []);
      ix.leadsAt.get(k).push(l);
    }
    ix.mayHave = new Map(); // parent -> leads that would make them a parent
    for (const l of a.leads || []) if (l.person && l.grade !== 'Disproven') { if (!ix.mayHave.has(l.person)) ix.mayHave.set(l.person, []); ix.mayHave.get(l.person).push(l); }
    ix.up = new Map(); ix.rel = new Map();
    ix.slots = ahnentafel(ix);
    ix.slotOf = new Map();
    for (const [n, s] of ix.slots) if (s.id && !ix.slotOf.has(s.id)) ix.slotOf.set(s.id, n);
    return ix;
  }

  /* Numbered slots: 1 = root, 2n = father, 2n+1 = mother. A line past a lead is itself a lead. */
  function ahnentafel(ix) {
    const out = new Map(), root = ix.a.meta.root;
    const put = (n, s, trail) => {
      out.set(n, s);
      if (!s.id || trail.includes(s.id) || n > 2 ** 20) return;
      const t = [...trail, s.id];
      ['father', 'mother'].forEach((role, i) => {
        const m = 2 * n + i, link = ix.parents.get(s.id)?.[role];
        const lead = (ix.leadsAt.get(s.id + '|' + role) || []).filter((l) => l.grade !== 'Disproven').sort((x, y) => rank(x.grade) - rank(y.grade))[0];
        if (link) put(m, { id: link.parent, child: s.id, role, own: link.grade, grade: worst(link.grade, s.grade), lead: s.lead }, t);
        else if (lead) put(m, { id: lead.person || null, name: lead.name, leadId: lead.id, child: s.id, role, own: lead.grade, grade: worst(lead.grade, s.grade), lead: true }, t);
        else put(m, { empty: true, child: s.id, role, lead: s.lead }, t);
      });
    };
    put(1, { id: root, grade: 'Proven' }, []);
    return out;
  }
  const gen = (n) => Math.floor(Math.log2(n));
  /* me | f | m for the first two rings, then 0..3: one colour per grandparent. */
  const slotBranch = (n) => { const g = gen(n); return g === 0 ? 'me' : g === 1 ? (n === 2 ? 'f' : 'm') : String((n >> (g - 2)) - 4); };

  const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const bySex = (p, m, f, x) => (p?.sex === 'M' ? m : p?.sex === 'F' ? f : x);
  const greats = (n, base) => (n <= 0 ? base : n === 1 ? 'great-' + base : `${ord(n)} great-${base}`);

  function ancestors(ix, id) {
    const d = new Map([[id, 0]]), q = [id];
    for (const x of q) for (const l of Object.values(ix.parents.get(x) || {})) if (!d.has(l.parent)) { d.set(l.parent, d.get(x) + 1); q.push(l.parent); }
    return d;
  }
  /* The same walk, also crossing leads where a parent isn't established. */
  function reach(ix, id) {
    if (ix.up.has(id)) return ix.up.get(id);
    const d = new Map([[id, 0]]), q = [id];
    for (const x of q) for (const role of ['father', 'mother']) {
      const p = ix.parents.get(x)?.[role]?.parent
        || [...(ix.leadsAt.get(x + '|' + role) || [])].filter((l) => l.person && l.grade !== 'Disproven').sort((a, b) => rank(a.grade) - rank(b.grade))[0]?.person;
      if (p && !d.has(p)) { d.set(p, d.get(x) + 1); q.push(p); }
    }
    ix.up.set(id, d);
    return d;
  }
  function spouses(ix, id) {
    const out = new Set();
    for (const l of [...(ix.children.get(id) || []), ...(ix.mayHave.get(id) || [])]) { const o = ix.parents.get(l.child)?.[l.role === 'father' ? 'mother' : 'father']; if (o && o.parent !== id) out.add(o.parent); }
    for (const e of ix.eventsOf.get(id) || []) if (e.type === 'marriage') { const p = principals(e); if (p.includes(id)) p.forEach((x) => x !== id && out.add(x)); }
    return [...out];
  }
  function blood(ix, id) {
    const root = ix.a.meta.root, p = ix.people.get(id);
    if (id === root) return { text: 'centre of this tree', branch: 'me' };
    const n = ix.slotOf.get(id);
    if (n) {
      const g = gen(n), s = ix.slots.get(n), sx = n % 2 ? 'mother' : 'father';
      const text = g === 1 ? sx : greats(g - 2, 'grand' + sx);
      return { text: s.lead ? 'possible ' + text : text, branch: slotBranch(n), lead: s.lead };
    }
    const mine = (ix.mine ||= ancestors(ix, root)), theirs = ancestors(ix, id);
    let best = null, lead = false;
    for (const [x, b] of theirs) if (mine.has(x)) { const a = mine.get(x); if (!best || a + b < best.a + best.b) best = { a, b, x }; }
    // Collateral of a lead line: related only if the lead holds.
    if (!best) {
      lead = true;
      const m2 = reach(ix, root);
      for (const [x, b] of reach(ix, id)) if (m2.has(x)) { const a = m2.get(x); if (!best || a + b < best.a + best.b) best = { a, b, x }; }
      if (!best) return null;
    }
    const { a, b, x } = best, sl = ix.slotOf.get(x), branch = !a ? 'me' : sl ? slotBranch(sl) : 'none';
    let text;
    if (a === 0) text = b === 1 ? bySex(p, 'son', 'daughter', 'child') : greats(b - 2, bySex(p, 'grandson', 'granddaughter', 'grandchild'));
    else if (a === 1 && b === 1) {
      const u = ix.parents.get(root) || {}, v = ix.parents.get(id) || {};
      const half = u.father && u.mother && v.father && v.mother && (u.father.parent === v.father.parent) !== (u.mother.parent === v.mother.parent);
      text = (half ? 'half-' : '') + bySex(p, 'brother', 'sister', 'sibling');
    } else if (b === 1) text = greats(a - 2, bySex(p, 'uncle', 'aunt', 'aunt or uncle'));
    else if (a === 1) text = greats(b - 2, bySex(p, 'nephew', 'niece', 'niece or nephew'));
    else { const c = Math.min(a, b) - 1, r = Math.abs(a - b); text = `${ord(c)} cousin` + (r ? ` ${r === 1 ? 'once' : r === 2 ? 'twice' : r + ' times'} removed` : ''); }
    return { text: lead ? 'possible ' + text : text, branch, lead };
  }
  const relationship = (ix, id) => { if (!ix.rel.has(id)) ix.rel.set(id, relate(ix, id)); return ix.rel.get(id); };
  function relate(ix, id) {
    const p = ix.people.get(id);
    if (!p) return { text: '', branch: 'none' };
    const r = blood(ix, id);
    if (r) return r;
    for (const s of spouses(ix, id)) { const q = blood(ix, s); if (q) return { text: `${bySex(p, 'husband', 'wife', 'spouse')} of ${ix.people.get(s).name}`, branch: q.branch, lead: q.lead }; }
    return { text: p.association || (isLiving(p) ? 'in the family tree' : 'associated person'), branch: p.branch ?? 'none' };
  }

  function life(ix, id) {
    const p = ix.people.get(id);
    if (!p || isLiving(p)) return '';
    const ev = (ix.eventsOf.get(id) || []).filter((e) => principals(e).includes(id));
    const one = (t) => ev.find((e) => e.type === t && e.date);
    const y = (e, pre = '') => pre + ({ '~': 'c. ', '<': 'bef. ', '>': 'aft. ' }[e.date[0]] || '') + e.date.replace(/^[~<>]/, '').replace('/', '–').replace(/-.*/, '');
    const b = one('birth') ? y(one('birth')) : one('baptism') ? y(one('baptism'), 'bap. ') : '';
    const d = one('death') ? y(one('death')) : one('burial') ? y(one('burial'), 'bur. ') : '';
    return b && d ? `${b} – ${d}` : b ? (/^\d/.test(b) ? 'b. ' + b : b) : d ? (/^\d/.test(d) ? 'd. ' + d : d) : '';
  }

  /* summary.md: ## headings, paragraphs, > quotes, *em*, **strong**, [text](person:id), [^source-id], ![caption](source-id) */
  function renderSummary(ix, md, img) {
    const notes = [], sections = [];
    const inline = (t) => esc(t)
      .replace(/\[\^([\w-]+)\]/g, (_, id) => { let i = notes.indexOf(id); if (i < 0) i = notes.push(id) - 1; return `<sup><a class="fn" href="#fn-${i + 1}" data-fn="${i + 1}" aria-label="Footnote ${i + 1}">${i + 1}</a></sup>`; })
      .replace(/\[([^\]]+)\]\(person:([\w-]+)\)/g, (_, x, id) => `<a class="who" href="#" data-person="${id}">${x}</a>`)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
    const html = (md || '').replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
      let m;
      if ((m = /^## (.+)$/.exec(b))) { const id = 'sec-' + (sections.length + 1); sections.push({ id, title: m[1] }); return `<h2 id="${id}">${inline(m[1])}</h2>`; }
      if ((m = /^!\[([^\]]*)\]\(([\w-]+)\)$/.exec(b))) {
        const s = ix.sources.get(m[2]), src = s && img(s);
        return src ? `<figure><img src="${esc(src)}" alt="${esc(s.title)}" data-source="${esc(s.id)}"><figcaption>${inline(m[1])}</figcaption></figure>` : '';
      }
      if (b.startsWith('> ')) return `<blockquote>${inline(b.replace(/^> ?/gm, ''))}</blockquote>`;
      return `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
    }).join('\n');
    const foot = notes.length ? `<ol class="footnotes">${notes.map((id, i) => `<li id="fn-${i + 1}">${esc(cite(ix.sources.get(id)))}</li>`).join('')}</ol>` : '';
    return { html, foot, sections };
  }
  const cite = (s) => (s ? [s.title, s.archive, s.reference, s.imageNo && 'image ' + s.imageNo, s.accessed && 'seen ' + fmtDate(s.accessed)].filter(Boolean).join('. ') + '.' : 'Source withheld for privacy.');

  globalThis.Kin = { GRADES, rank, esc, DATE_RE, year, sortKey, fmtDate, isLiving, principals, index, gen, slotBranch, relationship, spouses, ancestors, life, renderSummary, cite };
})();
