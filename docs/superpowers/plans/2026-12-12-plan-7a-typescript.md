# Plan 7a: second language — TypeScript + Playwright Test (D3) Implementation Plan

> **Resume note (remove at the end):** branch `plan/7a-typescript` in `C:\Dev\AQA-T1`, from main 0bd43e5.
> Done: research, Task 1 (multi-language core; Java byte-identity proven on all 192 combos with
> `harness/generate-all.mjs` + `harness/compare-trees.mjs`), Task 2 (TypeScript catalog: 13 steps, 28 options, 9
> `harness/combos/ts-*.json` with placeholder `expect` counts), Task 3 (TypeScript generator `generate-ts.ts` +
> `package-json.ts`, `templates/typescript/core`; option npm scripts are data: `VersionVariant.scripts`; Java
> byte-identity re-proven on 192 combos; ts-defaults-node24-single passes 4 smoke / 7 full tests and `tsc --noEmit`
> with `PW_CHANNEL=msedge`), Task 4 (option templates: axios, zod, ajv, faker, pino, allure-playwright, eslint,
> prettier, vcs-*, tutorial-en/uk; monocart-reporter has no folder, it is wired in core; TUTORIAL.md gets a `learn`
> context; `{{js}}` helper for Prettier-style string literals), Task 5 (seven CI templates: node:<major> image /
> setup-node / NodeTool, `npx playwright install --with-deps chromium`, Jenkins/TeamCity without --with-deps; suites
> smoke/full; junit reporter when a CI is chosen). Real runs: every ts-* combo passes smoke 4 / full 7 (node22-axios-zod:
> 5 / 9), tsc, lint and format:check where chosen. Task 6 (harness: `runNodeCombo` in `run-harness.mjs`, pure helpers
> in `harness/node-combo.mjs` + `packages/cli/test/node-combo.test.ts`; npm install, typecheck/lint/format:check, smoke
> and full runs counted from Playwright's JSON report, a last `npm test` with the configured reporters; per-combo
> DEMO_SUT_PORT from 4311; `expect` keys smokeTestsMin/Max, fullTestsMin/Max, fullRunExceedsSmoke; 10 ts-* combos incl.
> `ts-no-examples-single` 0 / 0, all PASS with `PW_CHANNEL=msedge`; TS combos not in timings.json, build-times.mjs
> skips non-Java), Task 7 (wizard: `bundledCatalogs` / `bundledTemplatesFor` / `bundledLanguages` over
> `catalog/*` and `templates/*`, Java bundle objects unchanged; header language picker with an inline confirmation when
> the selection differs from its defaults; a switch restores the language's last saved state, else its defaults with
> the project fields kept; `fb.state.v1` = current state, `fb.languages.v1` = last state per language; share links and
> exports carry `selection.language` only for non-Java; structure choice hidden for single-structure catalogs;
> zip-parity covers every Java and ts-* combo; e2e `language.spec.ts` + TypeScript a11y scans; Vite `fs.deny` lets
> `.env.{{env}}.hbs` through). `pom-keys` test skips non-Java combos. Task 8 (local part): origin/main ff83746 (plan 6b)
> merged (conflict only in `catalog/java/catalog.json`; the TypeScript `option.schema.json` re-copied from Java);
> byte-identity re-proven against ff83746 on all 212 Java combos; Java `catalogVersion` 2026.12.25 with a changelog
> entry; TypeScript `CHANGELOG.md` heading from `catalog.json` `title`; workflows (catalog PR check per catalog,
> `PW_CHANNEL` in the harness jobs); docs (roadmap, improvements, decisions, README, CONTRIBUTING en/uk). Next: full
> Java harness (after asking the user), push, PR, CI; then remove this note.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** implement improvement D3 for real: the generator works with several languages, and TypeScript +
Playwright Test is the second one (web + API tests, reports, lint, seven CIs, offline demo SUT), selectable in the
wizard and the CLI. Java output stays byte-identical for every existing combo (apart from `catalogVersion`).

**Architecture:** one catalog and one template tree per language (`catalog/<language>/`, `templates/<language>/`);
`Selection.language` (absent = Java); `resolve` stays generic and reports `language`/`runtimeVersion`;
`generate()` dispatches to a per-language generator (the Java path untouched, TypeScript in
`packages/generator/src/typescript/`); npm packages are version-variant data (`packages`); CLI, app and harness
choose the catalog by language. Full rationale: research §2.

**Tech Stack:** TypeScript (engine, generator, CLI, app), Handlebars, Vitest, Playwright e2e; generated: Node.js
22/24, TypeScript 6.0.3, `@playwright/test` 1.65.2, ESLint 10.16.0 + typescript-eslint 8.75.0, Prettier 3.10.2,
allure-playwright 3.16.0, monocart-reporter 2.15.1, axios 1.22.0, zod 4.6.7, ajv 8.20.0, @faker-js/faker 10.6.0,
dotenv 18.0.10, pino 10.4.0.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-7a-typescript.md` (architecture, versions, sources).
- Improvements: `docs/improvements.md` D3. Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Spec: `docs/superpowers/specs/2026-12-03-framework-builder-design.md`; decisions: `docs/decisions.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure (no `fs`, `path`, `process`, DOM); the purity test keeps passing.
- Catalog is data: no option id in engine, generator, CLI or app logic. The TypeScript generator derives template
  flags generically (`has.<id>`, its camelCase alias, `has.<stepId>`); the Java flag map is not touched.
- **Java byte-identity:** without `language`, every one of the existing Java combos generates byte-for-byte the same
  tree as on main 0bd43e5, apart from the `catalogVersion` string. Proven by `harness/compare-trees.mjs` (Task 1)
  before the PR.
- A selection without `language` is Java everywhere (CLI, app import, share links, localStorage, starters, combos).
  `framework-builder.json` gets `"language"` only for a non-Java language.
- Every TypeScript option YAML has `summary`/`details` in `en` and `uk`, `verifiedAt` 2026-12-12, `sourceUrls`
  (the npm registry page at minimum), `license.spdx`, `pricing`, `artifacts: []` and `packages`.
- Generated TypeScript projects: English code and comments; README and TUTORIAL in the selected language as for Java;
  `npm test -- --grep @smoke` (alias `npm run test:smoke`) passes offline after `npm install`; a full `npm test`
  runs everything. `ENV` selects `.env.<env>` (default `dev`).
- The browser ZIP stays byte-identical to the CLI ZIP for every harness combo, Java and TypeScript.
- Ukrainian text is UTF-8; after writing any Ukrainian file, re-read it and check there is no `???`.
- Local checks: `$env:PW_CHANNEL='msedge'`; never `npx playwright install` on this PC. Full Java harness only at the
  end, after asking the user whether another run is in progress. TypeScript combos use `HARNESS_OUT_DIR=C:\fbh-7a`.
- Commits: author `Ostap87` with the GitHub noreply address (per command, `git -c user.name=… -c user.email=…`;
  never change git config); trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; WIP pushed after
  each big stage, few pushes (each push runs the 2-hour CI harness).

## Rulings

- **R-T1** One catalog/template tree per language; `catalog.json` gets optional `title`, `order`, `structures`.
  Cost if wrong: a later move to a shared catalog with per-language overlays.
- **R-T2** `Selection.language` optional, absent = `java`; written to `framework-builder.json` only for non-Java.
  Cost if wrong: a format version bump later.
- **R-T3** `resolve` keeps requiring `build` and `runner` in every language; the TypeScript `build` step is
  "Node.js". `ResolvedProject.language` and `runtimeVersion` are added; `javaVersion` unchanged for Java.
- **R-T4** npm packages are `VersionVariant.packages: [{ name, version, dev? }]`; `artifacts: []` for TypeScript
  options (no change to Java data or Maven checks). A package name with two versions across one selection is a
  catalog/selection error.
- **R-T5** TypeScript is `structures: [single]` in 7a (npm workspaces later).
- **R-T6** One runner (Playwright Test). Jest/Vitest/Cypress/WebdriverIO: later plans.
- **R-T7** No lockfile in the generated project (cannot be templated); exact versions in `package.json`; README says
  commit `package-lock.json`; CIs run `npm ci` if a lockfile exists, else `npm install`. The harness runs
  `npm install`.
- **R-T8** Browsers: `channel` from `PW_CHANNEL` when set, else Playwright's Chromium (README: `npx playwright
  install chromium`). Harness: `msedge` on Windows, `chrome` on ubuntu CI.
- **R-T9** Offline demo SUT on `node:http` (`demo-sut/server.mjs`) started by Playwright `webServer`; serves the HTML
  pages and the JSON stubs (no extra dependency).
- **R-T10** Hold-backs: Playwright 1.65.2 (1.66.0 two days old), ESLint 10.16.0 (10.17.0 one day old), TypeScript
  6.0.3 (typescript-eslint 8.75 supports `<6.1`; TS 7 later).
- **R-T11** TypeScript steps in 7a: `build` (Node.js), `runner`, `web`, `api`, `assertions`, `data`, `config`,
  `logging`, `reports`, `quality`, `vcs`, `ci`, `learning`. No presets/starters in 7a (deferred); the wizard hides
  the preset/starter UI when a catalog has none.
- **R-T12** Language picker in the wizard header, before step 1; switching language starts a fresh selection of
  that catalog (confirmation when the current selection differs from defaults); localStorage keeps one selection per
  language.
- **R-T13** Harness: combos with `"language": "typescript"` (files `ts-*.json`) run generate → `npm install` →
  `npx playwright test --grep @smoke` and the full run; counts come from Playwright's JSON reporter. Node.js of the
  host (22/24 differ only in `engines`, `.nvmrc`, `@types/node` and the CI `node-version`).
- **R-T14** The catalog freshness bot and `fb metrics`/`status` stay Java-only in 7a (npm registry checks later);
  `fb validate` and the Catalog PR check validate every catalog.
- **R-T15** Node.js 26 LTS (Oct 2026) deferred to the next catalog refresh.

Rulings made during execution (details in `docs/decisions.md`, block "план 7a"):

- **R-T16** Issue codes UPPER_SNAKE (`UNSUPPORTED_STRUCTURE`, `LANGUAGE_MISMATCH`); catalog code `packageVersionConflict`.
- **R-T17** `javaVersion` stays required in `ResolvedProject`; for non-Java it equals `runtimeVersion`.
- **R-T18** `fb validate` with several catalogs prefixes verdicts with `<language>: `; `--base` applies to the catalog
  folder of the same name.
- **R-T19** TypeScript option `templates:` kept as YAML comments until their folders existed (Tasks 3–5).
- **R-T20** `packageVersionConflict` ignores the alternatives of one single-select step (`node-22` / `node-24`).
- **R-T21** Java `catalog.json` gets `title` / `order`; the app bundle reads `title` / `order` / `structures`.
- **R-T22** Option npm scripts are data: `VersionVariant.scripts`.
- **R-T23** `framework-builder.json` carries `language` at the top level and in the canonical selection.
- **R-T24** CI installs the browser with `npx playwright install --with-deps chromium`; Jenkins/TeamCity without
  `--with-deps`.
- **R-T25** JUnit reporter `test-results/junit.xml` whenever a CI is chosen.
- **R-T26** Prettier ignores `*.md` and `framework-builder.json`.
- **R-T27** Vite `server.fs.deny` lets `.env.{{env}}.hbs` templates through (real `.env*` still denied).
- **R-T6-1 … R-T6-6** Harness: counting runs with `--reporter=list,json` plus a last `npm test` with the project's
  reporters; `fullTestsMin/Max` keys for TypeScript only; static checks before tests; demo port 4311 + index; no
  TypeScript timings; missing Node.js → SKIP (FAIL with `HARNESS_REQUIRE_ALL`).
- **R-T12a** A language switch restores that language's last saved state, else its defaults with the project fields kept.
- **R-T28** (Task 8) The Catalog PR check validates each `catalog/*/catalog.json` folder in its own `fb validate
  --catalog` run, with `--base` only when the target branch has that folder (a new language has none); one failing
  catalog does not hide the others' verdicts. Cost if wrong: one more loop to keep in the workflow.
- **R-T29** (Task 8) `CHANGELOG.md` names the catalog by the English `title` of `catalog.json` ("TypeScript"), else the
  capitalised language; the Java file is unchanged. Cost if wrong: none.
- **R-T30** (Task 8) Merge of main 6b: main's `catalogVersion` 2026.12.24 kept in the merge commit, then 2026.12.25
  with its changelog entry; main's new `gradlePlugins` schema fields copied into the TypeScript `option.schema.json`
  (the schema copies stay identical). `PW_CHANNEL` is set explicitly in `ci.yml` (msedge on windows, chrome on ubuntu)
  and in the freshness bot's harness gate (chrome). Cost if wrong: none.

## Review Focus

1. An old Java selection (no `language`) loaded in CLI, app import, share link and localStorage → Java, no issue,
   no "dropped" notice (Task 1 test `selection without language is java`; Task 7 e2e).
2. TypeScript selection with `structure: multi` from a hand-edited file → clear validation error, not a crash
   (Task 1 test `typescript rejects multi`).
3. Switching language in the wizard never mixes option ids of two catalogs in one selection (Task 7 unit test).
4. Generated TypeScript project with `includeExamples: false` → `npm run test:smoke` passes (no "no tests found"
   failure: `passWithNoTests`-equivalent `--pass-with-no-tests`) (Task 3 + harness combo).
5. Two options pinning the same npm package to different versions → validation error naming both options
   (Task 2 test).

---

### Task 1: Multi-language core (engine, generator dispatch, CLI, byte-identity proof)

**Files:** `packages/engine/src/{types,resolve,evaluate,selection-file,catalog-validate}.ts`,
`packages/generator/src/generate.ts` (dispatch only), `packages/generator/src/typescript/generate-ts.ts` (stub that
throws "not implemented" until Task 3), `packages/cli/src/main.ts`, `packages/cli/src/fs-catalog.ts`,
`harness/compare-trees.mjs` (new), tests next to each.

**Interfaces produced:**
- `type Language = 'java' | 'typescript'`; `Catalog.language: Language`; `Catalog.title?: I18n`, `order?: number`,
  `structures?: ('single'|'multi')[]`.
- `NpmPackage { name: string; version: string; dev?: boolean }`; `VersionVariant.packages?: NpmPackage[]`.
- `Selection.language?: Language`; `selectionLanguage(s: Selection): Language` (absent → `'java'`).
- `ResolvedProject.language: Language`, `runtimeVersion: number`.
- `validateSelection` issue code `unsupportedStructure` (structure not in `catalog.structures`) and
  `languageMismatch` (selection language ≠ catalog language).
- `catalog-validate`: `packageVersionConflict` across options (same npm name, different version).
- `parseSelectionDocument` keeps `language`; CLI keeps it in its known keys; `canonicalSelection` keeps it only when
  not `java`.
- CLI `generate`: `--language` (optional) else `selection.language` else `java`; default dirs
  `catalog/<lang>`, `templates/<lang>`. `validate` without `--catalog` validates every `catalog/*/catalog.json` folder.
- `harness/compare-trees.mjs <dirA> <dirB>`: compares two generated trees byte-for-byte, ignoring only the
  `catalogVersion` value; exit 1 on any difference.

- [x] Tests first (Vitest): selection without language resolves as Java; `language: 'typescript'` against the Java
  catalog → `languageMismatch`; structure not in `structures` → `unsupportedStructure`; `parseSelectionDocument`
  keeps/omits `language`; canonical selection omits `java`; package conflict detection; CLI picks the catalog dir by
  language.
- [x] Implement; `npm test`, `npm run typecheck`, `npm run catalog:validate` green.
- [x] Byte-identity: generate every Java combo with main 0bd43e5 (`C:\Dev\gen7a-before`) and with the branch
  (`C:\Dev\gen7a-after`); `node harness/compare-trees.mjs` → no difference.
- [x] Commit `Plan 7a: multi-language core`.

### Task 2: TypeScript catalog

**Files:** `catalog/typescript/{catalog.json,changelog.yaml,CHANGELOG.md}`, `catalog/typescript/schema/*`
(copied from Java, plus `packages`), `catalog/typescript/steps/*.yaml` (13 steps of R-T11),
`catalog/typescript/options/**`. Java `option.schema.json` gets the optional `packages` property too (data unchanged).

Options (id → packages, default marked *):
- build: `node-22`, `node-24`* (`@types/node` per major).
- runner: `playwright-test`* (`@playwright/test` 1.65.2 dev, `typescript` 6.0.3 dev).
- web: `playwright-web`* (no extra package; page objects + web example).
- api: `playwright-request`* (built in), `axios`.
- assertions: `zod`, `ajv` (Playwright `expect` listed as a step default).
- data: `faker`.
- config: `dotenv`* .
- logging: `pino`.
- reports: `allure-playwright`, `monocart-reporter` (HTML reporter listed as a step default).
- quality: `eslint` (with `@eslint/js`, `typescript-eslint`, `eslint-plugin-playwright`), `prettier`.
- vcs: `github`*, `gitlab`, `bitbucket`, `azure-repos`.
- ci: `github-actions`, `gitlab-ci`, `jenkins`, `azure-pipelines`, `circleci`, `teamcity`, `bitbucket-pipelines`.
- learning: `tutorial-en`, `tutorial-uk`.

- [x] Test: `fb validate` passes both catalogs; every TS option has `artifacts: []` and `packages` (or none for
  built-ins); en/uk present.
- [x] Write the catalog (texts in en/uk, constraints: `monocart-reporter` and `allure-playwright` may coexist; vcs/ci
  pairing as in Java data).
- [x] Commit `Plan 7a: TypeScript catalog`.

### Task 3: TypeScript generator and core templates

**Files:** `packages/generator/src/typescript/{generate-ts.ts,package-json.ts}`, `templates/typescript/core/**`
(`package.json` is built, not templated; `tsconfig.json`, `playwright.config.ts.hbs`, `.gitignore`, `.nvmrc.hbs`,
`.env.example.hbs`, `.env.{{env}}.hbs`, `README.md.hbs`, `framework-builder.json.hbs`, `demo-sut/**`,
`src/config/env.ts.hbs`, `src/pages/*.ts.hbs`, `src/api/*.ts.hbs`, `tests/web/*.spec.ts.hbs`,
`tests/api/*.spec.ts.hbs`), generator tests and snapshots.

- `buildPackageJson(resolved): string`: name = artifactId, version, private, `type: module`, `engines.node`
  `>=<runtimeVersion>`, scripts `test`, `test:smoke` (`playwright test --grep @smoke`), `lint`/`format` when chosen,
  `typecheck` (`tsc --noEmit`), deps/devDeps sorted by name, exact versions.
- Smoke tests tagged `@smoke` (web: open demo page, log in; api: GET stub, validate); a non-smoke test exists so the
  full run exceeds smoke. `includeExamples: false` → no example specs and `--pass-with-no-tests` in the scripts.
- [x] Tests: package.json content; flags; file list snapshot; ZIP determinism.
- [x] Commit `Plan 7a: TypeScript generator`.

### Task 4: TypeScript option templates

Folders `templates/typescript/<option>` for axios, zod, ajv, faker, dotenv (part of core config), pino,
allure-playwright, monocart-reporter, eslint, prettier, vcs-* (CODEOWNERS / PR template as in Java), tutorial-en/uk.
Each option changes only files it owns (or adds a reporter / script through `package.json` data and the config
template's `has.*` blocks).
- [x] Tests per option (file present, config wired). [x] Commit `Plan 7a: TypeScript options`.

### Task 5: Seven CI templates

`templates/typescript/ci-*`: GitHub Actions, GitLab CI, Jenkins, Azure Pipelines, CircleCI, TeamCity (Kotlin DSL),
Bitbucket Pipelines: setup Node (`.nvmrc` major), `npm ci` or `npm install` (R-T7), `npx playwright install --with-deps
chromium`, `npm run test:smoke`, lint/typecheck when chosen, publish the HTML/Allure/Monocart report as artifact.
- [x] YAML parse tests; Jenkinsfile/TeamCity snapshot tests. [x] Commit `Plan 7a: TypeScript CI`.

### Task 6: Harness for TypeScript combos

`harness/run-harness.mjs` (`runNodeCombo`), `harness/combos/ts-*.json` (Node 22/24, en/uk, reports
allure/monocart/none, each CI, quality on/off, axios/zod/ajv/faker/pino, no-examples). Every TypeScript option is in
some combo (`fb validate` coverage rule).
- [x] Run TypeScript combos locally (`PW_CHANNEL=msedge`), 0 FAIL / 0 SKIP. [x] Commit `Plan 7a: TypeScript harness`.

### Task 7: Wizard language choice

`packages/app`: bundles of every catalog/template tree; language picker; per-language persisted selection;
share/transfer/import carry `language`; preset/starter UI hidden without data; zip-parity test covers `ts-*`
combos; e2e: pick TypeScript, step through, download ZIP, check `package.json`; old Java share link still opens Java.
- [x] Unit + e2e green. [x] Commit `Plan 7a: wizard language choice`.

### Task 8: CI workflows, docs, catalog versions, final verification

- [x] `.github/workflows/catalog-pr.yml` validates every catalog; harness job sets `PW_CHANNEL=chrome` on ubuntu
  (`msedge` on windows).
- [x] Java `catalogVersion` +1 with a changelog entry (`npm run fb -- changelog add …`); TypeScript catalog starts at
  `2026.12.1`.
- [x] Docs: roadmap entry (plan 3a file), `docs/improvements.md` D3 status, `docs/decisions.md` (Ukrainian block
  "План 7a"), README, CONTRIBUTING en/uk (new fields `packages`, catalog `title/order/structures`, how to add a
  language).
- [x] Merge origin/main (ff83746, plan 6b); byte-identity of all 212 Java combos against ff83746.
- [x] Final local: `npm test`, typecheck, catalog:validate, e2e, TypeScript combos.
- [ ] Full Java harness (after asking the user), PR, CI, report per section 2.5 of the hand-off.
