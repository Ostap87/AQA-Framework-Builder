# Plan 3e3: Browser Choice and Browser Matrix in CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the browser-matrix item that plan 3e2 deferred (ruling R-P3 of 3e2):
- a new multi-select wizard step **Browsers** (Chrome, Firefox, Edge, WebKit) after the Web UI step;
- the generated web code starts the browser named by the configuration key `browser.name` (`-Dbrowser.name=firefox`, the environment variable `BROWSER_NAME` or the config file) instead of a hard-coded Chrome;
- with two or more browsers, every generated CI (GitHub Actions, GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI, Jenkins) runs the test job once per browser with the system's own matrix mechanism.

Old selections (no browser chosen) keep Chrome and produce the same CI files; their Java code gains the `browser.name` switch (default `chrome`), see R-P3.

**Architecture:**
- **Catalog data:** step `browsers` (order 5; later steps move one place down) with four options without templates (`depth: wired`, `module: ui`). Each requires a web engine (`requiresAnyOf [playwright, selenium, selenide]`, `fixStep: web`); WebKit conflicts with Selenium and Selenide.
- **Generator:** the browser list is derived by step membership (`option.step === 'browsers'`), sorted chrome, firefox, edge, webkit; empty means `[chrome]`. New context values `browsers`, `defaultBrowser` (the first), `playwrightDeps` (the Playwright install-deps names) and the derived flag `has.browserMatrix` (two or more browsers). No option id enters engine logic.
- **Runtime:** `Config.browserName()` reads `browser.name` through `ConfigLoader` (system property > environment variable `BROWSER_NAME` > config file). The Playwright, Selenium and Selenide factories map it to a browser; Serenity gets it through a JUnit Platform launcher session listener (R-P9).
- **CI:** each matrix cell sets the environment variable `BROWSER_NAME`; artifact names carry the browser.

**Tech Stack:** TypeScript (generator), Handlebars templates, YAML/Kotlin/Groovy CI files, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness; locally `ajv` against the official CI schemas and `teamcity-configs-maven-plugin` for the Kotlin DSL (as in plan 3e2).

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (steps 4 Web UI and 17.2 CI).
- `docs/decisions.md`: the 3e2 rulings block (R-P3 defers the browser matrix to 3e3).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Facts: `docs/research/2026-12-08-plan-3e3-browser-matrix.md` (every source).

## Versions (verified 2026-12-08)

No new library. The browser options carry `version: n/a` like the CI options. Drivers and browsers come from what the projects already use: Playwright downloads Chromium, Firefox and WebKit; Selenium Manager (in Selenium) finds or downloads drivers and Chrome, Firefox and Edge; WebDriverManager (optional) resolves drivers only.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-08"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.13 → **2026.12.14** (once).
- Generated files end with a final newline; CI files validate against the official schemas where one exists.
- Harness smoke counts of existing combos stay the same.

## Rulings

- **R-P1 — scope.** 3e3 ships the browser choice, the `browser.name` key in every engine and the matrix in all seven CIs. Not in scope: a matrix over operating systems or Java versions (rejected in 3e2), Safari/WebDriver on macOS, remote grids (Selenium Grid, BrowserStack, Sauce Labs), mobile browsers, and running only the UI tests per browser (the whole suite runs in each cell; API tests repeat). *Cost if wrong:* a later plan for grids or a UI-only split.
- **R-P2 — a separate step, opt-in, no default.** `browsers` is its own multi-select step (order 5) rather than options of the Web UI step, because Web UI options are engines and the step's "several engines" logic counts them. No option is the default, so an API-only project has no invalid selection and old selections keep their meaning: nothing chosen = Chrome. The matrix is therefore opt-in: it appears only with two or more browsers. *Cost if wrong:* moving four options to another step.
- **R-P3 — one `browser.name` key.** The name is `browser.name`, not `browser`: in HOCON (the typesafe-config option) `browser = "x"` and the existing `browser.headless` cannot coexist (the second turns `browser` into an object), and `ConfigLoader` maps `browser.name` to the environment variable `BROWSER_NAME`. Values `chrome`, `firefox`, `edge`, `webkit`; default = the first chosen browser (chrome when none). Playwright: chrome → bundled Chromium (unchanged), firefox → Firefox, webkit → WebKit, edge → Chromium with channel `msedge` (the installed Microsoft Edge). Selenium: `ChromeDriver`/`FirefoxDriver`/`EdgeDriver`, with WebDriverManager per browser when chosen. Selenide: `Configuration.browser`. Serenity: `webdriver.driver`, set from `browser.name` by a launcher session listener (R-P9). An unsupported value fails with a message naming the allowed ones. The factories switch on the key in every web project (also without the Browsers step), so `-Dbrowser.name=firefox` works everywhere; the config file gets `browser.name=<default>` in web projects. *Cost if wrong:* small template changes.
- **R-P4 — WebKit is Playwright-only.** Selenium has no WebKit driver outside Safari on macOS; `webkit` `conflictsWith [selenium, selenide]` (`fixStep: web`). Serenity implies Selenium. *Cost if wrong:* a disabled card.
- **R-P5 — native matrix per CI.** Two or more browsers: GitHub `strategy.matrix` (`fail-fast: false`), GitLab `parallel:matrix`, Azure `strategy.matrix`, CircleCI `matrix.parameters` on a job parameter, Bitbucket a `parallel` group with one step per browser (no native matrix), TeamCity the `matrix` build feature (`env.BROWSER_NAME`), Jenkins declarative `matrix` with a `BROWSER_NAME` axis. Each cell sets the environment variable `BROWSER_NAME`; artifact names carry the browser (GitHub upload-artifact v4+ rejects duplicate names). Code checks and Sonar are not multiplied. TMS uploads in the GitHub workflow run per cell (one run per browser). *Cost if wrong:* a per-CI template fix.
- **R-P6 — Playwright system libraries and Edge.** The `install-deps` step lists the Playwright browsers of the chosen set (chrome/edge → chromium, firefox, webkit; default `chromium`, unchanged). With Edge, the cell installs Microsoft Edge with `playwright install msedge` when `microsoft-edge-stable` is missing (GitHub and Azure Ubuntu images include it; the cimg images do not). The install script uses apt and sudo; whether it works in the cimg images is NOT VERIFIED. *Cost if wrong:* Edge cells fail on Docker CIs until the image has Edge.
- **R-P7 — Jenkins.** With the matrix the pipeline uses `agent none` and gives every stage (and every matrix cell) its own `agent any`, because cells sharing one workspace would overwrite each other's results. Each cell publishes its JUnit results and archives its reports; the Allure Jenkins plugin runs per cell (aggregation NOT VERIFIED). Without a matrix the Jenkinsfile is unchanged. *Cost if wrong:* one Jenkinsfile restructure.
- **R-P8 — validation.** Unit tests parse every CI file and check the matrix only with two or more browsers. Locally: `ajv` against the official schemas (GitLab, Azure with task inputs checked separately, Bitbucket, CircleCI, GitHub), TeamCity `settings.kts` compiled against the public DSL (the `matrix` feature is in the core DSL), Jenkins NOT VERIFIED (no schema; no Jenkins server). Smoke of generated projects runs locally with a non-default browser. No pipeline runs on its service. *Cost if wrong:* a first-run error, fixed in the template.
- **R-P9 — Serenity through a launcher session listener.** `serenity.conf` cannot take the browser from `browser.name`. Serenity loads it with `ConfigFactory.parseFile(...).resolveWith(ConfigFactory.systemProperties())`, so environment variables never resolve. With typesafe-config 1.4.5, the chain `driver = chrome` / `driver = ${?BROWSER_NAME}` / `driver = ${?browser.name}` throws `ConfigException$BugOrBroken` ("replace in parent not possible"); Serenity then uses the unresolved file and fails with "Unsupported driver type: # unresolved merge". Both were reproduced locally in jshell and in the harness. Serenity also builds Chrome options for a Chromium browser when the config file has no W3C `browserName`, so Edge failed with a `ClassCastException`. A `browserName` system property does not help: the capabilities come from the HOCON tree only.
  - **The fix:** `tests.support.SerenityBrowser` is a JUnit Platform `LauncherSessionListener`, registered through `META-INF/services`. It runs before any engine starts.
  - It sets `webdriver.driver` from `Config.browserName()`, unless `-Dwebdriver.driver` is given.
  - It sets Serenity's `environment` to the same name, unless one is given. That selects the browser's `environments.<name>.webdriver.capabilities` section of `serenity.conf`, which holds `browserName` (`MicrosoftEdge` for Edge) and the headless arguments.
  - Sources: `EnvironmentSpecificConfiguration.getConfig`, `W3CCapabilities` and `ChromiumOptionsBuilder` in serenity-core (https://github.com/serenity-bdd/serenity-core).
  - *Cost if wrong:* one listener and one conf template.

## Review Focus

- Old selections: CI files byte-identical; Java changes only through R-P3.
- `$\{{ matrix.browser }}` and CircleCI `<< parameters.browser >>` survive rendering; TeamCity has no stray `${`.
- Every matrix cell sets `BROWSER_NAME`; no duplicate artifact names.
- Constraint states have reasons and `fixStep`.

## Tasks

### Task 1: Research

- [x] `docs/research/2026-12-08-plan-3e3-browser-matrix.md`: browser selection per engine, matrix syntax per CI, images and installed browsers, NOT VERIFIED facts.

### Task 2: Catalog

**Files:** `catalog/java/steps/browsers.yaml`, `catalog/java/steps/*.yaml` (order +1 from api), `catalog/java/options/browsers/{chrome,firefox,edge,webkit}.yaml`, `catalog/java/catalog.json`, `packages/cli/test/real-catalog.test.ts`, generator tests with step lists.

- [x] Failing tests: real catalog has the step and four options; WebKit is disabled with Selenium; a browser without a web engine is disabled with `fixStep: web`.
- [x] Implement; run `npx vitest run packages/cli`.

### Task 3: Generator and templates

**Files:** `packages/generator/src/{generate,render}.ts`, `templates/java/core/**` (Config, config files, README), `templates/java/config-typesafe/**`, `templates/java/web-{playwright,selenium,selenide}/**`, `templates/java/bdd-serenity/**`, `templates/java/ci-*/**`, `packages/generator/test/generate-browsers.test.ts`.

- [x] Failing tests: context values; factories per browser; config key; matrix in each CI only with two or more browsers; artifact names; Playwright deps; Edge install; old selection unchanged.
- [x] Implement; run `npx vitest run packages/generator`.
- [x] Commit.

### Task 4: Local validation

- [x] Schema validation of each CI file with a matrix; TeamCity compile; smoke with `-Dbrowser.name=firefox|webkit|edge` (Playwright), `firefox|edge` (Selenium, Selenide, Serenity).

### Task 5: Harness

- [x] New combos; repository CI installs the Playwright libraries of all three browsers; full harness 0 FAIL, 0 SKIP.

### Task 6: Docs

- [x] Roadmap (3e3 done; next 3g), `docs/decisions.md`, `docs/catalog-verification.md`, `README.md`.

## Self-review

- Spec coverage: the 3e2 deferral (browser matrix) and the "browsers" criterion of the Web UI step are now real choices.
- No option id in engine logic; the generator derives the list by step membership.
- Every ruling has a cost if wrong; unverified facts are marked and listed as known limits.

## Execution notes

- Commits: `9ad94f4` (plan and research), `c414cbc` (browsers step, `browser.name` key, matrices in seven CI templates,
  tests), `cec5ea4` (Jenkinsfile template had a duplicated Sonar block — found while validating the matrix output),
  `2ec0a16` (Serenity listener, browser combos, CI installs all Playwright browsers), then the docs commit.
- Serenity finding: `${?BROWSER_NAME}` substitutions in `serenity.conf` break typesafe-config inside Serenity
  (`ConfigException$BugOrBroken`), and a `browserName` system property does not reach `W3CCapabilities`, which reads
  only the HOCON tree; Edge then failed with ChromeOptions → EdgeOptions `ClassCastException`. Fixed by R-P9
  (per-browser `environments` sections plus a launcher session listener that sets `webdriver.driver` and `environment`).
- Schemas: GitHub Actions, GitLab CI, CircleCI and Bitbucket Pipelines outputs valid against the SchemaStore schemas;
  Azure Pipelines checked with the 3e2 script; TeamCity `settings.kts` compiled with the DSL Maven plugin (matrix
  feature). Jenkins matrix not run (no server).
- Local non-default browser runs: Playwright multi-module with `webkit` and `edge`; Selenium/Selenide (JDK 17) with
  `edge`; Serenity with `edge` (sysprop and `BROWSER_NAME`) and `firefox` — all smoke suites passed.
- Full harness on `2ec0a16` (later commits are docs only) with real JDK 17/21/25 and `HARNESS_REQUIRE_ALL=1`: 114 PASS, 0 SKIP, 0 FAIL, run in three batches (67 + 33 + 14). Mid-run `*.github.io` became unreachable from the workstation, so WebDriverManager failed to look up the chromedriver version (`googlechromelabs.github.io` timeouts) in two combos; the run was stopped, and the remaining WebDriverManager combos were rerun with `WDM_CHROMEDRIVERVERSION` pinned to the cached driver (harness environment only, no project change). `npm test` — 1553 tests; `npm run typecheck` clean; app e2e 45/45; PR CI green.
