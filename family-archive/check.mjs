// node check.mjs: tests the rules, the redaction and the kinship terms.
import assert from 'node:assert/strict'
import { validate, redact } from './archive.mjs'
const K = globalThis.Kin
const src = { id: 's1', title: 'T', kind: 'k', archive: 'a', reference: 'r', accessed: '2026-01-01', read: 'image', record: 'r1', transcription: 'x', people: ['gf'] }
const base = () => structuredClone({
  meta: { root: 'me', title: 't' }, summary: '', leads: [], places: [], searches: [], next: [], rounds: [],
  people: [{ id: 'me', name: 'Me' }, { id: 'dad', name: 'Dad', sex: 'M', living: true }, { id: 'gf', name: 'GF', sex: 'M', living: false }, { id: 'aunt', name: 'A', sex: 'F', living: false, deceasedBasis: 'x' }, { id: 'c', name: 'C', living: true }],
  links: [{ child: 'me', parent: 'dad', role: 'father', grade: 'Probable', why: 'born 1980 secret', sources: ['s1'] }, { child: 'dad', parent: 'gf', role: 'father', grade: 'Proven', why: 'w', sources: ['s1'] }, { child: 'aunt', parent: 'gf', role: 'father', grade: 'Probable', why: 'w', sources: ['s1'] }, { child: 'c', parent: 'aunt', role: 'mother', grade: 'Probable', why: 'w', sources: ['s1'] }],
  sources: [src, { ...src, id: 's2', people: ['dad'] }], proofs: [{ id: 'p', child: 'dad', parent: 'gf', title: 't', question: 'q', evidence: 'e', conflicts: 'c', conclusion: 'c', sources: ['s1'] }],
  events: [{ id: 'e1', type: 'birth', title: 'GF', date: '1900', people: [{ id: 'gf' }], sources: ['s1'] }, { id: 'e2', type: 'death', title: 'GF d', date: '1970', people: [{ id: 'gf' }, { id: 'dad', role: 'informant' }], sources: ['s1', 's2'] }, { id: 'e3', type: 'birth', title: 'Dad', date: '1950-02-03', people: [{ id: 'dad' }], sources: ['s2'] }],
})
const fails = (change, re) => { const a = base(); change(a); const { errors } = validate(a, '/tmp'); assert.ok(errors.some((e) => re.test(e)), `expected ${re}, got ${errors}`) }
assert.deepEqual(validate(base(), '/tmp').errors, [])
fails((a) => (a.events[0].sources = []), /no source/)
fails((a) => (a.links[0].sources = []), /no source/)
fails((a) => (a.links[0].grade = 'Possible'), /leads\.json/)
fails((a) => (a.proofs = []), /no proof brief/)
fails((a) => (a.sources[0].read = 'index'), /no original image/)
fails((a) => delete a.sources[0].transcription, /quote the key words/)
fails((a) => (a.sources[0].transcription = 'SSN 123-45-6789'), /social security/)
fails((a) => (a.leads = [{ id: 'l', child: 'gf', role: 'father', name: 'x', grade: 'Possible', claim: 'c', settle: 's', sources: ['s1'] }]), /caution/)
fails((a) => (a.people[2].living = undefined), /isn't marked living/)
fails((a) => delete a.people[3].deceasedBasis, /marked not living/)
fails((a) => a.links.push({ child: 'gf', parent: 'me', role: 'father', grade: 'Probable', why: 'w', sources: ['s1'] }), /own ancestor/)
fails((a) => a.searches.push({ date: '2026', collection: 'x', years: '1', result: 'none' }), /pages/)
fails((a) => (a.sources[0].file = '../secret.jpg'), /outside/)

const r = redact(base()), t = JSON.stringify(r)
assert.ok(!t.includes('1950') && !t.includes('secret') && !t.includes('informant'), 'a living person leaked')
assert.deepEqual(r.sources.map((s) => s.id), ['s1'])
assert.deepEqual(r.people.find((p) => p.id === 'dad'), { id: 'dad', name: 'Dad', sex: 'M', living: true, initials: undefined })

const ix = K.index(base()), rel = (id) => K.relationship(ix, id).text
assert.equal(rel('gf'), 'grandfather'); assert.equal(rel('aunt'), 'aunt'); assert.equal(rel('c'), '1st cousin')
const chain = { meta: { root: 'x0' }, people: [...Array(12)].map((_, i) => ({ id: 'x' + i, name: 'X' + i, sex: 'M', living: false })), links: [...Array(11)].map((_, i) => ({ child: 'x' + i, parent: 'x' + (i + 1), role: 'father', grade: i === 4 ? 'Probable' : 'Proven' })) }
const cx = K.index(chain)
assert.equal(K.relationship(cx, 'x3').text, 'great-grandfather'); assert.equal(K.relationship(cx, 'x4').text, '2nd great-grandfather'); assert.equal(K.relationship(cx, 'x10').text, '8th great-grandfather')
assert.equal(cx.slots.get(2 ** 9).grade, 'Probable', 'the weakest link carries up the line')
assert.equal(K.fmtDate('~1881-04-12'), 'about 12 April 1881'); assert.equal(K.fmtDate('1880/1885'), 'between 1880 and 1885')
console.log('All checks pass.')
