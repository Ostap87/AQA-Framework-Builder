# Plan 3c2: Test data, Configuration & DI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two wizard steps and the test-data rules. Every allowed combination still passes smoke with no external services.
- **Test data** (spec step 10): the generators Datafaker, Instancio and EasyRandom, and the data sources JSON, YAML, CSV and Excel.
- **Configuration & DI** (spec step 11): the config libraries Typesafe Config, SmallRye Config, Owner and dotenv; the DI containers Spring, Guice and PicoContainer.
- **Test-data rules** (accepted addition):
  - generated IDs are prefixed with a run id;
  - a teardown registry deletes the entities that tests created through the API;
  - the generated README states both rules.

**Architecture:**
- **The rules live in core, for every project.**
  - `RunId` is one id per JVM run, overridable with `-Drun.id`.
  - `TestDataFactory` builds uniquely prefixed ids and demo users.
  - `TeardownRegistry` is a LIFO list of cleanup actions that tests drain in their after-hook.
  - Generator options only change how `TestDataFactory` fills values: Datafaker, Instancio or EasyRandom, falling back to the JDK.
- **Data sources** add a `TestDataLoader` with one method per format, files under `src/test/resources/testdata/<env>/`, and one data-driven example per runner: `@ParameterizedTest @MethodSource` for JUnit, `@DataProvider` for TestNG.
- **Config libraries** keep the existing `Config` facade and the `ConfigLoader` precedence: `-D`, then the environment variable, then the file. A library only replaces the *file layer*:
  - properties by default;
  - HOCON `.conf` with Typesafe;
  - a SmallRye `SmallRyeConfig` over the same properties;
  - an Owner interface over the same properties.

  dotenv adds a `.env` layer between the environment variable and the file.
- **DI:**
  - Non-BDD projects get a container class (Spring `@Configuration`, Guice `AbstractModule`) and one example test that receives `TestDataFactory` and `TeardownRegistry` by injection.
  - BDD projects get a `ScenarioContext` shared between step classes through the Cucumber object factory of the chosen container. PicoContainer is auto-included with BDD.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`, the quality bar: smoke passes with no real product.
- `docs/decisions.md`: steps 10 and 11, G8, G10–G14, and "Результати G9 → кроки 8–11".
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`, the 3c2 entry and its accepted additions.
- Facts: `docs/research/2026-12-05-plan-3c2-versions.md`. Every number below comes from it.

## Versions (verified on Maven Central 2026-12-05; copy the URLs from the research doc into `sourceUrls`)

| Option id | Variants | Artifacts / facts |
|---|---|---|
| `datafaker` | current 2.7.0, newer 3.0.0 | `net.datafaker:datafaker`; Java 17; Apache-2.0. Templates use only `name().fullName()`, `name().firstName()` and `internet().emailAddress()`, which exist in both lines. `default: true`. |
| `instancio` | current 6.2.2, requiresAnyOf `[junit6]`; current 6.2.2 for TestNG, requiresAnyOf `[testng]`; previous 5.6.0, requiresAnyOf `[junit5]` | `org.instancio:instancio-core`, plus `instancio-junit` for the JUnit variants only. There is no TestNG module. Apache-2.0. |
| `easy-random` | current 6.0.1 | `org.jeasy:easy-random`; Java 17; MIT. Brings datafaker 2.7.0 and slf4j-api 2.0.18. `details` says the README still calls it "maintenance mode". |
| `data-json` | no artifact of its own | Auto-includes `jackson2` unless `jackson3` is selected. `default: true`. |
| `data-yaml` | no artifact of its own | Auto-includes `jackson2` unless `jackson3` is selected, plus hidden `jackson2-yaml` (if `jackson2`) or `jackson3-yaml` (if `jackson3`). |
| `jackson2-yaml` | hidden; versions follow `jackson2` (2.21.9) | `com.fasterxml.jackson.dataformat:jackson-dataformat-yaml`. Brings snakeyaml 2.5. |
| `jackson3-yaml` | hidden; versions follow `jackson3` (3.1.9 current, 3.3.0 newer) | `tools.jackson.dataformat:jackson-dataformat-yaml`. Brings snakeyaml-engine 3.0.1. |
| `data-csv` | current 1.14.1 | `org.apache.commons:commons-csv`. Brings commons-io 2.20.0 and commons-codec 1.19.0. |
| `data-excel` | current 5.5.1, newer 6.0.0 | `org.apache.poi:poi-ooxml`. 6.0.0 needs Java 17. Brings log4j-api, xmlbeans, commons-compress 1.28.0, commons-collections4 and commons-io. |
| `typesafe-config` | current 1.4.10 | `com.typesafe:config`; no dependencies. Serenity 5.4.2 brings 1.4.5. |
| `smallrye-config` | current 4.3.0, previous 3.18.3 | `io.smallrye.config:smallrye-config`; Java 17. Has an internal jboss-logging 3.6.0/3.6.3 conflict. |
| `owner` | current 1.0.12, `status: deprecated` (G13 ⚠) | `org.aeonbits.owner:owner`; BSD-3-Clause. No release since 2020-06-06. |
| `dotenv` | current 3.2.0 | `io.github.cdimascio:dotenv-java`; Java 11; no dependencies. `default: true`. |
| `spring-di` | current 7.1.0, requiresAnyOf `[junit6, testng]` | `org.springframework:spring-context` (compile, `core` module) and `spring-test` (test). SpringExtension 7.x needs JUnit Jupiter 6; TestNG uses `AbstractTestNGSpringContextTests`. |
| `guice` | current 7.0.0, `status: deprecated` (G13 ⚠: no release since 2023-05-12, repo active) | `com.google.inject:guice`; brings guava 31.0.1-jre and error_prone_annotations 2.7.1. |
| `picocontainer` | current 2.16, requiresAnyOf `[cucumber, serenity]` | `org.picocontainer:picocontainer` comes through `cucumber-picocontainer`. BSD-3-Clause. |
| `cucumber-picocontainer`, `cucumber-spring`, `cucumber-guice` | hidden; `bomManaged` (no version) | `io.cucumber:<id>`, scope test. Version from the `cucumber-bom` import: 8.1.0 / 7.34.9, and 8.0.4 under Serenity. `cucumber-spring` and `cucumber-guice` do not bring Spring or Guice. |

Convergence pins (managedOnly; each at the highest version any option requests, and identical to any existing pin of the same coordinate):
- slf4j-api 2.0.20.
- commons-io 2.22.0 and commons-codec 1.22.0. Both pins already exist; POI 6.0.0 asks for codec 1.23.0, so raise the pin to 1.23.0 in every file that declares it.
- snakeyaml 2.7.
- datafaker, at the highest *current* request: 2.7.0, declared by easy-random. A pin must not force the `newer` 3.0.0 on everyone, which is Ruling R-P5.
- jboss-logging 3.6.3.Final, already pinned by hibernate; declare the identical pin on smallrye-config.
- `com.typesafe:config` 1.4.10 on typesafe-config, for the Serenity combination.
- Guava and error_prone, only if the harness shows a divergence, at the existing pin values.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data: no option id may appear in engine logic. Templates test only `has.<flag>` / `here.<optionId>`. A new derived flag goes only into the flag map in `packages/generator/src/generate.ts`. Main templates in multi-module projects have no `here.*`, so use `has.*` there.
- Every new or changed option YAML has:
  - `summary` (≤ 3 sentences) and `details`, each in `en` and `uk`;
  - `verifiedAt: "2026-12-05"`;
  - `sourceUrls` (Maven Central metadata at minimum);
  - `license.spdx` and `pricing`.

  Hidden options carry the same fields.
- G8: an incompatible option is disabled with a reason (en and uk), a `fixStep` and, where one exists, `alternatives`. G13: `owner` and `guice` are `status: deprecated` with a ⚠ reason.
- **New steps and order:**
  - `catalog/java/steps/data.yaml`: id `data`, `order: 8`, title "Test data" / "Тестові дані", `select: multi`, `required: false`.
  - `catalog/java/steps/config.yaml`: id `config`, `order: 9`, title "Configuration & DI" / "Конфігурація та DI", `select: multi`, `required: false`.
  - `logging` moves to 10, `reports` to 11 and `ci` to 12. `db` stays 6 and `assertions` stays 7.
- **Exclusive choices:**
  - one config file layer per project: `typesafe-config`, `smallrye-config` and `owner` are pairwise `conflictsWith`;
  - one DI container per project: `spring-di`, `guice` and `picocontainer` are pairwise `conflictsWith`.
- **Defaults:**
  - `datafaker`, `data-json` and `dotenv` are `default: true`. A new wizard state and `harness/combos/defaults-*.json` gain them; update the combos' `expect` blocks.
  - No DI container is default for non-BDD projects.
  - PicoContainer is auto-included when `cucumber` or `serenity` is selected, unless `spring-di` or `guice` is.
- **Generated projects:**
  - English only.
  - Layers are `tests → steps → pages / api / db → core`. `TestDataFactory`, `RunId`, `TeardownRegistry` and `TestDataLoader` live in `core` (`<package>.core.data`), and assertions stay in tests.
  - No secrets in files: `.env` stays git-ignored and `.env.example` lists keys with empty values.
- **Quality bar:**
  - For every harness combo, `.\mvnw.cmd test -Psmoke -Denv=dev` and `./mvnw test -Psmoke -Denv=dev` pass with no external services and no Docker.
  - Every combo has an `expect` block.
  - The browser ZIP stays byte-identical to the CLI ZIP.
- `catalogVersion` becomes `2026.12.5`, once, in Task 1.
- **Local host:**
  - Set `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'` and `$env:JAVA_HOME_17_X64=$env:JAVA_HOME`. Java 25 combos SKIP locally.
  - E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the author is the repo-local identity (never change git config), and every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1:** config files stay `.properties`. YAML config files (`decisions.md` 11) are not added; Typesafe uses `.conf`. Cost if wrong: one more file layer later.
- **R-P2:** Spring `@ConfigurationProperties` is deferred. It lives in `spring-boot` 4.2.0, not in the Spring Framework artifacts, and binding outside a Boot app is unverified. Cost if wrong: one option later.
- **R-P3:** `datafaker`, `data-json` and `dotenv` are `default: true`, as `decisions.md` names them defaults. Cost if wrong: remove the flag; defaults combos change.
- **R-P4:** Serenity with `spring-di` or `guice` is disabled, because Serenity documents only PicoContainer. The alternative is `picocontainer`. Cost if wrong: enable it and add combos.
- **R-P5:** the datafaker pin is 2.7.0, the highest *current* request. The `newer` 3.0.0 with EasyRandom is a documented known limit, unreachable until version preferences are passed. Cost if wrong: a constraint or a second pin later.
- **R-P6:** the teardown demo calls the WireMock-backed API with the JDK `HttpClient` in one shared test, not through each API client option. Cost if wrong: per-client demos.
- **R-P7:** `TestDataFactory`, `RunId` and `TeardownRegistry` are generated for every project, with or without a data option, because the rules apply to all tests. Cost if wrong: gate them on `has.testData`.

## Review Focus

1. **Old selections:** a saved selection with no `data` and no `config` keys still loads. It generates the same files as before, except the core data classes (R-P7), the README rules section and the catalog version stamp. Cucumber and Serenity selections also get PicoContainer automatically, so `ScenarioContext`, the step-class constructors, the `cucumber-picocontainer` dependency and (Serenity) `SerenityPicoObjectFactory` change too. Pinned in Task 1.
2. **Parallel runs:** two tests creating a user in the same run get different ids, and two runs get different prefixes. `-Drun.id=abc` makes the prefix `abc`. Pinned in Task 1 by `TestDataFactoryTest`, generated and run in smoke.
3. **A failing test still cleans up:** the registry drains in the after-hook even when the test body throws, and one failing cleanup action does not stop the others. Pinned in Task 1 (generated `TeardownRegistryTest`) and Task 4 (API demo).
4. **Configuration precedence is unchanged by every config option:** `-D` beats the environment variable, which beats `.env`, which beats the file. This holds with Typesafe, SmallRye and Owner too. Pinned in Task 5 by a generated `ConfigPrecedenceTest` in smoke.
5. **BDD with DI:** two step classes in one scenario see the same `ScenarioContext` instance, and two scenarios see different instances. This must hold for Cucumber + PicoContainer / Spring / Guice and Serenity + PicoContainer. Pinned in Task 7.

---

### Task 1: Steps `data` and `config`, the core test-data rules, flags and the catalog version

**Files:**
- Create:
  - `catalog/java/steps/data.yaml`, `catalog/java/steps/config.yaml`;
  - `templates/java/core/src/main/java/{{packagePath}}/core/data/{RunId,TestDataFactory,TeardownRegistry}.java.hbs`;
  - generated tests `.../tests/data/{TestDataFactoryTest,TeardownRegistryTest}.java.hbs`, tagged smoke, in the runner-specific style. Check how the existing runner templates branch on `has.jupiter`.
- Modify:
  - `catalog/java/steps/{logging,reports,ci}.yaml` (order 10, 11, 12);
  - `catalog/java/catalog.json` (`2026.12.5`);
  - `packages/generator/src/generate.ts`: new flags `testData` (any generator option) and `dataSources` (any `data-*` option);
  - `templates/java/core/README.md.hbs`: a "Test data rules" section.
- Test: `packages/generator/test/generate-data.test.ts` (new) and the existing catalog/step tests.

**Interfaces (produces):**
- `RunId.value(): String`: the `run.id` system property if set, otherwise `yyyyMMddHHmmss` plus 4 random base-36 chars, computed once per JVM.
- `TestDataFactory.uniqueId(String entity): String` returns `<runId>-<entity>-<n>`, where `n` is an `AtomicLong` per JVM.
- `TestDataFactory.user(): DemoUser` gives a record `(id, name, email)`. The name and email come from the JDK fallback; Task 2 swaps in a generator.
- `TeardownRegistry`:
  - instance API: `register(String description, ThrowingRunnable action)` and `cleanup()`. `cleanup()` runs the actions LIFO, collects failures, and after all actions throws one `AssertionError` with the others suppressed.
  - `static TeardownRegistry forCurrentThread()` is the non-DI access path.

- [ ] **Step 1: Write failing generator tests**
  - `defaults-multi` generates `core/data/RunId.java` and the two data tests in a tests module.
  - A selection without `data`/`config` keys generates no other new files (Review Focus 1).
  - The step order list is `build, runner, approach, web, api, db, assertions, data, config, logging, reports, ci`.
- [ ] **Step 2:** Run `npx vitest run packages/generator/test/generate-data.test.ts` and confirm it FAILs.
- [ ] **Step 3: Implement.**
  - The generated `TestDataFactoryTest` asserts: 1000 ids are unique; every id starts with `RunId.value()`; with `run.id=abc` the prefix is `abc`. Test the prefix through a package-private `RunId.compute(String override)`, so the JVM-wide value is untouched.
  - The generated `TeardownRegistryTest` asserts LIFO order, and that a failing action still lets the others run and the error is reported.
- [ ] **Step 4: Verify.**
  - `npm test`, `npm run typecheck`, `app:e2e` (the wizard shows the two empty steps the way the app handles empty steps today).
  - Harness: `defaults-multi`, `classic-testng-single`, `bdd-cucumber-junit6-single`. Use whichever names exist; list them with `ls harness/combos`.
- [ ] **Step 5: Commit** `feat(engine): Test data and Configuration steps with run-id data rules`.

### Task 2: Data generators — Datafaker, Instancio, EasyRandom

**Files:** `catalog/java/options/data/{datafaker,instancio,easy-random}.yaml`; templates `templates/java/data-<id>/...`; `TestDataFactory.java.hbs` branches on `has.datafaker` / `has.instancio` / `has.easyRandom` (add these flags); combos.

**Interfaces:**
- Consumes `TestDataFactory.user()` from Task 1. Its name and email come from:
  - Datafaker, when selected;
  - otherwise the JDK.

  Ids always come from `uniqueId`, so the run-id rule holds with every generator.
- Adds `TestDataFactory.random(Class<T> type): T`:
  - Instancio if selected (`Instancio.create(type)`);
  - else EasyRandom (`new EasyRandom().nextObject(type)`);
  - not generated when neither is selected.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve tests: instancio picks 6.2.2 + `instancio-junit` for junit6, 6.2.2 core-only for testng, and 5.6.0 + `instancio-junit` for junit5.
  - Generator tests: `TestDataFactory.java` contains `Faker` only when datafaker is selected.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - Write the options.
  - Templates:
    - one smoke example per generator, `tests/data/<Generator>ExampleTest`. With JUnit, the Instancio example uses `@ExtendWith(InstancioExtension.class)` plus `@Seed`; with TestNG it uses `Instancio.of(...).withSeed(...)`.
  - Pins (managedOnly): slf4j-api 2.0.20 on instancio and easy-random, and datafaker 2.7.0 on easy-random (R-P5).
- [ ] **Step 4: Verify.**
  - Harness combos:
    - new `data-generators-junit6-single`: datafaker, instancio and easy-random;
    - new `data-instancio-testng-multi`;
    - new `data-instancio-junit5-single`.
  - Then `npm test` and `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(catalog): Datafaker, Instancio and EasyRandom test data generators`.

### Task 3: Data sources — JSON, YAML, CSV, Excel and the data-driven example

**Files:**
- Options: `catalog/java/options/data/{data-json,data-yaml,data-csv,data-excel}.yaml`.
- Hidden options: `catalog/java/options/data/{jackson2-yaml,jackson3-yaml}.yaml`, with variant labels mirroring `jackson2`/`jackson3`.
- Templates: `templates/java/data-sources/...`:
  - `core/data/TestDataLoader.java.hbs`;
  - `src/test/resources/testdata/{{env}}/users.<ext>`, one file per selected format and environment;
  - `tests/data/UsersDataDrivenTest.java.hbs`.

**Interfaces (produces):** `TestDataLoader`. Each method exists only when its format is selected:
- `List<DemoUser> usersFromJson(String name)` (and the same for YAML);
- `List<DemoUser> usersFromCsv(String name)`;
- `List<DemoUser> usersFromExcel(String name)`.

Each method reads `testdata/<Config.env()>/<name>` from the classpath. The JSON and YAML methods use the selected Jackson line, 2 or 3; check `Json.java.hbs` in api-common for the existing pattern. With Jackson 3 there is no `.fasterxml.` import.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `data-yaml` + `jackson3` gives `jackson3-yaml` and no `jackson2`.
  - Resolve: `data-json` with neither Jackson auto-includes `jackson2`.
  - Generator: `testdata/dev/users.csv` exists only with `data-csv`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - The data-driven example is tagged smoke:
    - JUnit: `@ParameterizedTest @MethodSource` over every selected format's users.
    - TestNG: `@DataProvider`.

    It asserts that each user has a non-blank id, name and email.
  - The Excel file must be a real `.xlsx` that the generator can emit as bytes. If templates are text-only, generate it in the test's `@BeforeAll` from the CSV/JSON rows, or write the workbook in a setup method; choose the simplest and say which in the report.
  - BDD projects get no data-driven scenario; the README says so.
  - Pins: snakeyaml 2.7 (datafaker 3 asks 2.7). Commons-io 2.22.0 and commons-codec 1.23.0 are raised in every file that declares them. Add anything else the enforcer reports.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `data-sources-junit6-multi`: all four formats with jackson2;
    - new `data-yaml-jackson3-testng-single`;
    - `api-extras-selenium-junit5-multi`, for the codec pin raise.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): JSON, YAML, CSV and Excel test data sources`.

### Task 4: Teardown registry with API-created entities

**Files:**
- WireMock stubs in `api-common` (`ApiStubs.java.hbs`) for `POST /api/users` (201, echoes the id) and `DELETE /api/users/{id}` (204).
- `templates/java/api-common/src/test/java/.../tests/api/UserLifecycleTest.java.hbs`, generated only with `has.httpApi`.

**Steps:**
- [ ] **Step 1: Write a failing generator test.** With `rest-assured`, `UserLifecycleTest.java` exists and contains `TeardownRegistry`. Without an API option it does not exist.
- [ ] **Step 2:** Run the test and confirm it FAILs.
- [ ] **Step 3: Implement.**
  - The test creates a user with id `TestDataFactory.uniqueId("user")` through the JDK `HttpClient` against `Config.apiBaseUrl()` (R-P6). It registers the DELETE in the registry and drains the registry in `@AfterEach`/`@AfterMethod(alwaysRun = true)`.
  - A second check, run after the drain, verifies through the WireMock admin API that the DELETE was received. It can use `WireMock.verify` if the stub server is in-process; check `ApiStubs`.
  - Smoke-tagged.
- [ ] **Step 4: Verify.** Harness: `api-clients-selenium-gson-junit6-single`, one TestNG API combo and one multi API combo. Then `npm test`.
- [ ] **Step 5: Commit** `feat(templates): teardown registry deletes API-created entities`.

### Task 5: Configuration libraries — dotenv, Typesafe Config, SmallRye Config, Owner

**Files:**
- `catalog/java/options/config/{dotenv,typesafe-config,smallrye-config,owner}.yaml`.
- `ConfigLoader.java.hbs`, which branches on new flags `dotenv`, `typesafeConfig`, `smallryeConfig` and `ownerConfig`.
- Typesafe: `config/{{env}}.conf.hbs` replaces the properties file.
- Owner: `core/config/ProjectConfig.java.hbs`.
- A generated `tests/config/ConfigPrecedenceTest.java.hbs` (smoke).

**Interfaces:**
- `Config` and its accessors are unchanged.
- `ConfigLoader.find(key)` keeps its precedence: `-D`, then the environment variable, then `.env` (dotenv only), then the file layer.
- **dotenv:** `Dotenv.configure().ignoreIfMissing().load()`. A key is looked up as its env-var name (the existing `envVarName`).
- **File layer, per option:**
  - Typesafe: `ConfigFactory.parseResources("config/<env>.conf")`, with `hasPath`/`getString`. Keys are quoted where they contain dashes.
  - SmallRye: `new SmallRyeConfigBuilder().withSources(new PropertiesConfigSource(url, ordinal))`, built over the same `config/<env>.properties`, with no default sources, so the precedence stays in `ConfigLoader`.
  - Owner: `ConfigFactory.create(ProjectConfig.class, Map.of("env", env))` with `@Sources("classpath:config/${env}.properties")`. Generic lookup goes through `Accessible.getProperty(key)`.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Generator: Typesafe emits `dev.conf` and no `dev.properties`.
  - Generator: `ConfigLoader` contains `Dotenv` only with `dotenv`.
  - Resolve: the three file-layer options conflict pairwise.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - The generated `ConfigPrecedenceTest` checks a key present only in the file, and checks that `-D` overrides the file: set the system property in the test, read it, then clear it.
  - The README states the precedence.
  - `owner` details carry the G13 ⚠ wording; its Java 21/25 run is verified by the harness.
  - Pins:
    - jboss-logging 3.6.3.Final on smallrye-config, identical to hibernate's;
    - `com.typesafe:config` 1.4.10 on typesafe-config.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `config-typesafe-junit6-single`;
    - new `config-smallrye-testng-multi`;
    - new `config-owner-junit5-single`;
    - new `config-typesafe-serenity-junit6-single` (Serenity convergence);
    - `defaults-multi` (dotenv is default).
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): dotenv, Typesafe Config, SmallRye Config and Owner`.

### Task 6: DI for classic projects — Spring and Guice

**Files:**
- Options: `catalog/java/options/config/{spring-di,guice}.yaml`.
- Templates:
  - `templates/java/di-spring/`: `core/di/TestContext.java.hbs` (`@Configuration` with beans `TestDataFactory`, plus `TeardownRegistry` as a prototype bean) and `tests/di/SpringInjectionTest.java.hbs`.
  - `templates/java/di-guice/`: `core/di/TestModule.java.hbs` and `tests/di/GuiceInjectionTest.java.hbs`.

**Interfaces (produces):** the example tests receive `TestDataFactory` and `TeardownRegistry`:
- JUnit 6: `@SpringJUnitConfig(TestContext.class)` with `@Autowired`;
- TestNG: extend `AbstractTestNGSpringContextTests` with `@ContextConfiguration(classes = TestContext.class)`;
- Guice: `Guice.createInjector(new TestModule())` in a before-hook.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `spring-di` + `junit5` is disabled. The reason says SpringExtension 7 needs JUnit 6, with `fixStep: runner` and alternatives `[guice]`.
  - Resolve: `spring-di` + `serenity` is disabled (R-P4), and so is `guice` + `serenity`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - `guice` is `status: deprecated` with the ⚠ reason. Its version line says no release since 2023-05-12, while the repo is active.
  - Add the pins the harness shows, at the existing values.
- [ ] **Step 4: Verify.**
  - Harness:
    - new `di-spring-junit6-multi`;
    - new `di-spring-testng-single`;
    - new `di-guice-junit5-single`;
    - new `di-guice-selenium-junit6-multi`, for the Guava pins against WebDriverManager.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): Spring and Guice dependency injection`.

### Task 7: DI for BDD — PicoContainer, cucumber-spring, cucumber-guice

**Files:**
- `catalog/java/options/config/picocontainer.yaml`.
- Hidden options:
  - `cucumber-picocontainer`, auto-included `ifSelected: [picocontainer]`;
  - `cucumber-spring`, `ifSelected: [spring-di]` when cucumber is selected;
  - `cucumber-guice`, likewise.

  Check how `autoInclude` expresses "both selected". If it can't, make the hidden option `requiresAnyOf [cucumber, serenity]` and auto-include it from the DI option.
- `bdd-cucumber` and `bdd-serenity` templates:
  - `tests/steps/ScenarioContext.java.hbs`;
  - step classes take `ScenarioContext` in their constructor when `has.bddDi`;
  - Spring: `tests/steps/CucumberSpringConfig.java.hbs` with `@CucumberContextConfiguration` and `@ContextConfiguration(classes = TestContext.class)`. `ScenarioContext` is `@ScenarioScope`.
  - Guice: `cucumber.properties` with `guice.injector-source`, and `tests/steps/InjectorSource.java.hbs`. `ScenarioContext` is `@ScenarioScoped`.
- Add a second step class, `tests/steps/CommonSteps.java.hbs`, that reads what `LoginSteps` wrote into `ScenarioContext`. Add one scenario step that uses it.

**Steps:**
- [ ] **Step 1: Write failing tests.**
  - Resolve: `cucumber` alone auto-includes `picocontainer` and `cucumber-picocontainer`.
  - Resolve: `cucumber` + `spring-di` gives `cucumber-spring` and no `picocontainer`.
  - Resolve: `picocontainer` without BDD is disabled, with `fixStep: approach`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3: Implement.**
  - Review Focus 5:
    - a scenario writes a value in `LoginSteps`, then a `CommonSteps` step asserts it is visible;
    - a second scenario asserts the context starts empty.
  - Serenity uses `cucumber-picocontainer` from its own `cucumber-bom` 8.0.4 import, with no version in the option.
- [ ] **Step 4: Verify.**
  - Harness:
    - existing BDD combos (their `expect` changes because of the auto-include);
    - new `bdd-cucumber-spring-junit6-single`;
    - new `bdd-cucumber-guice-testng-multi`;
    - `bdd-serenity-*`.
  - Then `npm test`.
- [ ] **Step 5: Commit** `feat(catalog): PicoContainer, Spring and Guice for Cucumber`.

### Task 8: Docs, decisions and the full run

**Files:** `README.md` (steps and combos); `docs/decisions.md`; `docs/catalog-verification.md` (rows for the new options, hidden ones included); `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`; `catalog/java/options/approach/serenity.yaml` (`docsUrl` currently returns 404).

`docs/decisions.md` gets:
- a Ukrainian block "Повторна перевірка (2026-12-05, план 3c2: тестові дані, конфігурація, DI)", with:
  - the facts from the Versions table;
  - the rulings R-P1–R-P7 and the ledger rulings;
  - the known limits: Datafaker 3 + EasyRandom; POI codec; Owner on Java 25 as observed in CI; `@ConfigurationProperties` deferred;
- a correction to the step 11 lines that mention YAML config files.

The roadmap line in the 3a plan reads: "3c2 (test data, configuration & DI) done; then 3d".

**Steps:**
- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Verify.** `npm test`, `npm run typecheck` and `app:e2e` pass. The full harness passes, with SKIP only for Java 25.
- [ ] **Step 3: Commit** `docs: Test data and Configuration & DI steps; G9 re-check for plan 3c2`.
