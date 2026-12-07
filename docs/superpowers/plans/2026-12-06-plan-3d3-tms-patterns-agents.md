# Plan 3d3: TMS, Patterns and AGENTS.md Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add three things to the wizard:
- **Test management** (spec step 13.3, off by default);
- **Patterns & architecture** (spec step 16), first slice;
- an **`AGENTS.md` / `CLAUDE.md`** option for the generated project.

Every allowed combination still builds, passes smoke offline (every TMS stays switched off until the user supplies credentials) and passes the enforcer's dependency convergence.

**Architecture:**
- **New wizard steps.**
  - `tms` (order 13, single, not required, no default).
  - `patterns` (order 14, multi, not required).
  - `ci` moves from order 13 to 15.

  Option ids do not change, so saved selections and share links stay valid.
- **TMS options come in two kinds.**
  - **Reporter libraries** (`qase`, `xray`): a test-scoped Maven artifact plus a config file under `src/test/resources`. They are wired the way `reportportal` is: module `core`, `requiresAnyOf` runner variants, and `conflictsWith [cucumber, serenity]`.
  - **Upload-only integrations** (`zephyr-scale`, `testrail`, `allure-testops`): no Maven artifact. With `github-actions` selected, the CI template gains a guarded upload step. The generated README documents the same command for any other CI.

  Every CI step runs only when its secret is present (`if: env.X != ''`), so a fresh repository's workflow stays green.
- **Patterns** are templates only (no artifacts):
  - `page-factory` switches the Selenium page objects to `@FindBy` + `PageFactory.initElements`;
  - `object-mother` adds `UserMother` on top of `TestDataFactory`, with a smoke test;
  - `agents-md` (default on) emits `AGENTS.md` plus a `CLAUDE.md` that imports it.

  The generated README gets an "Architecture and patterns" section that names the layers and every pattern the project already uses.
- **Derived flags** in `generate.ts`: `has.tms` (any TMS option) plus camel-case aliases (`zephyrScale`, `allureTestops`, `pageFactory`, `objectMother`, `agentsMd`). Templates test only `has.<flag>`.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness, GitHub Actions YAML.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`: §5.2–5.6 and steps 13.3 / 16.
- `docs/decisions.md`: step 13.3 ("Інтеграція з TMS"), step 16 ("Патерни та архітектура"), G8, G11, G13, the 3d2 rulings block (R-P1 moves this scope here).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Facts: `docs/research/2026-12-06-plan-3d3-tms.md` (including its addendum against catalog 2026.12.7) and `docs/research/2026-12-06-plan-3d3-patterns-agents-md.md`. Every version below was re-checked on Maven Central / GitHub / PyPI on 2026-12-06.

## Versions (verified 2026-12-06)

| Option id | Step | Variants / artifacts | Scope, depth, notes |
|---|---|---|---|
| `qase` | tms | **4.1.67** `io.qase:qase-junit5-reporter`, requiresAnyOf `[junit5, junit6]`. **4.1.67** `io.qase:qase-testng-reporter`, requiresAnyOf `[testng]`. | test, wired. Released 2026-11-30 (6 days, not held back). Pins (managedOnly): `org.projectlombok:lombok` 1.18.48 compile (same as the existing pin; Qase brings 1.18.34 compile) and `org.json:json` 20260814 (Qase brings 20231013, which has CVE-2023-5072). The remaining pins are measured by the harness (Task 2). Apache-2.0. Qase reads `QASE_*` env (and `-DQASE_*`, not `-Dqase.*`); its built-in default is `mode=off`, so no `qase.config.json` is generated (placeholder interpolation in that file is NOT VERIFIED; research R-P4). |
| `xray` | tms | **1.1.0** `app.getxray:xray-junit-extensions`, requiresAnyOf `[junit6]`. **0.12.0**, requiresAnyOf `[junit5]`. | test, wired. 1.1.0 released 2026-10-15. Upload: `app.getxray:xray-maven-plugin` **0.11.3** (2026-03-20), CI only. Annotations `app.getxray.xray.junit.customjunitxml.annotations.{XrayTest,Requirement}` (checked in both jars). EPL-2.0. |
| `zephyr-scale` | tms | none | wired (CI upload). The Zephyr Scale Cloud REST API `POST /v2/automations/executions/junit` with a zip of Surefire XML. Proprietary SaaS. |
| `testrail` | tms | none | wired (CI upload). `trcli` **1.16.0** (PyPI, 2026-10-30), `parse_junit` with a quoted glob (README "Using Glob Patterns"). Proprietary SaaS. |
| `allure-testops` | tms | none | wired (CI upload). `allurectl` **2.24.3** (GitHub release 2026-11-19, asset `allurectl_linux_amd64`). requiresAnyOf `[allure, allure3]`. Proprietary SaaS. |
| `page-factory` | patterns | none | templates. `selenium-support` 4.54.0 is already transitive through `selenium-java` 4.54.0 (checked in its POM). requiresAnyOf `[selenium]`. |
| `object-mother` | patterns | none | templates. |
| `agents-md` | patterns | none | templates, **default**, module root. |

CI actions reused from the existing workflow: `actions/checkout@v7`, `actions/setup-java@v6`. Added: `actions/setup-python@v7` (latest v7.1.0, 2026-10-22) for `trcli`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` / `here.<optionId>`. The new derived flag `tms` is a list of option ids in `generate.ts`, like the existing `utilities` list.
- Every new option YAML has:
  - `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …"), each in `en` and `uk`;
  - `verifiedAt: "2026-12-06"`;
  - `sourceUrls` (Maven Central metadata or the official release page);
  - `license.spdx` and `pricing`;
  - `docsUrl`.

  Summaries and details never name a class that ends in `Test`, `Factory` or `Page` unless such a template file exists (`real-catalog.test.ts` rule).
- G8: a disabled option has a reason (en and uk), a `fixStep` and, where one exists, `alternatives`. A ⚠ warning uses `warnWith` with a reason.
- **Versions:** an artifact that already has a pin keeps the pin's version and scope: lombok 1.18.48 compile, commons-lang3 3.22.0, error_prone_annotations 2.53.0, kotlin-stdlib 2.3.21, jetbrains annotations 26.1.0, slf4j-api 2.0.20. Otherwise `pom.ts` throws ("requested in versions" / "with scope"). Releases one or two days old are held back (G11 precedent).
- **Defaults:**
  - Only `agents-md` gets `default: true`.
  - Saved selections, share links and harness combos are explicit and do not change, except that `harness/combos/defaults-multi.json` gains `patterns: [agents-md]` so that it keeps matching `defaultSelection()`.
- **Generated projects:**
  - English only, no secrets, no real hosts.
  - TMS credentials come from environment variables or CI secrets only.
  - Every TMS is off by default: Qase's built-in `mode=off`, the Xray report is written locally only, and the CI steps are guarded by their secret.
  - Layers stay `tests → steps → pages / api / db → core`.
- **Quality bar:**
  - Every harness combo passes `mvnw test -Psmoke -Denv=dev` offline, including the enforcer.
  - Every new combo has an `expect` block measured from the harness output.
  - The browser ZIP stays byte-identical to the CLI ZIP.
- `catalogVersion` becomes `2026.12.8`, once, in Task 1.
- **Local host:**
  - Set `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'` and `$env:JAVA_HOME_17_X64=$env:JAVA_HOME`. Java 25 combos SKIP locally; CI verifies them.
  - Run the harness as `node harness/run-harness.mjs <combo...>`.
  - E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the author is the repo-local identity (never change git config), and every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1 (scope):** 3d3 covers:
  - the TMS step (five options);
  - the patterns step with `page-factory`, `object-mother` and `agents-md`;
  - the generated README section "Architecture and patterns".

  Plan **3d4** gets:
  - Screenplay (Serenity-only; it needs the Serenity BDD steps rewritten to tasks/questions);
  - the default patterns the research found missing: Page Component, test-data Builder, a steps layer for classic, Decorator;
  - a read-only list of default patterns in the wizard.

  Repository/DAO is not an option, because every relational DB choice already emits it. Reason: five TMS options with CI wiring plus three pattern options already make eight tasks. Cost if wrong: one more plan.
- **R-P2 (TMS step):** TMS is a separate wizard step (`tms`, order 13, before CI), single-select, with no default. Teams use one TMS, and two reporters would write two result streams. The spec numbers it 13.3 under CI, but the CI template must react to the choice and the wizard shows one select per step. Cost if wrong: making it multi later is one YAML field (`select: multi`) plus combos.
- **R-P3 (Qase):**
  - Offered for JUnit 5/6 (`qase-junit5-reporter` 4.1.67 passed on JUnit 6 in the research) and TestNG.
  - `conflictsWith [cucumber, serenity]`:
    - the Qase Cucumber 7 reporter breaks Cucumber 8.1.0 runs even with Qase off (research addendum);
    - Serenity has no Qase reporter.

    The alternative is `allure-testops`.
  - JUnit: the extension registers itself through `junit.jupiter.extensions.autodetection.enabled=true`, added to the existing `junit-platform.properties` under `has.qase`.
  - TestNG: the reporter's listener is registered through its service loader. If the harness shows otherwise, register it on the base class.

  Cost if wrong: a disabled card for Cucumber users who would accept a broken run (none would).
- **R-P4 (Xray):**
  - JUnit 5/6 only. TestNG is disabled (G8): `xray-testng-extensions` 0.5.0 pulls JUnit 4.10, and the catalog has no `exclusions` support. `conflictsWith [cucumber, serenity]` for the same base-class reason as ReportPortal; the alternatives are `zephyr-scale` and `testrail`.
  - The listener is registered through `META-INF/services/org.junit.platform.launcher.TestExecutionListener` and writes to `target/xray-reports`.
  - Upload goes through `xray-maven-plugin` 0.11.3 in CI only (invoked by coordinates, never added to the POM), so an offline build never resolves it.

  Cost if wrong: TestNG users pick Zephyr Scale/TestRail instead.
- **R-P5 (upload-only TMS):** Zephyr Scale, TestRail and Allure TestOps add no dependency. Their CI step:
  1. runs after the tests with `if: always() && env.<TOKEN> != ''`;
  2. collects every module's `target/surefire-reports/TEST-*.xml` (Allure TestOps instead wraps the test command with `allurectl watch`).

  They do not require `github-actions`: without it, the README carries the commands. The Zephyr Scale Java listener is JUnit 4 only, so it is not used. Cost if wrong: a user without GitHub Actions copies the command by hand (documented).
- **R-P6 (not offered):**
  - Azure Test Plans: it is fed by `PublishTestResults@2` in Azure Pipelines, and there is no Azure Pipelines CI option yet. It is deferred to the plan that adds Azure Pipelines.
  - Zephyr Essential (Squad): different API, low share.

  Both go into the decisions.md known limits. Cost if wrong: two more options later; ids are free.
- **R-P7 (Page Factory):** `page-factory` requiresAnyOf `[selenium]`, `fixStep: web` (Selenide and Playwright have their own locator models; Page Factory is Selenium API). The Selenium `LoginPage` switches from `By` constants to `@FindBy` fields with `PageFactory.initElements(driver, this)`. `BasePage` gains a `visible(WebElement)` overload. Proxies re-find the element on every call, so `StaleElementReferenceException` behaviour is unchanged. Selenium's own docs discourage Page Factory, so the option carries no default, and `details` says so. Cost if wrong: one template branch to remove.
- **R-P8 (Object Mother):** `UserMother` lives in `core/data` next to `TestDataFactory` and returns named personas (`standard()`, `admin()`, `withEmail(...)`) built on `TestDataFactory.user()`. A smoke test sits in `tests/data` for JUnit and TestNG. With Cucumber/Serenity there is no runner test folder, so the class is emitted and documented without a test. Cost if wrong: a test-less helper in BDD projects.
- **R-P9 (AGENTS.md):**
  - `agents-md` is on by default and lives in the patterns step (module root).
  - It emits `AGENTS.md` (commands, layout, layers, conventions and do/don't, with no library versions so that it does not rot; ≤ 8 KiB, pinned by a test) and `CLAUDE.md` with the single import line `@AGENTS.md` plus a one-line note.

  Cost if wrong: moving the option to another step later breaks old share links that carry `patterns=agents-md`.
- **R-P10 (holdbacks):** No release used here is one or two days old. Qase 4.1.67 is six days old and not held back; 4.1.66 is the fallback if the harness fails. Cost if wrong: a catalog bump at the next G9 check.
- **R-P11 (CI-only steps are not run by the harness):** The harness compiles and runs the project. It never runs the generated workflow. The upload steps are pinned by generator tests (YAML parses, the steps exist with their guards). The commands come from the official READMEs, and a real upload is NOT VERIFIED (it needs SaaS accounts). Cost if wrong: a broken upload step only when a team adds its secret; the guard keeps every other run green.

## Review Focus

1. **Off by default.** No TMS option may reach the network in `mvnw test -Psmoke`:
   - Qase's built-in `mode=off`;
   - the Xray listener only writes XML;
   - no upload plugin is in the POM.

   Pinned by the offline harness combos (Task 7).
2. **Convergence with Qase.** Qase brings lombok, jackson, okhttp/kotlin, gson, commons-lang3 and junit-platform-launcher. Every Qase combo passes `dependencyConvergence`, and the pins reuse existing versions. Pinned in Task 2 by generator tests and combos `tms-qase-junit6-single` and `tms-qase-testng-multi`.
3. **`junit-platform.properties`.** It stays one file (two templates with the same path throw). Autodetection is enabled only with Qase. Pinned in Task 2.
4. **Workflow YAML.** With every TMS variant, the generated `tests.yml` parses as YAML. The `${{ }}` expressions are escaped correctly. Secrets are mapped to `env` once, and every upload step is guarded. Pinned in Tasks 3–4 by a YAML-parse test.
5. **Old selections.** A 3d2-era selection (no `tms`, no `patterns`) generates exactly what it generated before, apart from the catalog version. Pinned in Task 1.

---

### Task 1: Steps `tms` and `patterns`, CI order, catalog version

**Files:**
- Create: `catalog/java/steps/tms.yaml`, `catalog/java/steps/patterns.yaml`.
- Modify:
  - `catalog/java/steps/ci.yaml` (order 15);
  - `catalog/java/catalog.json` (`2026.12.8`);
  - the tests that pin step lists, orders or the version: `packages/cli/test/real-catalog.test.ts`, `packages/generator/test/generate-{core,data,reports}.test.ts`.
- Test: `packages/generator/test/generate-tms.test.ts` (create).

- [ ] **Step 1:** Failing tests.
  - The real catalog has steps `…, utilities 12, tms 13, patterns 14, ci 15`.
  - A 3d2-era selection (`harness/combos/utilities-processors-extent-junit6-single.json`) generates the same paths as before.
- [ ] **Step 2:** Add the step YAMLs ("Test management" / "Управління тестами"; "Patterns & architecture" / "Патерни та архітектура"), the CI order and the version.
- [ ] **Step 3:** `npm test`, `npm run typecheck`.
- [ ] **Step 4:** Commit together with Task 2 (`real-catalog.test.ts` requires every step file to be backed by an option, so the `tms` step lands with `qase`; the `patterns` step lands with Task 5).

### Task 2: Qase reporter (JUnit 5/6, TestNG)

**Files:**
- Create:
  - `catalog/java/options/tms/qase.yaml`;
  - `templates/java/tms-qase/src/test/java/{{packagePath}}/tests/reporting/QaseLinkedTest.java.hbs` (a `@QaseId(1)` / `@QaseTitle` example; JUnit and TestNG branches).
- Modify:
  - `templates/java/runner-jupiter/src/test/resources/junit-platform.properties.hbs` (autodetection under `has.qase`);
  - `packages/generator/src/generate.ts` (`tms` flag).
- Test: `generate-tms.test.ts` (artifacts per runner, pins, the properties line, disabled with cucumber/serenity).

- [ ] Tests → implement → harness `tms-qase-junit6-single`, `tms-qase-testng-multi` → add pins the enforcer asks for → commit `feat(tms): Qase reporter, off by default`.

### Task 3: Xray (JUnit 5/6)

**Files:**
- Create:
  - `catalog/java/options/tms/xray.yaml`;
  - `templates/java/tms-xray/src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener.hbs`;
  - `templates/java/tms-xray/src/test/resources/xray-junit-extensions.properties.hbs`;
  - `templates/java/tms-xray/src/test/java/{{packagePath}}/tests/reporting/XrayLinkedTest.java.hbs` (`@XrayTest`, `@Requirement` on a trivial check).
- Modify: `templates/java/ci-github-actions/.github/workflows/tests.yml.hbs` (collect + `xray:import-results` step).
- Test: the generator test (variants by JUnit version, TestNG disabled, CI step guarded, YAML parses).

- [ ] Tests → implement → harness `tms-xray-junit6-single`, `tms-xray-junit5-multi` → commit `feat(tms): Xray JUnit extensions and CI import`.

### Task 4: Upload-only TMS — Zephyr Scale, TestRail, Allure TestOps

**Files:**
- Create: `catalog/java/options/tms/{zephyr-scale,testrail,allure-testops}.yaml`.
- Modify:
  - `tests.yml.hbs` (three guarded steps, with `allurectl watch` wrapping the test command);
  - `templates/java/core/README.md.hbs` ("Test management" section for all five options);
  - `generate.ts` (`zephyrScale` and `allureTestops` flags, camel-case aliases for Handlebars).
- Test: the generator test (each step present only with its option; YAML parses; allure-testops disabled without Allure).

- [ ] Tests → implement → harness `tms-allure-testops-junit5-single` (compile/run unaffected; TestRail and Zephyr Scale change only the workflow and README) → commit `feat(tms): Zephyr Scale, TestRail and Allure TestOps uploads in CI`.

### Task 5: Page Factory and Object Mother

**Files:**
- Create:
  - `catalog/java/options/patterns/{page-factory,object-mother}.yaml`;
  - `templates/java/patterns-object-mother/src/main/java/{{packagePath}}/core/data/UserMother.java.hbs`;
  - the runner-jupiter / runner-testng `tests/data/UserMotherTest.java.hbs` (under `has.object-mother`).
- Modify:
  - `templates/java/web-selenium/.../pages/{LoginPage,BasePage}.java.hbs` (`has.page-factory` branch);
  - `README.md.hbs` ("Architecture and patterns" section).
- Test: `packages/generator/test/generate-patterns.test.ts` (create).

- [ ] Tests → implement → harness `patterns-page-factory-junit6-single`, `patterns-object-mother-testng-multi` → commit `feat(patterns): Page Factory and Object Mother options`.

### Task 6: AGENTS.md / CLAUDE.md

**Files:**
- Create:
  - `catalog/java/options/patterns/agents-md.yaml` (default);
  - `templates/java/agents-md/AGENTS.md.hbs`;
  - `templates/java/agents-md/CLAUDE.md.hbs`.
- Modify: `harness/combos/defaults-multi.json`.
- Test: `generate-patterns.test.ts`:
  - the size is ≤ 8192 bytes for a large selection;
  - no version numbers;
  - `CLAUDE.md` contains `@AGENTS.md`;
  - single vs multi commands.

- [ ] Tests → implement → harness `defaults-multi` → commit `feat(patterns): AGENTS.md and CLAUDE.md for coding agents`.

### Task 7: Harness and full verification

- [ ] Measure the `expect` blocks of every new combo from real output.
- [ ] Run the full harness (0 FAIL), `npm test`, `npm run typecheck` and the e2e (the wizard now has 15 steps).
- [ ] Commit `test(harness): plan 3d3 combos`.

### Task 8: Docs and decisions

- [ ] `docs/decisions.md`:
  - the 3d3 rulings block;
  - steps 13.3/16 statuses;
  - "Відкладені відомі обмеження (план 3d3)".
- [ ] `docs/catalog-verification.md`: the 3d3 versions and sources.
- [ ] `README.md` and the roadmap entry for 3d3 (3d4 added).
- [ ] Commit `docs: plan 3d3 decisions, verification and roadmap`.

## Self-review (done while writing)

- Every option has a task. Every ruling names a cost. CI-only behaviour is marked NOT VERIFIED (R-P11).
- No ids are renamed, and only `ci`'s order changes. The engine stays generic over steps.

## Execution notes (2026-12-06)

- Tasks 1-4 landed in one commit (`871fb2d`): the TMS step file needs its options, and the CI and README sections are shared by all five options. Tasks 5-6 landed in one commit (`6a95d66`) for the same reason (the `patterns` step file and the README section); the harness combos of Task 7 were committed with the task they cover.
- R-P8 as built: `UserMotherTest` lives in the runner templates (`runner-jupiter`, `runner-testng`) under `has.objectMother`, so BDD projects get `UserMother` without a test. In multi-module projects the test is copied into every tests module, like the other runner examples.
- R-P9 as built: the Claude Code memory docs (code.claude.com/docs/en/memory) say recent versions read `AGENTS.md` themselves, older ones read only `CLAUDE.md`, and an `@AGENTS.md` import never loads the file twice, so the import line stays.
- Measured `expect` counts: `tms-qase-junit6-single` 28, `tms-qase-testng-multi` 79, `tms-xray-junit6-single` 28, `tms-xray-junit5-multi` 94, `tms-allure-testops-junit5-single` 25, `patterns-page-factory-junit6-single` 33, `patterns-object-mother-testng-multi` 100; `defaults-multi` stays 100 with `patterns: [agents-md]`.
