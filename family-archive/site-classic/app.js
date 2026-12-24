(() => {
  const K = Kin, A = window.ARCHIVE, ix = K.index(A);
  const $ = (s, r = document) => r.querySelector(s);
  const VIEWS = ['tree', 'artifacts', 'timeline', 'places', 'summary'];
  const cap = (s) => s && s[0].toUpperCase() + s.slice(1);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = (n) => (still ? 0 : n);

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
  const color = (b) => `var(--b-${b ?? 'none'})`;
  const person = (id) => ix.people.get(id);
  const rel = (id) => K.relationship(ix, id);
  const img = (s) => s.file && 'images/' + s.file.split('/').map(encodeURIComponent).join('/');
  const page = (s) => (s.page ? 'images/' + s.page.split('/').map(encodeURIComponent).join('/') : img(s));
  const placeName = (id) => { const p = ix.places.get(id); return p ? [p.name, p.region, p.country].filter(Boolean).join(', ') : ''; };
  const badge = (g) => h('span', { class: 'grade g-' + g }, g);
  const chip = (id) => person(id) && btn([h('i', { class: 'dot', style: 'background:' + color(rel(id).branch) }), person(id).name], () => openPerson(id), { class: 'chip' });
  const srcLink = (id) => { const s = ix.sources.get(id); return s && btn([s.title, s.reference && ', ' + s.reference], () => openSource(id), { class: 'src' }); };
  const thumb = (s, open = true) => (s?.file ? h('img', { class: 'thumb', src: img(s), alt: s.title, loading: 'lazy', ...(open && { tabindex: 0, role: 'button', onclick: () => openSource(s.id), onkeydown: (e) => e.key === 'Enter' && openSource(s.id) }) }) : null);
  const sources = [...A.sources].sort((a, b) => K.sortKey(a.date).localeCompare(K.sortKey(b.date)));
  const events = [...A.events].sort((a, b) => K.sortKey(a.date).localeCompare(K.sortKey(b.date)));

  document.title = A.meta.title;
  $('#title').append(h('h1', {}, A.meta.title), h('p', {}, A.meta.subtitle || 'Private archive'));
  if (A.meta.banner) { document.body.classList.add('bannered'); document.body.append(h('p', { id: 'banner' }, A.meta.banner)); }

  /* Shell */
  let view, zoomApi = null, selected = null;
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem('fa:' + k) : localStorage.setItem('fa:' + k, v); } catch { return null; } };
  VIEWS.forEach((v) => $('#switch').append(btn(cap(v), () => (location.hash = v), { 'data-v': v })));
  const icon = (d) => h('span', { html: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`, style: 'display:grid' });
  const zbtn = [
    btn(icon('M5 10h10'), () => zoomApi?.by(1 / 1.7), { 'aria-label': 'Zoom out', title: 'Zoom out' }),
    btn(icon('M5 10h10M10 5v10'), () => zoomApi?.by(1.7), { 'aria-label': 'Zoom in', title: 'Zoom in' }),
    btn(icon('M10 3v3M10 14v3M3 10h3M14 10h3M10 9v2M9 10h2'), () => zoomApi?.fit(), { 'aria-label': 'Fit to screen', title: 'Fit to screen' }),
  ];
  $('#zoom').append(...zbtn);
  if (document.fullscreenEnabled) $('#zoom').append(btn(icon('M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4'), () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), { 'aria-label': 'Full screen', title: 'Full screen' }));

  function show(v) {
    if (!VIEWS.includes(v)) v = 'tree';
    if (v === view) return;
    view = v;
    zoomApi = null;
    closePanel();
    const root = $('#view');
    root.replaceChildren();
    root.scrollTop = 0;
    document.querySelectorAll('#switch button').forEach((b) => (b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    ({ tree, artifacts, timeline, places, summary })[v](root);
    zbtn.forEach((b) => (b.hidden = !zoomApi));
    document.body.dataset.view = v;
    $('#title').classList.remove('gone');
    $('#zoom').hidden = !zoomApi && !document.fullscreenEnabled;
  }
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  $('#view').addEventListener('scroll', (e) => $('#title').classList.toggle('gone', e.target.scrollTop > 24));
  let rs;
  addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => zoomApi?.fit(), 150); });

  function zoomable(svg, layer, extent, fit, onzoom) {
    const z = d3.zoom().scaleExtent(extent).on('zoom', (e) => { layer.attr('transform', e.transform); onzoom?.(e.transform); });
    svg.call(z).on('dblclick.zoom', null);
    return {
      by: (k) => svg.transition().duration(dur(280)).call(z.scaleBy, k),
      to: (t, ms = 650) => svg.transition().duration(dur(ms)).call(z.transform, t),
      set: (t) => svg.call(z.transform, t),
      fit: () => svg.transition().duration(dur(400)).call(z.transform, fit()),
    };
  }

  /* 1. Tree */
  const deepest = Math.max(0, ...[...ix.slots].filter(([, s]) => !s.empty).map(([n]) => K.gen(n)));
  const MAXGEN = Math.min(20, Math.max(6, deepest + 1));
  let gens = Math.min(Math.max(4, deepest + 1), 9), leadsOn = store('leads') !== 'off', goTo = null;
  const R0 = 74;
  const radius = (g) => (g <= 4 ? R0 + (g - 1) * 92 : R0 + 3 * 92 + (g - 4) * 150); // inner edge of ring g
  const outer = (g) => (g === 0 ? R0 : radius(g + 1));
  const angles = (n) => { const g = K.gen(n), w = Math.PI / 2 ** g, i = n - 2 ** g; return [i * w - Math.PI / 2, (i + 1) * w - Math.PI / 2]; };
  const parentOf = (s) => (s.child === A.meta.root ? 'Your ' + s.role : `${cap(s.role)} of ${person(s.child).name}`);
  const slotName = (n) => { const g = K.gen(n), p = n % 2 ? 'mother' : 'father'; return g === 1 ? p : g === 2 ? 'grand' + p : (g === 3 ? '' : `${g - 2}× `) + 'great-grand' + p; };

  function tree(root) {
    const svg = d3.select(root).append('svg').attr('class', 'stage').attr('role', 'group').attr('aria-label', 'Fan chart of ancestors');
    const defs = svg.append('defs');
    ['me', 'f', 'm', '0', '1', '2', '3'].forEach((b) => {
      const p = defs.append('pattern').attr('id', 'hatch-' + b).attr('width', 6).attr('height', 6).attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
      p.append('rect').attr('width', 6).attr('height', 6).attr('fill', '#f9f5ec');
      p.append('rect').attr('width', 2).attr('height', 6).style('fill', color(b));
    });
    const layer = svg.append('g'), arc = d3.arc();
    let cells = [];

    const fit = () => {
      const { width: W, height: H } = svg.node().getBoundingClientRect(), R = outer(gens), narrow = W < 760;
      const padX = narrow ? 14 : 50, top = narrow ? 116 : 60, bot = narrow ? 200 : 168;
      const k = Math.min((W - 2 * padX) / (2 * R), (H - top - bot) / (R + 14));
      return d3.zoomIdentity.translate(W / 2, top + (H - top - bot + (R - 14) * k) / 2).scale(k);
    };
    const lod = (t) => { $('#title').classList.toggle('gone', t.k > fit().k * 1.25); cells.forEach((c) => { const on = c.font * t.k >= 4.6; if (on !== c.on) { c.on = on; c.text.style.display = on ? '' : 'none'; } }); };
    const api = zoomable(svg, layer, [0.05, 60], fit, lod);
    zoomApi = api;

    function focus(n) {
      const { width: W, height: H } = svg.node().getBoundingClientRect(), g = K.gen(n), r = g ? (radius(g) + outer(g)) / 2 : 0, [a, b] = angles(n), t = (a + b) / 2;
      const fs = fontFor(g), k = Math.max(fit().k, Math.min(40, 15 / fs)), side = W > 900 && !$('#panel').hidden ? 220 : 0;
      api.to(d3.zoomIdentity.translate(W / 2 - side, H * (W > 900 ? 0.5 : 0.25)).scale(k).translate(-r * Math.sin(t), r * Math.cos(t)));
    }
    goTo = (n) => { if (K.gen(n) > gens) { gens = K.gen(n); tools(); } if (ix.slots.get(n)?.lead) leadsOn = true; draw(); focus(n); };

    function fontFor(g) { return g === 0 ? 17 : g <= 3 ? 16 - g : Math.min(12, (Math.PI * radius(g)) / 2 ** g * 0.36); }

    function draw() {
      layer.selectAll('*').remove();
      cells = [];
      for (let g = 0; g <= gens; g++) for (let n = 2 ** g; n < 2 ** (g + 1); n++) {
        const s0 = ix.slots.get(n);
        const hide = s0?.lead && !leadsOn;
        const s = hide ? { empty: true, child: s0.child, role: s0.role, hidden: true } : s0;
        if (!s && g > 6) continue; // deep blanks: only those next to someone known
        const known = s && !s.empty, b = K.slotBranch(n), [a0, a1] = angles(n);
        const p = known && s.id && person(s.id), name = known ? p?.name || s.name : cap(slotName(n));
        const rl = known ? (p ? rel(s.id).text : 'possible ' + slotName(n)) : slotName(n);
        const years = p ? K.life(ix, p.id) : (known && ix.leads.get(s.leadId)?.dates) || '';
        const cls = known ? (s.lead ? 'lead' : s.own === 'Probable' ? 'probable' : 'known') : 'empty';
        const open = () => { selected = n; mark(); known && s.id ? openPerson(s.id) : openSlot(n); };
        const cell = layer.append('g').attr('class', 'slot ' + cls).attr('tabindex', known || (s && s.child) ? 0 : null).attr('role', 'button')
          .attr('aria-label', known ? `${name}, ${rl}${years ? ', ' + years : ''}. ${s.lead ? 'Lead, unproven' : g ? s.own : ''}` : `Unknown ${rl}`)
          .on('click', open).on('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open()));
        cell.datum(n);
        cell.append('title').text(known ? `${name}\n${rl}${years ? '\n' + years : ''}` : `Unknown ${rl}`);
        const d = g ? arc({ innerRadius: radius(g), outerRadius: outer(g), startAngle: a0, endAngle: a1 }) : arc({ innerRadius: 0, outerRadius: R0 - 3, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 });
        cell.append('path').attr('class', 'b').attr('d', d).style('fill', !known ? null : s.lead ? `url(#hatch-${b})` : color(b));

        const mid = (a0 + a1) / 2, r = (radius(g || 1) + outer(g || 1)) / 2, radial = g > 4;
        const width = g === 0 ? 118 : radial ? outer(g) - radius(g) - 14 : Math.min(r * (a1 - a0) * 0.94, 2 * r * Math.sin(Math.min(a1 - a0, Math.PI) / 2)) - 8;
        const base = fontFor(g), lines = g > 0 && g <= 4 && name.length * base * 0.45 > width ? wrap(name) : [name];
        const font = Math.min(base, width / (Math.max(...lines.map((l) => l.length)) * 0.47));
        const deg = (mid * 180) / Math.PI, turn = !radial ? deg : mid < 0 ? deg + 90 : deg - 90;
        const x = g ? r * Math.sin(mid) : 0, y = g ? -r * Math.cos(mid) : -R0 / 2.6;
        const text = cell.append('text').attr('transform', `translate(${x},${y}) rotate(${g ? turn : 0})`).attr('font-size', font);
        const rows = [...lines.map((l) => [l]), ...(years ? [[years, 'd']] : [])], oneLine = radial && base < 8;
        if (oneLine) text.append('tspan').attr('dy', '.32em').text(name + (years ? '  ' + years : '')).attr('font-size', Math.min(base * 1.5, width / ((name.length + years.length + 2) * 0.47)));
        else rows.forEach(([l, c], i) => text.append('tspan').attr('x', 0).attr('dy', i ? '1.12em' : `${0.32 - (rows.length - 1) * 0.56}em`).attr('class', c).attr('font-size', c ? font * 0.8 : null).text(l));
        if (s && known === true && s.lead && g) text.attr('paint-order', 'stroke').attr('stroke', '#f9f5ec').attr('stroke-width', font * 0.28);
        cells.push({ text: text.node(), font, on: true });
      }
      mark();
      lod(d3.zoomTransform(svg.node()));
    }
    const wrap = (s) => { const w = s.split(' '); if (w.length < 2) return [s]; let i = Math.ceil(w.length / 2); return [w.slice(0, i).join(' '), w.slice(i).join(' ')]; };
    const mark = () => layer.selectAll('.slot').classed('sel', (n) => n === selected);
    svg.node().unmark = () => { selected = null; mark(); };

    const box = h('div', { id: 'treetools' });
    root.append(box);
    function tools() {
      const opts = d3.range(2, MAXGEN + 1);
      const hasLeads = [...ix.slots.values()].some((s) => s.lead && !s.empty);
      box.replaceChildren(
        h('div', { class: 'key' }, h('span', {}, h('i'), 'Proven'), h('span', {}, h('i', { class: 'kp' }), 'Probable'), h('span', {}, h('i', { class: 'kl' }), 'Lead, unproven'), h('span', {}, h('i', { class: 'ke' }), 'Unknown')),
        h('div', { class: 'row' }, h('label', { class: 'pill toggle' }, h('input', { type: 'checkbox', role: 'switch', ...(leadsOn && { checked: true }), onchange: (e) => { leadsOn = e.target.checked; store('leads', leadsOn ? 'on' : 'off'); draw(); } }), hasLeads ? 'Show leads' : 'Show leads (none yet)'),
        h('div', { class: 'pill gens', role: 'group', 'aria-label': 'Generations' }, 'Generations', opts.map((g) => btn(String(g), () => { gens = g; tools(); draw(); api.fit(); }, { 'aria-pressed': String(g === gens) })))),
      );
    }
    tools();
    api.set(fit());
    draw();
  }

  /* 2. Artifacts */
  function artifacts(root) {
    let mode = store('artmode') || 'gallery';
    const body = h('div');
    const seg = h('div', { class: 'pill seg', role: 'group', 'aria-label': 'Layout' });
    const draw = () => {
      seg.replaceChildren(...['gallery', 'index'].map((m) => btn(cap(m), () => { mode = m; store('artmode', m); draw(); }, { 'aria-pressed': String(m === mode) })));
      if (!sources.length) return body.replaceChildren(h('div', { class: 'void' }, h('p', {}, 'No records yet.'), h('p', {}, 'Every source lands here as it is found: register pages, census sheets, gravestones, letters. Family papers you already have can go in first.')));
      body.replaceChildren(mode === 'gallery'
        ? h('div', { class: 'gallery' }, sources.map((s) => btn([thumb(s, false) || h('span', { class: 'thumb noimg' }, s.read === 'index' ? 'Index only, image not seen' : 'No image saved'), h('b', {}, s.title), h('small', {}, [s.date && K.fmtDate(s.date), s.archive].filter(Boolean).join(' · '))], () => openSource(s.id), { class: 'art' })))
        : h('div', { class: 'scrollx' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Date', 'Record', 'Archive and reference', 'Read from'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, sources.map((s) => h('tr', {}, h('td', {}, s.date ? K.fmtDate(s.date) : 'undated'), h('td', {}, btn(s.title, () => openSource(s.id))), h('td', {}, h('small', {}, [s.archive, s.reference, s.imageNo && 'image ' + s.imageNo].filter(Boolean).join(', '))), h('td', {}, h('small', {}, s.read))))))));
    };
    draw();
    root.append(h('div', { class: 'page' }, h('div', { class: 'pagehead' }, h('h2', {}, 'Artifacts'), seg), body));
  }

  /* 3. Timeline */
  const isLeadEvent = (e) => K.principals(e).some((p) => rel(p).lead);
  function timeline(root) {
    let mode = store('tlmode') || 'stories';
    const body = h('div'), seg = h('div', { class: 'pill seg', role: 'group', 'aria-label': 'Detail' });
    const draw = () => {
      seg.replaceChildren(...[['stories', 'Stories'], ['all', 'All events']].map(([m, t]) => btn(t, () => { mode = m; store('tlmode', m); draw(); }, { 'aria-pressed': String(m === mode) })));
      const list = events.filter((e) => mode === 'all' || e.story);
      if (!list.length) return body.replaceChildren(h('div', { class: 'void' }, h('p', {}, events.length ? 'No stories written yet.' : 'No dated events yet.'), h('p', {}, events.length ? 'Switch to all events to see what is recorded.' : 'The timeline begins with the first sourced birth, marriage or death. Events of living people are never shown.')));
      body.replaceChildren(...d3.groups(list, (e) => K.year(e.date) ?? 'Undated').map(([y, evs]) => h('section', { class: 'yr' }, h('h3', {}, String(y)), h('div', {}, evs.map((e) => (mode === 'all'
        ? h('div', { class: 'line' }, h('span', {}, K.fmtDate(e.date)), h('div', {}, h('span', { class: 'serif', style: 'font-size:18px' }, e.title + ' '), isLeadEvent(e) && h('span', { class: 'grade g-Possible' }, 'Lead'), h('div', { class: 'soft', style: 'font-size:13.5px' }, placeName(e.place)), e.sources.map(srcLink)))
        : h('article', { class: 'story' }, h('div', {}, h('h4', {}, e.title), h('div', { class: 'soft' }, [K.fmtDate(e.date), placeName(e.place)].filter(Boolean).join(' · '), isLeadEvent(e) && [' ', h('span', { class: 'grade g-Possible' }, 'Lead')]), h('p', {}, e.story), h('div', { class: 'chips' }, e.people.map((p) => chip(p.id)))), h('div', {}, thumb(ix.sources.get(e.sources.find((s) => ix.sources.get(s)?.file)))))))))));
    };
    draw();
    root.append(h('div', { class: 'page' }, h('div', { class: 'pagehead' }, h('h2', {}, 'Timeline'), seg), body));
  }

  /* 4. Places */
  function places(root) {
    const svg = d3.select(root).append('svg').attr('class', 'stage map').attr('role', 'group').attr('aria-label', 'Map of family places');
    const proj = d3.geoMercator().scale(200).translate([0, 0]), path = d3.geoPath(proj);
    const layer = svg.append('g'), marks = svg.append('g');
    const world = topojson.feature(BASEMAP.world, BASEMAP.world.objects.countries);
    world.features = world.features.filter((f) => f.properties.name !== 'Antarctica');
    layer.append('path').attr('class', 'land').attr('d', path(world));
    layer.append('path').attr('class', 'states').attr('d', path(topojson.mesh(BASEMAP.states, BASEMAP.states.objects.states, (a, b) => a !== b)));

    const years = events.filter((e) => e.place).map((e) => K.year(e.date)).filter(Boolean);
    let lo = d3.min(years), hi = d3.max(years);
    const min = lo, max = hi, pts = A.places.map((p) => ({ p, xy: proj([p.lon, p.lat]) }));
    const inRange = (e) => { const y = K.year(e.date); return (lo === min && hi === max) || (y && y >= lo && y <= hi); };
    const at = (id) => events.filter((e) => e.place === id && inRange(e));
    const boundsFit = (ps, cap = 260, fill = 0.7) => {
      const { width: W, height: H } = svg.node().getBoundingClientRect();
      if (!ps.length) { const k = Math.min(W / 1180, H / 700) * 0.95; return d3.zoomIdentity.translate(W / 2, H * 0.57).scale(k); }
      const [x0, x1] = d3.extent(ps, (q) => q.xy[0]), [y0, y1] = d3.extent(ps, (q) => q.xy[1]);
      const k = Math.min(cap, (W * fill) / Math.max(x1 - x0, 1e-6), (H * fill * 0.8) / Math.max(y1 - y0, 1e-6));
      return d3.zoomIdentity.translate(W / 2, H / 2 - 20).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    };
    let raf = 0, t = d3.zoomIdentity;
    const api = zoomable(svg, layer, [0.2, 6000], () => boundsFit(pts.filter((q) => at(q.p.id).length)), (z) => { t = z; if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); });
    zoomApi = api;

    function draw() {
      const cl = [];
      for (const q of pts) {
        const n = at(q.p.id).length;
        if (!n) continue;
        const [x, y] = t.apply(q.xy), c = cl.find((c) => Math.hypot(c.x - x, c.y - y) < 46);
        if (c) { const s = c.n + n; c.x = (c.x * c.n + x * n) / s; c.y = (c.y * c.n + y * n) / s; c.n = s; c.q.push(q); } else cl.push({ x, y, n, q: [q] });
      }
      const go = (c) => (c.q.length === 1 ? openPlace(c.q[0].p.id, inRange, lo, hi) : t.k >= 5999 ? openPlace(c.q.map((q) => q.p.id), inRange, lo, hi) : api.to(boundsFit(c.q, Math.max(6000, t.k), 0.28)));
      marks.selectAll('g').data(cl, (c) => c.q.map((q) => q.p.id).join()).join((en) => {
        const g = en.append('g').attr('class', 'mk').attr('tabindex', 0).attr('role', 'button');
        g.append('circle'); g.append('text'); g.append('text').attr('class', 'lab');
        return g;
      }).attr('transform', (c) => `translate(${c.x},${c.y})`).attr('aria-label', (c) => `${c.q.map((q) => q.p.name).join(', ')}: ${c.n} events`)
        .on('click', (_, c) => go(c)).on('keydown', (e, c) => e.key === 'Enter' && go(c))
        .each(function (c) {
          const r = 13 + Math.min(12, Math.sqrt(c.n) * 1.6), g = d3.select(this);
          g.select('circle').attr('r', r); g.select('text').text(c.n); g.select('.lab').attr('y', r + 13).text(c.q.length === 1 ? c.q[0].p.name : `${c.q.length} places`);
        });
    }
    api.set(boundsFit(pts.filter((q) => at(q.p.id).length)));
    draw();
    if (!years.length) return root.append(h('div', { class: 'mapnote' }, 'No places yet. Towns appear here once a sourced event names them.'));
    const lab = h('div', {});
    const upd = () => { lab.textContent = lo === hi ? String(lo) : `${lo} to ${hi}`; draw(); };
    const range = (which) => h('input', { type: 'range', min, max, value: which ? hi : lo, 'aria-label': which ? 'Latest year' : 'Earliest year', oninput: (e) => { const v = +e.target.value; if (which) hi = Math.max(v, lo); else lo = Math.min(v, hi); e.target.value = which ? hi : lo; upd(); } });
    root.append(h('div', { id: 'years', class: 'pill' }, lab, h('div', { class: 'dual' }, range(0), range(1))));
    upd();
  }
  function openPlace(id, inRange, lo, hi) {
    const ids = [id].flat(), evs = events.filter((e) => ids.includes(e.place) && inRange(e)), who = new Map();
    const verb = { birth: 'born', baptism: 'baptised', marriage: 'married', death: 'died', burial: 'buried' };
    for (const e of evs) for (const p of K.principals(e)) { if (!who.has(p)) who.set(p, new Set()); who.get(p).add(`${verb[e.type] || e.type} ${K.year(e.date) ?? ''}`.trim()); }
    const imgs = new Set([...evs.flatMap((e) => e.sources), ...sources.filter((s) => ids.includes(s.place)).map((s) => s.id)].filter((s) => ix.sources.get(s)?.file));
    const ys = evs.map((e) => K.year(e.date)).filter(Boolean), list = h('div'), p = ix.places.get(ids[0]);
    const draw = (q) => {
      const hit = [...who].filter(([w, v]) => (person(w).name + ' ' + [...v].join(' ')).toLowerCase().includes(q.toLowerCase()));
      list.replaceChildren(...(hit.length ? hit.map(([w, v]) => h('div', { class: 'ev' }, chip(w), h('div', { class: 'soft', style: 'font-size:13.5px;margin-top:4px' }, cap([...v].join(', '))))) : [h('p', { class: 'soft' }, 'No one here matches that.')]));
    };
    draw('');
    panel(h('h2', { style: 'font-size:29px;padding-right:34px' }, ids.map((i) => ix.places.get(i).name).join(' and ')), h('div', { class: 'soft' }, [p.region, p.country].filter(Boolean).join(', ')), p.historic && h('p', { class: 'prose', style: 'margin-top:10px' }, p.historic),
      h('div', { class: 'soft', style: 'margin-top:10px' }, ys.length ? `${d3.min(ys)} to ${d3.max(ys)}` : 'undated'),
      h('div', { class: 'stats' }, [[who.size, 'people'], [evs.length, 'events'], [imgs.size, 'images']].map(([n, t]) => h('div', {}, h('b', {}, String(n)), t))),
      h('input', { class: 'field', type: 'search', placeholder: 'Born, married or died here', 'aria-label': 'Search people here', oninput: (e) => draw(e.target.value) }), list);
  }

  /* 5. Summary */
  function openSlots() { return [...ix.slots].filter(([, s]) => s.empty && !s.lead).sort((a, b) => a[0] - b[0]); }
  function summary(root) {
    const r = K.renderSummary(ix, A.summary, img), open = openSlots();
    const essay = h('article', { class: 'essay' }, h('h1', {}, A.meta.title),
      h('div', { class: 'acts' }, h('a', { class: 'pill btn', href: 'family-summary.html', download: 'family-summary.html', style: 'text-decoration:none;font:14px var(--sans)' }, 'Download'), btn('Print or save as PDF', () => print(), { class: 'pill btn', style: 'font:14px var(--sans)' })));
    const main = h('div', { html: r.html || '<p>This narrative is written from proven records only. It begins when the first one is found.</p>' });
    const openH = h('h2', { id: 'sec-open' }, 'Still open');
    essay.append(main, openH, open.length ? h('div', {}, open.map(([n, s]) => {
      const nx = A.next.find((x) => x.child === s.child && x.role === s.role);
      return h('p', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); openSlot(n); } }, parentOf(s)), nx ? `. Best next record: ${nx.record}` : '.');
    })) : h('p', {}, 'Every line has a candidate.'));
    if (r.foot) essay.append(h('h2', { id: 'sec-notes' }, 'Notes'), h('div', { html: r.foot }));
    essay.addEventListener('click', (e) => {
      const p = e.target.closest('[data-person]'), s = e.target.closest('[data-source]'), f = e.target.closest('[data-fn]');
      if (p || f) e.preventDefault();
      if (p) openPerson(p.dataset.person); else if (s) openSource(s.dataset.source); else if (f) $('#fn-' + f.dataset.fn).scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
    });
    const secs = [...r.sections, { id: 'sec-open', title: 'Still open' }, ...(r.foot ? [{ id: 'sec-notes', title: 'Notes' }] : [])];
    const links = secs.map((s) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); $('#' + s.id).scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); } }, s.title));
    root.append(h('div', { class: 'page book' }, h('nav', { class: 'rail', 'aria-label': 'Sections' }, links), essay));
    const spy = () => { if (view !== 'summary') return root.removeEventListener('scroll', spy); let k = 0; secs.forEach((s, i) => { if ($('#' + s.id).getBoundingClientRect().top < 160) k = i; }); links.forEach((l, i) => l.classList.toggle('on', i === k)); };
    root.addEventListener('scroll', spy);
    spy();
  }

  /* Panels */
  let back = null;
  function panel(...kids) {
    const p = $('#panel');
    if (p.hidden) back = document.activeElement;
    p.replaceChildren(btn('×', closePanel, { class: 'close', 'aria-label': 'Close' }), ...kids.flat(9).filter(Boolean));
    p.hidden = false;
    p.scrollTop = 0;
    $('#topright').hidden = true;
    $('.close', p).focus({ preventScroll: true });
  }
  function closePanel() { if ($('#panel').hidden) return; $('#panel').hidden = true; $('#topright').hidden = false; $('svg.stage')?.unmark?.(); if (back?.isConnected) back.focus({ preventScroll: true }); }

  const leadBox = (l) => h('div', { class: 'box leadbox' }, h('b', { class: 'n' }, l.name + ' '), badge(l.grade), h('p', {}, h('b', {}, 'Claim. '), l.claim), l.caution && h('p', {}, h('b', {}, 'Caution. '), l.caution), l.settle && h('p', {}, h('b', {}, 'What would settle it. '), l.settle), l.sources.map(srcLink));
  const searchBox = (s) => h('div', { class: 'box' }, h('b', { class: 'n' }, s.collection), h('p', {}, `Years ${s.years}. Pages ${s.pages}. Checked ${K.fmtDate(s.date)}.`), h('p', {}, s.result));

  function openSlot(n) {
    const s = ix.slots.get(n), nm = slotName(n);
    if (!s) return panel(h('h2', { style: 'font-size:29px;padding-right:34px' }, `Unknown ${nm}`), h('p', { class: 'prose' }, 'The generation before this one has to be found first.'));
    const leads = ix.leadsAt.get(s.child + '|' + s.role) || [], nx = A.next.filter((x) => x.child === s.child && x.role === s.role), done = A.searches.filter((x) => x.person === s.child);
    panel(h('h2', { style: 'font-size:29px;padding-right:34px' }, parentOf(s)), h('p', { class: 'soft' }, leads.length ? 'Not proven. Candidates below.' : 'Not known yet.'),
      nx.length ? [h('h3', {}, 'Best next record'), nx.map((x) => h('div', { class: 'box' }, h('b', { class: 'n' }, x.record), x.where && h('p', {}, x.where), x.note && h('p', {}, x.note)))] : null,
      leads.length ? [h('h3', {}, 'Leads'), leads.map(leadBox)] : null,
      done.length ? [h('h3', {}, 'Already searched'), done.map(searchBox)] : null);
  }

  function openPerson(id, tab = 'Story') {
    const p = person(id);
    if (!p) return;
    const r = rel(id), living = K.isLiving(p), evs = ix.eventsOf.get(id) || [], par = ix.parents.get(id) || {}, n = ix.slotOf.get(id);
    const slot = n && ix.slots.get(n), kids = ix.children.get(id) || [], myLeads = A.leads.filter((l) => l.child === id || l.person === id);
    const sib = new Map();
    Object.values(par).forEach((l) => (ix.children.get(l.parent) || []).forEach((c) => c.child !== id && sib.set(c.child, 1)));
    const srcIds = new Set([...evs.flatMap((e) => e.sources), ...Object.values(par).flatMap((l) => l.sources), ...sources.filter((s) => (s.people || []).includes(id)).map((s) => s.id)]);
    const mySources = sources.filter((s) => srcIds.has(s.id)), proofs = A.proofs.filter((x) => x.child === id || x.parent === id), done = A.searches.filter((s) => s.person === id);
    const role = (e) => { const x = e.people.find((q) => q.id === id)?.role; return x && x !== 'principal' ? ` (as ${x})` : ''; };
    const tabs = {
      Story: () => living ? [h('p', { class: 'prose' }, 'Living. Only the name is shown.')] : [
        p.story ? p.story.split(/\n\n/).map((t) => h('p', { class: 'prose' }, t)) : h('p', { class: 'prose soft' }, 'No story written yet.'),
        mySources.some((s) => s.file) && h('div', { class: 'strip' }, mySources.map((s) => thumb(s))),
        h('h3', {}, 'Life events'),
        evs.length ? evs.map((e) => h('div', { class: 'ev' }, h('span', { class: 'soft', style: 'font-size:13.5px' }, [K.fmtDate(e.date), placeName(e.place)].filter(Boolean).join(' · ')), h('b', {}, e.title + role(e)), e.sources.map(srcLink))) : h('p', { class: 'soft' }, 'None recorded.')],
      Family: () => [
        ['father', 'mother'].map((k) => { const l = par[k], lead = (ix.leadsAt.get(id + '|' + k) || []).filter((x) => x.grade !== 'Disproven'); return [h('h3', {}, cap(k)), l ? h('div', { class: 'box' }, chip(l.parent), ' ', badge(l.grade), h('p', {}, l.why), l.sources.map(srcLink)) : lead.length ? lead.map(leadBox) : h('p', { class: 'soft' }, 'Unknown')]; }),
        K.spouses(ix, id).length > 0 && [h('h3', {}, 'Married'), h('div', { class: 'chips' }, K.spouses(ix, id).map(chip))],
        kids.length > 0 && [h('h3', {}, 'Children'), kids.map((l) => h('div', { style: 'margin:6px 0' }, chip(l.child), ' ', badge(l.grade)))],
        sib.size > 0 && [h('h3', {}, 'Brothers and sisters'), h('div', { class: 'chips' }, [...sib.keys()].map(chip))]],
      Sources: () => [
        proofs.map((x) => h('div', { class: 'box' }, h('b', { class: 'n' }, x.title), h('p', {}, h('b', {}, 'Question. '), x.question), h('p', {}, h('b', {}, 'Evidence. '), x.evidence), h('p', {}, h('b', {}, 'Conflicts. '), x.conflicts), h('p', {}, h('b', {}, 'Conclusion. '), x.conclusion), x.sources.map(srcLink))),
        mySources.length ? mySources.map((s) => h('div', { class: 'ev' }, btn(h('b', {}, s.title), () => openSource(s.id)), h('span', { class: 'soft', style: 'font-size:13.5px' }, K.cite({ ...s, title: '' })))) : h('p', { class: 'soft' }, living ? 'Withheld: living person.' : 'No sources yet.')],
      Notes: () => [p.notes && h('p', { class: 'prose' }, p.notes), myLeads.length > 0 && [h('h3', {}, 'Leads'), myLeads.map(leadBox)], done.length > 0 && [h('h3', {}, 'Searches'), done.map(searchBox)], !p.notes && !myLeads.length && !done.length && h('p', { class: 'soft' }, 'No notes.')],
    };
    const initials = p.initials || p.name.split(/\s+/).map((w) => w[0]).filter((c) => /\p{L}/u.test(c)).join('').replace(/^(.).*(.)$/u, '$1$2').toUpperCase();
    const photo = p.photo && ix.sources.get(p.photo);
    const body = h('div', { role: 'tabpanel' }), bar = h('div', { class: 'tabs', role: 'tablist' });
    const pick = (t) => { bar.replaceChildren(...Object.keys(tabs).map((k) => btn(k, () => pick(k), { role: 'tab', 'aria-selected': String(k === t) }))); body.replaceChildren(...tabs[t]().flat(9).filter(Boolean)); };
    pick(tab);
    panel(h('div', { class: 'who1' }, photo?.file ? h('img', { class: 'face', src: img(photo), alt: '' }) : h('div', { class: 'face', style: 'background:' + color(r.branch) }, initials),
      h('div', {}, h('h2', {}, p.name), h('div', { class: 'soft' }, [cap(r.text), K.life(ix, id)].filter(Boolean).join(' · ')))),
      h('div', { class: 'chips', style: 'margin-top:14px;align-items:center' }, n && btn('Show in tree', () => { const keep = tab; if (view !== 'tree') { show('tree'); history.replaceState(null, '', '#tree'); } selected = n; openPerson(id, keep); goTo(n); }, { class: 'pill btn' }), slot && n > 1 && [badge(slot.own), slot.grade !== slot.own && h('span', { class: 'soft', style: 'font-size:13px' }, `The line down to you is only ${slot.grade}.`)]),
      bar, body);
  }

  /* Source viewer */
  let vBack = null, vKey = null;
  function openSource(id) {
    const i = sources.findIndex((s) => s.id === id), s = sources[i], v = $('#viewer');
    if (!s) return;
    if (v.hidden) vBack = document.activeElement;
    const marked = (t) => K.esc(t).replace(/\[\?(.+?)\?\]/g, '<mark title="Uncertain reading">$1?</mark>');
    let whole = false;
    const im = s.file && h('img', { src: img(s), alt: s.title, draggable: 'false' });
    const pic = h('div', { class: 'pic' }, im || h('p', { class: 'soft' }, s.read === 'index' ? 'Seen as an index entry only. The original has not been read.' : 'No image saved for this source.'));
    if (im) {
      let t0 = d3.zoomIdentity;
      const z = d3.zoom().scaleExtent([1, 14]).on('zoom', (e) => { t0 = e.transform; const [ox, oy] = [im.offsetLeft, im.offsetTop]; im.style.transform = `translate(${t0.x + ox * (t0.k - 1)}px,${t0.y + oy * (t0.k - 1)}px) scale(${t0.k})`; });
      d3.select(pic).call(z);
    }
    const go = (d) => sources[i + d] && openSource(sources[i + d].id);
    const evs = events.filter((e) => e.sources.includes(id)), who = new Set([...(s.people || []), ...evs.flatMap((e) => e.people.map((p) => p.id))]);
    v.replaceChildren(
      h('header', {}, btn('‹', () => go(-1), { class: 'r', 'aria-label': 'Previous', ...(i === 0 && { disabled: true }) }), h('span', { class: 'count' }, `${i + 1} / ${sources.length}`), btn('›', () => go(1), { class: 'r', 'aria-label': 'Next', ...(i === sources.length - 1 && { disabled: true }) }),
        h('div', { class: 'cap' }, h('b', {}, s.title), h('small', {}, [s.date && K.fmtDate(s.date), s.archive, s.reference, s.imageNo && 'image ' + s.imageNo].filter(Boolean).join(' · '))),
        s.page && im && btn('Whole page', (e) => { whole = !whole; im.src = whole ? page(s) : img(s); e.target.textContent = whole ? 'Entry only' : 'Whole page'; }, { class: 'chip' }),
        btn('×', closeSource, { class: 'r x', 'aria-label': 'Close' })), pic,
      h('div', { class: 'side' }, A.meta.banner && h('p', { class: 'soft' }, A.meta.banner), s.summary && [h('h3', {}, 'In plain English'), h('p', {}, s.summary)],
        s.facts?.length > 0 && [h('h3', {}, 'Key facts'), h('ul', {}, s.facts.map((f) => h('li', {}, f)))],
        s.transcription && [h('h3', {}, 'Transcription'), h('p', { class: 'tx', html: marked(s.transcription) })],
        s.translation && [h('h3', {}, 'Translation'), h('p', { class: 'tx', html: marked(s.translation) })],
        who.size > 0 && [h('h3', {}, 'People'), h('div', { class: 'chips' }, [...who].filter((x) => person(x)).map((x) => btn(person(x).name, () => { closeSource(); openPerson(x); }, { class: 'chip' })))],
        s.related?.length > 0 && [h('h3', {}, 'Related documents'), s.related.map(srcLink)],
        h('h3', {}, 'Citation'), h('p', {}, K.cite(s)), h('p', { class: 'soft' }, { image: 'Read from the original image.', transcript: 'Read from a transcript.', index: 'Index entry only.', testimony: 'Family testimony, not a record.' }[s.read]), s.url && h('a', { class: 'src', href: s.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open at the archive')));
    v.hidden = false;
    $('.x', v).focus();
    vKey = (e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); };
  }
  function closeSource() { $('#viewer').hidden = true; if (vBack?.isConnected) vBack.focus({ preventScroll: true }); }

  /* Search */
  const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
  const items = [
    ...A.people.map((p) => ({ t: p.name, k: [cap(rel(p.id).text), K.life(ix, p.id)].filter(Boolean).join(' · '), x: p.aka?.join(' '), go: () => openPerson(p.id) })),
    ...A.leads.filter((l) => !l.person).map((l) => ({ t: l.name, k: 'Lead', go: () => { const e = [...ix.slots].find(([, s]) => s.child === l.child && s.role === l.role); if (e) openSlot(e[0]); else openPerson(l.child, 'Notes'); } })),
    ...A.places.map((p) => ({ t: p.name, k: 'Place', x: placeName(p.id), go: () => openPlace(p.id, () => true) })),
    ...sources.map((s) => ({ t: s.title, k: 'Record', x: [s.archive, s.reference, s.transcription].join(' '), go: () => openSource(s.id) })),
    ...events.map((e) => ({ t: e.title, k: 'Event · ' + K.fmtDate(e.date), x: placeName(e.place), go: () => openPerson(K.principals(e)[0]) })),
  ].map((i) => ({ ...i, f: fold(`${i.t} ${i.k} ${i.x || ''}`) }));
  let sBack = null;
  function openSearch() {
    if (!$('#palette').hidden) return;
    sBack = document.activeElement;
    let hits = [], cur = 0;
    const ul = h('ul', { id: 'hits', role: 'listbox' }), none = h('p', { role: 'status' });
    const run = (i) => { closeSearch(); hits[i]?.go(); };
    const draw = () => { ul.replaceChildren(...hits.map((x, i) => h('li', {}, btn([h('b', {}, x.t), h('small', {}, x.k)], () => run(i), { role: 'option', 'aria-selected': String(i === cur) })))); $('[aria-selected=true]', ul)?.scrollIntoView({ block: 'nearest' }); };
    const seek = (q) => { const w = fold(q).split(/\s+/).filter(Boolean); hits = items.filter((i) => w.every((x) => i.f.includes(x))).slice(0, 40); cur = 0; none.textContent = hits.length ? '' : 'Nothing in the archive matches that.'; none.hidden = !!hits.length; draw(); };
    const input = h('input', { placeholder: 'People, places, records', 'aria-label': 'Search the archive', 'aria-controls': 'hits', autocomplete: 'off', spellcheck: 'false', oninput: (e) => seek(e.target.value), onkeydown: (e) => { if (e.key === 'ArrowDown') cur = Math.min(cur + 1, hits.length - 1); else if (e.key === 'ArrowUp') cur = Math.max(cur - 1, 0); else if (e.key === 'Enter') return e.preventDefault(), run(cur); else return; e.preventDefault(); draw(); } });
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
    if (e.key === 'Escape') { if (!$('#palette').hidden) closeSearch(); else if (!$('#viewer').hidden) closeSource(); else closePanel(); return; }
    if (!$('#viewer').hidden && $('#palette').hidden) vKey?.(e);
    const modal = !$('#palette').hidden ? $('#palette') : !$('#viewer').hidden ? $('#viewer') : null;
    if (modal && e.key === 'Tab') {
      const f = [...modal.querySelectorAll('button:not(:disabled),a[href],input')], a = document.activeElement;
      if (e.shiftKey && a === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  });

  show(location.hash.slice(1) || 'tree');
})();
