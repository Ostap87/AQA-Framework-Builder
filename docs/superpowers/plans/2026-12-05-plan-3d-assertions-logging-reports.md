# Plan 3d: Assertions, Logging, Reports and retries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the catalog steps Assertions, Logging and Reports, and add retries, so that every allowed combination still passes smoke with no external services.
- **Assertions** (spec step 9): Google Truth next to AssertJ; a soft-assertion helper in `BaseTest` for every runner. Hamcrest stays transitive with REST Assured.
- **Logging** (spec step 12): Log4j 2 next to Logback; for both, a log file per test, the test log attached to the report, and log levels per environment through configuration.
- **Reports** (spec step 13.1–13.2): Allure Report 2 (default) and Allure Report 3 as report runtimes over the same results; ReportPortal (agent and config only); ExtentReports ⚠ and ChainTest ⚠ (G13); page source on failure; Playwright trace and video kept for failed tests only (accepted addition).
- **Retries** (spec step 14 part C, pulled forward because traces depend on it): JUnit Pioneer, TestNG `IRetryAnalyzer`, Surefire `rerunFailingTestsCount`.

**Architecture:**
- **Shared support, generated for every project:** `core.reporting.ArtifactPaths` names failure artifacts and log files: a safe file name, plus one file per attempt (`<name>.zip`, `<name>-2.zip`, ...). That keeps every failed retry attempt's evidence.
- **Logging:** both backends keep the SLF4J API and the MDC key `testName`. A test-side `tests.support.TestLog` starts and finishes the per-test log for every runner hook (JUnit extension, TestNG `BaseTest`, Cucumber/Serenity `Hooks`). `core.logging.LogLevels` sets the base package level from the config key `log.level`, so the existing `ConfigLoader` precedence applies (`-D` > env > `.env` > file). Per-test files come from Logback `SiftingAppender` / Log4j 2 `RoutingAppender` keyed on the MDC key `testLogFile`.
- **Reports:** the Allure adapters stay in the `allure` option. `allure3` only switches the report runtime of `allure-maven` (`reportVersion`). ReportPortal, ExtentReports and ChainTest register on `BaseTest` (extension / listener) and are disabled with BDD. Failure evidence goes to files under `target/` and to Allure when Allure is selected.
- **Playwright:** `PlaywrightFactory` starts tracing (and video recording) for every context. `closeContext()` saves the trace/video when the test was marked failed and discards them otherwise. The trace is saved per attempt; "on first retry" has no Java equivalent.
- **Retries** get a new wizard step `utilities` (spec step 14), which 3d2 fills with the remaining utilities. One retry mechanism per project.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`: §2 (the quality bar: smoke passes with no real product), §5.2–5.4, §6, §7 (Release 1 vs Release 2: TMS is Release 2).
- `docs/decisions.md`: steps 9, 12, 13, 14 (part C), G8, G10–G14, "Результати G9 → Крок 13–14" and the 3b2/3c/3c2 re-check blocks.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`, the 3d entry and the accepted addition on Playwright trace/video and retries.
- Facts: `docs/research/2026-12-05-plan-3d-versions.md`. Every number below comes from it.

## Versions (verified on Maven Central / npm 2026-12-05; copy the URLs from the research doc into `sourceUrls`)

| Option id | Variants | Artifacts / facts |
|---|---|---|
| `truth` | current 1.4.5 | `com.google.truth:truth`, scope test; Java 8; Apache-2.0. Brings guava 33.4.3-android, error_prone 2.41.0, junit:junit 4.13.2, asm 9.8. |
| `log4j2` | current 2.26.1, previous 2.25.6 (LTS line) | `org.apache.logging.log4j:log4j-bom` (import), `log4j-slf4j2-impl` and `log4j-core` (compile, `bomManaged`), `org.slf4j:slf4j-api` 2.0.20 (compile, as in `slf4j-logback`). Java 8; Apache-2.0 AND MIT. Log4j 1.x is not offered. |
| `allure` (existing) | unchanged: 3.1.1 (JUnit 6, TestNG), 2.35.6 (JUnit 5) | Name becomes "Allure Report 2". Report runtime pinned: `allure-maven` 3.2.0 `reportVersion` **2.46.2** (Allure 2 commandline, JRE only). `verifiedAt` → 2026-12-05. |
| `allure3` | current 3.33.0, `artifacts: []`, requiresAnyOf `[allure]` | npm `allure` 3.33.0 (Node.js ≥ 22.18, Apache-2.0). `allure-maven` provisions its own Node.js into `.allure/`; no Node.js install is needed. Sets `reportVersion` 3.33.0. |
| `reportportal` | 5.5.8 requiresAnyOf `[junit5, junit6]`; 5.6.8 requiresAnyOf `[testng]` | `com.epam.reportportal:agent-java-junit5` / `agent-java-testng`, scope test; Java 11; Apache-2.0; `pricing: free` (the server is step 18). |
| `reportportal-logback`, `reportportal-log4j` | hidden; 5.4.0 | `com.epam.reportportal:logger-java-logback` / `logger-java-log4j`, scope test. |
| `extentreports` | current 5.1.2, `status: deprecated` (G13 ⚠ "being sunset") | `com.aventstack:extentreports`, scope test; Java 11; Apache-2.0. Pins (managedOnly): `org.projectlombok:lombok` 1.18.48 and `com.google.code.gson:gson` 2.15.0 (= the `gson` option). |
| `chaintest` | 1.0.12 requiresAnyOf `[junit5]` (`chaintest-junit5`); 1.0.12 requiresAnyOf `[testng]` (`chaintest-testng`); `status: deprecated` (G13 ⚠) | `com.aventstack`, scope test; Java 11; Apache-2.0. No release or commit since 2025-03-28; no JUnit 6 module; brings Azure Storage and AWS S3 SDKs (~100 jars, test scope). |
| `junit-pioneer` | current 2.3.0, requiresAnyOf `[junit5]` | `org.junit-pioneer:junit-pioneer`, scope test; Java 11; EPL-2.0. 3.0.0-RC1 (JUnit 6) is a pre-release and is not offered. |
| `testng-retry` | current 7.12.0 (the TestNG version), `artifacts: []`, requiresAnyOf `[testng]` | Generated `RetryAnalyzer extends org.testng.util.RetryAnalyzerCount`. |
| `surefire-rerun` | current 3.6.1 (the Surefire version), `artifacts: []` | `pom/root/surefire.xml`: `<rerunFailingTestsCount>2</rerunFailingTestsCount>`. Docs: supported for JUnit 5 and TestNG. |

Facts that decide the design:
- The enforcer's `dependencyConvergence` skips scope `test`. Checked with enforcer 3.7.0: Truth, the ReportPortal agents and ChainTest give 0 errors at test scope and 1, 2 and 22 at compile scope. Every report adapter and assertion library is declared `scope: test`.
- **Generated projects build Allure 3 today.** `allure-maven` 3.x without `reportVersion` uses Allure 3 3.33.0. Task 8 pins Allure 2 for the default `allure` option, as `decisions.md` 13.1 requires.
- No `agent-java-cucumber8` and no `agent-java-junit6` exist. ChainTest has no JUnit 6 module, and `chaintest-junit5` brings `logback-classic` at compile scope.
- Playwright Java 1.65.2 API, checked with `javap`:
  - `context.tracing().start(new Tracing.StartOptions().setScreenshots(true).setSnapshots(true).setSources(false))`;
  - `tracing().stop(new Tracing.StopOptions().setPath(p))` saves the trace, and `tracing().stop()` discards it;
  - `Browser.NewContextOptions.setRecordVideoDir(Path)` records video;
  - `page.video().saveAs(Path)` / `.delete()` are valid after `context.close()`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data: no option id may appear in engine logic. Templates test only `has.<flag>` / `here.<optionId>`. A new derived flag goes only into the flag map in `packages/generator/src/generate.ts`. Main templates in multi-module projects have no `here.*`, so use `has.*` there.
- Every new or changed option YAML has:
  - `summary` (≤ 3 sentences) and `details`, each in `en` and `uk`;
  - `verifiedAt: "2026-12-05"`;
  - `sourceUrls` (Maven Central metadata at minimum; npm registry for `allure3`);
  - `license.spdx` and `pricing`.

  Hidden options carry the same fields.
- G8: an incompatible option is disabled with a reason (en and uk), a `fixStep` and, where one exists, `alternatives`. G13: `extentreports` and `chaintest` are `status: deprecated` with a ⚠ `deprecatedNote` (en and uk).
- **Steps and order:**
  - a new `catalog/java/steps/utilities.yaml`: id `utilities`, `order: 12`, title "Utilities" / "Утиліти", `select: multi`, `required: false`;
  - `ci` moves to 13. All other orders are unchanged: `assertions` 7, `logging` 10 (single), `reports` 11 (multi).
- **Exclusive choices:**
  - one retry mechanism per project: `junit-pioneer`, `testng-retry` and `surefire-rerun` are pairwise `conflictsWith`;
  - one logging backend per project (the step is `select: single`).
- **Defaults:**
  - no new `default: true`; `allure`, `assertj` and `slf4j-logback` stay the defaults;
  - `defaults-*.json` combos change only through the new generated tests and files.
- **Generated projects:**
  - English only.
  - Layers stay `tests → steps → pages / api / db → core`. `ArtifactPaths` and `LogLevels` live in `core`. Runner hooks, `TestLog`, attachments and listeners live in the tests (`src/test`), because report adapters are test scope.
  - No secrets and no real hosts in any file. ReportPortal keys are empty in `reportportal.properties` and come from `RP_*` environment variables or `-Drp.*`; `rp.enable=false` is the file default.
- **Quality bar:**
  - For every harness combo, `.\mvnw.cmd test -Psmoke -Denv=dev` and `./mvnw test -Psmoke -Denv=dev` pass with no external services, no Docker and no ReportPortal server.
  - Every combo has an `expect` block. A task that adds a smoke test to every project re-measures every combo and updates every `expect` block from the harness output.
  - The browser ZIP stays byte-identical to the CLI ZIP.
- `catalogVersion` becomes `2026.12.6`, once, in Task 1. It is a counter, not a date.
- **Local host:**
  - Set `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'` and `$env:JAVA_HOME_17_X64=$env:JAVA_HOME`. Java 25 combos SKIP locally.
  - Run the harness as `node harness/run-harness.mjs <combo...>`.
  - E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the author is the repo-local identity (never change git config), and every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1:** Allure Java stays on 3.1.1 / 2.35.6. 3.2.0 reached Central on 2026-12-04, one day before this plan, so it is not the most-used version (G11). Moving to it would also re-measure every combo. Cost if wrong: one catalog bump through the G9 check.
- **R-P2:** 13.3 TMS integrations move to plan 3d2. The spec (§7) puts TMS in Release 2, most integrations are CLIs or REST imports rather than Java artifacts, and 3d already has eleven implementation tasks. Cost if wrong: 3d2 grows by about two tasks.
- **R-P3:** `allure3` is a report-runtime switch that requires `allure`. The adapters stay in `allure` because both generators read the same `allure-results`. Cost if wrong: move the adapters into a hidden option that both options auto-include.
- **R-P4:** the runtime versions 2.46.2 and 3.33.0 live in `PLUGIN_VERSIONS` next to `allureMaven`, because they configure a plugin, not a dependency. The `allure3` variant version mirrors 3.33.0, and a test pins that the two are equal. Cost if wrong: two places to bump.
- **R-P5:** Hamcrest gets no option. It stays transitive with REST Assured (2.2 with 6.3.0, 3.0 with 7.0.0), and the README says so. Cost if wrong: a hidden option later.
- **R-P6:** `BaseTest.softly(...)` uses AssertJ `SoftAssertions` when AssertJ is selected. Otherwise it uses the runner's own grouping: JUnit `assertAll`, TestNG `SoftAssert`. Truth's `Expect` is a JUnit 4 rule. Cost if wrong: the helper's signature changes.
- **R-P7:** log levels per environment come from the config key `log.level` and are applied at runtime by `LogLevels`. The default environment uses `DEBUG`; the others use `INFO`. Not from the XML, so that `-D` > env > `.env` > file holds. Cost if wrong: an XML-property approach later.
- **R-P8:** one log file per test attempt, `target/logs/tests/<name>[-n].log`. Each one is attached to Allure for every test, passed or failed, and `run.log` stays. Cost if wrong: attach on failure only.
- **R-P9:** trace and video use `retain-on-failure` by default through the config keys `playwright.trace` and `playwright.video` (`off` | `on` | `retain-on-failure`). There is no "on-first-retry". Cost if wrong: video `off` by default if CI time suffers.
- **R-P10:** retries live in a new step `utilities` (spec step 14), which 3d2 extends. Cost if wrong: move three options.
- **R-P11:** one retry mechanism per project.
  - JUnit Pioneer works only with JUnit 5: it is disabled with JUnit 6 (only an RC exists) and with TestNG.
  - Pioneer and the TestNG analyzer are opt-in per test.
  - Surefire re-run is global, with count 2 in the root `pluginManagement`.

  Cost if wrong: a global TestNG transformer later.
- **R-P12:** the generated `RetryExampleTest` (smoke, examples only) fails its first attempt in the JVM and passes on the retry. With Playwright, the retry checks that the first attempt's trace, screenshot and page source were kept. Cost if wrong: drop the deliberate first failure.
- **R-P13:** `surefire-rerun` with Cucumber or Serenity is allowed with a warning (`warnWith`), because re-running scenarios is not verified. There is no BDD retry example. Cost if wrong: disable it or verify it later.
- **R-P14:** ReportPortal works with JUnit 5 and TestNG, and with JUnit 6 under a ⚠ warning. It is disabled with Cucumber and Serenity: there is no Cucumber 8 agent, and the Cucumber 7 agent is not offered. Cost if wrong: a hidden `agent-java-cucumber7` variant for JUnit 5.
- **R-P15:** ExtentReports and ChainTest are disabled with BDD. ChainTest is also disabled with JUnit 6 (no module) and with Log4j 2 (`chaintest-junit5` brings `logback-classic`). No Maven `exclusions` support is added. Cost if wrong: generic exclusions in `MavenArtifact`.
- **R-P16:** report adapters stay `scope: test`, and no convergence pins are added for them unless the harness fails. Pins that are added copy existing pin values (guava 33.8.0-jre, error_prone 2.53.0, gson 2.15.0). Cost if wrong: one pin per runtime clash.
- **R-P17:** page source, test log and trace/video go to files under `target/`, and to Allure when it is selected. BDD hooks also attach the page source to the scenario. ReportPortal gets logs through its appender. Extent and ChainTest get only results. Cost if wrong: more attachment bridges.
- **R-P18:** HTTP request/response attachments stay REST-Assured-only (existing). The Allure modules for OkHttp, Java HttpClient and others are not added in 3d. Cost if wrong: one hidden option per client.
- **R-P19:** `TestLog` is shared through a template folder `logging-common` that both logging options list. The generator already emits each folder once. Cost if wrong: duplicated templates.

## Review Focus

1. **A retried test keeps the evidence of each failed attempt.** Attempt 1 fails and attempt 2 passes: the trace, video, screenshot, page source and log of attempt 1 still exist under distinct names, and attempt 2 leaves no trace or video. Pinned in Task 1 by `ArtifactPathsTest` (distinct paths) and in Task 7 by the Playwright `RetryExampleTest`.
2. **Test names that are not file names.** Cucumber scenario names, `@DisplayName` text and parameterised names can contain `/ : " * ? < > |` and spaces. They must produce valid, distinct files on Windows and Linux, and the MDC still shows the readable name. Pinned in Task 1 (`ArtifactPathsTest.safeNameReplacesCharactersIllegalInFileNames`) and Task 3 (BDD combo).
3. **No ReportPortal server, no secrets.** A project with ReportPortal passes smoke offline. `reportportal.properties` has `rp.enable=false` and no key, endpoint value or host, and `RP_ENABLE=true` plus `RP_*` turn it on. Pinned in Task 9 by `ReportPortalConfigTest` and the offline harness combos.
4. **Log level precedence.** `-Dlog.level=TRACE` beats `LOG_LEVEL` and the file value for one run, and the level of the base package logger really changes with Logback and with Log4j 2. Pinned in Tasks 3 and 4 by `LoggingSmokeTest.systemPropertyOverridesTheFileLevel`.
5. **Old selections.** A saved selection with no `utilities` key and the old `reports: [allure]` still loads. It generates the same files as before, except:
   - the new support classes and smoke tests;
   - `log.level` in the config files;
   - the pinned Allure 2 runtime (`reportVersion`);
   - the catalog version stamp.

   Pinned in Task 1 and Task 8.

---

### Task 1: Step `utilities`, catalog version, the `logging` flag and `ArtifactPaths`

**Files:**
- Create:
  - `catalog/java/steps/utilities.yaml`;
  - `templates/java/core/src/main/java/{{packagePath}}/core/reporting/ArtifactPaths.java.hbs`;
  - `ArtifactPathsTest.java.hbs` under `runner-jupiter` and `runner-testng`, in `src/test/java/{{packagePath}}/tests/reporting/`, tagged smoke, in the runner style. Place it next to the existing `tests/data/*Test` templates.
- Modify:
  - `catalog/java/steps/ci.yaml` (order 13) and `catalog/java/catalog.json` (`2026.12.6`);
  - `packages/generator/src/generate.ts`: the derived flag `logging`, true when `slf4j-logback` or `log4j2` is selected;
  - every template that tests `has.slf4j-logback`: `BaseTest` ×2, `FrameworkSmokeTest` ×2, `TestNameMdcExtension`, the Cucumber and Serenity `Hooks`, and `core/README.md.hbs`. Each switches to `has.logging`; the output is byte-identical for today's selections;
  - re-verified YAML (`verifiedAt` 2026-12-05, `sourceUrls` from the research doc, `details` unchanged unless a fact changed): `assertj.yaml`, `slf4j-logback.yaml`, `allure.yaml`, `allure-cucumber.yaml`, `aspectj.yaml`.
- Test: `packages/generator/test/generate-reports.test.ts` (new); the step-order test in `generate-data.test.ts`.

**Interfaces (produces):**
- `ArtifactPaths.safeName(String testName): String`:
  - every character outside `[A-Za-z0-9._-]` becomes `_`;
  - the result is cut to 120 characters;
  - blank input gives `"test"`.
- `ArtifactPaths.next(String kind, String testName, String extension): Path`:
  - returns `target/<kind>/<safeName>.<extension>`, or `<safeName>-2.<extension>`, `-3`, … when the file exists;
  - creates the parent directories and reserves the path atomically (`Files.createFile`), so parallel threads and retry attempts never share a path;
  - `kind` may contain `/` (for example `logs/tests`).
- The flag `has.logging`.

- [ ] **Step 1: Write failing generator tests.**
  - The step order is `build, runner, approach, web, api, db, assertions, data, config, logging, reports, utilities, ci`, and `utilities` is optional multi-select with en and uk titles.
  - `defaults-multi` generates `core/reporting/ArtifactPaths.java` and an `ArtifactPathsTest.java` in each tests module.
  - Review Focus 5: a selection without a `utilities` key resolves. Without examples, its file list equals today's list plus `ArtifactPaths.java` and `ArtifactPathsTest.java`.
  - The generated `framework-builder.json` carries `2026.12.6`.
- [ ] **Step 2:** Run `npx vitest run packages/generator/test/generate-reports.test.ts packages/generator/test/generate-data.test.ts` and confirm it FAILs.
- [ ] **Step 3: Implement.** The generated `ArtifactPathsTest` asserts:
  - `safeNameReplacesCharactersIllegalInFileNames`: `safeName("Login / \"admin\": ok?")` equals `"Login____admin___ok_"`, and `safeName(" ")` equals `"test"`;
  - `nextNeverReturnsTheSamePathTwice`: two calls for the same kind and name return `.../X.zip` and `.../X-2.zip`, both exist, and the test deletes them;
  - `kindMayBeNested`: `next("logs/tests", "A.b", "log")` ends with `logs/tests/A.b.log` (the file separator is normalised).
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck`.
  - `app:e2e`: the wizard shows the empty Utilities step the way it shows empty steps today.
  - Full harness (`ArtifactPathsTest` is new in every project): update every `expect` block from the output.
- [ ] **Step 5: Commit** `feat(engine): Utilities step, logging flag and per-attempt artifact paths`.

### Task 2: Assertions — Google Truth and soft assertions in `BaseTest`

**Files:**
- `catalog/java/options/assertions/truth.yaml`. Its pins (managedOnly): guava 33.8.0-jre and error_prone_annotations 2.53.0, identical to the existing pins (R-P16).
- `BaseTest.java.hbs` under `runner-jupiter` and `runner-testng`.
- `tests/assertions/SoftAssertionsExampleTest.java.hbs` and, with `has.truth`, `tests/assertions/TruthExampleTest.java.hbs`, in both runner folders. Both are smoke and are generated only with `project.includeExamples` and without `has.bdd`.
- README: an "Assertions" section stating the libraries, the `softly` helper and Hamcrest (R-P5).

**Interfaces (produces), `BaseTest.softly`:**
- with `has.assertj`: `protected static void softly(Consumer<SoftAssertions> checks)`, which calls `SoftAssertions.assertSoftly(checks)`;
- JUnit without AssertJ: `protected static void softly(Executable... checks)`, which calls `Assertions.assertAll(checks)`;
- TestNG without AssertJ: `protected static void softly(Consumer<SoftAssert> checks)`, which runs `checks` on a new `SoftAssert` and then calls `assertAll()`.

- [ ] **Step 1: Write failing tests.**
  - Resolve: `truth` alone gives `com.google.truth:truth` 1.4.5 at scope test.
  - Generator: `BaseTest.java` contains `SoftAssertions.assertSoftly` with `assertj`, `assertAll` with `junit6` + `truth` only, and `SoftAssert` with `testng` + `truth` only.
  - Generator: `TruthExampleTest.java` exists only with `truth`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - `SoftAssertionsExampleTest.collectsEveryFailureBeforeReporting` checks three config values (`Config.env()`, `Config.baseUrl()`, `Config.timeoutSeconds() > 0`) in one `softly` call.
  - A second test, `reportsAllFailedChecksTogether`, runs `softly` with two failing checks inside `assertThrows` (TestNG: `expectThrows`) and asserts the error message names both.
  - `TruthExampleTest` uses `assertThat(Config.env()).isEqualTo(...)` and `assertThat(list).containsExactly(...)`.
  - `truth.yaml` `details` covers:
    - Truth's soft assertions (`Expect`) are a JUnit 4 rule;
    - Truth brings JUnit 4 4.13.2 onto the test classpath;
    - when to choose it over AssertJ.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `assertions-truth-junit6-single` (truth only, REST Assured, for the hamcrest overlap);
    - new `assertions-truth-assertj-testng-multi`;
    - `junit5-selenium-java17-single`.
  - Then the full harness (the soft example is new in every classic project with examples), updating every `expect` block.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): Google Truth and soft assertions in BaseTest`.

### Task 3: Logging — per-test log files, levels per environment, the test log in the report (Logback)

**Files:**
- `templates/java/logging-common/` (R-P19):
  - `src/test/java/{{packagePath}}/tests/support/TestLog.java.hbs`;
  - `src/test/java/{{packagePath}}/tests/logging/LoggingSmokeTest.java.hbs` (smoke), with the JUnit and TestNG variants branching on `has.jupiter`.
- `templates/java/logging-logback/src/main/java/{{packagePath}}/core/logging/LogLevels.java.hbs`.
- `logback-test.xml.hbs`: a `SiftingAppender` on MDC `testLogFile`.
- `Config.java.hbs`: `logLevel()`.
- `{{env}}.properties.hbs` and the Typesafe `.conf`: `log.level`.
- The callers: `TestNameMdcExtension`, TestNG `BaseTest`, the Cucumber and Serenity `Hooks`. They call `TestLog.start` / `TestLog.finish` instead of using MDC directly.
- `slf4j-logback.yaml` (`templates: [logging-logback, logging-common]`, `summary`/`details` updated).
- README "Logging".
- The CI artifact paths are unchanged: `**/target/logs/` already covers the new files.

**Interfaces:**
- Consumes `ArtifactPaths` (Task 1) and `Config` / `ConfigLoader` (existing).
- Produces:
  - `Config.logLevel(): String`: the key `log.level`, default `"INFO"`.
  - `LogLevels.apply(): void`: sets the level of the logger named after the base package to `Config.logLevel()`. It can be called again, and the latest value wins.
  - `LogLevels.currentLevel(): String`: the effective level of that logger, upper case.
  - `TestLog.start(String testName): void`:
    - puts MDC `testName` (readable) and `testLogFile` (`ArtifactPaths.next("logs/tests", testName, "log")` as a string);
    - calls `LogLevels.apply()` once per JVM.
  - `TestLog.finish(): void`:
    - closes the per-test appender (Logback `ClassicConstants.FINALIZE_SESSION_MARKER`);
    - with `has.allure`, attaches the file as "Test log" (`text/plain`), using the Allure call style each line already uses in `ScreenshotOnFailure`;
    - removes both MDC keys.
  - `TestLog.currentFile(): Path`.

**Steps:**
- [ ] **Step 1: Write failing generator tests.**
  - Every `config/<env>.properties` contains `log.level=`: `DEBUG` for the default environment, `INFO` for the others. The Typesafe `.conf` has the same key.
  - `logback-test.xml` contains `SiftingAppender` and `testLogFile`.
  - `TestLog.java` contains an Allure attachment only with `allure`.
  - Without a logging option, no `TestLog.java`, `LogLevels.java` or `LoggingSmokeTest.java` is generated.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** The generated `LoggingSmokeTest` asserts:
  - `levelComesFromTheEnvironmentConfig`: `LogLevels.currentLevel()` equals `Config.logLevel()` upper-cased;
  - `systemPropertyOverridesTheFileLevel` (Review Focus 4): set `log.level=TRACE`, call `apply()`, assert `TRACE`; in `finally`, clear the property and call `apply()`;
  - `eachTestWritesItsOwnLogFile`: log a line with a random UUID and assert that `TestLog.currentFile()` exists and contains the UUID (flush is immediate);
  - Review Focus 2 for BDD: the Cucumber hook passes `scenario.getName()` unchanged to `TestLog.start`, and the file name comes from `safeName`.
- [ ] **Step 4: Verify.**
  - Harness:
    - `defaults-multi`;
    - `testng-selenium-java17-single`;
    - `bdd-cucumber-junit6-playwright-multi`;
    - `bdd-serenity-junit6-selenium-single`;
    - `config-typesafe-junit6-single`;
    - `minimal-junit6-single` (no logging, if that is what it selects; check the file).
  - Then the full harness (`LoggingSmokeTest` is new in every project with logging), updating every `expect` block.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(templates): per-test log files, per-environment log levels and the test log in Allure`.

### Task 4: Log4j 2 option

**Files:**
- `catalog/java/options/logging/log4j2.yaml`: `templates: [logging-log4j2, logging-common]`.
- `templates/java/logging-log4j2/`:
  - `src/test/resources/log4j2-test.xml.hbs`: console, `target/logs/run.log` (not appended), and a `RoutingAppender` on `${ctx:testLogFile}` with an `IdlePurgePolicy`. The pattern matches the Logback one, including `%X{testName}`.
  - `src/main/java/{{packagePath}}/core/logging/LogLevels.java.hbs`: `Configurator.setLevel(basePackage, Level.toLevel(value))`.
- `slf4j-logback.yaml` and `log4j2.yaml` `details` name each other as the alternative.

**Interfaces:** consumes `TestLog`, `LogLevels.apply()` / `currentLevel()` and `Config.logLevel()` from Task 3, unchanged. `TestLog.finish()` closes nothing for Log4j 2; the purge policy does it.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `log4j2` gives the import of `log4j-bom` 2.26.1, plus `log4j-slf4j2-impl` and `log4j-core` (compile, no version), plus `slf4j-api` 2.0.20.
  - Resolve: the `previous` variant is 2.25.6.
  - Resolve: `log4j2` and `slf4j-logback` cannot both be selected (single-select step).
  - Generator: `log4j2-test.xml` exists and `logback-test.xml` does not.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** `details` covers:
  - 2.26.x is the "latest" line and 2.25.x the LTS line (bug and security fixes only);
  - the 2.17.1 floor;
  - with POI 6.0.0 and the `previous` variant, `log4j-api` is managed to 2.25.6.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `logging-log4j2-junit6-single`;
    - new `logging-log4j2-testng-multi`;
    - new `logging-log4j2-cucumber-junit5-single`;
    - new `logging-log4j2-excel-junit6-single` (with `data-excel`, for the POI `log4j-api` alignment).
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): Log4j 2 logging backend`.

### Task 5: Failure attachments — page source, and screenshots per attempt

**Files:**
- The three `ScreenshotOnFailure.java.hbs` (Playwright, Selenium, Selenide) and the Cucumber/Serenity `Hooks.java.hbs`.
- `templates/java/ci-github-actions/.github/workflows/tests.yml.hbs` (artifact path `**/target/page-sources/`).
- README "Reports" (a "Failure evidence" list).

**Interfaces:**
- Consumes `ArtifactPaths.next` and `safeName` (Task 1).
- On failure, the screenshot goes to `ArtifactPaths.next("screenshots", name, "png")` and the page source to `ArtifactPaths.next("page-sources", name, "html")`:
  - Playwright: `page.content()`;
  - Selenium: `driver.getPageSource()`;
  - Selenide: `WebDriverRunner.source()`.

  With `has.allure`, both are attached ("Screenshot on failure", "Page source" `text/html`). In BDD hooks, the page source is also attached to the scenario (`scenario.attach(bytes, "text/html", "Page source")`).
- JUnit: `ScreenshotOnFailure` becomes an `AfterTestExecutionCallback`. It runs before `@AfterEach` while the page is open, and it sees `context.getExecutionException()` also when a retry extension turned the failure into an abort (Task 7).
- TestNG keeps `IInvokedMethodListener.afterInvocation` with `result.getThrowable() != null`.

**Steps:**
- [ ] **Step 1: Write failing generator tests.**
  - `ScreenshotOnFailure.java` for each engine contains the engine's page-source call and `ArtifactPaths.next("page-sources"`.
  - The JUnit variant implements `AfterTestExecutionCallback`.
  - The CI workflow lists `**/target/page-sources/`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** Keep the existing per-line Allure call style (2.35.6 vs 3.1.1). A failure while collecting evidence is added as a suppressed exception, never thrown instead of the test failure.
- [ ] **Step 4: Verify.**
  - Harness:
    - `multi-web-junit6-multi`;
    - `testng-selenium-java17-single`;
    - `selenide-junit6-single`;
    - `bdd-cucumber-multiweb-testng-single`;
    - `bdd-serenity-junit6-selenium-single`.

    The counts are unchanged; evidence on a real failure is exercised in Task 7.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(templates): page source on failure and one evidence file per attempt`.

### Task 6: Playwright trace and video for failed tests only

**Files:**
- `PlaywrightFactory.java.hbs`.
- `Config.java.hbs` (`playwrightTrace()`, `playwrightVideo()`) and `{{env}}.properties.hbs` / `.conf` (both keys with `has.playwright`).
- `PlaywrightTest.java.hbs`, the Playwright `ScreenshotOnFailure`, and the Playwright branches of the Cucumber `Hooks` and `web-shared` `PlaywrightSession`. Every caller that closes a Playwright context.
- CI artifact paths `**/target/traces/` and `**/target/videos/`.
- README "Playwright trace and video".

**Interfaces:**
- Consumes `ArtifactPaths` (Task 1).
- `Config.playwrightTrace(): String` and `Config.playwrightVideo(): String`: values `off`, `on` or `retain-on-failure`; default `retain-on-failure` (R-P9). Any other value fails fast with a message naming the key.
- `PlaywrightFactory.newPage()`: also starts tracing (screenshots and snapshots on, sources off) unless the trace mode is `off`, and records video into `target/videos/.tmp` unless the video mode is `off`.
- `PlaywrightFactory.keepArtifacts(String testName): void`: marks the current thread's context as failed.
- `PlaywrightFactory.closeContext(): List<Path>`, which used to return `void`:
  1. If the context was marked failed or the mode is `on`, it stops tracing into `ArtifactPaths.next("traces", name, "zip")`; otherwise `tracing().stop()` discards the trace.
  2. It closes the context.
  3. It saves the video into `ArtifactPaths.next("videos", name, "webm")` under the same rule, then deletes the temporary file.
  4. It clears the mark and returns the saved files.
- The test side attaches the returned files to Allure ("Playwright trace" `application/zip`, "Video" `video/webm`). The JUnit/TestNG failure hooks call `keepArtifacts` before `@AfterEach` / `@AfterMethod` closes the context.

**Steps:**
- [ ] **Step 1: Write failing generator tests.**
  - `PlaywrightFactory.java` contains `tracing().start`, `setRecordVideoDir` and `keepArtifacts`.
  - `dev.properties` contains `playwright.trace=retain-on-failure` only with `playwright`.
  - The CI workflow lists `**/target/traces/` only with `playwright`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** Also add a generated smoke test `tests/ui/playwright/PlaywrightArtifactsTest`:
  - `passingTestLeavesNoTrace` opens the demo page in a test and closes the context unmarked, then asserts that `closeContext()` returned an empty list and `target/traces` has no new file;
  - `markedContextKeepsTraceAndVideo` marks, closes, asserts that both returned files exist and are non-empty, and deletes them.
- [ ] **Step 4: Verify.**
  - Harness:
    - `defaults-multi`;
    - `bdd-cucumber-junit6-playwright-multi`;
    - `playwright-api-junit6-multi`;
    - `multi-web-junit6-multi`;
    - new `playwright-testng-single`.

    `java25-junit6-playwright-single` SKIPs locally.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(templates): Playwright trace and video kept for failed tests`.

### Task 7: Retries — JUnit Pioneer, TestNG retry analyzer, Surefire re-run

**Files:**
- `catalog/java/options/utilities/{junit-pioneer,testng-retry,surefire-rerun}.yaml`.
- Templates:
  - `templates/java/retry-pioneer/`: the JUnit `RetryExampleTest`;
  - `templates/java/retry-testng/`: `tests/support/RetryAnalyzer.java.hbs` and the TestNG `RetryExampleTest`;
  - `templates/java/retry-surefire/`: `pom/root/surefire.xml` and the `RetryExampleTest` for both runners.
- `generate.ts`: the derived flag `retry`, true when any of the three options is selected.
- README "Retries" (with how traces behave on retries).

**Constraints:**
- `junit-pioneer`:
  - requiresAnyOf `[junit5]`, `fixStep: runner`, `alternatives: [surefire-rerun]`. The reason says that for JUnit 6 only 3.0.0-RC1 exists and that TestNG is not supported.
  - conflictsWith `[testng-retry, surefire-rerun]`.
- `testng-retry`: requiresAnyOf `[testng]`; conflictsWith `[junit-pioneer, surefire-rerun]`.
- `surefire-rerun`: conflictsWith `[junit-pioneer, testng-retry]`; warnWith `[cucumber, serenity]` (R-P13).

**Interfaces:**
- Consumes `PlaywrightTest`, `ArtifactPaths` and `PlaywrightFactory.keepArtifacts` / `closeContext` (Tasks 1, 5 and 6).
- `RetryAnalyzer extends RetryAnalyzerCount` with `MAX_RETRIES = 2`, used as `@Test(retryAnalyzer = RetryAnalyzer.class)`.
- Pioneer: `@RetryingTest(maxAttempts = 3)`.
- `RetryExampleTest`:
  - generated with `has.retry`, `project.includeExamples` and no `has.bdd`;
  - a static `AtomicInteger` per JVM makes the first attempt fail and the next one pass;
  - with `has.playwright`, it extends `PlaywrightTest` and opens the demo login page. The passing attempt asserts that `target/traces`, `target/screenshots` and `target/page-sources` each contain a file whose name starts with `RetryExampleTest.` (Review Focus 1).

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `junit-pioneer` + `junit6` is disabled with `fixStep: runner`, and `junit-pioneer` + `testng` is disabled.
  - Resolve: `junit-pioneer` + `surefire-rerun` conflict.
  - Resolve: `surefire-rerun` + `cucumber` carries the warning.
  - Generator: the root POM's Surefire `pluginManagement` contains `<rerunFailingTestsCount>2</rerunFailingTestsCount>` only with `surefire-rerun`.
  - Generator: `RetryExampleTest.java` extends `PlaywrightTest` only with `playwright`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - `testng-retry` and `surefire-rerun` have `license.spdx` Apache-2.0 (TestNG and Surefire).
  - `details` states:
    - the mechanisms do not stack;
    - a test that passed on a retry is still visible: Surefire prints `Flakes`, Pioneer and TestNG report the failed attempt as skipped/aborted;
    - each failed attempt keeps its own trace.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `retry-pioneer-playwright-junit5-single`;
    - new `retry-testng-playwright-single`;
    - new `retry-surefire-playwright-junit6-multi`;
    - new `retry-surefire-testng-single`;
    - new `retry-surefire-cucumber-junit6-single` (passes; no retry example).
  - Then `npm test` and `app:e2e`. The Utilities step now shows three options, and Pioneer is disabled under JUnit 6 with the reason.
- [ ] **Step 5: Commit** `feat(catalog): retries with JUnit Pioneer, TestNG retry analyzer and Surefire re-run`.

### Task 8: Allure Report 2 runtime and the Allure Report 3 option

**Files:**
- `packages/generator/src/pom.ts`: `PLUGIN_VERSIONS.allureReport2 = '2.46.2'` and `allureReport3 = '3.33.0'`. The `allure-maven` plugin in `pluginManagement` gets `<configuration><reportVersion>` set to 3.33.0 when `allure3` is resolved, otherwise 2.46.2.
- `catalog/java/options/reports/allure3.yaml`.
- `allure.yaml`: name "Allure Report 2", plus `summary`/`details` naming the runtime and that Allure 3 is the alternative generator over the same results.
- README "Reports": the commands per runtime. With Allure 3, the plugin downloads a private Node.js into `.allure/`; with Allure 2, it downloads the Allure 2 commandline from Maven Central.

**Interfaces:** `allure3` requiresAnyOf `[allure]` with `fixStep: reports` (R-P3). It has no templates of its own; it only changes `reportVersion` and the README.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - `pom.test.ts`: a project with `allure` has `reportVersion` 2.46.2, and with `allure` + `allure3` it has 3.33.0.
  - Catalog test: the `allure3` variant version equals `PLUGIN_VERSIONS.allureReport3` (R-P4).
  - Resolve: `allure3` without `allure` is disabled.
  - Review Focus 5: the old selection `reports: [allure]` still resolves and differs from before only by `reportVersion` and the stamp.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - Harness: `defaults-multi` and new `allure3-junit6-single`.
  - Then, once, by hand in `C:\fbh\defaults-multi` and `C:\fbh\allure3-junit6-single`: run `.\mvnw.cmd -N allure:report` after the smoke run and confirm that `target\site\allure-maven-plugin\index.html` exists. Record the result in the task report; this needs network access, so it is not in the harness.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): Allure Report 2 runtime pinned and Allure Report 3 option`.

### Task 9: ReportPortal agent and configuration

**Files:**
- `catalog/java/options/reports/{reportportal,reportportal-logback,reportportal-log4j}.yaml`. `reportportal` auto-includes `{option: reportportal-logback, ifSelected: [slf4j-logback]}` and `{option: reportportal-log4j, ifSelected: [log4j2]}`.
- `templates/java/reports-reportportal/`:
  - `src/test/resources/reportportal.properties.hbs`;
  - `tests/reporting/ReportPortalConfigTest.java.hbs` (smoke).
- `BaseTest` registration: JUnit `@ExtendWith(ReportPortalExtension.class)`, TestNG `@Listeners(ReportPortalTestNGListener.class)`.
- The ReportPortal appender in `logback-test.xml` / `log4j2-test.xml` when `has.reportportal`.
- README "ReportPortal" (the env vars, and that the server is step 18).

**Constraints:**
- requiresAnyOf `[junit5, junit6, testng]`.
- conflictsWith `[cucumber, serenity]`, `fixStep: approach`, alternatives `[allure]` (R-P14).
- warnWith `[junit6]`, reason "JUnit 6 support is not documented by ReportPortal".

**Interfaces:** `reportportal.properties` contains:
- `rp.enable=false`;
- `rp.launch=<project artifactId>`;
- `rp.endpoint=`, `rp.api.key=` and `rp.project=` (empty);
- a comment naming `RP_ENABLE`, `RP_ENDPOINT`, `RP_API_KEY`, `RP_PROJECT` and the `-Drp.*` form.

If the agent rejects an empty endpoint while disabled, use `http://localhost:8080` and record that in the README. It is not a real host.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: JUnit 6 picks `agent-java-junit5` 5.5.8 with the warning; TestNG picks `agent-java-testng` 5.6.8; `cucumber` disables it.
  - Resolve: `slf4j-logback` auto-includes `reportportal-logback`.
  - Generator: `reportportal.properties` matches `/^rp\.enable=false$/m` and `/^rp\.api\.key=$/m`, and contains no `http` except an optional `localhost`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - `ReportPortalConfigTest.fileKeepsReportingOffAndHoldsNoSecrets` reads the classpath file. It asserts `rp.enable` is `false` and `rp.api.key` is blank, unless the `RP_API_KEY` environment variable is set, in which case it skips with an assumption.
  - `details` covers:
    - the Google Analytics notice of the client (sent only after a launch starts);
    - the agents are test scope;
    - pricing `free` (self-hosted server).
- [ ] **Step 4: Verify.**
  - Harness, all offline:
    - new `reportportal-junit6-single`;
    - new `reportportal-log4j2-junit5-multi`;
    - new `reportportal-testng-single`.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): ReportPortal agent and configuration (no server)`.

### Task 10: ExtentReports ⚠

**Files:**
- `catalog/java/options/reports/extentreports.yaml`: `status: deprecated`, ⚠ note "Being sunset by its author; replaced by ChainTest" (en and uk).
- `templates/java/reports-extent/`:
  - JUnit: `tests/support/ExtentReportExtension.java.hbs`, a `TestWatcher` plus `BeforeAllCallback`;
  - TestNG: `tests/support/ExtentReportListener.java.hbs`, an `ITestListener`;
  - `tests/support/ExtentReport.java.hbs`.
- `BaseTest` registration.
- README section.

**Constraints:**
- requiresAnyOf `[junit5, junit6, testng]`.
- conflictsWith `[cucumber, serenity]`, `fixStep: approach`, alternatives `[allure]`.

**Interfaces:**
- `ExtentReport.instance(): ExtentReports` is one per JVM, with an `ExtentSparkReporter` on `target/extent/index.html`.
- `ExtentReport.record(String testName, Status status, Throwable error): void` creates the test entry and calls `flush()`.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: the pins lombok 1.18.48 and gson 2.15.0 are managedOnly.
  - Resolve: `cucumber` disables the option.
  - Generator: `ExtentReportExtension.java` exists only with Jupiter runners, and `ExtentReportListener.java` only with TestNG.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** Add a smoke test `ExtentReportTest.reportFileIsWritten`: after `ExtentReport.record(...)`, `target/extent/index.html` exists and contains the test name.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `extent-junit6-single`;
    - new `extent-testng-multi`;
    - new `extent-junit5-java17-single`.

    These cover the Lombok processor on 17 and 21; Java 25 runs in CI.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): ExtentReports (deprecated, G13)`.

### Task 11: ChainTest ⚠

**Files:**
- `catalog/java/options/reports/chaintest.yaml`: `status: deprecated`, with the ⚠ note "No release or commit since 2025-03-28; no JUnit 6 support". `details` names the Azure/AWS test-scope dependency tree.
- `templates/java/reports-chaintest/src/test/resources/chaintest.properties.hbs`. It turns on the simple generator (`target/chaintest/Index.html`) and turns off ChainLP, email and storage.
- `BaseTest` registration: JUnit `@ExtendWith(ChainTestExecutionCallback.class)`, TestNG `@Listeners(ChainTestListener.class)`.
- README section.

**Constraints:**
- requiresAnyOf `[junit5, testng]`, `fixStep: runner`, alternatives `[allure, extentreports]`.
- conflictsWith `[cucumber, serenity]` (`fixStep: approach`).
- conflictsWith `[log4j2]` (`fixStep: logging`, R-P15).

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `junit6` disables the option.
  - Resolve: `junit5` picks `chaintest-junit5` 1.0.12 and `testng` picks `chaintest-testng` 1.0.12.
  - Resolve: `log4j2` disables it.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.** Add a smoke test `ChainTestConfigTest.onlyTheLocalReportIsOn`, which reads `chaintest.properties` and asserts that ChainLP and storage are `false`.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `chaintest-junit5-single`;
    - new `chaintest-testng-multi`.

    If `chaintest-junit5` fails on JUnit 5.14.5, disable `junit5` for ChainTest with that reason, keep TestNG, and record it.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): ChainTest (deprecated, G13)`.

### Task 12: Docs, decisions, catalog verification and the full run

**Files:** `README.md` (steps, options, combos); `docs/decisions.md`; `docs/catalog-verification.md`; `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

`docs/catalog-verification.md` gets a section "План 3d: assertions, логування, звіти, повтори (повторна перевірка 2026-12-05)". It has one row per new or re-verified option, hidden ones included, and the pins line.

`docs/decisions.md` gets:
- a Ukrainian block "Повторна перевірка (2026-12-05, план 3d: assertions, логування, звіти, повтори)", with:
  - the facts from the Versions table and the research doc;
  - the finding that `allure-maven` 3.x built Allure 3 by default, and that 3d pins Allure 2;
  - the rulings R-P1–R-P19 and any rulings taken during execution;
  - the new combos;
- a "Відкладені відомі обмеження (план 3d)" list with at least:
  - Java 25 runs only in CI;
  - Allure 3 generation checked by hand only;
  - ReportPortal JUnit 6 undocumented;
  - BDD + Surefire re-run unverified;
  - ChainTest's dependency tree;
  - Truth's JUnit 4 jar;
  - Log4j `previous` + POI;
  - HTTP attachments only for REST Assured;
- corrections to the lines of steps 13.1 (the Allure 2 runtime is pinned; Allure 3 needs Allure Report) and 13.3 (moved to plan 3d2), and the step-numbering note (Utilities 12, CI 13).

The roadmap line in the 3a plan reads: "3d (assertions, logging, reports, retries) done; then 3d2".

**Steps:**
- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Verify.** `npm test`, `npm run typecheck` and `app:e2e` pass. The full harness passes, with SKIP only for Java 25.
- [ ] **Step 3: Commit** `docs: Assertions, Logging, Reports and retries; G9 re-check for plan 3d`.

---

## Self-review (done while writing)

- **Spec coverage:**
  - step 9: Task 2 (Truth, soft helper, Hamcrest ruling R-P5);
  - step 12: Tasks 3–4 (console + file, MDC, the log in the report, levels per environment, Log4j 2 ≥ 2.17.1);
  - step 13.1: Tasks 8–11; 13.2: unchanged parts confirmed in research §4.5, trace/video in Task 6; failure attachments: Task 5 plus the existing screenshot and REST Assured filter; 13.3: moved (R-P2);
  - step 14C: Task 7;
  - the roadmap addition on trace + retries: Tasks 6–7 and Review Focus 1.
- **Type consistency:** `ArtifactPaths.next/safeName` (Task 1) are used with the same signatures in Tasks 3, 5, 6 and 7. `TestLog.start/finish/currentFile`, `LogLevels.apply/currentLevel` and `Config.logLevel` (Task 3) are reused unchanged in Task 4. `PlaywrightFactory.closeContext()` changes from `void` to `List<Path>` in Task 6, and every caller is listed there.
- **Review Focus:** each item names its pinning test and task.
- **Not verified, carried as plan steps or known limits:** see `docs/research/2026-12-05-plan-3d-versions.md` §8.
