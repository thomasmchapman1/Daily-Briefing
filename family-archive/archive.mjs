// Loads, checks and redacts the research data. The rules in CLAUDE.md are enforced here.
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import './site/kin.js'
const { GRADES, DATE_RE, year, isLiving, principals, ancestors, index } = globalThis.Kin

const LISTS = ['people', 'links', 'leads', 'events', 'sources', 'places', 'proofs', 'searches', 'next', 'rounds']

export function load(dir) {
  const read = (f, d) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : d)
  const a = { meta: read('meta.json', null) }
  if (!a.meta) throw new Error(`No meta.json in ${dir}`)
  for (const k of LISTS) a[k] = read(k + '.json', [])
  a.summary = existsSync(join(dir, 'summary.md')) ? readFileSync(join(dir, 'summary.md'), 'utf8') : ''
  return a
}

export function validate(a, imageDir) {
  const errors = [], warnings = []
  const err = (m) => errors.push(m), warn = (m) => warnings.push(m)
  const need = (o, keys, label) => keys.forEach((k) => (o[k] === undefined || o[k] === '' ) && err(`${label}: "${k}" is missing`))
  const ids = {}
  for (const k of ['people', 'events', 'sources', 'places', 'leads', 'proofs']) {
    ids[k] = new Map()
    for (const x of a[k]) {
      if (!/^[\w-]+$/.test(x.id || '')) err(`${k}: bad or missing id ${JSON.stringify(x.id)}`)
      if (ids[k].has(x.id)) err(`${k}: duplicate id ${x.id}`)
      ids[k].set(x.id, x)
    }
  }
  const ref = (k, id, label) => { if (!ids[k].has(id)) err(`${label}: no such ${k} "${id}"`); return ids[k].get(id) }
  const sources = (list, label) => (list || []).map((s) => ref('sources', s, label)).filter(Boolean)
  ref('people', a.meta.root, 'meta.root')

  // Certificate and ID numbers never enter the site.
  for (const [k, v] of Object.entries(a)) {
    const t = JSON.stringify(v)
    if (/\b\d{3}-\d{2}-\d{4}\b/.test(t)) err(`${k}: something shaped like a social security number. Remove it.`)
    if (/social security (?:no|number|#)\W*\d|\bSSN\W*\d|\bcase (?:no|number)\W*\d|social security\W*\d{4,}|certificate (?:no|number)\W*\d/i.test(t)) err(`${k}: an ID or case number. Remove it.`)
  }

  for (const s of a.sources) {
    const l = `source ${s.id}`
    need(s, ['title', 'kind', 'archive', 'reference', 'accessed', 'read', 'record'], l)
    if (!['image', 'transcript', 'index', 'testimony'].includes(s.read)) err(`${l}: read must be image, transcript, index or testimony`)
    if (s.read === 'image' && !s.transcription) err(`${l}: read from the image, so quote the key words in "transcription"`)
    if (s.read === 'image' && !s.file) warn(`${l}: no crop saved ("file")`)
    if (s.read === 'index') warn(`${l}: index only. Find the original image.`)
    for (const f of [s.file, s.page].filter(Boolean)) {
      const p = resolve(imageDir, f)
      if (!p.startsWith(resolve(imageDir) + sep)) err(`${l}: file outside the images folder`)
      else if (!existsSync(p)) err(`${l}: image file missing: ${f}`)
    }
    if (s.url && !/^https?:\/\//.test(s.url)) err(`${l}: url must be http(s)`)
    if (s.place) ref('places', s.place, l)
    ;(s.people || []).forEach((p) => ref('people', p, l))
    sources(s.related, l)
  }

  const seen = new Set()
  for (const x of a.links) {
    const l = `link ${x.child} → ${x.role} ${x.parent}`
    ref('people', x.child, l); ref('people', x.parent, l)
    if (!['father', 'mother'].includes(x.role)) err(`${l}: role must be father or mother`)
    if (seen.has(x.child + x.role)) err(`${l}: second ${x.role} for the same child`)
    seen.add(x.child + x.role)
    need(x, ['why'], l)
    if (!['Proven', 'Probable'].includes(x.grade)) err(`${l}: links are Proven or Probable. Anything weaker belongs in leads.json`)
    const src = sources(x.sources, l)
    if (!src.length) err(`${l}: no source`)
    if (x.grade === 'Proven') {
      if (!src.some((s) => s.read === 'image')) err(`${l}: Proven, but no original image was read`)
      if (!a.proofs.some((p) => p.child === x.child && p.parent === x.parent)) err(`${l}: Proven, but there is no proof brief`)
      if (new Set(src.map((s) => s.record)).size < 2) warn(`${l}: Proven on one independent record`)
    }
  }
  for (const x of a.leads) {
    const l = `lead ${x.id}`
    ref('people', x.child, l)
    need(x, ['name', 'role', 'claim', 'caution', 'settle'], l)
    if (!['father', 'mother'].includes(x.role)) err(`${l}: role must be father or mother`)
    if (!['Possible', 'Unresolved', 'Disproven'].includes(x.grade)) err(`${l}: leads are Possible, Unresolved or Disproven`)
    if (x.person) ref('people', x.person, l)
    if (!sources(x.sources, l).length) err(`${l}: no source`)
  }
  for (const e of a.events) {
    const l = `event ${e.id}`
    need(e, ['type', 'title', 'people'], l)
    if (e.date && !DATE_RE.test(e.date)) err(`${l}: bad date ${e.date}`)
    if (!sources(e.sources, l).length) err(`${l}: no source`)
    if (e.place) ref('places', e.place, l)
    ;(e.people || []).forEach((p) => ref('people', p.id, l))
  }
  for (const p of a.places) if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) || !p.name) err(`place ${p.id}: needs name, lat, lon`)
  for (const p of a.proofs) { need(p, ['title', 'question', 'evidence', 'conflicts', 'conclusion'], `proof ${p.id}`); sources(p.sources, `proof ${p.id}`) }
  a.searches.forEach((s, i) => { need(s, ['date', 'collection', 'years', 'pages', 'result'], `search ${i + 1}`); if (s.person) ref('people', s.person, `search ${i + 1}`) })
  a.next.forEach((s, i) => { need(s, ['child', 'role', 'record'], `next ${i + 1}`); ref('people', s.child, `next ${i + 1}`) })
  for (const m of a.summary.matchAll(/\[\^([\w-]+)\]/g)) ref('sources', m[1], 'summary.md')
  for (const m of a.summary.matchAll(/\]\(person:([\w-]+)\)/g)) ref('people', m[1], 'summary.md')
  for (const m of a.summary.matchAll(/!\[[^\]]*\]\(([\w-]+)\)/g)) ref('sources', m[1], 'summary.md')
  if (errors.length) return { errors, warnings }

  // Plausibility
  const ix = index(a), when = (id, types) => { const e = (ix.eventsOf.get(id) || []).find((e) => types.includes(e.type) && e.date && principals(e).includes(id)); return e && year(e.date) }
  const born = (id) => when(id, ['birth', 'baptism']), died = (id) => when(id, ['death', 'burial'])
  for (const p of a.people) {
    if (!p.name) err(`person ${p.id}: no name`)
    if (Object.values(ix.parents.get(p.id) || {}).some((l) => ancestors(ix, l.parent).has(p.id))) err(`person ${p.id}: is their own ancestor`)
    const b = born(p.id), d = died(p.id)
    if (p.living === false && !d && !(b && b < new Date().getFullYear() - 110) && !p.deceasedBasis) err(`person ${p.id}: marked not living with no death record, no birth over 110 years ago and no "deceasedBasis"`)
    if (isLiving(p) && d) err(`person ${p.id}: has a death record but isn't marked living: false`)
    if (b && d && d < b) err(`person ${p.id}: died before birth`)
  }
  for (const l of a.links) {
    const c = born(l.child), b = born(l.parent), d = died(l.parent), n = `link ${l.child} → ${l.parent}`
    if (b && c && (c - b < 13 || c - b > (l.role === 'mother' ? 52 : 75))) warn(`${n}: ${l.role} would be ${c - b} at the birth`)
    if (d && c && c > d + (l.role === 'father' ? 1 : 0)) warn(`${n}: ${l.role} died before the birth`)
  }
  return { errors, warnings }
}

/** Living people keep a name and their place in the tree. Everything else about them is removed. */
export function redact(a) {
  const alive = new Set(a.people.filter(isLiving).map((p) => p.id))
  const o = structuredClone(a)
  o.people = o.people.map((p) => (alive.has(p.id) ? { id: p.id, name: p.name, sex: p.sex, living: true, initials: p.initials } : p))
  o.sources = o.sources.filter((s) => s.cleared || (!s.private && !(s.people || []).some((p) => alive.has(p))))
  const kept = new Set(o.sources.map((s) => s.id)), only = (l) => (l || []).filter((s) => kept.has(s))
  o.sources.forEach((s) => { s.related = only(s.related); s.people = (s.people || []).filter((p) => !alive.has(p)) })
  o.events = o.events.filter((e) => !principals(e).some((p) => alive.has(p)))
  o.events.forEach((e) => { e.people = e.people.filter((p) => !alive.has(p.id)); const n = e.sources.length; e.sources = only(e.sources); if (e.sources.length < n) e.withheld = true })
  o.links = o.links.map((l) => (alive.has(l.child) ? { child: l.child, parent: l.parent, role: l.role, grade: l.grade, why: 'Details withheld: living person.', sources: [] } : { ...l, sources: only(l.sources) }))
  o.leads = o.leads.map((l) => ({ ...l, sources: only(l.sources), ...(alive.has(l.child) && { claim: 'Details withheld: living person.', caution: '', settle: '' }) }))
  o.proofs = o.proofs.filter((p) => !alive.has(p.child)).map((p) => ({ ...p, sources: only(p.sources) }))
  o.searches = o.searches.filter((s) => !s.person || !alive.has(s.person))
  const used = new Set([...o.events, ...o.sources].map((x) => x.place))
  o.places = o.places.filter((p) => used.has(p.id))
  return o
}
