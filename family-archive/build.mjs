// node build.mjs            checks data/ and writes dist/
// node build.mjs --sample   the same with the made-up sample family, into sample/dist/
import { existsSync, cpSync, rmSync, mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load, validate, redact } from './archive.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const base = process.argv.includes('--sample') ? join(here, 'sample') : here
const images = join(base, 'images')
// Two designs are built from the same data: the current site, and the first one kept for comparison.
// The first design was made for a few hundred people, so it is built only when asked for.
const DESIGNS = [{ src: 'site', out: 'dist' }, ...(process.argv.includes('--classic') ? [{ src: 'site-classic', out: 'dist-classic' }] : [])]

const full = load(join(base, 'data'))
const { errors, warnings } = validate(full, images)
const unread = warnings.filter((w) => w.endsWith('index only. Find the original image.')).length
warnings.filter((w) => !w.endsWith('index only. Find the original image.')).forEach((w) => console.warn('  note   ' + w))
if (unread) console.warn(`  note   ${unread} sources are citations only; their images have not been read`)
if (errors.length) { errors.forEach((e) => console.error('  ERROR  ' + e)); console.error(`\n${errors.length} problem(s). Nothing was built.`); process.exit(1) }

// meta.redactLiving: false keeps living people whole in the build, at the owner's instruction (24 Dec 2026).
const hide = full.meta.redactLiving !== false
const a = hide ? redact(full) : structuredClone(full)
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
console.log(`Built ${DESIGNS.map((d) => d.out + '/index.html').join(' and ')}: ${a.people.length} people, ${a.events.length} events, ${a.sources.length} sources. ${full.people.filter(K.isLiving).length} living, ${hide ? 'names only' : 'shown in full'}.`)

// --deploy: the online build. All family data is encrypted; only the passphrase in data/passphrase.txt opens it.
if (process.argv.includes('--deploy')) {
  const { randomBytes, randomInt, pbkdf2Sync, createCipheriv } = await import('node:crypto')
  const { gzipSync } = await import('node:zlib')
  const { readdirSync } = await import('node:fs')
  const passFile = join(base, 'data', 'passphrase.txt'), ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  if (!existsSync(passFile)) writeFileSync(passFile, Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => ABC[randomInt(ABC.length)]).join('')).join('-') + '\n', { mode: 0o600 })
  const pass = readFileSync(passFile, 'utf8').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!pass) throw new Error('data/passphrase.txt is empty.')
  if (pass.length < 16) console.warn('  note   short passphrase: anyone who has the link could find it by trying words')
  const blobs = Object.fromEntries(a.sources.flatMap((s) => [s.file, s.page]).filter(Boolean).map((f) => [f, `data:image/${MIME[extname(f).toLowerCase()] || 'jpeg'};base64,` + readFileSync(join(images, f)).toString('base64')]))
  const salt = randomBytes(16), iv = randomBytes(12), iterations = 2000000
  const c = createCipheriv('aes-256-gcm', pbkdf2Sync(pass, salt, iterations, 32, 'sha256'), iv)
  const data = Buffer.concat([c.update(gzipSync(JSON.stringify({ ...a, blobs, summaryHtml: readFileSync(join(dist, 'family-summary.html'), 'utf8') }))), c.final(), c.getAuthTag()])
  const out = join(base, 'deploy'), pub = join(out, 'public')
  // Keep .vercel, which remembers the linked project.
  mkdirSync(out, { recursive: true }); rmSync(pub, { recursive: true, force: true })
  cpSync(join(here, 'site'), pub, { recursive: true })
  writeFileSync(join(pub, 'data.js'), `window.LOCKED=${JSON.stringify({ iterations, salt: salt.toString('base64'), iv: iv.toString('base64'), data: data.toString('base64') })};`)
  const LOCK = `<div id="lock"><form><h1>Family archive</h1><p>This archive is private. Enter the passphrase to open it.</p><input class="field" name="pass" type="password" aria-label="Passphrase" autocomplete="current-password" required autofocus><label><input type="checkbox" name="stay"> Stay open on this device</label><button>Open</button><div role="status"></div></form></div>`
  const html = readFileSync(join(pub, 'index.html'), 'utf8').replace('<script src="vendor/d3', () => LOCK + '\n<script src="vendor/d3').replace('<script src="kin.js"></script>\n<script src="app.js"></script>', '<script src="lock.js"></script>')
  if (!html.includes('lock.js') || html.includes('app.js')) throw new Error('index.html changed: the lock could not be fitted.')
  writeFileSync(join(pub, 'index.html'), html)
  writeFileSync(join(pub, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
  writeFileSync(join(out, 'vercel.json'), JSON.stringify({ $schema: 'https://openapi.vercel.sh/vercel.json', framework: null, buildCommand: '', installCommand: '', outputDirectory: 'public', headers: [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'no-referrer' }] }] }, null, 2))
  // Nothing readable may leave: look for any name, place or title in the clear.
  for (const f of ['index.html', 'app.js', 'kin.js', 'lock.js', 'app.css', 'data.js']) {
    const t = readFileSync(join(pub, f), 'utf8').replace(/"data":"[^"]+"/, '').toLowerCase()
    const hit = [a.meta.title.toLowerCase(), ...a.people.map((p) => p.name.toLowerCase()).filter((n) => n.includes(' ') && n.length > 7)].find((w) => t.includes(w))
    if (hit) throw new Error(`${f} contains family data in the clear`)
  }
  if (readdirSync(pub).some((f) => ['images', 'family-summary.html'].includes(f))) throw new Error('Unencrypted files in the online build')
  console.log(`Built deploy/ for hosting, encrypted (${Math.round(data.length / 1024)} KB).`)
}
