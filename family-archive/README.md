# Family archive

A private, offline family-history site. No server, no accounts, no outside requests: the fonts and the map are in the folder.

```sh
node build.mjs                 # check data/ and write dist/. Then open dist/index.html
node check.mjs                 # test the rules
node dev/make-sample.mjs && node build.mjs --sample   # a made-up family in sample/dist/
```

The build stops if a fact has no source, a Proven link has no original image or proof brief, a lead has no caution, or something looks like an ID number.

`data/`, `images/` and `research/` hold the family's information and are not in git. **Keep your own backup.**

## Data (JSON lists in `data/`)

| File | One entry |
| --- | --- |
| `meta.json` | `title`, `subtitle`, `root` (your id) |
| `people` | `id`, `name`, `sex` (M/F), `living: false` once shown, or `deceasedBasis`; `aka[]`, `story`, `notes`, `association` ("godfather of …"), `photo` (source id) |
| `links` | `child`, `parent`, `role` (father/mother), `grade` (Proven/Probable), `why`, `sources[]` |
| `leads` | `id`, `child`, `role`, `name`, `person` (optional id), `dates`, `grade` (Possible/Unresolved/Disproven), `claim`, `caution`, `settle`, `sources[]` |
| `events` | `id`, `type` (birth, baptism, marriage, death, burial, census …), `title`, `date`, `place`, `people[{id, role}]`, `story`, `sources[]` |
| `sources` | `id`, `title`, `kind`, `date`, `archive`, `reference`, `imageNo`, `url`, `accessed`, `read` (image/transcript/index/testimony), `record` (same value for the index and image of one record), `file` (crop), `page` (whole page), `summary`, `facts[]`, `transcription`, `translation`, `related[]`, `people[]`, `place`, `private`, `cleared` |
| `places` | `id`, `name`, `region`, `country`, `lat`, `lon`, `historic` |
| `proofs` | `id`, `child`, `parent`, `title`, `question`, `evidence`, `conflicts`, `conclusion`, `sources[]` |
| `searches` | `date`, `person`, `collection`, `years`, `pages`, `result` |
| `next` | `child`, `role`, `record`, `where`, `note` |

Dates: `1881`, `1881-04`, `1881-04-12`; `~1881` about, `<1881` before, `>1881` after, `1880/1885` between. Uncertain words in a transcription: `[?word?]`.

A source naming a living person is left out of the site unless marked `cleared: true` after checking it.

`data/summary.md` is the narrative: `## Section`, blank-line paragraphs, `> quote`, `*em*`, `[name](person:id)`, `[^source-id]` for a footnote, `![caption](source-id)` for a picture.

Third-party licences: `site/vendor/LICENSES.txt`.
