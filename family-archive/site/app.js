(() => {
  const K = Kin, A = window.ARCHIVE, ix = K.index(A);
  const $ = (s, r = document) => r.querySelector(s);
  const VIEWS = ['tree', 'artifacts', 'timeline', 'places', 'summary'];
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = (n) => (still ? 0 : n);
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem('fa2:' + k) : localStorage.setItem('fa2:' + k, v); } catch { return null; } };

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== ''));
    return e;
  }
  const btn = (label, onclick, props) => h('button', { type: 'button', onclick, ...props }, label);
  const tint = (b) => `var(--b-${b ?? 'none'})`;
  const who = (id) => ix.people.get(id);
  const rel = (id) => K.relationship(ix, id);
  const imgOf = (s) => s?.file && A.blobs?.[s.file] || s?.file && 'images/' + s.file.split('/').map(encodeURIComponent).join('/');
  const pageOf = (s) => (s?.page ? A.blobs?.[s.page] || 'images/' + s.page.split('/').map(encodeURIComponent).join('/') : imgOf(s));
  const where = (e) => placeName(e.place) || e.placeText || '';
  const placeName = (id) => { const p = ix.places.get(id); return p ? [p.name, p.region, p.country].filter(Boolean).join(', ') : ''; };
  const mark = (g) => h('span', { class: 'mark m-' + g }, g);
  const tag = (id) => who(id) && btn([h('i', { class: 'dot', style: 'background:' + tint(rel(id).branch) }), who(id).name], () => openPerson(id), { class: 'tag' });
  const cite = (id) => { const s = ix.sources.get(id); return s && btn([s.title, s.reference && ', ' + s.reference], () => openSource(id), { class: 'cite' }); };
  const sources = [...A.sources].sort((a, b) => K.sortKey(a.date).localeCompare(K.sortKey(b.date)));
  const events = [...A.events].sort((a, b) => K.sortKey(a.date).localeCompare(K.sortKey(b.date)));
  const byPlace = d3.group(events.filter((e) => e.place), (e) => e.place);
  const cites = (e) => [e.sources.map(cite), e.withheld && h('span', { class: 'cite', style: 'text-decoration:none' }, 'A source is withheld because it also names a living person.')];
  /* Long lists are drawn a piece at a time as the reader nears the end. */
  function lazy(box, list, make, step) {
    let i = 0;
    const end = h('div', { style: 'height:1px' });
    const more = () => { end.remove(); box.append(...list.slice(i, (i += step)).map(make)); if (i < list.length) { box.append(end); io.unobserve(end); io.observe(end); } else io.disconnect(); };
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more(), { root: $('#view'), rootMargin: '900px' });
    more();
    return box;
  }
  const icon = (d) => h('span', { html: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`, style: 'display:grid' });

  const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[łŁ]/g, 'l').toLowerCase();

  const ROOTNAME = who(A.meta.root).name.split(' ')[0];
  document.title = A.meta.title;
  $('#brandname').textContent = A.meta.title;
  $('#brandsub').textContent = A.meta.subtitle || 'Private archive';
  if (A.meta.banner) {
    document.body.classList.add('bannered');
    const b = $('#banner');
    b.textContent = A.meta.banner;
    b.hidden = false;
    const measure = () => document.body.style.setProperty('--bh', b.offsetHeight + 'px');
    measure();
    addEventListener('resize', measure);
    new ResizeObserver(measure).observe(b);
  }

  /* Shell */
  let view = null;
  VIEWS.forEach((v) => $('#tabs').append(btn(cap(v), () => { show(v); location.hash = v; }, { 'data-v': v })));
  function show(v) {
    if (!VIEWS.includes(v)) v = 'tree';
    if (v === view) return;
    view = v;
    shut();
    const root = $('#view');
    root.replaceChildren();
    root.scrollTop = 0;
    document.querySelectorAll('#tabs button').forEach((b) => (b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    ({ tree, artifacts, timeline, places, summary })[v](root);
  }
  addEventListener('hashchange', () => show(location.hash.slice(1)));

  function split(root, railKids, stageKids) {
    const rail = h('aside', { class: 'rail' }, railKids);
    const stage = h('div', { class: 'stage' }, stageKids);
    root.append(h('div', { class: 'split' }, rail, stage));
    return { rail, stage };
  }
  function zoomer(svg, layer, extent, fit, onzoom) {
    const z = d3.zoom().scaleExtent(extent).on('zoom', (e) => { layer.attr('transform', e.transform); onzoom?.(e.transform); });
    svg.call(z).on('dblclick.zoom', null);
    const api = {
      by: (k) => svg.transition().duration(ms(260)).call(z.scaleBy, k),
      to: (t, d = 620) => svg.transition().duration(ms(d)).call(z.transform, t),
      set: (t) => svg.call(z.transform, t),
      fit: () => svg.transition().duration(ms(380)).call(z.transform, fit()),
    };
    let rs;
    const onresize = () => { clearTimeout(rs); rs = setTimeout(() => api.fit(), 160); };
    addEventListener('resize', onresize);
    new MutationObserver(() => svg.node().isConnected || removeEventListener('resize', onresize)).observe($('#view'), { childList: true });
    return api;
  }
  const toolbar = (api) => h('div', { class: 'tools', role: 'group', 'aria-label': 'Zoom' },
    btn(icon('M5 10h10M10 5v10'), () => api.by(1.7), { 'aria-label': 'Zoom in', title: 'Zoom in' }),
    btn(icon('M5 10h10'), () => api.by(1 / 1.7), { 'aria-label': 'Zoom out', title: 'Zoom out' }),
    btn(icon('M10 3v3M10 14v3M3 10h3M14 10h3M10 9v2M9 10h2'), () => api.fit(), { 'aria-label': 'Fit to screen', title: 'Fit' }),
    document.fullscreenEnabled && btn(icon('M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4'), () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), { 'aria-label': 'Full screen', title: 'Full screen' }));

  /* ---------- 1. Tree ---------- */
  const deepest = Math.max(1, ...[...ix.slots].filter(([, s]) => !s.empty).map(([n]) => K.gen(n)));
  const MAXGEN = Math.min(20, deepest + 1);
  const slotsIn = (g) => (g <= 6 ? d3.range(2 ** g, 2 ** (g + 1)) : [...ix.slots.keys()].filter((n) => K.gen(n) === g).sort((a, b) => a - b));
  const slotWord = (n) => { const g = K.gen(n), p = n % 2 ? 'mother' : 'father'; return g === 1 ? p : g === 2 ? 'grand' + p : (g === 3 ? 'great-grand' : `${g - 2}× great-grand`) + p; };
  const liveSlot = (n, leads) => { const s = ix.slots.get(n); return s && (!s.lead || leads) ? s : null; };
  let selected = null, goTo = null;

  function tree(root) {
    let gens = +(store('gens') || Math.min(Math.max(4, deepest), 8)), leads = store('leads') !== 'off', mode = store('tmode') || 'fan';
    const tally = h('div', { class: 'tally' }), key = h('div', { class: 'legend' },
      h('span', {}, h('i'), 'Probable'), h('span', {}, h('i', { class: 'll' }), 'Lead, unproven'), h('span', {}, h('i', { class: 'le' }), 'Unknown'));
    const gensLabel = h('span', { class: 'count' }), stage = h('div');
    const { stage: st } = split(root, [
      h('h2', {}, 'Ancestors'),
      h('p', { class: 'soft', style: 'font-size:13.5px;margin:6px 0 0' }, `Each ring is one generation back from ${ROOTNAME}. Click any slot, filled or empty.`),
      h('section', {}, h('span', { class: 'sc' }, 'Layout'), h('div', { class: 'choice' }, ['fan', 'ladder', 'people'].map((m) => btn(cap(m), () => { mode = m; store('tmode', m); draw(true); }, { 'aria-pressed': String(m === mode), 'data-m': m })))),
      h('section', {}, h('span', { class: 'sc' }, ['Generations ', gensLabel]),
        h('input', { class: 'rng', type: 'range', min: 2, max: MAXGEN, value: gens, 'aria-label': 'Generations shown', oninput: (e) => { gens = +e.target.value; store('gens', gens); draw(true); } })),
      h('section', {}, h('label', { class: 'swap' }, 'Show leads', h('input', { type: 'checkbox', role: 'switch', ...(leads && { checked: true }), onchange: (e) => { leads = e.target.checked; store('leads', leads ? 'on' : 'off'); draw(true); } }))),
      h('section', {}, h('span', { class: 'sc' }, 'In this chart'), tally),
      h('section', {}, h('span', { class: 'sc' }, 'Halves and branches'), h('div', { class: 'legend' }, [[2, 'f', [4, 5]], [3, 'm', [6, 7]]].filter(([n]) => ix.slots.get(n)?.id).map(([n, b, kids]) => [
        btn([h('i', { style: 'background:' + tint(b) }), h('b', {}, who(ix.slots.get(n).id).name)], () => openPerson(ix.slots.get(n).id), { class: 'half' }),
        kids.filter((k) => ix.slots.get(k)?.id).map((k) => btn([h('i', { style: 'background:' + tint(k - 4) }), who(ix.slots.get(k).id).name], () => openPerson(ix.slots.get(k).id), { class: 'half sub' }))]))),
      h('section', {}, h('span', { class: 'sc' }, 'Key'), key),
    ], [stage]);
    let api = null;
    const draw = (refit) => {
      gensLabel.textContent = gens;
      root.querySelectorAll('.choice [data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
      let known = 0, lead = 0;
      for (const [n, s] of ix.slots) if (n > 1 && !s.empty && K.gen(n) <= gens) s.lead ? lead++ : known++;
      const gap = 2 ** (gens + 1) - 2 - known - lead;
      tally.replaceChildren(h('b', {}, String(known)), 'probable', h('b', {}, String(lead)), 'leads', h('b', {}, gap.toLocaleString('en')), 'still unknown', h('b', {}, A.people.length.toLocaleString('en')), 'people in the whole tree');
      stage.replaceChildren();
      st.style.overflow = mode === 'people' ? 'auto' : '';
      if (mode === 'people') { goTo = null; return roll(stage, st); }
      api = (mode === 'fan' ? fan : ladder)(stage, gens, leads);
      stage.append(toolbar(api));
      if (refit) api.fit();
    };
    draw(false);
    st.scrollTop = 0;
  }

  /* Everyone in the archive, by surname */
  const SUFFIX = /^(jr|sr|i|ii|iii|iv|v|\(kia\))\.?$/i;
  const surname = (n) => { const w = n.replace(/["“”(].*?["“”)]/g, ' ').trim().split(/\s+/).filter((x) => !SUFFIX.test(x)); return w.at(-1) || n; };
  function roll(stage, scroller) {
    const all = A.people.map((p) => ({ p, s: surname(p.name), f: fold(p.name + ' ' + (p.aka || []).join(' ')) })).sort((a, b) => a.s.localeCompare(b.s) || a.p.name.localeCompare(b.p.name));
    const body = h('tbody'), n = h('span', { class: 'count' });
    const draw = (q) => {
      const w = fold(q).split(/\s+/).filter(Boolean), hit = all.filter((x) => w.every((y) => x.f.includes(y)));
      n.textContent = `${hit.length.toLocaleString('en')} people`;
      body.replaceChildren();
      lazy(body, hit, ({ p }) => h('tr', {}, h('td', { class: 't' }, btn(p.name, () => openPerson(p.id))), h('td', { class: 'soft' }, K.isLiving(p) ? 'Living' : K.life(ix, p.id)), h('td', { class: 'soft' }, h('i', { class: 'dot', style: 'margin-right:8px;background:' + tint(rel(p.id).branch) }), cap(rel(p.id).text))), 120);
    };
    stage.append(h('div', { class: 'roll' }, h('div', { style: 'display:flex;gap:14px;align-items:center;margin-bottom:18px' }, h('input', { class: 'field', type: 'search', placeholder: 'Filter by name', 'aria-label': 'Filter people by name', style: 'max-width:300px;background:var(--sheet)', oninput: (e) => draw(e.target.value) }), n),
      h('table', { class: 'idx' }, h('thead', {}, h('tr', {}, ['Name', 'Lived', 'Relation to ' + ROOTNAME].map((t) => h('th', { scope: 'col' }, t)))), body)));
    draw('');
    scroller.scrollTop = 0;
  }

  function cellBits(n, leads) {
    const raw = liveSlot(n, leads), g = K.gen(n);
    const s = raw && !raw.empty ? raw : null;        // an empty slot past a lead still shows as unknown
    const p = s && s.id && who(s.id);
    return {
      s, g, known: !!s, branch: K.slotBranch(n),
      name: s ? (p ? p.name : s.name) : cap(slotWord(n)),
      dates: p ? K.life(ix, p.id) : (s && ix.leads.get(s.leadId)?.dates) || '',
      label: s ? `${p ? p.name : s.name}, ${p ? rel(s.id).text : 'possible ' + slotWord(n)}` : `Unknown ${slotWord(n)}`,
      cls: s ? (s.lead ? 'lead' : s.own === 'Probable' ? 'probable' : 'held') : 'gap',
      open: () => { selected = n; document.querySelectorAll('.cell').forEach((c) => c.classList.toggle('sel', +c.dataset.n === n)); s && s.id ? openPerson(s.id) : openSlot(n); },
    };
  }
  const hatch = (defs) => ['me', 'f', 'm', '0', '1', '2', '3', 'none'].forEach((b) => {
    const p = defs.append('pattern').attr('id', 'h-' + b).attr('width', 5).attr('height', 5).attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
    p.append('rect').attr('width', 5).attr('height', 5).attr('fill', '#faf7ef');
    p.append('rect').attr('width', 1.7).attr('height', 5).style('fill', tint(b));
  });
  const wrap2 = (s) => { const w = s.split(' '); if (w.length < 2) return [s]; const i = Math.ceil(w.length / 2); return [w.slice(0, i).join(' '), w.slice(i).join(' ')]; };

  function fan(stage, gens, leads) {
    const svg = d3.select(stage).append('svg').attr('class', 'plot').attr('role', 'group').attr('aria-label', 'Fan chart of ancestors');
    hatch(svg.append('defs'));
    const layer = svg.append('g'), rings = layer.append('g').attr('class', 'rings'), cells = layer.append('g'), arc = d3.arc();
    const R0 = 70, ring = (g) => (g <= 4 ? R0 + (g - 1) * 86 : R0 + 3 * 86 + (g - 4) * 140), outer = (g) => (g === 0 ? R0 : ring(g + 1));
    const span = (n) => { const g = K.gen(n), w = Math.PI / 2 ** g, i = n - 2 ** g; return [i * w - Math.PI / 2, (i + 1) * w - Math.PI / 2]; };
    const fontFor = (g) => (g === 0 ? 16 : g <= 3 ? 15.5 - g : Math.min(11.5, ((Math.PI * ring(g)) / 2 ** g) * 0.34));
    const fit = () => {
      const { width: W, height: H } = svg.node().getBoundingClientRect(), R = outer(gens), narrow = W < 700;
      const k = Math.min((W - (narrow ? 34 : 90)) / (2 * R), (H - (narrow ? 44 : 96)) / (R + 26));
      return d3.zoomIdentity.translate(W / 2, (H + (R - 10) * k) / 2).scale(k);
    };
    const texts = [];
    const api = zoomer(svg, layer, [0.02, 3000], fit, (t) => texts.forEach((c) => { const on = c.f * t.k >= 4.6; if (on !== c.on) { c.on = on; c.el.style.display = on ? '' : 'none'; } }));
    for (let g = 1; g <= gens; g++) {
      rings.append('path').attr('d', arc({ innerRadius: ring(g), outerRadius: ring(g), startAngle: -Math.PI / 2, endAngle: Math.PI / 2 })).attr('stroke', 'none');
      rings.append('text').attr('x', 0).attr('y', -(ring(g) + outer(g)) / 2 + 3).attr('transform', `rotate(-90)`).attr('transform-origin', '0 0').text('');
    }
    for (let g = 0; g <= gens; g++) for (const n of slotsIn(g)) {
      const b = cellBits(n, leads);
      if (!b.known && g > 6 && !cellBits(Math.floor(n / 2), leads).known) continue;
      const [a0, a1] = span(n);
      const cell = cells.append('g').attr('class', 'cell ' + b.cls).attr('data-n', n).attr('tabindex', 0).attr('role', 'button').attr('aria-label', b.label)
        .on('click', b.open).on('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), b.open()));
      cell.append('title').text(b.label + (b.dates ? '\n' + b.dates : ''));
      cell.append('path').attr('d', g ? arc({ innerRadius: ring(g), outerRadius: outer(g), startAngle: a0, endAngle: a1 }) : arc({ innerRadius: 0, outerRadius: R0 - 4, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }))
        .style('fill', !b.known ? null : b.s.lead ? `url(#h-${b.branch})` : tint(b.branch));
      const mid = (a0 + a1) / 2, r = (ring(g || 1) + outer(g || 1)) / 2, radial = g > 4;
      const w = g === 0 ? 112 : radial ? outer(g) - ring(g) - 12 : Math.min(r * (a1 - a0) * 0.95, 2 * r * Math.sin(Math.min(a1 - a0, Math.PI) / 2)) - 7;
      const base = fontFor(g), lines = g > 0 && g <= 4 && b.name.length * base * 0.44 > w ? wrap2(b.name) : [b.name];
      const f = Math.min(base, w / (Math.max(...lines.map((l) => l.length)) * 0.46));
      const deg = (mid * 180) / Math.PI, turn = !radial ? deg : mid < 0 ? deg + 90 : deg - 90;
      const t = cell.append('text').attr('transform', `translate(${g ? r * Math.sin(mid) : 0},${g ? -r * Math.cos(mid) : -R0 / 2.8}) rotate(${g ? turn : 0})`).attr('font-size', f);
      const rows = [...lines.map((l) => [l]), ...(b.dates ? [[b.dates, 'yr']] : [])];
      if (radial && base < 8) t.append('tspan').attr('dy', '.32em').attr('font-size', Math.min(base * 1.6, w / ((b.name.length + b.dates.length + 2) * 0.46))).text(b.name + (b.dates ? '  ' + b.dates : ''));
      else rows.forEach(([l, c], i) => t.append('tspan').attr('x', 0).attr('dy', i ? '1.1em' : `${0.32 - (rows.length - 1) * 0.55}em`).attr('class', c).attr('font-size', c ? f * 0.8 : null).text(l));
      if (b.known && b.s.lead && g) t.attr('paint-order', 'stroke').attr('stroke', '#faf7ef').attr('stroke-width', f * 0.26);
      texts.push({ el: t.node(), f, on: true });
    }
    api.set(fit());
    goTo = (n) => {
      const { width: W, height: H } = svg.node().getBoundingClientRect(), g = K.gen(n), r = g ? (ring(g) + outer(g)) / 2 : 0, [a, b2] = span(n), m = (a + b2) / 2;
      const k = Math.max(fit().k, Math.min(2500, 15 / fontFor(g)));
      api.to(d3.zoomIdentity.translate(W / 2 - (W > 980 && !$('#panel').hidden ? 215 : 0), H * (W > 900 ? 0.52 : 0.3)).scale(k).translate(-r * Math.sin(m), r * Math.cos(m)));
    };
    if (selected) document.querySelector(`.cell[data-n="${selected}"]`)?.classList.add('sel');
    return api;
  }

  function ladder(stage, gens, leads) {
    const svg = d3.select(stage).append('svg').attr('class', 'plot lad').attr('role', 'group').attr('aria-label', 'Pedigree chart of ancestors');
    hatch(svg.append('defs'));
    const layer = svg.append('g');
    const W = 196, H = 44, GAPX = 64, GAPY = 12;
    // Only known people and the first gap above each get a row, so long lines don't drown in blanks.
    const ys = new Map();
    let rows = 0;
    (function lay(n) {
      const more = K.gen(n) < gens && cellBits(n, leads).known;
      if (more) { lay(2 * n); lay(2 * n + 1); ys.set(n, (ys.get(2 * n) + ys.get(2 * n + 1)) / 2); } else ys.set(n, (rows++ + 0.5) * (H + GAPY));
    })(1);
    const y = (n) => ys.get(n) ?? ys.get(1);
    const x = (n) => K.gen(n) * (W + GAPX);
    const total = rows * (H + GAPY);
    const fit = () => {
      const { width: w, height: hh } = svg.node().getBoundingClientRect();
      const wide = (w - 48) / ((gens + 1) * (W + GAPX));     // every generation across the screen
      const tall = (hh - 48) / total;                        // every row down it
      const k = Math.min(1, Math.max(wide, tall, 0.55)); // never shrink past reading size
      return d3.zoomIdentity.translate(24, hh / 2 - y(1) * k).scale(k);
    };
    const api = zoomer(svg, layer, [0.02, 12], fit);
    for (const n of [...ys.keys()].sort((a, b) => a - b)) {
      const b = cellBits(n, leads), g = K.gen(n);
      if (g) {
        const p = Math.floor(n / 2);
        layer.append('path').attr('class', 'join').attr('d', `M${x(p) + W},${y(p)} H${x(n) - GAPX / 2} V${y(n)} H${x(n)}`);
      }
      const cell = layer.append('g').attr('class', 'cell ' + b.cls).attr('data-n', n).attr('tabindex', 0).attr('role', 'button').attr('aria-label', b.label)
        .attr('transform', `translate(${x(n)},${y(n) - H / 2})`)
        .on('click', b.open).on('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), b.open()));
      cell.append('title').text(b.label);
      cell.append('rect').attr('width', W).attr('height', H);
      cell.append('rect').attr('class', 'bar').attr('width', 5).attr('height', H).style('fill', b.known ? (b.s.lead ? `url(#h-${b.branch})` : tint(b.branch)) : '#ded5c2');
      const nm = b.name.length > 30 ? b.name.slice(0, 29) + '…' : b.name;
      cell.append('text').attr('class', 'n').attr('x', 15).attr('y', b.dates ? 19 : 26).text(nm);
      if (b.dates) cell.append('text').attr('class', 'd').attr('x', 15).attr('y', 33).text(b.dates);
    }
    api.set(fit());
    goTo = (n) => {
      const { width: w, height: hh } = svg.node().getBoundingClientRect(), k = Math.min(1.1, Math.max(fit().k, 0.5));
      api.to(d3.zoomIdentity.translate(w * 0.3 - x(n) * k, hh / 2 - y(n) * k).scale(k));
    };
    if (selected) document.querySelector(`.cell[data-n="${selected}"]`)?.classList.add('sel');
    return api;
  }

  /* ---------- 2. Artifacts ---------- */
  function artifacts(root) {
    let mode = store('amode') || 'index';
    let term = '';
    const seek = h('input', { class: 'field', type: 'search', placeholder: 'Filter records', 'aria-label': 'Filter records', style: 'width:190px;background:var(--sheet)', oninput: (e) => { term = fold(e.target.value); draw(); } });
    const body = h('div'), choice = h('div', { class: 'choice', role: 'group', 'aria-label': 'Layout', style: 'width:220px' });
    const read = { image: 'Image read', transcript: 'Transcript', index: 'Citation only', testimony: 'Family testimony' };
    const draw = () => {
      choice.replaceChildren(...[['index', 'Finding aid'], ['plates', 'Contact sheet']].map(([m, t]) => btn(t, () => { mode = m; store('amode', m); draw(); }, { 'aria-pressed': String(m === mode) })));
      if (!sources.length) return body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'No records yet.'), h('p', {}, 'Every source lands here as it is found.')));
      const w = term.split(/\s+/).filter(Boolean), hits = sources.filter((s) => (mode === 'index' || s.file) && w.every((x) => fold([s.title, s.archive, s.reference, s.date].join(' ')).includes(x)));
      if (!hits.length) return body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'No record matches that.')));
      body.replaceChildren(mode === 'index'
        ? h('div', { style: 'overflow-x:auto' }, h('table', { class: 'idx recs' },
            h('thead', {}, h('tr', {}, ['Date', 'Record', 'Archive and reference', 'Read from'].map((t) => h('th', { scope: 'col' }, t)))),
            lazy(h('tbody'), hits, (s) => h('tr', {},
              h('td', { class: 'soft', style: 'white-space:nowrap' }, s.date ? K.fmtDate(s.date) : '—'),
              h('td', { class: 't' }, btn(s.title, () => openSource(s.id))),
              h('td', { class: 'soft' }, [s.archive, s.reference, s.imageNo && 'image ' + s.imageNo].filter(Boolean).join(', ')),
              h('td', { class: 'soft', style: 'white-space:nowrap' }, read[s.read] || s.read)), 100)))
        : h('div', { class: 'sheetgrid' }, hits.map((s) => btn([
            s.file ? h('img', { class: 'im', src: imgOf(s), alt: s.title, loading: 'lazy' }) : h('span', { class: 'im none' }, s.read === 'index' ? 'Citation only, image not seen' : 'No image saved'),
            h('b', {}, s.title), h('small', {}, [s.date && K.fmtDate(s.date), s.archive].filter(Boolean).join(' · '))], () => openSource(s.id), { class: 'plate' }))));
    };
    draw();
    root.append(h('div', { class: 'sheet' }, h('div', { class: 'head' }, h('h2', {}, 'Artifacts'),
      h('div', { class: 'right' }, h('span', { class: 'count' }, `${sources.length.toLocaleString('en')} records · ${sources.filter((s) => s.file).length} with an image`), seek, choice)), body));
  }

  /* ---------- 3. Timeline ---------- */
  const pic = (e) => { const s = ix.sources.get(e.sources.find((x) => ix.sources.get(x)?.file)); return s && h('img', { src: imgOf(s), alt: s.title, loading: 'lazy', style: 'cursor:zoom-in', onclick: () => openSource(s.id) }); };
  const isLead = (e) => K.principals(e).some((p) => rel(p).lead);
  function timeline(root) {
    let mode = store('tlmode') || 'stories';
    const body = h('div', { class: 'chron' }), choice = h('div', { class: 'choice', role: 'group', 'aria-label': 'Detail', style: 'width:210px' });
    const draw = () => {
      choice.replaceChildren(...[['stories', 'Stories'], ['all', 'All events']].map(([m, t]) => btn(t, () => { mode = m; store('tlmode', m); draw(); }, { 'aria-pressed': String(m === mode) })));
      const list = events.filter((e) => mode === 'all' || e.story);
      if (!list.length) return body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, events.length ? 'No stories written yet.' : 'No dated events yet.'),
        h('p', {}, events.length ? 'Switch to all events to see what is recorded.' : 'Events of living people are never shown.')));
      body.replaceChildren();
      lazy(body, d3.groups(list, (e) => K.year(e.date) ?? 'Undated'), ([yr, evs]) => h('section', { class: 'band' }, h('h3', {}, String(yr)),
        h('div', {}, evs.map((e) => (mode === 'all'
          ? h('div', { class: 'row' }, h('span', { class: 'd' }, K.fmtDate(e.date)),
              h('div', {}, h('span', { class: 't' }, e.title + ' '), isLead(e) && mark('Lead'),
                h('div', { class: 'soft', style: 'font-size:12.5px' }, where(e)), h('div', { class: 'tags' }, e.people.slice(0, 12).map((p) => tag(p.id)))))
          : h('article', { class: 'entry' },
              h('div', {}, h('h4', {}, e.title),
                h('div', { class: 'meta' }, [K.fmtDate(e.date), where(e)].filter(Boolean).join(' · '), isLead(e) && mark('Lead')),
                h('p', {}, e.story), h('div', { class: 'tags' }, e.people.map((p) => tag(p.id)))),
              h('div', {}, pic(e))))))), 25);
    };
    draw();
    root.append(h('div', { class: 'sheet' }, h('div', { class: 'head' }, h('h2', {}, 'Timeline'),
      h('div', { class: 'right' }, h('span', { class: 'count' }, `${events.length.toLocaleString('en')} events`), choice)), body));
  }

  /* ---------- 4. Places ---------- */
  function places(root) {
    const years = events.filter((e) => e.place).map((e) => K.year(e.date)).filter(Boolean);
    const min = d3.min(years) ?? 1800, max = d3.max(years) ?? 2000;
    let lo = min, hi = max, picked = null;
    const list = h('div', { class: 'plist' }), hist = h('div', { class: 'hist' }), label = h('span', { class: 'count' }), q = h('input', { class: 'field', type: 'search', placeholder: 'Find a place', 'aria-label': 'Find a place', oninput: () => fill() });
    const inRange = (e) => { const y = K.year(e.date); return y ? y >= lo && y <= hi : lo === min && hi === max; };
    let counts = new Map();
    const at = (id) => ({ length: counts.get(id) || 0 });
    const recount = () => { counts = new Map([...byPlace].map(([id, l]) => [id, l.filter(inRange).length])); };
    recount();
    const { stage } = split(root, [
      h('h2', {}, 'Places'),
      h('p', { class: 'soft', style: 'font-size:13.5px;margin:6px 0 0' }, 'Towns named in the records. Markers join up as you zoom out.'),
      h('section', {}, h('span', { class: 'sc' }, ['Years ', label]), hist,
        h('input', { class: 'rng', type: 'range', min, max, value: min, 'aria-label': 'Earliest year', oninput: (e) => { lo = Math.min(+e.target.value, hi); e.target.value = lo; upd(); } }),
        h('input', { class: 'rng', type: 'range', min, max, value: max, 'aria-label': 'Latest year', oninput: (e) => { hi = Math.max(+e.target.value, lo); e.target.value = hi; upd(); } })),
      h('section', {}, h('span', { class: 'sc' }, 'Index'), q, list),
    ], []);
    const svg = d3.select(stage).append('svg').attr('class', 'plot map').attr('role', 'group').attr('aria-label', 'Map of family places');
    const proj = d3.geoMercator().scale(200).translate([0, 0]), path = d3.geoPath(proj);
    const layer = svg.append('g'), pins = svg.append('g');
    const world = topojson.feature(BASEMAP.world, BASEMAP.world.objects.countries);
    world.features = world.features.filter((f) => f.properties.name !== 'Antarctica');
    layer.append('path').attr('class', 'land').attr('d', path(world));
    layer.append('path').attr('class', 'states').attr('d', path(topojson.mesh(BASEMAP.states, BASEMAP.states.objects.states, (a, b) => a !== b)));
    const pts = A.places.map((p) => ({ p, xy: proj([p.lon, p.lat]) }));
    const frame = (set, cap2 = 240, fill = 0.66) => {
      const { width: W, height: H } = svg.node().getBoundingClientRect();
      if (!set.length) return d3.zoomIdentity.translate(W / 2, H * 0.56).scale(Math.min(W / 1150, H / 680) * 0.95);
      const [x0, x1] = d3.extent(set, (s) => s.xy[0]), [y0, y1] = d3.extent(set, (s) => s.xy[1]);
      const k = Math.min(cap2, (W * fill) / Math.max(x1 - x0, 1e-6), (H * fill) / Math.max(y1 - y0, 1e-6));
      return d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    };
    let t = d3.zoomIdentity, raf = 0;
    const api = zoomer(svg, layer, [0.2, 6000], () => frame(pts.filter((s) => at(s.p.id).length)), (z) => { t = z; if (!raf) raf = requestAnimationFrame(() => { raf = 0; plot(); }); });
    stage.append(toolbar(api));
    function plot() {
      const cl = [];
      for (const s of pts) {
        const n = at(s.p.id).length;
        if (!n) continue;
        const [X, Y] = t.apply(s.xy), c = cl.find((c) => Math.hypot(c.x - X, c.y - Y) < 44);
        if (c) { const tot = c.n + n; c.x = (c.x * c.n + X * n) / tot; c.y = (c.y * c.n + Y * n) / tot; c.n = tot; c.q.push(s); } else cl.push({ x: X, y: Y, n, q: [s] });
      }
      const go = (c) => (c.q.length === 1 ? openPlace([c.q[0].p.id], inRange) : t.k >= 5999 ? openPlace(c.q.map((s) => s.p.id), inRange) : api.to(frame(c.q, Math.max(6000, t.k), 0.3)));
      pins.selectAll('g').data(cl, (c) => c.q.map((s) => s.p.id).join()).join((en) => {
        const g = en.append('g').attr('class', 'pin').attr('tabindex', 0).attr('role', 'button');
        g.append('rect'); g.append('text').attr('class', 'n'); g.append('text').attr('class', 'l');
        return g;
      }).attr('transform', (c) => `translate(${c.x},${c.y})`).attr('aria-label', (c) => `${c.q.map((s) => s.p.name).join(', ')}: ${c.n} events`)
        .classed('on', (c) => picked && c.q.some((s) => s.p.id === picked))
        .on('click', (_, c) => go(c)).on('keydown', (e, c) => e.key === 'Enter' && go(c))
        .each(function (c) {
          const w = 22 + Math.min(16, Math.sqrt(c.n) * 2), g = d3.select(this);
          g.select('rect').attr('x', -w / 2).attr('y', -11).attr('width', w).attr('height', 22);
          g.select('.n').attr('y', 0).text(c.n);
          g.select('.l').attr('y', 28).attr('text-anchor', 'middle').text(c.q.length === 1 ? c.q[0].p.name : `${c.q.length} places`);
        });
    }
    function fill() {
      const term = q.value.toLowerCase();
      const rows = A.places.map((p) => [p, at(p.id).length]).filter(([p, n]) => n && placeName(p.id).toLowerCase().includes(term)).sort((a, b) => b[1] - a[1]);
      list.replaceChildren(...(rows.length ? rows.map(([p, n]) => btn([h('b', {}, p.name), h('span', {}, String(n))], () => { picked = p.id; openPlace([p.id], inRange); api.to(frame(pts.filter((s) => s.p.id === p.id), 60)); }, { title: placeName(p.id) }))
        : [h('p', { class: 'soft', style: 'font-size:13px' }, 'Nothing in these years.')]));
    }
    const bins = d3.range(0, 20).map((i) => { const a = min + ((max - min) * i) / 20, b = min + ((max - min) * (i + 1)) / 20; return { a, b, n: years.filter((y) => y >= a && y <= b).length }; });
    const top = Math.max(1, ...bins.map((b) => b.n));
    const upd = () => {
      recount();
      label.textContent = lo === hi ? lo : `${lo}–${hi}`;
      hist.replaceChildren(...bins.map((b) => h('i', { class: b.b >= lo && b.a <= hi ? 'on' : '', style: `height:${(b.n / top) * 100}%`, title: `${Math.round(b.a)}–${Math.round(b.b)}: ${b.n}` })));
      plot(); fill();
    };
    api.set(frame(pts.filter((s) => at(s.p.id).length)));
    upd();
    if (!years.length) list.replaceChildren(h('p', { class: 'soft', style: 'font-size:13px' }, 'No places yet. Towns appear once a sourced event names one.'));
  }
  function openPlace(ids, inRange) {
    const evs = ids.flatMap((i) => byPlace.get(i) || []).filter(inRange), seen = new Map();
    const verb = { birth: 'born', baptism: 'baptised', marriage: 'married', death: 'died', burial: 'buried', pension: 'swore his pension claim', census: 'in the census', residence: 'lived here', probate: 'probate', arrival: 'arrived', departure: 'left', military: 'military service' };
    for (const e of evs) for (const p of K.principals(e)) { if (!seen.has(p)) seen.set(p, new Map()); const v = verb[e.type] || e.type, m = seen.get(p); if (!m.has(v)) m.set(v, new Set()); if (e.date) m.get(v).add(K.year(e.date)); }
    for (const [p, m] of seen) seen.set(p, [...m].map(([v, y]) => [v, [...y].join(', ')].filter(Boolean).join(' ')));
    const imgs = new Set([...evs.flatMap((e) => e.sources), ...sources.filter((s) => ids.includes(s.place)).map((s) => s.id)].filter((s) => ix.sources.get(s)?.file));
    const ys = evs.map((e) => K.year(e.date)).filter(Boolean), p = ix.places.get(ids[0]), rows = h('div');
    const draw = (term) => {
      const hit = [...seen].filter(([w, v]) => (who(w).name + ' ' + [...v].join(' ')).toLowerCase().includes(term.toLowerCase()));
      rows.replaceChildren(...(hit.length ? hit.map(([w, v]) => h('div', { class: 'item' }, tag(w), h('div', { class: 'soft', style: 'font-size:12.5px;margin-top:4px' }, cap([...v].join('; '))))) : [h('p', { class: 'soft' }, 'No one here matches that.')]));
    };
    draw('');
    sheet(tint('none'), h('h2', {}, ids.map((i) => ix.places.get(i).name).join(' and ')),
      h('div', { class: 'rel' }, [p.region, p.country].filter(Boolean).join(', '), ys.length ? ` · ${d3.min(ys)}–${d3.max(ys)}` : ''),
      null, [
        p.historic && h('p', { class: 'prose' }, p.historic),
        h('div', { class: 'tally', style: 'margin:4px 0 18px' }, h('b', {}, String(seen.size)), 'people', h('b', {}, String(evs.length)), 'events', h('b', {}, String(imgs.size)), 'images'),
        h('input', { class: 'field', type: 'search', placeholder: 'Born, married or died here', 'aria-label': 'Search people here', oninput: (e) => draw(e.target.value) }), rows]);
  }

  /* ---------- 5. Summary ---------- */
  function openSlots() { return [...ix.slots].filter(([, s]) => s.empty && !s.lead).sort((a, b) => a[0] - b[0]); }
  function summary(root) {
    const r = K.renderSummary(ix, A.summary, imgOf), gaps = openSlots();
    const body = h('div', { html: r.html || '<p>This narrative is written from the records only. It begins when the first one is read.</p>' });
    const essay = h('article', { class: 'essay' }, h('h1', {}, A.meta.title), h('p', { class: 'by soft' }, A.meta.subtitle || ''),
      h('div', { class: 'acts' }, h('a', { href: A.summaryHtml ? URL.createObjectURL(new Blob([A.summaryHtml], { type: 'text/html' })) : 'family-summary.html', download: 'family-summary.html' }, 'Download'), btn('Print or save as PDF', () => print())), body);
    const secs = [...r.sections];
    essay.append(h('h2', { id: 'sec-open' }, 'Still open'));
    secs.push({ id: 'sec-open', title: 'Still open' });
    essay.append(gaps.length ? h('div', {}, gaps.slice(0, 40).map(([n, s]) => {
      const nx = A.next.find((x) => x.child === s.child && x.role === s.role);
      return h('p', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); openSlot(n); } }, s.child === A.meta.root ? `${ROOTNAME}’s ${s.role}` : `${cap(s.role)} of ${who(s.child).name}`), nx ? `. Next: ${nx.record}` : '.');
    })) : h('p', {}, 'Every line has a candidate.'));
    if (r.foot) { essay.append(h('h2', { id: 'sec-notes' }, 'Notes'), h('div', { html: r.foot })); secs.push({ id: 'sec-notes', title: 'Notes' }); }
    essay.addEventListener('click', (e) => {
      const p = e.target.closest('[data-person]'), s = e.target.closest('[data-source]'), f = e.target.closest('[data-fn]');
      if (p || f) e.preventDefault();
      if (p) openPerson(p.dataset.person); else if (s) openSource(s.dataset.source); else if (f) $('#fn-' + f.dataset.fn)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
    });
    const links = secs.map((s) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); $('#' + s.id).scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); } }, s.title));
    root.append(h('div', { class: 'book' }, h('nav', { class: 'toc', 'aria-label': 'Sections' }, h('span', { class: 'sc' }, 'Contents'), links), essay, h('div')));
    const spy = () => { if (view !== 'summary') return root.removeEventListener('scroll', spy); let k = 0; secs.forEach((s, i) => { if ($('#' + s.id).getBoundingClientRect().top < 170) k = i; }); links.forEach((l, i) => l.classList.toggle('on', i === k)); };
    root.addEventListener('scroll', spy);
    spy();
  }

  /* ---------- Person sheet ---------- */
  let back = null;
  function sheet(color, title, sub, tabs, body) {
    const p = $('#panel');
    if (p.hidden) back = document.activeElement;
    const head = h('div', { class: 'pcap' }, h('div', { class: 'bar8', style: 'background:' + color }), btn('×', shut, { class: 'shut', 'aria-label': 'Close' }), title, sub);
    p.replaceChildren(head, ...(tabs ? [tabs] : []), h('div', { class: 'pbody' }, [body].flat(9).filter(Boolean)));
    p.hidden = false;
    p.scrollTop = 0;
    $('.shut', p).focus({ preventScroll: true });
    return head;
  }
  function shut() {
    if ($('#panel').hidden) return;
    $('#panel').hidden = true;
    document.querySelectorAll('.cell.sel').forEach((c) => c.classList.remove('sel'));
    selected = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }
  const leadNote = (l) => h('div', { class: 'note dash' }, h('b', { class: 'n' }, l.name + ' '), mark(l.grade),
    h('p', {}, h('b', {}, 'Claim. '), l.claim), l.caution && h('p', {}, h('b', {}, 'Caution. '), l.caution),
    l.settle && h('p', {}, h('b', {}, 'What would settle it. '), l.settle), l.sources.map(cite));
  const searchNote = (s) => h('div', { class: 'note' }, h('b', { class: 'n' }, s.collection), h('p', {}, `Years ${s.years}. Pages ${s.pages}. Checked ${K.fmtDate(s.date)}.`), h('p', {}, s.result));

  function openSlot(n) {
    const s = ix.slots.get(n), word = slotWord(n);
    if (!s) return sheet(tint('none'), h('h2', {}, `Unknown ${word}`), null, null, h('p', { class: 'prose' }, 'The generation before this one has to be found first.'));
    const kid = who(s.child), isRoot = s.child === A.meta.root;
    const leads = ix.leadsAt.get(s.child + '|' + s.role) || [], next = A.next.filter((x) => x.child === s.child && x.role === s.role), done = A.searches.filter((x) => x.person === s.child);
    sheet(tint(K.slotBranch(n)), h('h2', {}, isRoot ? `${ROOTNAME}’s ${s.role}` : `${cap(s.role)} of ${kid.name}`),
      h('div', { class: 'rel' }, leads.length ? 'Not proven. Candidates below.' : 'Not known yet.'), null, [
        next.length ? [h('h3', {}, 'Best next record'), next.map((x) => h('div', { class: 'note' }, h('b', { class: 'n' }, x.record), x.where && h('p', {}, x.where), x.note && h('p', {}, x.note)))] : null,
        leads.length ? [h('h3', {}, 'Leads'), leads.map(leadNote)] : null,
        done.length ? [h('h3', {}, 'Already searched'), done.map(searchNote)] : null,
      ]);
  }

  function openPerson(id, want = 'Story') {
    const p = who(id);
    if (!p) return;
    const r = rel(id), alive = K.isLiving(p), evs = ix.eventsOf.get(id) || [], par = ix.parents.get(id) || {};
    const n = ix.slotOf.get(id), slot = n && ix.slots.get(n), kids = ix.children.get(id) || [], mine = A.leads.filter((l) => l.child === id || l.person === id);
    const sib = new Set();
    Object.values(par).forEach((l) => (ix.children.get(l.parent) || []).forEach((c) => c.child !== id && sib.add(c.child)));
    const sids = new Set([...evs.flatMap((e) => e.sources), ...Object.values(par).flatMap((l) => l.sources), ...sources.filter((s) => (s.people || []).includes(id)).map((s) => s.id)]);
    const mySrc = sources.filter((s) => sids.has(s.id)), proofs = A.proofs.filter((x) => x.child === id || x.parent === id), done = A.searches.filter((s) => s.person === id);
    const asRole = (e) => { const x = e.people.find((q) => q.id === id)?.role; return x && x !== 'principal' ? ` (as ${x})` : ''; };
    const noteOf = (e) => e.people.find((q) => q.id === id)?.note;
    const may = (ix.mayHave.get(id) || []).filter((l) => !kids.some((k) => k.child === l.child));
    const TABS = {
      Story: () => alive ? [h('p', { class: 'prose' }, 'Living. Only the name is shown.')] : [
        p.story ? p.story.split(/\n\n/).map((t) => h('p', { class: 'prose' }, t)) : h('p', { class: 'prose soft' }, 'No story written yet.'),
        mySrc.some((s) => s.file) && h('div', { class: 'strip' }, mySrc.filter((s) => s.file).map((s) => h('img', { src: imgOf(s), alt: s.title, loading: 'lazy', onclick: () => openSource(s.id) }))),
        h('h3', {}, 'Life events'),
        evs.length ? evs.map((e) => h('div', { class: 'item' }, h('span', { class: 'soft', style: 'font-size:12.5px' }, [K.fmtDate(e.date), where(e)].filter(Boolean).join(' · ')), h('b', {}, e.title + asRole(e)), noteOf(e) && h('span', { class: 'soft', style: 'font-size:13px;display:block' }, 'Entered as: ' + noteOf(e)), e.people.length > 1 && e.type === 'census' && h('div', { class: 'tags' }, e.people.filter((x) => x.id !== id).slice(0, 14).map((x) => tag(x.id))), cites(e))) : h('p', { class: 'soft' }, 'None recorded.')],
      Family: () => [
        ['father', 'mother'].map((role) => {
          const l = par[role], cand = (ix.leadsAt.get(id + '|' + role) || []).filter((x) => x.grade !== 'Disproven');
          return [h('h3', {}, cap(role)), l ? h('div', { class: 'note' }, tag(l.parent), ' ', mark(l.grade), h('p', {}, l.why), l.sources.map(cite)) : cand.length ? cand.map(leadNote) : h('p', { class: 'soft' }, 'Unknown')];
        }),
        K.spouses(ix, id).length && [h('h3', {}, 'Married'), h('div', { class: 'tags' }, K.spouses(ix, id).map(tag))],
        kids.length && [h('h3', {}, 'Children'), kids.map((l) => h('div', { style: 'margin:6px 0' }, tag(l.child), ' ', mark(l.grade)))],
        may.length && [h('h3', {}, 'Possible children'), h('p', { class: 'soft', style: 'font-size:13px;margin:0 0 6px' }, 'Named in the family tree, not yet held up by a record.'), may.map((l) => h('div', { style: 'margin:6px 0' }, tag(l.child), ' ', mark(l.grade)))],
        sib.size && [h('h3', {}, 'Brothers and sisters'), h('div', { class: 'tags' }, [...sib].map(tag))]],
      Sources: () => [
        proofs.map((x) => h('div', { class: 'note' }, h('b', { class: 'n' }, x.title), h('p', {}, h('b', {}, 'Question. '), x.question), h('p', {}, h('b', {}, 'Evidence. '), x.evidence), h('p', {}, h('b', {}, 'Conflicts. '), x.conflicts), h('p', {}, h('b', {}, 'Conclusion. '), x.conclusion), x.sources.map(cite))),
        mySrc.length ? mySrc.map((s) => h('div', { class: 'item' }, btn(h('b', {}, s.title), () => openSource(s.id)), h('span', { class: 'soft', style: 'font-size:12.5px' }, K.cite({ ...s, title: '' })))) : h('p', { class: 'soft' }, alive ? 'Withheld: living person.' : 'No sources yet.')],
      Notes: () => [p.aka?.length && h('p', { class: 'soft' }, 'Also entered as ' + p.aka.join('; ') + '.'), p.notes && p.notes.split('\n\n').map((t) => h('p', { class: 'prose' }, t)), mine.length && [h('h3', {}, 'Leads'), mine.map(leadNote)], done.length && [h('h3', {}, 'Searches'), done.map(searchNote)],
        !p.notes && !mine.length && !done.length && h('p', { class: 'soft' }, 'No notes.')],
    };
    const bar = h('div', { class: 'tabs', role: 'tablist' }), body = h('div', { role: 'tabpanel' });
    const pick = (t) => {
      bar.replaceChildren(...Object.keys(TABS).map((k) => btn(k, () => pick(k), { role: 'tab', 'aria-selected': String(k === t) })));
      body.replaceChildren(...TABS[t]().flat(9).filter(Boolean));
    };
    pick(want);
    const head = sheet(tint(r.branch), h('h2', {}, p.name), h('div', { class: 'rel' }, [cap(r.text), K.life(ix, id)].filter(Boolean).join(' · ')), bar, body);
    head.append(h('div', { class: 'acts' },
      n && btn('Show in tree', () => { if (view !== 'tree') { history.replaceState(null, '', '#tree'); show('tree'); openPerson(id, want); } selected = n; document.querySelectorAll('.cell').forEach((c) => c.classList.toggle('sel', +c.dataset.n === n)); goTo?.(n); }),
      slot && n > 1 && mark(slot.own),
      slot && slot.grade !== slot.own && h('span', { class: 'soft', style: 'font-size:12.5px;align-self:center' }, `The line down to ${ROOTNAME} is only ${slot.grade}.`)));
  }

  /* ---------- Source viewer ---------- */
  let vBack = null, vKey = null;
  function openSource(id) {
    const i = sources.findIndex((s) => s.id === id), s = sources[i], v = $('#viewer');
    if (!s) return;
    if (v.hidden) vBack = document.activeElement;
    const uncertain = (t) => K.esc(t).replace(/\[\?(.+?)\?\]/g, '<mark title="Uncertain reading">$1?</mark>');
    const go = (d) => sources[i + d] && openSource(sources[i + d].id);
    let whole = false;
    const im = s.file && h('img', { src: imgOf(s), alt: s.title, draggable: 'false' });
    const frame = h('div', { class: 'frame' }, im || h('p', { class: 'soft', style: 'max-width:24em;text-align:center;font:17px var(--serif)' },
      s.read === 'index' ? 'Seen as a citation only. The original has not been opened.' : 'No image saved for this source.'));
    if (im) {
      const z = d3.zoom().scaleExtent([1, 14]).on('zoom', (e) => { im.style.transform = `translate(${e.transform.x + im.offsetLeft * (e.transform.k - 1)}px,${e.transform.y + im.offsetTop * (e.transform.k - 1)}px) scale(${e.transform.k})`; });
      d3.select(frame).call(z);
    }
    frame.append(h('div', { class: 'vtools' },
      s.page && im && btn('Whole page', (e) => { whole = !whole; im.src = whole ? pageOf(s) : imgOf(s); e.target.textContent = whole ? 'Entry only' : 'Whole page'; }, { class: 'ic', style: 'width:auto;padding:0 11px;font-size:12px' }),
      btn('‹', () => go(-1), { class: 'ic', 'aria-label': 'Previous', ...(i === 0 && { disabled: true }) }),
      btn('›', () => go(1), { class: 'ic', 'aria-label': 'Next', ...(i === sources.length - 1 && { disabled: true }) }),
      btn('×', closeSource, { class: 'ic x', 'aria-label': 'Close' })));
    const evs = events.filter((e) => e.sources.includes(id));
    const names = new Set([...(s.people || []), ...evs.flatMap((e) => e.people.map((p) => p.id))]);
    v.replaceChildren(
      h('div', { class: 'info' },
        h('div', { class: 'count', style: 'color:#a89b86' }, `${i + 1} / ${sources.length}`),
        h('h2', { style: 'margin-top:8px' }, s.title),
        h('div', { class: 'ref' }, [s.date && K.fmtDate(s.date), s.archive, s.reference, s.imageNo && 'image ' + s.imageNo].filter(Boolean).join(' · ')),
        s.summary && [h('h3', {}, 'In plain English'), h('p', {}, s.summary)],
        s.facts?.length > 0 && [h('h3', {}, 'Key facts'), h('ul', {}, s.facts.map((f) => h('li', {}, f)))],
        s.transcription && [h('h3', {}, 'Transcription'), h('p', { class: 'tx', html: uncertain(s.transcription) })],
        s.translation && [h('h3', {}, 'Translation'), h('p', { class: 'tx', html: uncertain(s.translation) })],
        names.size && [h('h3', {}, 'People'), h('div', { class: 'tags' }, [...names].filter(who).map((x) => btn(who(x).name, () => { closeSource(); openPerson(x); }, { class: 'tag' })))],
        s.related?.length > 0 && [h('h3', {}, 'Related documents'), s.related.map(cite)],
        h('h3', {}, 'Citation'), h('p', {}, K.cite(s)),
        h('p', { class: 'soft', style: 'font-size:13px' }, { image: 'Read from the original image.', transcript: 'Read from a transcript.', index: 'Citation only; the original has not been read.', testimony: 'Family testimony, not a record.' }[s.read]),
        s.url && h('a', { class: 'cite', href: s.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open at the archive')),
      frame,
      h('div', { class: 'filmstrip' }, sources.slice(Math.max(0, i - 25), i + 26).map((q) => [q, sources.indexOf(q)]).map(([q, j]) => (q.file
        ? h('img', { src: imgOf(q), alt: q.title, class: j === i ? 'cur' : '', loading: 'lazy', onclick: () => openSource(q.id), title: q.title })
        : h('span', { class: j === i ? 'cur' : '', role: 'button', tabindex: 0, title: q.title, onclick: () => openSource(q.id), onkeydown: (e) => e.key === 'Enter' && openSource(q.id) })))));
    v.hidden = false;
    $('.x', v).focus();
    $('.filmstrip .cur', v)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    vKey = (e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); };
  }
  function closeSource() { $('#viewer').hidden = true; if (vBack?.isConnected) vBack.focus({ preventScroll: true }); }

  /* ---------- Search ---------- */
  const items = [
    ...A.people.map((p) => ({ t: p.name, k: [cap(rel(p.id).text), K.life(ix, p.id)].filter(Boolean).join(' · '), x: (p.aka || []).join(' '), go: () => openPerson(p.id) })),
    ...A.leads.filter((l) => !l.person).map((l) => ({ t: l.name, k: 'Lead', go: () => { const e = [...ix.slots].find(([, s]) => s.child === l.child && s.role === l.role); e ? openSlot(e[0]) : openPerson(l.child, 'Notes'); } })),
    ...A.places.map((p) => ({ t: p.name, k: 'Place', x: placeName(p.id), go: () => openPlace([p.id], () => true) })),
    ...sources.map((s) => ({ t: s.title, k: 'Record', x: [s.archive, s.reference, s.transcription].join(' '), go: () => openSource(s.id) })),
    ...events.map((e) => ({ t: e.title, k: 'Event · ' + K.fmtDate(e.date), x: where(e), go: () => openPerson(K.principals(e)[0]) })),
  ].map((i) => ({ ...i, f: fold(`${i.t} ${i.k} ${i.x || ''}`), n: fold(i.t) }));
  let sBack = null;
  function openSearch() {
    if (!$('#palette').hidden) return;
    sBack = document.activeElement;
    let hits = [], cur = 0;
    const ul = h('ul', { id: 'hits', role: 'listbox' }), none = h('p', { role: 'status' });
    const run = (j) => { closeSearch(); hits[j]?.go(); };
    const paint = () => { ul.replaceChildren(...hits.map((x, j) => h('li', {}, btn([h('b', {}, x.t), h('small', {}, x.k)], () => run(j), { role: 'option', 'aria-selected': String(j === cur) })))); $('[aria-selected=true]', ul)?.scrollIntoView({ block: 'nearest' }); };
    const seek = (q) => { const w = fold(q).split(/\s+/).filter(Boolean); hits = items.filter((i) => w.every((x) => i.f.includes(x))).slice(0, 40); cur = 0; none.textContent = hits.length ? '' : 'Nothing in the archive matches that.'; none.hidden = !!hits.length; paint(); };
    const input = h('input', { placeholder: 'People, places, records', 'aria-label': 'Search the archive', 'aria-controls': 'hits', autocomplete: 'off', spellcheck: 'false',
      oninput: (e) => seek(e.target.value),
      onkeydown: (e) => { if (e.key === 'ArrowDown') cur = Math.min(cur + 1, hits.length - 1); else if (e.key === 'ArrowUp') cur = Math.max(cur - 1, 0); else if (e.key === 'Enter') return e.preventDefault(), run(cur); else return; e.preventDefault(); paint(); } });
    $('#palette').replaceChildren(h('div', {}, input, ul, none));
    $('#palette').hidden = false;
    seek('');
    input.focus();
  }
  function closeSearch() { $('#palette').hidden = true; sBack?.focus?.({ preventScroll: true }); }
  $('#find').addEventListener('click', openSearch);
  $('#palette').addEventListener('click', (e) => e.target.id === 'palette' && closeSearch());

  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
    if (e.key === 'Escape') { if (!$('#palette').hidden) closeSearch(); else if (!$('#viewer').hidden) closeSource(); else shut(); return; }
    if (!$('#viewer').hidden && $('#palette').hidden) vKey?.(e);
    const modal = !$('#palette').hidden ? $('#palette') : !$('#viewer').hidden ? $('#viewer') : null;
    if (modal && e.key === 'Tab') {
      const f = [...modal.querySelectorAll('button:not(:disabled),a[href],input,[tabindex="0"]')], a = document.activeElement;
      if (e.shiftKey && a === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  });

  show(location.hash.slice(1) || 'tree');
})();
