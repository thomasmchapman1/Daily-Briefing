// Writes a MADE-UP family into sample/ so the views can be tried with data in them. Nothing here is real.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'sample')
rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'data'), { recursive: true }); mkdirSync(join(out, 'images'), { recursive: true })
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)]
const M = ['Aldo', 'Bram', 'Casper', 'Dov', 'Emil', 'Florian', 'Gregor', 'Hugo'], F = ['Ada', 'Berta', 'Clara', 'Dora', 'Elsa', 'Flora', 'Greta', 'Hanna']
const S = ['Samplewood', 'Testerly', 'Mockford', 'Fauxmann', 'Placehold', 'Dummiak', 'Examplini', 'Pretendre']
const places = [['krakow', 'Kraków', '', 'Poland', 50.06, 19.94], ['tarnow', 'Tarnów', '', 'Poland', 50.01, 20.99], ['bochnia', 'Bochnia', '', 'Poland', 49.97, 20.43], ['palermo', 'Palermo', 'Sicily', 'Italy', 38.12, 13.36], ['cefalu', 'Cefalù', 'Sicily', 'Italy', 38.04, 14.02], ['cork', 'Cork', '', 'Ireland', 51.9, -8.47], ['bremen', 'Bremen', '', 'Germany', 53.08, 8.8], ['chicago', 'Chicago', 'Illinois', 'United States', 41.88, -87.63], ['tulsa', 'Tulsa', 'Oklahoma', 'United States', 36.15, -95.99], ['stlouis', 'St. Louis', 'Missouri', 'United States', 38.63, -90.2]].map(([id, name, region, country, lat, lon]) => ({ id, name, region, country, lat, lon }))
const old = [['krakow', 'tarnow', 'bochnia'], ['palermo', 'cefalu'], ['cork'], ['bremen']]
const people = [{ id: 'me', name: 'Sample Person', living: true }], links = [], leads = [], events = [], sources = [], proofs = []
const page = (title, lines) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="#e8dcc0"/>${[...Array(13)].map((_, i) => `<path d="M40 ${130 + i * 35}H760" stroke="#b7a27a"/>`).join('')}<text x="40" y="80" font-family="serif" font-size="30" fill="#4a3a22">${title}</text>${lines.map((l, i) => `<text x="50" y="${157 + i * 35}" font-family="serif" font-style="italic" font-size="25" fill="#4a3a22">${l}</text>`).join('')}<text x="400" y="430" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="52" fill="#93402e" opacity=".75" transform="rotate(-14 400 430)">SAMPLE, NOT A RECORD</text></svg>`
const add = (n, child, y) => {
  const g = Math.floor(Math.log2(n)), i = n - 2 ** g, b = g > 1 ? Math.floor(i / 2 ** (g - 2)) : i * 2, male = n % 2 === 0, id = 'p' + n, living = g === 1
  const surname = male ? (g === 1 ? S[0] : people.find((p) => p.id === child).name.split(' ').at(-1)) : S[(n * 3) % 8]
  people.push({ id, name: `${pick(male ? M : F)} ${surname}`, sex: male ? 'M' : 'F', living, ...(!living && { story: `A made-up person who shows how a short life story reads here. Two or three plain sentences, each one resting on a source below.`, notes: g === 4 ? 'A made-up research note.' : undefined }) })
  const pl = g < 4 ? pick(['chicago', 'tulsa', 'stlouis']) : pick(old[b]), sid = 's' + n
  const grade = g < 4 ? 'Proven' : rnd() < 0.7 ? 'Proven' : 'Probable'
  if (!living) {
    writeFileSync(join(out, 'images', sid + '.svg'), page('Made-up register', [`No. ${n}`, `${people.at(-1).name}, ${y}`, 'witnesses illegible']))
    sources.push({ id: sid, title: `Baptism of ${people.at(-1).name}`, kind: 'parish register', date: `${y}-04-12`, archive: 'Made-up archive', reference: `Sample vol. ${b + 1}, p. ${n}`, imageNo: n, accessed: '2026-01-01', read: 'image', record: sid, file: sid + '.svg', place: pl, people: [id], summary: 'A made-up entry, here to show the viewer.', facts: ['Child named', 'Both parents named'], transcription: `Die 12 Aprilis baptizatus est [?infans?], filius ${people.at(-1).name}`, translation: 'On the 12th of April was baptised [?a child?]…', related: [] })
    events.push({ id: 'b' + n, type: 'birth', title: `${people.at(-1).name} is born`, date: `${y}-04-10`, place: pl, people: [{ id }], sources: [sid], story: n % 3 ? undefined : 'A made-up story card. It holds two or three sentences about what happened and who was there.' })
    events.push({ id: 'd' + n, type: 'death', title: `${people.at(-1).name} dies`, date: `${n % 5 ? '' : '~'}${y + 45 + Math.floor(rnd() * 40)}`, place: g < 5 ? 'chicago' : pl, people: [{ id }], sources: [sid] })
  }
  if (living) { sources.push({ id: sid, title: 'Family testimony', kind: 'testimony', archive: 'Family', reference: 'as told', accessed: '2026-01-01', read: 'testimony', record: sid, people: [id] }) }
  if (living || (n * 7) % 11 !== 3 || g < 4) {
    links.push({ child, parent: id, role: male ? 'father' : 'mother', grade: living ? 'Probable' : grade, why: 'Made-up reasoning: named in the baptism and again at marriage.', sources: [sid] })
    if (!living && grade === 'Proven') proofs.push({ id: 'pr' + n, child, parent: id, title: `Who was the ${male ? 'father' : 'mother'}?`, question: 'Made-up.', evidence: 'Made-up.', conflicts: 'None.', conclusion: 'Made-up.', sources: [sid] })
  } else leads.push({ id: 'l' + n, child, role: male ? 'father' : 'mother', name: people.at(-1).name, person: id, grade: 'Possible', claim: 'Made-up: right name, right parish.', caution: 'Two people of this name lived there.', settle: 'The marriage entry, which names both fathers.', sources: [sid] })
  if (g < 8 && (g < 4 || rnd() < 0.68)) add(2 * n, id, y - 27 - Math.floor(rnd() * 8))
  if (g < 8 && (g < 4 || rnd() < 0.6)) add(2 * n + 1, id, y - 23 - Math.floor(rnd() * 8))
}
add(2, 'me', 1955); add(3, 'me', 1957)
for (let n = 4; n < 512; n += 2) if (events.some((e) => e.id === 'b' + n) && events.some((e) => e.id === 'b' + (n + 1))) events.push({ id: 'm' + n, type: 'marriage', title: `${people.find((p) => p.id === 'p' + n).name} marries ${people.find((p) => p.id === 'p' + (n + 1)).name}`, date: String(+events.find((e) => e.id === 'b' + n).date.slice(0, 4) + 24), place: events.find((e) => e.id === 'b' + n).place, people: [{ id: 'p' + n }, { id: 'p' + (n + 1) }], sources: ['s' + n], story: 'A made-up wedding, with the witnesses who might later crack the line.' })
const w = (f, v) => writeFileSync(join(out, 'data', f), typeof v === 'string' ? v : JSON.stringify(v, null, 1))
w('meta.json', { title: 'Sample archive', subtitle: 'For trying out the views', root: 'me', banner: 'Made-up family. None of these people or records are real.' })
Object.entries({ people, links, leads, events, sources, places, proofs }).forEach(([k, v]) => w(k + '.json', v))
w('summary.md', `## Beginnings\n\nThis is a made-up essay about [a made-up grandfather](person:p4), here to show the page.[^s4] It has *emphasis*, footnotes[^s5] and pictures.\n\n![A made-up register page.](s4)\n\n> A quotation from a source looks like this.\n\n## The crossing\n\n${'Another made-up paragraph that is long enough to show how the column reads on a quiet page. '.repeat(6)}[^s4]\n`)
