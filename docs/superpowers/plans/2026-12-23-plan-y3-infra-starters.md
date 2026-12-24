# Plan Y3: the infrastructure starter with Firefox and an API client (TypeScript, Python)

**Goal:** the starter "Web with containers and infrastructure" (`web-infrastructure`) is a full infrastructure set: web
tests in Chromium and Firefox, and API tests next to them. Data only: starters, their harness combos, texts and tests.
Templates, options, Java and C# stay as they are, and so does the output of every other combo.

| Language | `browsers` before → after | `api` before → after |
|---|---|---|
| TypeScript | `[]` → `["chrome", "firefox"]` | `[]` → `["playwright-request"]` |
| Python | `["chrome", "firefox"]` (unchanged) | `[]` → `["playwright-request"]` |

**Browsers of TypeScript:** an empty list gives one `chromium` project. `chrome` is Playwright's own Chromium (project
`chromium`; `PW_CHANNEL` runs an installed Edge or Chrome instead), `firefox` adds a `firefox` project. The web tests
run once per browser, the other tests once in `no-browser`. So `chrome` + `firefox` means the same as in Python.

**Records:** decisions R-T740 … and R-P840 … in `docs/decisions.md`; R-P840 replaces the "no API client" part of
R-P530.
`catalogVersion` and the changelogs are left to the integration.

## Tasks

- [x] **Task 1: test first.** `packages/generator/test/generate-infra-starters.test.ts` generates both starters: the
  choices, the summaries, the browser projects, the API client with its fixture and test, the authorized request of
  Keycloak (Python), and the install lines of the README and GitHub Actions. It failed before the data change.
- [x] **Task 2: data.** `catalog/{typescript,python}/starters/web-infrastructure.json` and
  `harness/combos/{ts,py}-starter-web-infrastructure-single.json` (equal choices, new descriptions).
- [x] **Task 3: texts.** The summaries (en, uk) name the browsers, the API client, what the smoke run checks and what
  `test:docker` / `pytest -m docker` checks, each claim read from the generated tests; the Vault licence stays.
- [x] **Task 4: existing test.** `generate-typescript-infrastructure.test.ts` expects the README with API tests and
  keeps the web-only wording through the same combo without `api`.
- [x] **Task 5: counts.** Both generated projects run by hand with the commands of the harness; `expect` holds the
  measured numbers. The harness itself is left to CI: with Firefox chosen it runs `playwright install firefox`.
- [x] **Task 6: records and checks.** Decisions; the commands below.

## Checks

```sh
npx vitest run packages/generator/test/generate-infra-starters.test.ts \
  packages/generator/test/generate-typescript-infrastructure.test.ts \
  packages/cli/test/typescript-catalog.test.ts packages/cli/test/python-starters.test.ts
npm run typecheck
npm run catalog:validate
npm run catalog:changelog -- --check
```

The counts of both languages were measured again after the merge of #84 (plan Y1, part A), which adds auth tests to the
same two combos, and of #88 (part B), which does not change them: TypeScript 26 smoke and 30 full, Python 119 and 126.
