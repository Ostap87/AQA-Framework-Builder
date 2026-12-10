# Plan 3j: Non-functional Testing Step (spec step 15) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add the optional step **Non-functional testing** of the spec (step 15). The user ticks only the kinds of
non-functional checks the product needs, and the generated project gets working checks against the embedded demo SUT
(no Docker, no keys, no external service in the default and smoke runs) plus Maven profiles for the full runs:
- accessibility with axe-core (Deque) for Selenium / Selenide or Playwright: `AccessibilityChecker` and
  `AccessibilityReport` (text report in `target/a11y/` and in Allure), a smoke check of the login page (no critical or
  serious violation) and a WCAG 2.2 AA scan of every demo page in `-Pa11y`;
- visual comparison with an own `VisualComparator` (JDK `ImageIO`, per-channel tolerance, diff image) and
  `VisualBaselines` (baselines in `src/test/visual-baselines/`, `-Dvisual.update=true` rewrites them): a smoke
  self-check and a baseline test in `-Pvisual`;
- load testing with Gatling (Java DSL): a short simulation of the demo SUT with assertions, run by
  `mvnw verify -Pperf` through `gatling-maven-plugin` (HTML report in `target/gatling/`);
- security: ZAP (Docker image driven through the Java API client: spider, passive scan, no High alert, HTML report)
  and OWASP Dependency-Check (`aggregate`, fails on CVSS ≥ 7), both in `mvnw verify -Psecurity`;
- resilience: Toxiproxy through Testcontainers (latency and outage of the demo SUT), in `-Pdocker`;
- a nightly `nonfunctional` job in every generated CI configuration that runs the chosen profiles.

**Architecture:**
- **Catalog data:** step `nonfunctional` (order 18, after Test management; Patterns, VCS, CI and Code quality move one
  place down), seven options in five groups (`a11y`, `visual`, `perf`, `security`, `resilience`). axe-core and the
  visual comparator have `module: ui` (helpers in `framework-ui`, tests in `ui-tests`); Gatling, ZAP and Toxiproxy have
  the new `module: tests-nonfunctional`; Dependency-Check `module: root` (a build plugin only).
- **Engine:** multi-module projects get `tests/nonfunctional-tests` (depends on `framework-core`) when an option with
  `module: tests-nonfunctional` is chosen. No option id enters engine logic.
- **Generator:** `has.nonfunctional` by step membership; aliases `has.axeSelenium`, `has.axePlaywright`,
  `has.visualComparator`, `has.dependencyCheck`; derived `has.a11y` (either axe option), `has.securityChecks` (ZAP or
  Dependency-Check); Toxiproxy joins `has.dockerTests`. New context values `excludedGroups` (the tags the default run
  skips, in a fixed order: docker, mobile, a11y, visual, security) and `nonfunctionalRuns` (the CI runs, one per chosen
  profile). Test-scope artifacts whose owners are all `tests-nonfunctional` options go only to `nonfunctional-tests`.
- **Templates:** shared folder `nonfunctional` (root profiles `a11y`, `visual`, `perf`, `security`, the Surefire
  `excludedGroups` when neither Docker nor mobile tests already write it, README section), `nf-a11y` (checker, report and
  tests for both axe options), `nf-visual`, `nf-gatling`, `nf-zap`, `nf-dependency-check`, `nf-toxiproxy`.

**Tech Stack:** TypeScript (engine, generator), Handlebars templates, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-09-plan-3j-non-functional.md` (versions, licences, convergence, deferrals).
- Spec: `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (step 15, §8); decisions: `docs/decisions.md`
  ("Крок 15").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 3h and 3i.

## Versions (verified 2026-12-09 on Maven Central `maven-metadata.xml`)

| Option | Artifacts | License |
|---|---|---|
| `axe-selenium` | `com.deque.html.axe-core:selenium` **4.14.1** (Selenium and WebDriverManager excluded) | MPL-2.0 |
| `axe-playwright` | `com.deque.html.axe-core:playwright` **4.14.1** (Playwright excluded) | MPL-2.0 |
| `visual-comparator` | none (JDK `ImageIO`) | generated code |
| `gatling` | `io.gatling.highcharts:gatling-charts-highcharts` **3.16.1** (test); plugin `io.gatling:gatling-maven-plugin` **4.22.4** | Apache-2.0 + Gatling Highcharts licence (free report module) |
| `zap` | `org.zaproxy:zap-clientapi` **1.17.0**, `org.testcontainers:testcontainers` 2.0.5 (test); image `zaproxy/zap-stable:2.17.1` | Apache-2.0 |
| `dependency-check` | plugin `org.owasp:dependency-check-maven` **13.0.0** | Apache-2.0 |
| `toxiproxy` | `org.testcontainers:testcontainers-toxiproxy` **2.0.5** (test); image `ghcr.io/shopify/toxiproxy:2.13.0` | MIT (Toxiproxy, Testcontainers), Apache-2.0 (toxiproxy-java) |

Pins (`managedOnly`, all already used by other options at the same version): jackson-bom 2.21.9, commons-io 2.22.0,
commons-codec 1.23.0, commons-lang3 3.22.0 (axe-core); error_prone_annotations 2.53.0, slf4j-api 2.0.20 (Gatling);
slf4j-api 2.0.20 (ZAP, Toxiproxy); gson 2.15.0 (Toxiproxy).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … What is generated … When not …") in
  `en` and `uk`, `verifiedAt: "2026-12-09"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.17 → **2026.12.18** (once).
- Old selections generate the same files apart from the catalog version stamp (checked by regenerating all 128 old
  harness combos and diffing against `plan/3i-protocols`); harness smoke counts of existing combos stay the same.
- Every harness combo passes `mvnw test -Psmoke -Denv=dev` without Docker, keys or network services.

## Rulings

- **R-P1 — scope.** 3j ships axe-core Selenium ⭐ and Playwright ⭐, own `VisualComparator` ⭐, Gatling ⭐, ZAP ⭐,
  OWASP Dependency-Check and Toxiproxy. Deferred (research §4): **Applitools Eyes 💲** (the SDK pulls an OS-specific
  native core through OS-activated profiles, 27.5 MB on Windows, so the dependency set depends on the build machine,
  and nothing can be exercised without a paid key), **Percy 💲** (needs the Node.js `@percy/cli` agent, a non-Java
  tool), **JMeter DSL** (Groovy 3 split packages with REST Assured's Groovy 5, Log4j 1.x binding, 166 artifacts) and
  **JMeter + jmeter-maven-plugin** (no release since 2023, GUI-edited `.jmx` files). Gatling Enterprise 💲 is mentioned
  in the Gatling texts only.
- **R-P2 — step placement.** The wizard step `nonfunctional` comes after Test management (order 18) — the spec numbers
  it 15 but the wizard already orders steps by dependency (TMS and utilities first); Patterns, VCS, CI and Code
  quality move to 19–22.
- **R-P3 — module.** Gatling (Scala, Netty, Saxon…), ZAP and Toxiproxy go to a separate `nonfunctional-tests` module in
  multi-module projects, so the UI/API test modules never get their test classpath. The a11y and visual helpers are
  UI code (`framework-ui`, compile scope for axe-core) because they need the browser engine; their tests live in
  `ui-tests`.
- **R-P4 — profiles and tags.** `-Pa11y`, `-Pvisual`, `-Psecurity` run only the tests tagged (JUnit) / grouped
  (TestNG) `a11y`, `visual`, `security`; the default run and `-Psmoke` exclude these tags (Surefire `excludedGroups`,
  written once with `docker` and `mobile`). Each option also has a smoke-level check that is not excluded (a11y:
  login page has no critical or serious violation; visual: the comparator detects a change and accepts an unchanged
  page). `-Pperf` skips Surefire and runs the Gatling simulations in `integration-test`: `mvnw verify -Pperf -Denv=dev`.
- **R-P5 — ZAP is tagged `security`, not `docker`.** It runs in `-Psecurity` (with Dependency-Check) and is skipped
  without Docker; Toxiproxy is tagged `docker` like the other container tests. The CI Docker run found that
  `Wait.forHttp("/")` got HTTP 502 (ZAP treats a request with a foreign `Host` as a proxy request): the test now waits
  for the log line "ZAP is now listening" and `ClientApi.waitForSuccessfulConnectionToZap`, and exposes the demo app
  port to the container before it starts. The harness requires an executed security test only when the project has a
  `*SecurityTest` (Dependency-Check alone has none).
- **R-P6 — Netty with Gatling.** The catalog's `netty-bom` 4.2.19.Final pin (Azure SDK, HiveMQ MQTT, Eclipse Milo)
  also manages Gatling's Netty 4.2.20.Final when they are combined (one patch release down, same minor). Accepted
  and checked by the harness combo `nf-api-junit5-java25-multi` (Gatling + HiveMQ MQTT, runs `-Pperf`).
- **R-P7 — CI.** One `nonfunctional` job per CI, on the nightly schedule and on manual runs, runs each chosen profile
  (`a11y`, `visual`, `perf`, `security`) as its own Maven call; `NVD_API_KEY` is read from the CI secrets. A weekly
  split (security weekly) is not generated: the README says how to move a profile to its own schedule. Validation as
  in plans 3e2/3e3: generator tests parse every CI file; locally `ajv` against the official schemas of GitHub
  Actions, GitLab CI, Bitbucket Pipelines and CircleCI, Azure Pipelines (structure and task inputs) — all VALID;
  TeamCity `settings.kts` compiled with `teamcity-configs-maven-plugin:2026.3-dsl15:generate` (build type
  `NonFunctional` generated). The compile found that Kotlin interpolated `$NVD_API_KEY` and `$status` in the script;
  they are now written `${'$'}…` and a generator test rejects an unescaped `$name` in the TeamCity file. Jenkins is NOT
  VERIFIED (no schema, no server; its shell steps are single-quoted). No job was run on its service.
- **R-P8 — Dependency-Check.** `aggregate` in the root POM's `security` profile (`inherited=false`), `failBuildOnCVSS`
  7, HTML + JSON reports, NVD key from the `NVD_API_KEY` environment variable (`nvdApiKeyEnvironmentVariable`). It
  needs the NVD feed, so the harness runs the profile with `-Ddependency-check.skip=true`.
- **R-P9 — BDD.** With Cucumber or Serenity BDD the helpers, the Gatling simulation and the profiles are generated, but
  the example tests are not (the same rule as the protocol and container tests).
- **R-P10 — Visual baselines.** A missing baseline is written and the check fails with a warning, like Playwright's
  `toHaveScreenshot` (review the file and run again; `-Dvisual.update=true` rewrites all baselines). Baselines depend
  on browser, OS and fonts, so the README tells to record them on the CI image; the harness runs `-Pvisual` twice
  (`-Dvisual.update=true`, then a normal run that must match).
- **R-P11 — Conditional exclusions.** Gatling brings Logback (`gatling-commons` → `logback-classic`); with Log4j 2
  chosen the classpath had two SLF4J providers. An artifact exclusion may now carry `ifSelected: [option ids]` (schema,
  types, catalog validation of the ids, POM writer): Gatling's `logback-classic` is excluded only when `log4j2` is
  selected. The quiet Gatling `logback-test.xml` is generated only without a logging choice. Generic catalog data, no
  option id in engine or generator logic; old selections are unchanged.
- **R-P12 — Starter.** `web-nonfunctional` ("Web with non-functional checks", order 9) = harness combo
  `nf-web-junit6-single` (Selenium, JUnit 6, REST Assured, axe-core for Selenium, visual comparator, Gatling).
- **R-P13 — Convergence pins.** axe-core Playwright 4.14.1 → commons-compress 1.28.0 → commons-lang3 3.18.0 meets
  REST Assured's 3.21.0: `commons-lang3` 3.22.0 is pinned (`managedOnly`) by both axe options.

## Tasks

- [x] **Task 1 — research and plan** (this document, research doc).
- [x] **Task 2 — engine:** module kind `tests-nonfunctional`, module `nonfunctional-tests`, schema enum; tests.
- [x] **Task 3 — catalog:** step YAML and order shifts, seven option YAMLs (en/uk), metrics, catalog version; CLI and
  generator catalog tests.
- [x] **Task 4 — generator:** flags, `excludedGroups`, `nonfunctionalRuns`, `testScopeFits`, module note; tests first
  (`generate-nonfunctional.test.ts`).
- [x] **Task 5 — templates:** shared `nonfunctional`, `nf-a11y`, `nf-visual`, `nf-gatling`, `nf-zap`,
  `nf-dependency-check`, `nf-toxiproxy`; README section; CI jobs in seven CIs.
- [x] **Task 6 — quick check** of generated projects (`mvnw verify` / `-Psmoke`, `-Pa11y`, `-Pvisual`, `-Pperf`,
  `-Psecurity -Ddependency-check.skip=true`) on JDK 17/21/25.
- [x] **Task 7 — harness:** expect keys `a11y`, `visual`, `perf`, `security`; new combos; regenerate the old combos and
  diff against `plan/3i-protocols`.
- [x] **Task 8 — app:** wizard step e2e; browser ZIP = CLI ZIP.
- [x] **Task 9 — docs:** roadmap entry, `decisions.md`, `catalog-verification.md`, README.
- [x] **Task 10 — verification:** `npm test`, `npm run typecheck`, `npm run app:e2e`, full harness; PR stacked on #21.

## Review focus

- Old selections are byte-identical apart from `catalogVersion` (excludedGroups, CI templates, README).
- Profiles are not duplicated in a single-module POM (perf: root fragment vs tests fragment).
- Smoke-level a11y/visual checks are not excluded by `excludedGroups`; the full scans are.
- Docker tests are skipped (not failed) without Docker, for JUnit and TestNG.

## Execution notes

- New harness combos (all PASS on real JDKs): `nf-web-junit6-single` (starter), `nf-all-selenium-junit6-single`,
  `nf-selenide-testng-java25-single`, `nf-playwright-testng-java17-multi`, `nf-no-examples-playwright-java17-single`,
  `nf-api-junit5-java25-multi`, `nf-cucumber-selenium-junit6-multi`.
- Fixes found by the harness: the class-count regex missed `AccessibilityTest`; a `ZapSecurityTest` line was longer
  than 140 characters (Checkstyle); the `commons-lang3` conflict of axe-core Playwright (R-P13); two SLF4J providers
  with Log4j 2 and Gatling (R-P11).
- The TeamCity DSL compile found unescaped Kotlin `$` in the nightly script (R-P7).
- The CI Docker run (Ubuntu) found the ZAP HTTP 502 startup wait and the harness security check of a project with
  Dependency-Check only (R-P5); after the fix ZAP ran one security test in each of its three combos.
- Full local harness (started on `0387e7b`, real JDKs 17/21/25, `HARNESS_REQUIRE_ALL=1`, no Docker): 134 PASS,
  1 FAIL (`browsers-playwright-firefox-webkit-multi`, a Playwright 10 s timeout under load); a rerun of that combo
  and all seven `nf-*` combos on `66fa2f3`: 8 PASS — 135 PASS, 0 SKIP, 0 FAIL. CI on `66fa2f3`: harness ubuntu (with
  Docker) and windows 135 PASS each. `npm test` 1643 tests, typecheck clean, `app:e2e` 57/57.
- NOT VERIFIED: ZAP and Toxiproxy locally (no Docker); Dependency-Check against the NVD feed; the nightly jobs on
  their CI services (Jenkins only by generator tests); Gatling's official support of Netty 4.2.19; moving visual
  baselines between machines.
