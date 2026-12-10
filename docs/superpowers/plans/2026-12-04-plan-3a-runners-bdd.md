# Plan 3a — Runners & BDD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add JUnit 5 as a runner, a new wizard step "Approach" (Classic / Cucumber / Serenity BDD) with automatic version selection per runner, and a generic "works but with a caveat" (⚠) compatibility state — so that every allowed runner × approach combination generates a project whose `mvnw test -Psmoke -Denv=dev` passes.

**Architecture:** Catalog data drives everything: new option YAML files and version variants with `requiresAnyOf` let the existing engine pick Cucumber 8 for JUnit 6 and Cucumber 7 for JUnit 5. The engine gains one new constraint type, `warnWith`, which keeps an option enabled but attaches a reason (shown as ⚠ in the UI, listed in README). New template modules (`bdd-cucumber`, `bdd-serenity`) follow the existing per-module layout; the app needs no new code paths beyond rendering warnings, because steps and options are catalog-driven.

**Tech Stack:** unchanged (TypeScript 7, Vitest 5, Handlebars, React 19, Playwright). Java side: JUnit 5.14.5, Cucumber-JVM 8.1.0 / 7.34.9, Serenity BDD 5.4.2 / 4.2.34, Allure Java 3.1.1 / 2.35.6 (verified 2026-12-03, `docs/verification/part-1-steps-1-4.md`, `part-4-steps-13-14.md`). Re-check each version in `https://repo1.maven.org/maven2/<group>/<artifact>/maven-metadata.xml` before writing it into the catalog; never take `<latest>`/`<release>` blindly (betas).

**Spec:** `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (§2 goals incl. automatic version selection, §5.2–5.4, §6, §8). Catalog decisions: `docs/decisions.md` steps 2–3, G8, G11, G13 and "Результати G9 → Крок 1–4". Earlier plans: `docs/superpowers/plans/2026-12-03-plan-1-foundation-generator.md`, `docs/superpowers/plans/2026-12-04-plan-2-wizard-ui.md`.

## Plan 3 roadmap (split decided 2026-12-04)

Plan 3 in Plan 1's roadmap (all Release-1 catalog breadth + A1/A2/A3/A5/C1) is too large for one plan. It is split into independently shippable sub-plans, each ending with green unit, E2E and harness runs:

- **3a (this plan):** steps 2–3 — JUnit 5, Approach step, Cucumber, Serenity; `warnWith` constraint.
- **3b:** step 4 (this split: see plan-3b-web) — multi-select web engines, Selenide, web extras.
- **3b2 (done 2026-12-04):** step 6 API clients + JSON + extras. Next: 3c (Database).
- **3c (Database) done; 3c2 (test data, configuration & DI) done; 3d (assertions, logging, reports, retries) done; 3d2 (utilities) done; 3d3 (TMS, patterns, AGENTS.md) done; 3e (VCS, Jenkins, code quality) done; 3f (wizard features) done; 3d4 (default patterns, Screenplay) done; 3e2 (other CI systems, Sonar, Azure Test Plans) done; 3f2 (comparison tiers 2 and 3, build time) done.** Done 2026-12-05: spec step 8 (wizard step 6) Database — JDBC, Spring JDBC, Jdbi, MyBatis, Hibernate, migrations, Testcontainers, MongoDB, Redis. 3c2: spec steps 10 (test data) and 11 (configuration & DI, incl. PicoContainer with BDD, Spring only with JUnit 6/TestNG).
- **3d (done 2026-12-05):** steps 9, 12, 13.1–13.2 (with failure attachments) and 14 part C — assertions (Truth, soft assertions), Log4j 2 and logging features, report options (Allure 2/3, ReportPortal, ExtentReports ⚠, ChainTest ⚠), Playwright trace/video, retries. Plan: `2026-12-05-plan-3d-assertions-logging-reports.md`.
- **3d2 (done 2026-12-06):** the rest of step 14 - the utility options in groups A-H (annotation processors, helpers, cloud SDKs, security, mail, Mockito, JSch). Plan: `2026-12-06-plan-3d2-utilities.md`.
- **3d3 (done 2026-12-06):** step 13.3 TMS integrations (moved from 3d, then from 3d2, ruling R-P1 of plan 3d2) - Qase, Xray, Zephyr Scale, TestRail, Allure TestOps; the first slice of step 16 (Page Factory, Object Mother) and the `AGENTS.md`/`CLAUDE.md` option. Plan: `2026-12-06-plan-3d3-tms-patterns-agents.md`.
- **3d4 (done 2026-12-07):** the rest of step 16 — the twelve default patterns generated into every project with examples (new Page Component `LoginForm`, test-data `UserBuilder`, classic `LoginSteps` facade; Decorator/Listener = the existing listeners) and listed read-only on the Patterns step, plus the Screenplay option (Serenity BDD + Selenium). Azure Test Plans moved to 3e2 (ruling R-P2 of plan 3d4). Plan: `2026-12-07-plan-3d4-patterns-azure-test-plans.md`.
- **3e (done 2026-12-06):** step 17 — the Version control step (GitHub, GitLab, Bitbucket, Azure Repos), Jenkins in a multi-select CI step and the Code quality step (Spotless, Checkstyle, PMD, SpotBugs, Dependabot, Renovate). Plan: `2026-12-06-plan-3e-vcs-ci-quality.md`.
- **3e2 (done 2026-12-07):** the rest of 17.2 — GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity (Kotlin DSL) and CircleCI with tests, code checks and Sonar as parallel jobs — SonarQube Server/Cloud (ruling R-P1 of plan 3e) and Azure Test Plans with `requiresAnyOf [azure-pipelines]` (ruling R-P2 of plan 3d4). Matrix runs moved to 3e3 (ruling R-P3 of plan 3e2). Plan: `2026-12-07-plan-3e2-ci-systems-sonar.md`.
- **3e3 (done 2026-12-08):** browser choice (step `browsers`: Chrome, Firefox, Edge, WebKit — Playwright only), the `browser.name` key (`-Dbrowser.name=`, `BROWSER_NAME`) in every web engine (Serenity through a JUnit Platform launcher session listener) and a native browser matrix in all seven CIs with two or more browsers (ruling R-P3 of plan 3e2). Deferred: grids and cloud browser farms, Safari on macOS, UI-only runs per browser (rulings R-P1 and R-P9 of plan 3e3). Plan: `2026-12-08-plan-3e3-browser-matrix.md`.
- **3f (done 2026-12-06):** wizard features A1 ADRs (`docs/adr/` in the generated project, option `adr` in Patterns), A2 six starters (each a harness combo), A3 comparison table (catalog facts, tier 1), A5 complexity panel, C1 verified-on date and freshness badge. Plan: `2026-12-06-plan-3f-wizard-features.md`.
- **3f2 (done 2026-12-07):** A3 tier 2 (GitHub metrics collected by `fb metrics` into `catalog/java/metrics.json`, shown "as of" their date), A3 tier 3 (sourced criteria for the runner, web and reports steps) and the approximate build time per complexity level (from harness smoke-run timings, `catalog/java/build-time.json`). The Mobile + API starter moved to 3g (ruling R-P1 of plan 3f2). The C2 weekly G9 bot moved to Plan 4. Plan: `2026-12-07-plan-3f2-comparison-starters-buildtime.md`.
- **3g (done 2026-12-08):** step `mobile` (order 6): Appium java-client 11.1.0 for Android (UiAutomator2) and iOS (XCUITest), BrowserStack and Sauce Labs capability presets (no secrets), device-free smoke tests and a `mobile`-tagged device test run only by `-Pmobile` with `APPIUM_URL`; the Mobile + API starter (ruling R-P1 of plan 3f2). Deferred: device or emulator runs in CI, Espresso, Flutter, Selenide-Appium, serenity-appium, other device farms, Cucumber mobile steps (ruling R-P1 of plan 3g). Plan: `2026-12-08-plan-3g-mobile-appium.md`.
- **3h (done 2026-12-08):** step `hardware` (order 9, after Database): QAT for hardware and firmware with Modbus TCP (j2mod 3.4.0), MQTT 3.1.1 (HiveMQ MQTT Client 1.4.2), OPC UA (Eclipse Milo 1.1.8), SNMP v2c (SNMP4J 3.13.2), serial ports (jSerialComm 2.11.4) and SCPI over TCP (generated); a shared QAT core (`Device`, `TestStation`, `Limits`, `Measurement`, JSON `TestRecord` attached to Allure), an in-process simulator per protocol exercised by the smoke run (harness key `qatSimulators`), generic artifact `exclusions`, and the Hardware QAT starter. Deferred: Pi4J (GPIO), CAN, BLE, USB, CoAP, Apache PLC4X, ATML/STDF records, JVisa/native VISA, Renode/QEMU/OpenOCD wrappers, Robot Framework remote, labgrid/LAVA, Modbus RTU, MQTT 5, OPC UA security policies, SNMPv3, Cucumber hardware steps, CI with real hardware; Python tools (OpenHTF, pytest-embedded) stay out of generated code (ruling R-P1 of plan 3h). Plan: `2026-12-08-plan-3h-qat-hardware.md`.
- **3i (done 2026-12-09):** step `protocols` (order 8, after API; spec step 7): GraphQL and SOAP over REST Assured (`.graphql` files, `XmlPath`, `resources/wsdl/`), gRPC (grpc-java 1.86.0, in-process server, `.proto` generation by `protobuf-maven-plugin`), Protocol Buffers (protobuf-java + util 4.36.2), Apache Avro 1.12.2 (`avro-maven-plugin`), WebSocket clients (OkHttp 4.12.0, Tyrus 2.2.2, Playwright `routeWebSocket`), Kafka (kafka-clients 4.4.0, `MockProducer`/`MockConsumer` in smoke) and RabbitMQ (amqp-client 5.38.0 without Netty), each broker with a `docker`-tagged Testcontainers test; module kinds `protocols`/`tests-protocols`, harness key `protocolTests`, the API and protocols starter. MQTT stays in the hardware step (ruling R-P3). Deferred: Spring `HttpGraphQlTester`, Spring-WS, Spring Kafka, Apache CXF, the WireMock gRPC extension (beta only), Confluent serializers / Schema Registry, a docker-compose with brokers, Cucumber protocol steps (ruling R-P1 of plan 3i). Plan: `2026-12-09-plan-3i-protocols.md`.
- **3j (done 2026-12-10):** step `nonfunctional` (order 18, after Test management; spec step 15), optional and off by default: accessibility with axe-core 4.14.1 for Selenium / Selenide and Playwright (`AccessibilityChecker`, a smoke check of the login page, a WCAG 2.2 AA scan in `-Pa11y`), an own `VisualComparator` (JDK `ImageIO`, baselines in `src/test/visual-baselines/`, `-Pvisual`), Gatling 3.16.1 (Java DSL simulation of the demo SUT, `gatling-maven-plugin` 4.22.4, `mvnw verify -Pperf`), ZAP 2.17.1 (`zap-clientapi` 1.17.0 + Testcontainers) and OWASP Dependency-Check 13.0.0 in `-Psecurity`, Toxiproxy 2.13.0 through Testcontainers (`docker`); module kind `tests-nonfunctional`, harness keys `a11y`, `visual`, `perf`, `security`, conditional artifact exclusions (`ifSelected`), a nightly `nonfunctional` job in all seven CIs and the starter "Web with non-functional checks". Deferred: Applitools Eyes and Percy (paid; native core per OS / Node.js agent), JMeter DSL (Groovy 3 vs REST Assured's Groovy 5, Log4j 1.x binding) and `jmeter-maven-plugin` (no release since 2023), a separate weekly security schedule (ruling R-P1, R-P7 of plan 3j). Plan: `2026-12-09-plan-3j-non-functional.md`.
- **3k (done 2026-12-10):** step `infrastructure` (order 23, the last step; spec step 18), optional, Docker preselected in a fresh wizard: Docker ⭐ or Podman (`Dockerfile` that runs the smoke tests, `.dockerignore`, `docker-compose.yml` with the `tests` service and, behind compose profiles, Selenium Grid 4.54.0, the Playwright server 1.65.2, Keycloak 26.8.2, Vault 2.2.2, Kafka, RabbitMQ and SonarQube as the selection needs), remote browsers (Selenium Grid for Selenium / Selenide, the Playwright server; `browser.remote.url`), cloud browser farms for Selenium / Selenide (BrowserStack, Sauce Labs, TestMu AI; `browser.cloud`, credentials from environment variables), a generated OIDC `AuthClient` with Keycloak ⭐, Entra ID, Okta, Auth0 and generic OIDC presets, a `SecretStore` for HashiCorp Vault (KV v2 over the JDK HTTP client) or AWS Secrets Manager (SDK 2.59.16); in-process stubs in smoke, Docker checks (`docker`) and a new tag/profile `cloud` for paid or personal accounts (skipped without credentials), `primaryTests` (shared infrastructure tests written once), harness keys `cloud` and `container` (image build and smoke run in Docker on the ubuntu CI), the starter "Web with containers and infrastructure". Deferred: MockServer, Moon, Azure Playwright Workspaces, Playwright on cloud farms, Azure Key Vault, ReportPortal in compose, TestMu AI mobile, AWS Device Farm, Firebase Test Lab (ruling R-P1 of plan 3k). Plan: `2026-12-10-plan-3k-infrastructure.md`.
- **3l (done 2026-12-10):** spec step 19, domain presets — the last Release-2 step. A domain on the first wizard step (Generic by default, no `preset` key) pre-selects the options recommended for it, marks every recommendation with a 💡 badge and its reason, and adds "Domain notes" to the generated README. Ten presets as catalog data (`catalog/java/presets/*.yaml`, en/uk): Medical / Healthcare, Health & Fitness, Finance / Banking / FinTech, Insurance, Automotive, Sport / Betting, E-commerce / Retail, Telecom, Logistics, EdTech. `applyPreset` only adds (never a paid or ⚖ option, never over a user's choice or into a taken single-select step, never breaking the selection); the wizard withdraws untouched preset additions when the domain changes, starters re-apply the domain, the CLI takes `--preset <id>`. Two new protocol options in the group "Industry standards": HAPI FHIR 9.0.0 (FHIR R4 parse/encode, no REST client) and Prowide Core SRU2025-10.3.20 (SWIFT MT). Harness: one `preset-<id>` combo per domain (checked against `applyPreset` by a CLI test) and two `industry-*` combos. Deferred: jPOS / ISO 8583 (AGPL-3.0), dcm4che / DICOM (not on Maven Central), Synthea (a data generator, README note), HAPI HL7 v2, the FHIR REST client and validator, ISO 20022 (pw-iso20022), SIP / Diameter, EDI, the domains Government, Media / Streaming, Gaming, Travel (rulings R-P3, R-P6, R-P7 of plan 3l). Plan: `2026-12-10-plan-3l-domain-presets.md`.
- **Release 2 complete (2026-12-10):** spec steps 1–20 are all implemented (3l closes step 19). Backlog beyond Release 2: Gradle (Kotlin DSL), the build alternative of decisions step 1, not generated yet (Maven only) and editing / upgrading an already generated framework (re-applying a changed selection to an existing project); plus the deferrals listed per plan above.
- **Release-2 improvements (`docs/improvements.md`, agreed order B4 → C4 → C3 → A6):**
  - **5a (done 2026-12-11), B4 secrets protection:** a Gitleaks option in the Code quality step (group "Secret scanning", off by default; gitleaks 8.30.1, MIT): `.gitleaks.toml` (default rules, allowlist for build output only; `.env.example` stays scanned), a POSIX `sh` pre-commit hook in `.githooks/` that `init-git` switches on through `core.hooksPath` (only warns when gitleaks is not installed), and a `secrets` job in all seven CIs that downloads the pinned release binary, checks its SHA-256 and scans the full git history on pull requests and pushes. Harness: `HARNESS_GITLEAKS` scans every generated project (the repository CI downloads the pinned binary on Linux and Windows) and the `gitHook` key runs the generated init-git and checks that the hook stops a fake key; three `secrets-gitleaks-*` combos. Also fixes plan 3j's CircleCI nightly job list with a browser matrix plus non-functional checks. Deferred: gitleaks-action (licence key for organisations), the pre-commit framework (README alternative only), Betterleaks (until a stable v2), TruffleHog / detect-secrets (rulings R-P1, R-P3, R-P8 of plan 5a). Plan: `2026-12-11-plan-5a-secrets-protection.md`.
- **Plan 4 (catalog freshness bot, C2) done:** `fb freshness` checks catalog versions on Maven Central (G11 holdback, version lines, pins and holds reported); the weekly `catalog-freshness.yml` applies bumps and opens a pull request gated by typecheck, unit tests and the harness. Repository status (archived/deprecated) and the scheduled refresh of the GitHub metrics (`fb metrics --write`, plan 3f2): plan 4b.
- **Plan 4b (done 2026-12-07):** `fb status` reports archived, disabled, missing, renamed and inactive GitHub repositories and Maven relocations (of the catalog version and of the newest release); report only, the weekly bot keeps one issue "Catalog status: libraries to review". The bot refreshes `metrics.json` every 28 days (`fb metrics --write --older-than-days 28`) in its pull request; the harness runs only for version changes. Plan: `2026-12-07-plan-4b-repo-status-metrics.md`. 3e3, 3g, 3h done 2026-12-08; 3i done 2026-12-09; 3j, 3k and 3l done 2026-12-10.

Additions accepted 2026-12-04 (from a review of colleagues' framework layouts and tool maps):

- **3b:** Playwright page objects use role-first locators (`getByRole` / `getByLabel`) instead of CSS ids; the demo SUT gets the labels and roles this needs. Selenium keeps ids/CSS (no role locator API).
- **3c2:** test data rules — data factories prefix generated IDs with a run id (no two tests share a record), a teardown registry deletes entities created through the API, and the generated README states both rules.
- **3d:** close the gap with decisions 13.2 — Playwright trace (and video) kept for failed tests; templates have no tracing yet. Check how it combines with step 14 retries (JUnit Pioneer, Surefire `rerunFailingTestsCount`); "trace on first retry" is a Playwright Test (TypeScript) setting with no Java equivalent, so it is done manually or not at all.
- **3d3:** new option — generated `AGENTS.md` (plus a `CLAUDE.md` that points to it) with rules for AI assistants built from the selection: layers, no assertions in page objects, `@smoke` tagging, secrets only in env, the `mvnw -Psmoke -Denv=` commands. Guidance only; CI stays the real gate.
- Not taken: a separate e2e (UI+API) layer, non-Java tools (excluded by decisions.md), Gauge, TestingBot/TestGrid (Release 2 at most), Mockoon, Checkov.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure (no `fs`, `path`, `process`, DOM); the purity test keeps passing.
- Catalog is data: no option id may appear in engine logic. Templates may test `has.<flag>` flags only; any new flag is derived generically or added to the generator's flag map in one place.
- Every option YAML has `summary` (≤ 3 sentences) and `details` in `en` and `uk`, `verifiedAt`, `sourceUrls` (Maven Central metadata URL at minimum), `license.spdx`, `pricing`.
- Versions: Cucumber 8.1.0 only with JUnit 6 (and TestNG, see ⚠ below); Cucumber 7.34.9 only with JUnit 5. Serenity BDD 5.4.2 only with JUnit 6; 4.2.34 only with JUnit 5. Allure with JUnit 5 uses the 2.35.x line (verify the exact artifact: `allure-junit5` 2.35.6 is a relocation — follow it to its target and use that coordinate). JUnit 5 = 5.14.5 via `org.junit:junit-bom`.
- G8/G13 rules: Cucumber + TestNG is **allowed with ⚠** ("`cucumber-testng` is deprecated for removal in Cucumber 8"). Serenity + TestNG is **disabled** (support not confirmed), alternatives: Cucumber. Serenity + Playwright is **disabled** (Serenity drives browsers through its own Selenium integration), alternatives: Cucumber.
- Generated projects: English only; BDD layers follow `features → steps → pages / api → core` (steps call page objects and services, never raw drivers). Cucumber also writes `target/cucumber-report.html` and `target/cucumber.json` (decisions 13.2).
- Quality bar (unchanged): for every harness combo `.\mvnw.cmd test -Psmoke -Denv=dev` and `./mvnw test -Psmoke -Denv=dev` pass with no external services; `-Psmoke` runs only `@smoke` scenarios/tests on every runner; no profile runs everything.
- The browser ZIP stays byte-identical to the CLI ZIP for every harness combo (existing parity tests cover new combos automatically — keep it so).
- Local Maven on this Windows host needs `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`; Java 17 combos need a process-local `JAVA_HOME_17_X64` or are SKIPPED locally (CI runs them). Local E2E: `$env:PW_CHANNEL='msedge'`; never run `npx playwright install` locally.
- Commits: author is the repo-local git identity (Alex); never change git config.

## Review Focus

1. A selection saved before this plan (localStorage, share link, `framework-builder.json`, CLI JSON) has no `approach` key → it must load as Classic, with no validation issue and no "dropped" notice. (Task 2 test `missing required step falls back to its default`.)
2. User picks Cucumber with JUnit 6, then switches runner to JUnit 5 → Cucumber silently moves to 7.34.9 and Allure to the 2.35 line; summary, dependency table and POM never show a stale 8.x/3.x artifact, and Maven Enforcer `dependencyConvergence` passes. (Task 3 generator test + Task 6 harness combo `bdd-cucumber-junit5-selenium-java17-single`.)
3. `-Psmoke` with Cucumber on **TestNG** must still run only `@smoke` scenarios (TestNG groups do not see Cucumber tags). (Task 4 harness combo `bdd-cucumber-testng-api-single`, asserting test counts.)
4. `includeExamples: false` with BDD → no example features/steps, and `mvnw test -Psmoke` must not fail on "no tests"/"no features found". (Task 4 combo `bdd-cucumber-no-examples-single`.)
5. Multi-module + Cucumber: each `*-tests` module has its own features, glue and runner; no module gets a runner without features or features without glue. (Task 4 generator test + combo `bdd-cucumber-junit6-playwright-multi`.)

---

### Task 1: JUnit 5 runner

**Files:**
- Create: `catalog/java/options/runner/junit5.yaml`
- Modify: `catalog/java/options/reports/allure.yaml` (variant for JUnit 5), other options whose variants list `junit6` in `requiresAnyOf` where JUnit 5 also works (check `logging`, `web`, `api` options), `templates/java/runner-junit6/**` → rename folder to `runner-jupiter` and point both `junit5.yaml` and `junit6.yaml` at it
- Create: `harness/combos/junit5-selenium-java17-single.json`
- Test: `packages/engine/test/evaluate.test.ts`, `packages/generator/test/pom.test.ts`, `packages/cli/test/real-catalog.test.ts`

**Interfaces:**
- Produces: option id `junit5` (step `runner`, not default, version 5.14.5, artifacts `org.junit:junit-bom` import + `org.junit.jupiter:junit-jupiter` test). Template folder `runner-jupiter` used by `junit5` and `junit6`. Generator flag `has.jupiter` true when either is selected (templates that today test the JUnit-6 path switch to `has.jupiter`).

- [ ] Write failing tests: real catalog evaluates `junit5` as enabled for java-17/21/25; with `{runner:[junit5], reports:[allure]}` the resolved Allure variant is the 2.35.x one and its artifacts contain no `allure-jupiter` 3.x; generated POM for that selection imports `junit-bom` 5.14.5 and no `6.` JUnit version appears anywhere in it.
- [ ] Run `npm test` — the new tests fail.
- [ ] Implement catalog + template rename + flag. Summary/details in en/uk: JUnit 5 is for compatibility with libraries still built against JUnit 5 (e.g. Pact JVM); JUnit 6 stays the default.
- [ ] `npm test`, `npm run typecheck` green; harness combo `junit5-selenium-java17-single` (Java 17, JUnit 5, Selenium, REST Assured, Allure, Logback) and `defaults-multi` pass locally (`node harness/run-harness.mjs <combo>`; Java 17 needs the process-local override or is SKIP — then record it and rely on CI).
- [ ] Commit `feat(catalog): add JUnit 5 runner sharing the Jupiter templates`.

### Task 2: Engine — `warnWith` constraint and default for missing required steps

**Files:**
- Modify: `packages/engine/src/types.ts`, `packages/engine/src/evaluate.ts`, `packages/engine/src/catalog-validate.ts`, `catalog/java/schema/option.schema.json`, `packages/app/src/model/sanitize.ts` (if defaults are applied there), `packages/app/src/components/OptionCard.tsx`, `packages/app/src/components/Badges.tsx`, `packages/app/src/i18n/ui.ts`, `packages/generator/src/generate.ts` (README caveats)
- Test: `packages/engine/test/evaluate.test.ts`, `packages/engine/test/catalog-validate.test.ts`, `packages/app/test/components/option-card.test.tsx`, `packages/app/test/model/sanitize.test.ts`, `packages/generator/test/generate-core.test.ts`

**Interfaces:**
- Produces: `Constraint.type` gains `'warnWith'` (fields: `options`, `reason`; `fixStep`/`alternatives` optional). Evaluated option state gains `warnings: I18n[]` (empty when none): a `warnWith` constraint whose `options` intersect the selection adds its `reason`; the option stays `enabled`. `validateSelection` never reports warnings as issues. The generated README gets a "Known caveats" section listing every warning of the selected options (English text), omitted when there are none.
- Produces: when a **required** single-select step has no choice in a loaded selection (any source), its `default: true` option is applied; no issue, no "dropped ids" notice.

- [ ] Write failing tests: `evaluate` with a fixture option `warnWith: [testng]` returns `state: 'enabled'` + one warning when `testng` is chosen and none otherwise; `catalog-validate` rejects a `warnWith` that references an unknown option; `OptionCard` renders a ⚠ badge whose accessible name contains the warning text in the active language; README contains `## Known caveats` only when a warning applies; test `missing required step falls back to its default` (selection without `choices.approach`, using a fixture catalog with an `approach` step) yields the default and no issues.
- [ ] Run tests — fail.
- [ ] Implement. Keep `deprecated` (option-wide ⚠) and `warnWith` (combination ⚠) visually the same badge, with distinct texts.
- [ ] `npm test`, `npm run typecheck` green. Commit `feat(engine): warnWith constraint for allowed-with-caveat combinations` and `fix(app): apply defaults for required steps missing from a loaded selection` (if a separate change was needed).

### Task 3: Approach step, Cucumber and Serenity in the catalog

**Files:**
- Create: `catalog/java/steps/approach.yaml` (`order: 3`, `select: single`, `required: true`; renumber later steps' `order` by +1), `catalog/java/options/approach/classic.yaml`, `catalog/java/options/approach/cucumber.yaml`, `catalog/java/options/approach/serenity.yaml`
- Modify: `catalog/java/options/reports/allure.yaml` (auto-include the right Cucumber adapter when Cucumber is chosen — via variants or a separate auto option `allure-cucumber`, implementer's call, but no option id in engine code), `catalog/java/catalog.json` (`catalogVersion` → `2026.12.1`)
- Test: `packages/cli/test/real-catalog.test.ts`, `packages/engine/test/resolve.test.ts`, `packages/generator/test/pom.test.ts`

**Interfaces:**
- Produces: step id `approach`; option ids `classic` (default, depth `full`, no artifacts, no templates), `cucumber` (module `root`, templates `[bdd-cucumber]`), `serenity` (module `root`, templates `[bdd-serenity]`).
- `cucumber` variants: current 8.1.0 `requiresAnyOf: [junit6, testng]` (BOM `io.cucumber:cucumber-bom` import; `cucumber-java`; `cucumber-junit-platform-engine` + `org.junit.platform:junit-platform-suite` for JUnit, `cucumber-testng` for TestNG — split into two variants if artifacts differ); previous 7.34.9 `requiresAnyOf: [junit5]`. Constraint `warnWith: [testng]` with the deprecation reason.
- `serenity` variants: current 5.4.2 `requiresAnyOf: [junit6]`, previous 4.2.34 `requiresAnyOf: [junit5]` (artifacts: `serenity-core`, `serenity-junit5`, `serenity-cucumber`; plugin `serenity-maven-plugin` for the aggregate report). Constraints: `conflictsWith [testng]` (fixStep `runner`, alternatives `[cucumber]`), `conflictsWith [playwright]` (fixStep `web`, alternatives `[cucumber]`).
- Allure + Cucumber 8 → `allure-cucumber8-jvm`; Allure (2.35 line) + Cucumber 7 → `allure-cucumber7-jvm` of that line.

- [ ] Write failing tests: real catalog has step order build(1), runner(2), approach(3), web(4)…; resolve `{runner:[junit6], approach:[cucumber]}` → Cucumber 8.1.0 with `cucumber-junit-platform-engine`; `{runner:[junit5], approach:[cucumber]}` → 7.34.9; `{runner:[testng], approach:[cucumber]}` → enabled with one warning; `serenity` disabled with TestNG and with Playwright, each with the right `fixStep` and alternative; Allure + Cucumber 8 pulls `allure-cucumber8-jvm`.
- [ ] Run tests — fail. Implement catalog files (en/uk texts per Global Constraints). Tests green; commit `feat(catalog): approach step with Cucumber and Serenity BDD`.

### Task 4: Cucumber templates

**Files:**
- Create: `templates/java/bdd-cucumber/**`
- Modify: `packages/generator/src/generate.ts` / `pom.ts` only where a template module needs a new POM fragment kind; `harness/combos/*` (new combos below)
- Test: `packages/generator/test/generate-bdd.test.ts` (new), snapshot updates

**Interfaces:**
- Consumes: flags `has.jupiter`, `has.testng`, `has.playwright`, `has.selenium`, `has.rest`, `has.allure`, `project.includeExamples`; module tree from `buildModuleTree`.
- Produces (per tests module that has examples): `src/test/resources/features/<area>/*.feature`, `src/test/java/<pkg>/tests/steps/*Steps.java`, `src/test/java/<pkg>/tests/hooks/Hooks.java`, runner `src/test/java/<pkg>/tests/CucumberTest.java` (JUnit: `@Suite @IncludeEngines("cucumber") @SelectClasspathResource("features")` + glue configuration parameter; TestNG: extends `AbstractTestNGCucumberTests`), `src/test/resources/junit-platform.properties` or `cucumber.properties` with `cucumber.plugin` = pretty, html, json (+ Allure adapter when Allure is selected).
- Example scenarios: always `config.feature` (`@smoke`, checks config loading via `ConfigLoader`); with a web engine `login.feature` (`@smoke` + one `@regression`) using the engine's `LoginPage` against the demo SUT; with REST Assured `users.feature` (`@smoke`) using `UserService` against the WireMock stubs. Hooks take a screenshot on failure for web and attach it to Allure when selected.

- [ ] Write failing generator tests: file list for `{junit6, cucumber, playwright, rest-assured, allure}` single-module contains the files above and no classic example tests that duplicate the scenarios (classic `LoginSmokeTest`/`UserSmokeTest` are replaced by scenarios when Cucumber is selected; `FrameworkSmokeTest`/`ConfigPrecedenceTest` stay); TestNG variant generates `AbstractTestNGCucumberTests` runner; multi-module: `ui-tests` gets only `login.feature`+its steps, `api-tests` only `users.feature`, each with its own runner and glue; `includeExamples:false` → no `.feature`/`*Steps.java`, runner still present.
- [ ] Run — fail. Implement templates.
- [ ] Smoke filtering: JUnit — Cucumber tags map to JUnit tags, so the existing `<groups>smoke</groups>` profile works (prove it with the harness test counts). TestNG — make `-Psmoke` restrict scenarios to `@smoke` (e.g. `cucumber.filter.tags` set by the smoke profile); no profile runs all.
- [ ] "No features" must not fail the build (`includeExamples:false`): configure the runner/engine so an empty feature set passes (e.g. `cucumber.features` default + Surefire `failIfNoSpecifiedTests=false` / JUnit `junit.platform.discovery.issue` settings — implementer verifies with the harness).
- [ ] Create combos: `bdd-cucumber-junit6-playwright-multi.json` (Java 21, Playwright + REST Assured + Allure, multi), `bdd-cucumber-junit5-selenium-java17-single.json`, `bdd-cucumber-testng-api-single.json` (Java 25, REST Assured only), `bdd-cucumber-no-examples-single.json`. Harness must also assert that the smoke run executed > 0 tests and fewer tests than an unprofiled run where the combo has `@regression` scenarios (extend `run-harness.mjs` with an optional `expect` block in the combo JSON: `{ "smokeTestsMin": n, "fullRunExceedsSmoke": true }`).
- [ ] `npm test`, typecheck, all harness combos green locally (Java 17 → SKIP allowed locally, note it). Commit `feat(generator): Cucumber BDD templates for JUnit and TestNG` and `test(harness): BDD combos with smoke-count expectations`.

### Task 5: Serenity BDD templates

**Files:**
- Create: `templates/java/bdd-serenity/**`, `harness/combos/bdd-serenity-junit6-selenium-single.json`
- Test: `packages/generator/test/generate-bdd.test.ts`

**Interfaces:**
- Consumes: as Task 4. Produces: Serenity + Cucumber runner (`@Suite` + `@IncludeEngines("cucumber")` with `io.cucumber.core.plugin.SerenityReporterParallel` or the plugin the verified Serenity version documents), `serenity.conf` (headless Chrome, `webdriver.driver=chrome`), feature files as in Task 4; web steps use Serenity-managed WebDriver through the existing Selenium `LoginPage` pattern (Serenity `PageObject` allowed); `serenity-maven-plugin` `aggregate` bound to `post-integration-test` is NOT required for smoke — bind report aggregation so `mvnw test` alone does not fail.

- [ ] Failing generator test: Serenity selection produces `serenity.conf`, runner, features, and no Playwright/Selenium `DriverFactory` usage in steps. Run — fail. Implement.
- [ ] Harness combo `bdd-serenity-junit6-selenium-single` (Java 21, Selenium + REST Assured) green locally (needs Chrome/Edge headless — if the local host cannot run it, record SKIP reason and rely on CI Linux).
- [ ] `npm test`, typecheck green. Commit `feat(generator): Serenity BDD templates`.

### Task 6: App — Approach step, warnings and E2E

**Files:**
- Modify: `packages/app/src/i18n/ui.ts` (any new UI strings), `packages/app/e2e/wizard.spec.ts`, `packages/app/e2e/a11y.spec.ts` (new step covered), `packages/app/test/components/wizard.test.tsx`
- Test: as listed

**Interfaces:**
- Consumes: catalog-driven steps (no per-step code expected); `warnings` from Task 2.

- [ ] Write failing tests: component — choosing TestNG then Cucumber shows the ⚠ warning text in the card and the summary; switching JUnit 6 → JUnit 5 with Cucumber chosen updates the dependency table to Cucumber 7.34.9 (no 8.1.0 left). E2E — walk the wizard with Approach = Cucumber, download ZIP, assert it contains `features/` and equals the CLI ZIP for the same exported selection (existing parity helper); axe has zero violations on the Approach step.
- [ ] Run — fail; implement whatever the tests reveal (expected: little or nothing beyond strings).
- [ ] `npm test`, typecheck, `npm run app:build`, E2E (`$env:PW_CHANNEL='msedge'; npm run e2e -w @fb/app` or the existing script) green. Commit `feat(app): approach step and compatibility warnings in the wizard`.

### Task 7: Docs and CI sweep

**Files:**
- Modify: `README.md` (supported runners/approaches), `docs/decisions.md` only if a G9 fact changed during re-verification (add a dated line under "Результати G9"), `.github/workflows/ci.yml` (only if new combos need Chrome/Java setup they do not already get)
- Test: none new; full verification

- [ ] Re-run the whole suite: `npm test`, `npm run typecheck`, `npm run app:build`, E2E, every harness combo. Record results (incl. SKIPs and why) in the task report.
- [ ] Commit `docs: runners and BDD approaches in README`.
