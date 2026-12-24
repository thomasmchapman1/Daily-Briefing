// node build.mjs            checks data/ and writes dist/
// node build.mjs --sample   the same with the made-up sample family, into sample/dist/
import { cpSync, rmSync, mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load, validate, redact } from './archive.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const base = process.argv.includes('--sample') ? join(here, 'sample') : here
const images = join(base, 'images')
// Two designs are built from the same data: the current site, and the first one kept for comparison.
const DESIGNS = [{ src: 'site', out: 'dist' }, { src: 'site-classic', out: 'dist-classic' }]

const full = load(join(base, 'data'))
const { errors, warnings } = validate(full, images)
warnings.forEach((w) => console.warn('  note   ' + w))
if (errors.length) { errors.forEach((e) => console.error('  ERROR  ' + e)); console.error(`\n${errors.length} problem(s). Nothing was built.`); process.exit(1) }

const a = redact(full)
for (const d of DESIGNS) {
  const dist = join(base, d.out)
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(join(dist, 'images'), { recursive: true })
  cpSync(join(here, d.src), dist, { recursive: true })
  for (const s of a.sources) for (const f of [s.file, s.page].filter(Boolean)) { mkdirSync(dirname(join(dist, 'images', f)), { recursive: true }); copyFileSync(join(images, f), join(dist, 'images', f)) }
  writeFileSync(join(dist, 'data.js'), 'window.ARCHIVE=' + JSON.stringify(a).replace(/</g, '\\u003c') + ';')
}
const dist = join(base, DESIGNS[0].out)

// Self-contained copy of the summary for the download button.
const K = globalThis.Kin, MIME = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp', '.svg': 'svg+xml' }
const r = K.renderSummary(K.index(a), a.summary, (s) => s.file && `data:image/${MIME[extname(s.file).toLowerCase()] || 'jpeg'};base64,` + readFileSync(join(images, s.file)).toString('base64'))
writeFileSync(join(dist, 'family-summary.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${K.esc(a.meta.title)}</title><style>body{font:19px/1.6 "EB Garamond",Georgia,serif;max-width:36em;margin:3em auto;padding:0 1.2em;color:#2f2a24;background:#f7f2e8}img{max-width:100%}figure{margin:2em 0}figcaption,.footnotes{font-size:.8em;color:#675d50}.who{color:inherit;text-decoration:none}.banner{border:2px solid #9b3b2c;padding:.6em}</style>${a.meta.banner ? `<p class="banner">${K.esc(a.meta.banner)}</p>` : ''}<h1>${K.esc(a.meta.title)}</h1>${r.html || '<p>The narrative begins with the first proven record.</p>'}${r.foot}</html>`)
console.log(`Built ${DESIGNS.map((d) => d.out + '/index.html').join(' and ')}: ${a.people.length} people, ${a.events.length} events, ${a.sources.length} sources. ${full.people.filter(K.isLiving).length} living, names only.`)
