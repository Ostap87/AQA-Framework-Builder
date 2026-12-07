# Plan 3f2: Comparison Tiers 2 and 3, Starters and Build Time Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish what ruling R-P1 of plan 3f moved here:
- **A3 tier 2:** GitHub metrics (stars, archived, last push, latest release) in the option comparison table, collected at authoring time into the catalog, never fetched by the browser;
- **A3 tier 3:** sourced per-step criteria (every value has its own source URL and check date) in the comparison table;
- **a Mobile + API starter** — deferred (R-P1: the catalog has no Mobile step);
- **approximate build time** in the complexity panel, measured by the harness and labelled approximate with its basis.

Generated projects do not change (apart from the catalog version stamp): everything here is wizard data and UI.

**Architecture:**
- **Tier 3 is catalog data.** A step declares `criteria: [{ id, label{en,uk}, kind: boolean|number|list|text }]`; an option gives `criteria: { <id>: { value, note?{en,uk}, source (https), verifiedAt } }`. `validateCatalog` checks that every option criterion is declared by its step and that the value matches the kind (`criterionValueMatches`).
- **Tier 2 is a generated catalog file.** An option names its repository (`githubRepo: owner/name`); `catalog/java/metrics.json` holds one entry per repository. `fb metrics` (CLI, Node, token from `GITHUB_TOKEN`/`GH_TOKEN`) writes it; the static app only reads it. `validateCatalog` requires an entry for every `githubRepo` and no orphan entries.
- **Build time is a generated catalog file.** `run-harness.mjs` records the first smoke run of every passed combo in `<out>/timings.json`; `harness/build-times.mjs` classifies the combos with the engine's `complexity` and writes `catalog/java/build-time.json` (min, median, max per level). The engine's `buildTimeFor(buildTime, level)` is pure.
- Both loaders (CLI `loadCatalogFromDir`, app `catalogFromFiles`) read the two optional files; the bundle-parity test keeps them identical. Nothing in the generator reads them.

**Tech Stack:** TypeScript (engine, CLI, React app), JSON Schema (ajv), GitHub REST API (`GET /repos/{owner}/{repo}`, `GET /repos/{owner}/{repo}/releases/latest`), Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (A3, A5, step 5 Mobile).
- `docs/decisions.md`: the 3f rulings block (R-P1 moves this scope here), the plan 4 block (R-P1: GitHub metrics belong to 4b, the scheduled part).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Research: `docs/research/2026-12-06-plan-3f-wizard-features.md` (A3 tiers, starters, build time).

## Facts (verified 2026-12-07)

### Tier 3 criteria

| Step | Criterion (kind) | Option | Value | Source |
|---|---|---|---|---|
| runner | Minimum Java (number) | `junit6` | 17 | https://docs.junit.org/6.1.3/overview.html |
| runner | | `junit5` | 8 | https://docs.junit.org/5.14.5/overview.html |
| runner | | `testng` | 11 | https://raw.githubusercontent.com/testng-team/testng/master/README.md |
| runner | Parallel execution (text) | `junit6`, `junit5` | opt-in (`junit.jupiter.execution.parallel.enabled`), sequential by default | https://docs.junit.org/6.1.3/writing-tests/parallel-execution.html, https://docs.junit.org/5.14.5/writing-tests/parallel-execution.html |
| runner | | `testng` | thread pools with policies (method or class per thread) | https://testng.org/ |
| web | Built-in auto-waiting (boolean) | `playwright` | yes (actionability checks before every action) | https://playwright.dev/java/docs/actionability |
| web | | `selenide` | yes (smart waiting, 4 s default) | https://selenide.org/documentation/selenide-vs-selenium.html |
| web | | `selenium` | no (implicit wait 0 by default; explicit waits) | https://www.selenium.dev/documentation/webdriver/waits/ |
| web | Browsers (list) | `playwright` | Chromium, Firefox, WebKit, Chrome, Edge | https://playwright.dev/java/docs/browsers |
| web | | `selenide` | Chrome, Firefox, Edge, Safari, Internet Explorer | https://selenide.org/javadoc/current/com/codeborne/selenide/Configuration.html#browser |
| web | | `selenium` | Chrome, Edge, Firefox, Internet Explorer, Safari | https://www.selenium.dev/documentation/webdriver/browsers/ |
| reports | Needs a server (boolean) | `allure`, `allure3` | no (`serve`/`open` are a local preview) | https://allurereport.org/docs/how-it-works/ |
| reports | | `reportportal` | yes (server-side services, usually Docker) | https://raw.githubusercontent.com/reportportal/reportportal/master/README.md |
| reports | | `extentreports` | no (optional Klov server; being sunset for ChainTest) | https://raw.githubusercontent.com/extent-framework/extentreports-java/master/Readme.md |
| reports | | `chaintest` | no (optional ChainLP server) | https://github.com/anshooarora/chaintest |
| reports | Report output (text) | each of the five | static HTML / web dashboard (see the option YAML) | the same pages |

Add-on options of these steps (`selenium-jupiter`, `stagehand`, `webdrivermanager`, `allure-cucumber`, `aspectj`, `reportportal-log4j`, `reportportal-logback`) are not compared ("not compared" in the table). The ReportPortal documentation site returned 403 and extentreports.com was unreachable, so their READMEs on GitHub are the sources.

### Tier 2 metrics

- `GET /repos/{owner}/{repo}` gives `stargazers_count`, `archived`, `pushed_at` and `html_url`; `GET /repos/{owner}/{repo}/releases/latest` gives the latest non-draft, non-prerelease release (404 when there is none) — https://docs.github.com/en/rest/repos/repos#get-a-repository, https://docs.github.com/en/rest/releases/releases#get-the-latest-release.
- A renamed repository answers (through a redirect) with its new `full_name`; `fb metrics` lists it as "renamed (update githubRepo)". The first run found three: `lviggiano/owner` → `matteobaccan/owner`, `square/okhttp` → `lysine-dev/okhttp`, `square/retrofit` → `lysine-dev/retrofit` (confirmed with `gh api`); the catalog now names the new repositories.
- Run 2026-12-07: 118 of 144 options name a repository, 96 distinct repositories, none archived. The other 26 are built-in features, Maven plugins outside GitHub or products without a public repository (shown as "not on GitHub").

### Build time

- `run-harness.mjs` times the first `mvnw -B -q test -Psmoke -Denv=dev` of every combo (compile and smoke tests, wall clock including the Maven start). The local Maven repository is shared by all combos and was already filled by earlier runs, so downloads are mostly excluded. Measured values: see `catalog/java/build-time.json` and the execution notes.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing. No network in unit tests (the GitHub client is injected).
- The catalog is data. No option id appears in engine logic.
- The browser never calls the GitHub API and needs no token (the privacy e2e test keeps passing: no request outside the app origin).
- Every criterion value has an `https` source and a `verifiedAt`; unverifiable facts are not entered.
- `catalogVersion` 2026.12.12 → **2026.12.13** (once).
- Generated output of every harness combo is byte-identical to the 3e2 branch apart from the catalog version stamp.

## Rulings

- **R-P1 — Mobile + API starter deferred.** A starter is a harness combo of existing options (R-P6 of plan 3f); the catalog has no Mobile step (spec step 5: Appium 3 + java-client 10, Android/iOS, `MobileDriverFactory`), so the starter would need a whole new step, templates and an emulator-free smoke strategy. New roadmap item **3g** (Mobile step and the Mobile + API starter). *Cost if wrong:* none now; 3g adds one starter file.
- **R-P2 — tier 2 is authoring-time data.** Option field `githubRepo` (`owner/name`); `catalog/java/metrics.json` = `{ collectedAt, source, repositories: { <owner/name>: { url, stars, archived, pushedAt, latestRelease: { tag, publishedAt } | null } } }`, keys sorted, dates as `YYYY-MM-DD`. Written only by `fb metrics [--write] [--catalog <dir>] [--today <date>]` with `GITHUB_TOKEN`/`GH_TOKEN`: it reports renamed and archived repositories and writes nothing if any request fails or the catalog with the new metrics does not validate. The table shows "GitHub (as of <collectedAt>)", so the date travels with the numbers. Plan **4b** schedules the command and turns archived repositories into review items. *Cost if wrong:* one JSON file and one command; the format is versionless and additive.
- **R-P3 — tier 3 scope.** Criteria for three steps where the differences are documented facts: runner (minimum Java, parallel execution), web (built-in auto-waiting, browsers), reports (needs a server, output). Opinions ("easier", "faster") and benchmarks are excluded. Other steps are deferred (improvement, no plan number): each needs its own sourced facts. *Cost if wrong:* more criteria are data only.
- **R-P4 — build time.** Per complexity level (Lean/Moderate/Heavy of R-P8 of plan 3f): min, median and max seconds of the first smoke run of the harness combos of that level, rounded to whole seconds, with the command, the host and a basis text (en, uk). The complexity panel shows "Approximate build time: about N s (measured A to B s on K harness combos of this level)" and the basis. Measured on one Windows developer machine with a warm Maven cache; dependency, Docker image and browser downloads are excluded and said so. A level without combos shows nothing. *Cost if wrong:* rerun `harness/build-times.mjs`.
- **R-P5 — one catalog bump** to `2026.12.13`.

## Review Focus

- No GitHub call from the app; `metrics.json` and `build-time.json` are bundled like the YAML.
- Every criterion value has a source link; add-on options say "not compared", never an empty cell.
- The build time is never shown without "Approximate" and its basis.
- Old catalogs without `criteria`, `metrics` or `buildTime` render the table and panel as before (optional data).

## Tasks

### Task 1: Harness timings and version bump

**Files:** `harness/run-harness.mjs`, `catalog/java/catalog.json`, tests that pin the catalog version.

- [x] `smokeSeconds` of the first smoke run per combo; `<out>/timings.json` with command and host.
- [x] `catalogVersion` 2026.12.13; save hashes of all generated combo outputs as the byte-identity baseline.

### Task 2: Tier 3 criteria

**Files:** `packages/engine/src/{types,catalog-validate}.ts`, `catalog/java/schema/{step,option}.schema.json`, `catalog/java/steps/{runner,web,reports}.yaml`, the options of those steps, `packages/engine/test/catalog-validate.test.ts`, `packages/cli/test/real-catalog.test.ts`.

- [x] Failing tests: undeclared criterion, wrong kind, non-https source are errors; the real catalog gives every main option of the three steps every criterion.
- [x] Implement; commit.

### Task 3: Tier 2 metrics

**Files:** `packages/cli/src/metrics/{github,command}.ts`, `packages/cli/src/main.ts`, `catalog/java/schema/metrics.schema.json`, `catalog/java/metrics.json`, `githubRepo` in option YAML, `packages/cli/src/fs-catalog.ts`, `packages/app/src/data/catalog-bundle.ts`, `packages/cli/test/metrics-command.test.ts`.

- [x] Failing tests (fake client): dry run prints, `--write` writes sorted JSON, renamed and archived repositories are reported, a failed request writes nothing; validation requires coverage and no orphans.
- [x] Implement; run for real; fix the renamed repositories; commit.

### Task 4: Build time

**Files:** `packages/engine/src/build-time.ts`, `packages/engine/test/build-time.test.ts`, `harness/build-times.mjs`, `catalog/java/schema/build-time.schema.json`, `catalog/java/build-time.json`.

- [x] Failing tests: median of odd/even samples, rounding, empty levels left out, `buildTimeFor` of a missing level.
- [x] Implement; generate `build-time.json` from the full harness run; commit.

### Task 5: Wizard UI

**Files:** `packages/app/src/components/{CompareTable,ComplexityPanel,StepView}.tsx`, `packages/app/src/i18n/ui.ts`, `packages/app/src/styles.css`, `packages/app/test/components/wizard-3f2.test.tsx`, `packages/app/e2e/wizard.spec.ts`.

- [x] Failing tests: criteria columns with value, note, source link and check date; "not compared"; GitHub column with stars, release, archived and "not on GitHub"; no extra columns without data; build time with its basis, absent without data.
- [x] E2E: the Web UI comparison shows "Built-in auto-waiting", "GitHub (as of …)" and a source link; the Project step shows the approximate build time. The a11y test of the open comparison covers the new columns.

### Task 6: Verification

- [x] Full harness (0 FAIL, 0 SKIP); generated outputs byte-identical to the baseline; `npm test`, `npm run typecheck`, `npm run app:e2e`.

### Task 7: Docs

- [x] Roadmap (3f2 done; 3g added; next 4b, 3e3), `docs/decisions.md` (3f2 block, known limits), `docs/improvements.md`, `README.md`.

## Self-review

- Spec coverage: A3 tiers 2 and 3 (tier 3 for three steps, R-P3), A5 build time (R-P4); the Mobile + API starter is deferred with a roadmap item (R-P1).
- No option id in engine logic; criteria, repositories and timings are data; the engine helper is pure.
- Every fact has a source; numbers that depend on time carry their date (`collectedAt`, `measuredAt`, `verifiedAt`).

## Execution notes

- Commits: `6b13a30` (timings, catalog 2026.12.13), `edaada3` (tier 3 criteria, schemas), `97144ec` (`fb metrics`, `githubRepo`, `metrics.json`), `ed0b5dc` (UI, engine `buildTimeFor`, `harness/build-times.mjs`), `14d2763` (e2e), then the measured `build-time.json` and these docs.
- Deviations: the first real `fb metrics` run found three renamed repositories (`lviggiano/owner` → `matteobaccan/owner`, `square/okhttp` and `square/retrofit` → `lysine-dev/…`); the catalog names the new ones.
- Harness: started at `6b13a30`; the catalog-data commits landed while it ran, which does not matter for the generated projects (below). Real JDKs 17/21/25, `HARNESS_REQUIRE_ALL=1`: **111 PASS, 0 SKIP, 0 FAIL** (Docker runs not enabled, as in earlier plans). No new combo.
- Byte identity: SHA-256 of every file of all 111 generated combos after the bump (`6b13a30`) and at the final head — 111/111 identical.
- Build time (`catalog/java/build-time.json`, 2026-12-07, win32-x64, 22 CPUs): Lean 7 combos 6/8/10 s (min/median/max), Moderate 100 combos 8/18/72 s, Heavy 4 combos 33/67/106 s. Unit tests ran at the same time for part of the run, so some values are slightly high.
- `npm test` 1513 tests, `npm run typecheck` clean, `npm run app:e2e` 44/44 (Edge channel).
