# Plan 3d2: Utilities Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill the wizard step **Utilities** (spec step 14, groups A–H). Each library is a catalog option. Lombok, Commons Lang3 and Awaitility are on by default. Every allowed combination still builds, passes smoke offline and passes the enforcer's dependency convergence.

**Architecture:**
- **Catalog grouping.** A step may declare `groups` (id + en/uk title, in order), and an option may name its `group`. The wizard renders the cards under group headings. Validation rejects an unknown group.
- **Annotation processors.** A new artifact flag, `annotationProcessor: true`, puts that artifact into `maven-compiler-plugin` `<annotationProcessorPaths>` instead of `<dependencies>`. JDK 23+ javac no longer runs classpath processors by default (JDK-8321314), so Lombok, MapStruct and Manifold need this. Processor order: Lombok, `lombok-mapstruct-binding`, MapStruct processor, Manifold.
- **Depth.**
  - Most utilities are `depth: dependency`: the dependency plus a short usage snippet in the generated README's new "Utilities" section. The spec (§5.6, depth levels) asks for exactly this.
  - Four options are `depth: wired`, because they change how the project compiles or runs: Lombok, MapStruct, Manifold and Mockito. Each gets one small example test (examples only) that proves the wiring.
- **Scopes.** Libraries the framework code may use live in `core`, scope `compile`. Test-only tools are scope `test`: Awaitility, Mockito, GreenMail. Compile-scope options must pass `dependencyConvergence`; the pins they need are declared in the option itself, copying existing pin values (pins are per option).

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`: §2, §5.2–5.6 (depth levels: "лише залежність (+ приклад використання в README) — утиліти"), §6.
- `docs/decisions.md`: step 14 (groups A–H, defaults), G8, G10–G14, "Результати G9 → Крок 13–14", the 3d re-check block and its known limits.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md` (3d2 entry).
- Facts: `docs/research/2026-12-06-plan-3d2-utilities-versions.md`. Every number below comes from it; copy its URLs into `sourceUrls`.

## Versions (verified 2026-12-06)

| Option id | Group | Variants / artifacts | Scope, depth, notes |
|---|---|---|---|
| `lombok` | A | current 1.18.48: `org.projectlombok:lombok` (`annotationProcessor: true` plus a compile dependency) | compile, wired, **default**. JDK 21 needs ≥ 1.18.30 and JDK 25 needs ≥ 1.18.40. Same version and scope as the existing `extentreports` pin. MIT. |
| `mapstruct` | A | current 1.6.3: `org.mapstruct:mapstruct` (compile) + `mapstruct-processor` (processor) | wired. 1.7.0 betas are not offered. Java 25 is not documented for 1.6.3, so it carries a ⚠ `warnWith [java-25]`. With `lombok`, the generator adds `org.projectlombok:lombok-mapstruct-binding` 0.2.0 as a processor. Apache-2.0. |
| `manifold` | A | current 2026.1.16: `systems.manifold:manifold-ext-rt` (compile) + `manifold-ext` (processor) | wired. Compiler args `-Xplugin:Manifold`, `<fork>true</fork>`. Java 8–27 documented; the extra flags are Java 26+ only (not needed). Apache-2.0. |
| `commons-lang3` | B | current 3.22.0 `org.apache.commons:commons-lang3` | compile, dependency, **default**. Same as the existing pins. |
| `commons-io` | B | current 2.22.0 `commons-io:commons-io` | compile, dependency. |
| `commons-text` | B | current 1.15.0 `org.apache.commons:commons-text` | compile, dependency. Pin commons-lang3 3.22.0 (it brings 3.20.0). |
| `guava` | B | current 33.8.0-jre `com.google.guava:guava` | compile, dependency. Pin error_prone_annotations 2.53.0 if convergence needs it. |
| `awaitility` | C | current 4.4.0 `org.awaitility:awaitility` | test, dependency, **default**. Brings hamcrest 2.1. |
| `reflections` | D | current 0.10.2 `org.reflections:reflections` | compile, dependency, `status: deprecated` (G13 ⚠). Tooltip: last release 0.10.2 in October 2021 (over 5 years ago); last commit 2023-06-15. WTFPL / Apache-2.0. |
| `classgraph` | D | 5.0.2 requiresAnyOf `[java-17, java-21]`; 6.0.2 requiresAnyOf `[java-25]` (two `current`-labelled variants selected by Java, like the JUnit 5/6 split in `allure`) | compile, dependency. 6.x is bytecode 25 and 5.x is bytecode 17. 6.0.3/5.0.3 (2026-12-04) are held back (R-P2). MIT. |
| `pdfbox` | E | current 3.0.8 `org.apache.pdfbox:pdfbox` | compile, dependency. Brings commons-logging 1.4.0 (see R-P6). |
| `jsoup` | E | current 1.24.1 `org.jsoup:jsoup` | compile, dependency. MIT. |
| `aws-sdk` | F | BOM `software.amazon.awssdk:bom` 2.59.16 (import) + `s3` (bomManaged) | compile, dependency. v1 is not offered (EOS 31.12.2025). Pricing: free library; the cloud service is paid (a `details` line, `pricing: free`). |
| `azure-sdk` | F | BOM `com.azure:azure-sdk-bom` 1.3.10 (import) + `azure-storage-blob` (bomManaged, resolves 12.37.2) | compile, dependency. MIT. |
| `google-cloud` | F | BOM `com.google.cloud:libraries-bom` 26.94.0 (import) + `google-cloud-storage` (bomManaged) | compile, dependency. 26.95.0 is held back (R-P2). Apache-2.0. |
| `minio` | F | current 9.0.4 `io.minio:minio` | compile, dependency. Pins: commons-codec 1.23.0, commons-io 2.22.0, commons-lang3 3.22.0, kotlin/annotations values from the existing okhttp pins. Bouncy Castle 1.87 pins (bcprov, bcpkix, bcutil) are needed only together with `bouncy-castle`; put them in `minio`. |
| `bouncy-castle` | G | current 1.87: `org.bouncycastle:bcprov-jdk18on` + `bcpkix-jdk18on` | compile, dependency. Licence: the Bouncy Castle Licence (MIT-style), `license.spdx: MIT`. |
| `nimbus-jose-jwt` | G | current 10.11 `com.nimbusds:nimbus-jose-jwt` | compile, dependency. Java floor 8. Apache-2.0. |
| `angus-mail` | H | current 2.0.5 `org.eclipse.angus:angus-mail` + `jakarta.mail:jakarta.mail-api` 2.1.5 | compile, dependency. Licence `EPL-2.0 OR GPL-2.0-only WITH Classpath-exception-2.0 OR BSD-3-Clause`. |
| `greenmail` | H | current 2.1.16 `com.icegreen:greenmail` | test, dependency. No `greenmail-junit5` (R-P8). JUnit 6 support is undocumented (issue #934), so ⚠ `warnWith [junit6]`. |
| `hibernate-validator` | H | current 9.2.0.Final `org.hibernate.validator:hibernate-validator` + `org.glassfish.expressly:expressly` 6.0.0 | compile, dependency. Java 17+. Apache-2.0. |
| `mockito` | H | current 5.25.0 `org.mockito:mockito-core` | test, wired. The hidden `mockito-junit` (5.25.0 `mockito-junit-jupiter`, requiresAnyOf `[junit5, junit6]`) is auto-included. Java 21+ needs a `-javaagent` (R-P7). JUnit 6 support is undocumented but passed on 6.1.3, so ⚠ `warnWith [junit6]`. MIT. |
| `jsch` | H | current 2.28.9 `com.github.mwiede:jsch` | compile, dependency. Revised BSD / ISC, `license.spdx: BSD-3-Clause`. |

Existing options re-checked and unchanged: `aspectj` 1.9.27, POI 6.0.0 / 5.5.1 (`data-excel`), and the three retry options (they move into group C).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` / `here.<optionId>`. Generator code may test `has('<id>')` only for plugin configuration, as `pom.ts` already does for `allure`.
- Every new option YAML has:
  - `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …"), each in `en` and `uk`;
  - `group`;
  - `verifiedAt: "2026-12-06"`;
  - `sourceUrls` (Maven Central metadata at minimum);
  - `license.spdx` and `pricing`;
  - `docsUrl`.

  Summaries and details never name a class that ends in `Test`, `Factory` or `Page` unless such a template file exists (`real-catalog.test.ts` rule).
- G8: a disabled option has a reason (en and uk), a `fixStep` and, where one exists, `alternatives`. A ⚠ warning uses `warnWith` with a reason.
- **Versions:** an artifact that already has a pin keeps the pin's version and scope: guava 33.8.0-jre, commons-lang3 3.22.0, commons-io 2.22.0, commons-text 1.15.0, commons-codec 1.23.0, lombok 1.18.48, error_prone_annotations 2.53.0, slf4j-api 2.0.20. Otherwise `pom.ts` throws ("requested in versions" / "with scope").
- **Defaults:** `lombok`, `commons-lang3` and `awaitility` get `default: true`. Saved selections, share links and harness combos are explicit and do not change. `harness/combos/defaults-multi.json` gains the three new defaults, so that it keeps matching `defaultSelection()`.
- **Generated projects:**
  - English only, no secrets, no real hosts.
  - Cloud snippets use placeholders and the SDKs' default credential chains.
  - Layers stay `tests → steps → pages / api / db → core`.
- **Quality bar:**
  - Every harness combo passes `mvnw test -Psmoke -Denv=dev` offline, including the enforcer.
  - Every new combo has an `expect` block measured from the harness output.
  - The browser ZIP stays byte-identical to the CLI ZIP.
- `catalogVersion` becomes `2026.12.7`, once, in Task 1.
- **Local host:**
  - Set `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'` and `$env:JAVA_HOME_17_X64=$env:JAVA_HOME`. Java 25 combos SKIP locally; CI verifies them.
  - Run the harness as `node harness/run-harness.mjs <combo...>`.
  - E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the author is the repo-local identity (never change git config), and every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1:** The 3d2 roadmap entry is split. 3d2 covers the step 14 utilities only. 13.3 TMS, step 16 patterns and the `AGENTS.md` option move to plan **3d3**. Reason: 22 new options plus processor wiring already make nine tasks. Cost if wrong: a third plan instead of a bigger one.
- **R-P2:** Releases one or two days old are held back, as in 3d R-P1 (G11 "most used today"): AWS BOM 2.59.16 (not 2.60.0), libraries-bom 26.94.0 (not 26.95.0), ClassGraph 6.0.2 / 5.0.2 (not .3). Cost if wrong: a catalog bump at the next G9 check.
- **R-P3:** One cloud SDK per project. `aws-sdk`, `azure-sdk` and `google-cloud` are pairwise `conflictsWith`. Together they bring 181 artifacts, 21 convergence errors and both netty 4.1 and 4.2. `minio` combines with any of them. Cost if wrong: a later multi-cloud task with netty and jackson pins.
- **R-P4:** The wizard gets group headings (step `groups`, option `group`) rather than 25 flat cards. Cost if wrong: one optional schema field nobody uses.
- **R-P5:** Lombok is a compile dependency (the extentreports pin is compile, and scopes must match), plus a processor path. Cost if wrong: Lombok jar on the runtime classpath (harmless).
- **R-P6:** The three pin downgrades are resolved by raising the existing pin to the highest requested value, but only if the affected harness combos still pass:
  - `commons-logging` 1.3.5 → 1.4.0 in `spring-di` / `spring-jdbc`;
  - `jakarta.activation-api` 2.1.1 → 2.1.4 in `hibernate`;
  - `jackson-annotations` 2.21 in `webdrivermanager` — `google-cloud` + `webdrivermanager` becomes `conflictsWith` instead, because raising it would split the jackson 2.21 line that `jackson-bom` 2.21.9 manages.

  If a raised pin breaks a combo, the pair becomes `conflictsWith` with a reason. Cost if wrong: one more disabled pair.
- **R-P7:** Mockito's agent: `maven-dependency-plugin` goal `properties` exposes `${org.mockito:mockito-core:jar}`, and the Surefire `argLine` gets `-javaagent:${org.mockito:mockito-core:jar}`. It goes next to the existing AspectJ agent, in the same `argLine`. It applies on every Java version (harmless before 21). Cost if wrong: dynamic-attach warnings on JDK 21+.
- **R-P8:** GreenMail ships the core artifact only. The snippet starts and stops `GreenMail` in the test's setup and teardown, which works with every runner. `angus-mail` and `greenmail` are `conflictsWith`, because GreenMail already brings `org.eclipse.angus:jakarta.mail` (duplicate classes). Cost if wrong: a JUnit 5-only extension option later.
- **R-P9:** ClassGraph is one option with two Java-gated variants, like `allure`'s runner split: 5.0.2 on Java 17/21 and 6.0.2 on Java 25. Cost if wrong: 5.x on Java 25 would also work, but undocumented.
- **R-P10:** Reflections is offered as G13-style deprecated (⚠). It is unmaintained but used, and decisions.md step 14 lists it with ⚠. The step 14 tooltip text "> 4 роки" is corrected to "понад 5 років". Cost if wrong: hide it.
- **R-P11:** README snippets are not compiled by the harness, except where an example test exists (Lombok, MapStruct, Manifold, Mockito). The reviewer checks each snippet against the library's official docs. Cost if wrong: a snippet with a typo (doc-level).

## Review Focus

1. **Processor path vs classpath.** With `annotationProcessorPaths`, javac uses only those processors. A project with Lombok **and** ExtentReports (which leaks Lombok 1.18.26 at compile) must compile on Java 17, 21 and 25. A project with MapStruct and no Lombok must not get the binding. Pinned in Task 2: generator tests for the processor list and order, plus combo `utilities-processors-extent-junit6-single`.
2. **`argLine` with two agents.** Allure (AspectJ agent) + Mockito + the local `MAVEN_ARGS` `-DargLine=...` override: both agents load, and the Mockito example passes on JDK 21. Pinned in Task 4 by `MockitoExampleTest` and combo `utilities-mockito-allure-testng-multi`.
3. **Convergence across options.** Each compile-scope utility alone, all of groups A–E + G–H together, and each cloud SDK with the defaults and with `minio` + `bouncy-castle` pass `dependencyConvergence`. Pinned in Tasks 3, 6 and 7 by combos.
4. **Old selections.** A saved selection without the new defaults generates exactly what it generated before, except the catalog version stamp. Pinned in Task 1 by a generator test on a 3d-era selection.
5. **Wizard with 25 cards.** Group headings are real headings, so screen readers can jump between them. Disabled cards keep their reason visible, and keyboard order follows the group order. Pinned in Task 1 by the e2e a11y check and `StepView` tests.

---

### Task 1: Step groups, catalog version and old-selection guard

**Files:**
- Modify: `catalog/java/schema/step.schema.json` (optional `groups: [{id, title{en,uk}}]`), `catalog/java/schema/option.schema.json` (optional `group: string`), `packages/engine/src/types.ts`, `packages/engine/src/catalog-validate.ts`, `packages/app/src/components/StepView.tsx`, `packages/app/src/styles.css`, `catalog/java/steps/utilities.yaml`, the three retry option YAMLs (`group: C`), `catalog/java/catalog.json` (`2026.12.7`), and tests that pin the version.
- Test: `packages/engine/test/catalog-validate.test.ts`, `packages/app/test/components/step-view.test.tsx` (create if absent), `packages/app/e2e/wizard.spec.ts`, `packages/generator/test/generate-utilities.test.ts` (create).

**Interfaces:**
- Produces: `Step.groups?: { id: string; title: I18n }[]`, `Option.group?: string`.
- `utilities.yaml` groups, in order:
  - A "Code generation" / "Генерація коду";
  - B "Core helpers" / "Базові помічники";
  - C "Waiting and retries" / "Очікування та повтори";
  - D "Classpath scanning" / "Сканування classpath";
  - E "Documents and HTML" / "Документи та HTML";
  - F "Cloud storage SDKs" / "SDK хмарних сховищ";
  - G "Security and tokens" / "Безпека та токени";
  - H "Mail, validation, mocks, SSH" / "Пошта, валідація, моки, SSH".

- [ ] **Step 1: Failing tests.**
  - `catalog-validate`: an option whose `group` is not in its step's `groups` → error `option <id>: group <g> is not declared by step <step>`.
  - A step without `groups` and an option without `group` → valid.
  - `StepView`: with groups, renders one `<section aria-labelledby>` per non-empty group, with an `h3` title, in group order, keeping the `.cards` / `.card` classes. Without groups, the output is unchanged.
  - Generator: a 3d-era selection (copy `harness/combos/retry-pioneer-playwright-junit5-single.json` choices) generates the same file list and pom as at commit `ffe58f9`, apart from the catalog version (snapshot the list of paths and the pom dependency list).
- [ ] **Step 2: Run** `npm test` → the new tests fail.
- [ ] **Step 3: Implement.** Engine types and validator; schema fields; StepView grouping, with ungrouped options last under no heading; utilities groups; catalog version.
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - `$env:PW_CHANNEL='msedge'; npm run app:e2e` passes. Extend the existing a11y check to the Utilities step (headings present, no violations).
- [ ] **Step 5: Commit** `feat(catalog): utility groups in the wizard; catalog 2026.12.7`.

### Task 2: Annotation processors — Lombok, MapStruct, Manifold

**Files:**
- Modify: `option.schema.json` / `types.ts` (artifact `annotationProcessor?: boolean`), `packages/generator/src/pom.ts`.
- Create: `catalog/java/options/utilities/{lombok,mapstruct,manifold}.yaml`.
- Create the examples (examples only, under `templates/java/<folder>/…/tests/utilities/`):
  - `LombokExampleTest` — a `@Value` class with a builder, asserting equals and `toString`;
  - `MapStructExampleTest` — a mapper interface plus `Mappers.getMapper`, mapping one field with a rename;
  - `ManifoldExampleTest` — a Manifold string template `"$a + $b"`, or an extension method from `manifold-ext`; take the smallest example the Manifold docs give.

  Each template folder has a runner-neutral test style (follow how `TruthExampleTest` is provided per runner).
- Modify: `templates/java/core/README.md.hbs` (Utilities section skeleton plus these three snippets). Also the line about ExtentReports and Lombok near the `has.extentreports` block: when `has.lombok`, say Lombok is a direct dependency.
- Test: `packages/generator/test/generate-utilities.test.ts`, `packages/generator/test/pom-keys.test.ts` (unchanged rules must hold).
- Harness combos (create, then measure `expect`):
  - `utilities-processors-junit6-single` (lombok + mapstruct + manifold);
  - `utilities-processors-extent-junit6-single` (lombok + mapstruct + extentreports);
  - `utilities-lombok-testng-java17-multi` (lombok only, Java 17, multi);
  - `java25-utilities-processors-single` (lombok + mapstruct + manifold, Java 25; CI only, `expect` derived = processors combo count).

**Interfaces:**
- Consumes: `has('<id>')` helper in `pom.ts`.
- Produces: `<annotationProcessorPaths>` in the root `maven-compiler-plugin` configuration. It lists every selected artifact with `annotationProcessor: true`, with explicit versions, in the order lombok → `lombok-mapstruct-binding` (only when lombok and mapstruct) → mapstruct-processor → manifold-ext. It is absent when no processor is selected. `<compilerArgs><arg>-Xplugin:Manifold</arg></compilerArgs>` and `<fork>true</fork>` are added only with `manifold`. A processor-only artifact never appears in `<dependencies>`.

- [ ] **Step 1: Failing generator tests.**
  - The pom for lombok + mapstruct has processor paths in that exact order, including the binding 0.2.0. mapstruct alone has no binding.
  - No processor selected → no `annotationProcessorPaths` element (the old-selection snapshot from Task 1 still passes).
  - lombok + extentreports → one lombok entry in `dependencyManagement`, version 1.18.48, compile, not `managedOnly`.
  - manifold → compilerArgs plus fork.
  - README with lombok contains a "Lombok" snippet heading; without it, the heading is absent.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement** the schema flag, `pom.ts`, the three YAMLs (lombok `default: true`; mapstruct `warnWith [java-25]` with the reason "MapStruct 1.6.3 does not document Java 25 support; 1.7.0 is still in beta"), the example templates and the README snippets.
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Run the harness on the three local combos: PASS, and record the `expect` counts.
  - Derive the Java 25 combo's `expect`.
- [ ] **Step 5: Commit** `feat(catalog): Lombok, MapStruct and Manifold with annotation processor paths`.

### Task 3: Core helpers and documents — Commons, Guava, Awaitility, PDFBox, jsoup

**Files:**
- Create: `catalog/java/options/utilities/{commons-lang3,commons-io,commons-text,guava,awaitility,pdfbox,jsoup}.yaml`.
- Modify: `README.md.hbs` (one snippet each), the commons-logging pin in `catalog/java/options/{di/spring-di,db/spring-jdbc}.yaml` (or wherever `spring-di`/`spring-jdbc` live) per R-P6.
- Test: `generate-utilities.test.ts`.
- Harness combos:
  - `utilities-helpers-junit5-single` (all seven + defaults);
  - `utilities-helpers-spring-testng-multi` (pdfbox + spring-di + spring-jdbc, checking the commons-logging pin);
  - `defaults-multi` (add lombok, commons-lang3 and awaitility to choices; re-measure).

- [ ] **Step 1: Failing tests.**
  - The resolved selection with `commons-text` keeps one `commons-lang3` entry, 3.22.0.
  - `defaultSelection()` now includes `lombok`, `commons-lang3` and `awaitility` under `utilities`. Update the CLI, app share, transfer and summary tests that assert on default contents.
  - The awaitility scope is `test`.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement.** Snippets:
  - Lang3 `StringUtils.abbreviate`;
  - IO `FileUtils.readFileToString`;
  - Text `StringSubstitutor`;
  - Guava `ImmutableList`;
  - Awaitility `await().atMost(Duration.ofSeconds(5)).until(...)`;
  - PDFBox `Loader.loadPDF` + `PDFTextStripper`;
  - jsoup `Jsoup.parse(html).select("a[href]")`.
- [ ] **Step 4: Verify.**
  - `npm test`, `npm run typecheck` and e2e pass.
  - Run the harness on the three combos, plus `di-spring-junit6-multi` and `db-spring-jdbc-rest-assured-junit6-single` (raised pin): PASS.
- [ ] **Step 5: Commit** `feat(catalog): Commons, Guava, Awaitility, PDFBox and jsoup utilities`.

### Task 4: Test tools and mail — Mockito, GreenMail, Angus Mail, Hibernate Validator

**Files:**
- Create:
  - `catalog/java/options/utilities/{mockito,mockito-junit,greenmail,angus-mail,hibernate-validator}.yaml` (`mockito-junit` is hidden, autoIncluded by `mockito`, requiresAnyOf `[junit5, junit6]`);
  - a `MockitoExampleTest` template per runner (`@ExtendWith(MockitoExtension.class)` on JUnit; `MockitoAnnotations.openMocks` on TestNG).
- Modify:
  - `pom.ts`: the Mockito agent per R-P7, merged with the AspectJ `argLine` (one `argLine`, both agents, keeping the `@{argLine}` late-binding pattern the template already uses, if any);
  - the `jakarta.activation-api` pin in `hibernate` per R-P6;
  - README snippets.
- Test: `generate-utilities.test.ts`.
- Harness combos:
  - `utilities-mockito-allure-testng-multi`;
  - `utilities-test-tools-junit6-single` (mockito, greenmail, hibernate-validator, awaitility);
  - `utilities-mail-junit5-single` (angus-mail, plus hibernate (ORM) to check the activation pin).

**Interfaces:**
- Produces: when `mockito` is selected:
  - root `pluginManagement` has `maven-dependency-plugin` (version: add `PLUGIN_VERSIONS.dependency` = the latest stable 3.x from Maven Central metadata; the implementer verifies it and records the URL) with execution `properties`;
  - the Surefire `argLine` contains `-javaagent:${org.mockito:mockito-core:jar}` after the AspectJ agent when Allure is selected.

- [ ] **Step 1: Failing tests.**
  - argLine with allure + mockito contains both agents in that order.
  - mockito with testng does not include `mockito-junit-jupiter`; with junit6, it does.
  - `angus-mail` + `greenmail` → `conflictsWith`.
  - greenmail and mockito with junit6 → ⚠ warning.
  - hibernate-validator brings expressly.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement.** Snippets:
  - GreenMail: `new GreenMail(ServerSetupTest.SMTP)` start/stop around a test;
  - Angus Mail: `Session` + `MimeMessage` + `Transport.send` to a placeholder host from config;
  - Hibernate Validator: `Validation.buildDefaultValidatorFactory().getValidator().validate(dto)`.
- [ ] **Step 4: Verify.**
  - `npm test`, typecheck and e2e pass.
  - The three combos PASS, and so does `db-hibernate-junit6-single` (raised pin).
- [ ] **Step 5: Commit** `feat(catalog): Mockito (agent), GreenMail, Angus Mail and Hibernate Validator`.

### Task 5: Classpath scanning — Reflections and ClassGraph

**Files:**
- Create: `catalog/java/options/utilities/{reflections,classgraph}.yaml`.
- Modify: README snippets; the step 14 Reflections tooltip line in `docs/decisions.md` (R-P10).
- Test: `generate-utilities.test.ts`.
- Combos: `utilities-scanning-junit6-single` (Java 21: classgraph 5.0.2 + reflections); `java25-utilities-scanning-single` (Java 25: classgraph 6.0.2; CI only, derived `expect`).

- [ ] **Step 1: Failing tests.**
  - java-21 resolves classgraph 5.0.2, and java-25 resolves 6.0.2.
  - reflections is `status: deprecated` with a ⚠ note naming 0.10.2 and October 2021.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement.** Snippets: Reflections `new Reflections("<basePackage>").getSubTypesOf(...)`; ClassGraph `new ClassGraph().acceptPackages(...).enableClassInfo().scan()` in try-with-resources.
- [ ] **Step 4: Verify.** `npm test`, typecheck and e2e pass. The local combo PASSes. Derive the Java 25 `expect`.
- [ ] **Step 5: Commit** `feat(catalog): Reflections (deprecated) and ClassGraph`.

### Task 6: Cloud storage SDKs — AWS, Azure, Google Cloud, MinIO

**Files:**
- Create: `catalog/java/options/utilities/{aws-sdk,azure-sdk,google-cloud,minio}.yaml`.
- Modify: README snippets; `webdrivermanager.yaml` gets no change (R-P6: `google-cloud` declares the conflict).
- Test: `generate-utilities.test.ts`.
- Combos:
  - `utilities-aws-minio-junit6-single`;
  - `utilities-azure-testng-multi`;
  - `utilities-gcp-junit5-single`.

  Each includes the defaults (lombok, commons-lang3, awaitility, allure, slf4j-logback, rest-assured, playwright).

- [ ] **Step 1: Failing tests.**
  - The three clouds are pairwise disabled, with the reason "one cloud SDK per project; together they bring both netty 4.1 and 4.2 and 181 artifacts".
  - `google-cloud` + `webdrivermanager` → disabled with a reason.
  - The BOMs are emitted as `import` in `dependencyManagement`.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement.** Add the convergence pins each option needs, alone and with the defaults, from the harness output. Copy existing pin values where they exist (§4 of the research doc lists them); for new ones (netty, jspecify for Azure), take the highest version the tree requests.

  Snippets use the default credential chain and a bucket/container name read from config, never a key:
  - `S3Client.create()` + `listObjectsV2`;
  - `BlobServiceClientBuilder().endpoint(...).credential(new DefaultAzureCredentialBuilder().build())` — if `azure-identity` is needed for that, add it as a bomManaged artifact and re-check convergence; otherwise use a connection string from an env var;
  - `StorageOptions.getDefaultInstance().getService()`;
  - `MinioClient.builder().endpoint(...).credentials(env, env)`.
- [ ] **Step 4: Verify.**
  - The three combos PASS, enforcer included.
  - Run one more ad-hoc generation per cloud with `minio` + `bouncy-castle` (after Task 7, or by adding the BC pins here) and record the result in the report.
- [ ] **Step 5: Commit** `feat(catalog): AWS, Azure, Google Cloud and MinIO SDKs`.

### Task 7: Security and SSH — Bouncy Castle, Nimbus JOSE + JWT, JSch

**Files:**
- Create: `catalog/java/options/utilities/{bouncy-castle,nimbus-jose-jwt,jsch}.yaml`.
- Modify: README snippets.
- Test: `generate-utilities.test.ts`.
- Combos: `utilities-security-junit6-multi` (all three + minio, checking the BC 1.87 pins).

- [ ] **Step 1: Failing tests.**
  - minio + bouncy-castle resolve one bcprov version, 1.87.
  - The JSch licence is BSD-3-Clause.
- [ ] **Step 2: Run** → fail.
- [ ] **Step 3: Implement.** Snippets:
  - BC: `Security.addProvider(new BouncyCastleProvider())`;
  - Nimbus: `SignedJWT` HS256 sign and verify with a key from config;
  - JSch: `JSch` session with a host, user and key path from config, and `StrictHostKeyChecking` left on.
- [ ] **Step 4: Verify.** The combo PASSes; `npm test` and typecheck pass.
- [ ] **Step 5: Commit** `feat(catalog): Bouncy Castle, Nimbus JOSE + JWT and JSch`.

### Task 8: Everything together and the app

**Files:**
- Combos:
  - `utilities-all-junit6-single` (every utility except two of the three clouds: aws-sdk + minio);
  - `utilities-all-testng-multi` (google-cloud instead of aws).
- Modify: `packages/cli/test/real-catalog.test.ts` (`SLICE_IDS` with every new id, and the count in the test title), and anything else that counts options.
- Test: `packages/app/e2e/wizard.spec.ts`: select every non-conflicting utility, check the summary lists them, and download a ZIP whose pom lists them (no Maven run in e2e).

- [ ] **Step 1: Write the e2e** and the two combos.
- [ ] **Step 2: Run** e2e and the harness on both combos. Fix any convergence failure by adding a pin to the option that brings the lower version (R-P6 rule); if no pin can fix it, make the pair `conflictsWith` and record a ruling.
- [ ] **Step 3: Verify.** `npm test`, typecheck and e2e pass. The full harness passes, SKIP only for Java 25.
- [ ] **Step 4: Commit** `test: all utilities together; wizard e2e for the Utilities step`.

### Task 9: Docs and decisions

**Files:**
- `README.md` (root: Utilities step, defaults, groups, combos);
- `docs/decisions.md`:
  - a Ukrainian block "Повторна перевірка (2026-12-06, план 3d2: утиліти)", with the facts, rulings R-P1–R-P11, rulings taken during execution, and the new combos;
  - a list "Відкладені відомі обмеження (план 3d2)", with at least:
    - MapStruct on Java 25 undocumented;
    - Mockito and GreenMail on JUnit 6 undocumented;
    - one cloud SDK per project;
    - README snippets compiled only for the four wired options;
    - the held-back releases;
    - Java 25 only in CI;
  - step 14 updated (groups, defaults, the Reflections tooltip);
- `docs/catalog-verification.md`: a section "План 3d2: утиліти (повторна перевірка 2026-12-06)", one row per new option, hidden ones included, and the pins line;
- the roadmap in `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`: "3d2 (utilities) done; then 3d3 (TMS, patterns, AGENTS.md)", plus the 3d3 entry replacing the old 3d2 scope.

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Verify.** `npm test`, `npm run typecheck` and `app:e2e` pass. The full harness passes with SKIP only for Java 25.
- [ ] **Step 3: Commit** `docs: Utilities step; G9 re-check for plan 3d2`.

---

## Self-review (done while writing)

- **Spec coverage:** decisions step 14, groups A–H:
  - A: Lombok, MapStruct, Manifold (Task 2);
  - B: Commons IO, Commons Text, Guava, plus Lang3 as a default (Task 3);
  - C: Awaitility (Task 3), the three retries (existing);
  - D: Task 5;
  - E: PDFBox, jsoup (Task 3), POI (existing in `data-excel`, not duplicated);
  - F: Task 6;
  - G: Task 7;
  - H: Task 4 (Angus, GreenMail, Hibernate Validator, Mockito) and Task 7 (JSch);
  - AspectJ is automatic with Allure (existing).

  Defaults: Lombok, Lang3, Awaitility. Spec §5.6 depth "dependency + README example": Tasks 2–7.
- **POI:** not a new utility option. The existing `data-excel` already brings POI. Ruling: the step 14 E row lists POI through `data-excel`, and Task 9 states it in decisions.
- **Type consistency:** `Step.groups`, `Option.group` (Task 1) and `MavenArtifact.annotationProcessor` (Task 2) are used unchanged later.
- **Review Focus:** each item names its pinning test and task.
