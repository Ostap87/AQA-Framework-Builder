<!-- Thanks for contributing! See CONTRIBUTING.md (English) or CONTRIBUTING.uk.md (українською). -->

## What and why

<!-- The tool or change, and why the catalog needs it. Link the issue, if any (Closes #…). -->

## Sources checked

<!-- The URLs you read the versions, licence and pricing from (also in sourceUrls), and anything NOT VERIFIED. -->

## Checklist

For a catalog change (skip what does not apply):

- [ ] `catalog/java/options/<step>/<id>.yaml`: file name = `id`, folder = `step`; no published id renamed
- [ ] `en` and `uk` texts for every text field (say here if the Ukrainian is a machine translation)
- [ ] Newest stable versions from Maven Central, `sourceUrls` and a fresh `verifiedAt`
- [ ] `license` (SPDX, `restrictive` if it applies) and `pricing`; no paid or restrictive tool as a default
- [ ] `constraints` / `autoInclude` / `templates` where needed
- [ ] A harness combo selects the option, run locally with `npm run harness -- <combo>`; `expect` updated
- [ ] `catalogVersion` bumped and `npm run fb -- changelog add …` run (`changelog.yaml` and `CHANGELOG.md` committed)
- [ ] `npm run catalog:validate`, `npm test` and `npm run typecheck` pass

For code, template or app changes:

- [ ] Tests added or updated; generated output of unrelated combos unchanged
- [ ] Docs updated (README, spec) where behaviour changes; decisions go to a new file in `docs/decisions/` (see its README)
