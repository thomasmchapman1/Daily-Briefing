# Family archive: rules for every session

This repository is public. `data/`, `images/`, `research/`, `dist/` and `sample/` are gitignored. **Never commit or push family data, and never put a name or a finding in a commit message.** Never publish or deploy the archive without the owner's say-so.

## Research
1. No fact without a source. Never invent a record, reference or citation. If it wasn't seen, it isn't in the tree.
2. Every discovery starts unproven. Grade each link Proven, Probable, Possible, Unresolved or Disproven and say why. An index, its transcription and its image share one `record` value: they are one source.
3. Read the original image wherever one exists. Quote the key words and save a crop.
4. Unproven candidates go in `leads.json` with a claim, a caution and what would settle it. Keep disproven ones so nobody repeats the work.
5. When a line stalls, widen: siblings, godparents, witnesses, neighbours, banns, the next parish, more years. Add those people too.
6. Before saying "not found", log the search: which register, which years, which pages.
7. One generation at a time. After each round update `next.json` with every open slot and its best next record.
8. Proven needs a proof brief, and the brief goes to the owner in chat.

What the owner says about their family is `read: "testimony"`: a starting point, at most Probable until a record backs it.

## Limits
- The owner signs in to sites. Never create accounts, enter passwords, pay, or get past a CAPTCHA or human check. Stop and say exactly what to do.
- Contact nobody without asking. Respect each site's terms. Few tabs, closed when done.
- Living people are shown in full, at the owner's instruction of 24 December 2026: `data/meta.json` has `"redactLiving": false`. The redaction code is kept and still tested, so setting that back to `true` restores names-only at the next build. Anyone not marked `living: false` counts as living.
- No social security, case or certificate ID numbers anywhere. Redact them in images before saving.
- The DNA raw file lives in `dna/`, gitignored. It never enters the site, the online copy or any upload. Cousin-match names are living people: keep them out of `data/` and out of anything shareable.

## After each round
Run `node check.mjs` and `node build.mjs`, add a plain-language note to `research/`, then tell the owner what's new, what is proven versus a lead, what blocked you and what comes next. The cloud container is temporary: send the owner a zip of the folder every round.

## Online copy
- `node build.mjs --deploy` writes `deploy/`, the only folder that may go online. All data in it is encrypted with the passphrase in `data/passphrase.txt`. Never host `dist/`, which is readable by anyone.
- The online copy is its own Vercel project, separate from the briefing app in the repo root: `cd deploy && npx vercel deploy --prod`.
- `data/import.py <file.ged>` rebuilds the data from a family-tree export. Hand-written stories and sources live in `data/hand.json`, so a re-import keeps them.
