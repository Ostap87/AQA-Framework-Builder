# Plan 3d - Assertions, Logging, Reports and retries: Maven Central verification (2026-12-05)

Method (same as the 3c and 3c2 research docs):
- `maven-metadata.xml` per artifact (`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`) for the version list; `<latest>`/`<release>` are never taken blindly (Log4j and JUnit Pioneer list betas and RCs there).
- Artifact POMs for dependencies and licences; the POM `Last-Modified` header as the "Central date" (upload date, not the project announcement).
- Bytecode major version of the released jar (class-file major minus 44, `META-INF/versions` excluded) as the Java floor, measured from the artifact.
- Transitive trees resolved with Maven 3.9.11 (`mvn dependency:tree` on a scratch POM per library, no catalog pins), convergence checked with `maven-enforcer-plugin` 3.6.1 and 3.7.0 `-Drules=dependencyConvergence`, once with scope `compile` and once with scope `test`.
- Playwright and TestNG APIs checked with `javap` on the jars in the local `~/.m2`.
- GitHub API (`/repos/<r>` and `/repos/<r>/commits?per_page=1`) for archive state and last commit; READMEs, release notes and docs from the official repositories and sites; npm registry for Allure 3.
- Anything not confirmed is marked **NOT VERIFIED**.

Baseline compared: `docs/verification/part-3-steps-8-12.md` (step 12), `docs/verification/part-4-steps-13-14.md` (steps 13-14, 2026-12-03) and `docs/decisions.md` (steps 9, 12, 13, 14 and "Результати G9 → Крок 13–14").

## 1. Version table (stable = no alpha/beta/RC/M)

| Library | Coordinates | Latest stable (Central date) | Previous line (latest) | Newer / pre-release | Java floor (jar bytecode) | Licence (source) |
|---|---|---|---|---|---|---|
| Google Truth | com.google.truth:truth | 1.4.5 (2025-09-10) | 1.4.4 | none | 8 (144 classes) | Apache-2.0 (truth-parent POM) |
| Log4j 2 core | org.apache.logging.log4j:log4j-core | 2.26.1 (2026-06-29) | 2.25.6 (2026-11-26, LTS line) | 3.0.0-alpha1, -beta1..beta3 (not offered) | 8 (1252 classes at 8, 1 at 9) | Apache-2.0 |
| Log4j 2 SLF4J 2 bridge | org.apache.logging.log4j:log4j-slf4j2-impl | 2.26.1 | 2.25.6 | 3.0.0-beta2 | 8 | Apache-2.0 |
| Log4j BOM | org.apache.logging.log4j:log4j-bom | 2.26.1 | 2.25.6 | 3.0.0-beta3 | - | Apache-2.0 |
| Logback (re-check) | ch.qos.logback:logback-classic | 1.6.8 (unchanged, catalog value) | - | - | 11 (catalog `details`) | EPL-2.0 / LGPL-2.1 |
| SLF4J API (re-check) | org.slf4j:slf4j-api | 2.0.20 (unchanged) | - | 2.1.0-alpha0, -alpha1 | - | MIT |
| Allure Java BOM | io.qameta.allure:allure-bom | **3.2.0 (2026-12-04)** | 3.1.1 (2026-11-04, the catalog value); 2.35.6 (2026-11-10, 2.x line) | - | 3.x: 17 (baseline) | Apache-2.0 |
| Allure JUnit Platform | io.qameta.allure:allure-jupiter (+ runtime allure-junit-platform) | 3.2.0 | 3.1.1; 2.35.6 | - | 17 | Apache-2.0 |
| Allure JUnit 5 (old name) | io.qameta.allure:allure-junit5 | 2.35.6 = relocation to `allure-jupiter` 2.35.6 ("allure-junit5 has been renamed to allure-jupiter") | - | no 3.x | - | Apache-2.0 |
| Allure TestNG | io.qameta.allure:allure-testng | 3.2.0 | 3.1.1; 2.35.6 | - | 17 | Apache-2.0 |
| Allure Cucumber | io.qameta.allure:allure-cucumber7-jvm / allure-cucumber8-jvm | 3.2.0 | 3.1.1; 2.35.6 (cucumber7 only) | - | 17 | Apache-2.0 |
| Allure REST Assured | io.qameta.allure:allure-rest-assured | 3.2.0 | 3.1.1; 2.35.6 | - | 17 | Apache-2.0 |
| Allure attachments | io.qameta.allure:allure-attachments | 2.35.6 only | - | **no 3.x** (not in allure-bom 3.1.1) | - | Apache-2.0 |
| Allure Maven plugin | io.qameta.allure:allure-maven | 3.2.0 (2026-11-23; the generator's `PLUGIN_VERSIONS.allureMaven`) | 3.1.0 | - | plugin needs JDK 17 | Apache-2.0 |
| Allure Report 2 CLI | io.qameta.allure:allure-commandline (zip) | 2.46.2 (2026-11-10) | 2.46.1 | - | needs a JRE (minimum NOT VERIFIED) | Apache-2.0 |
| Allure Report 3 | npm `allure` | 3.33.0 (2026-11-05) | - | - | Node.js >= 22.18.0 (`engines`) | Apache-2.0 (npm `license`) |
| ReportPortal JUnit 5 agent | com.epam.reportportal:agent-java-junit5 | 5.5.8 (2026-04-01) | 5.5.7 | no `agent-java-junit6` (404) | 11 | Apache-2.0 (POM) |
| ReportPortal TestNG agent | com.epam.reportportal:agent-java-testng | 5.6.8 (2026-04-01) | 5.6.7 | - | 11 | Apache-2.0 (POM) |
| ReportPortal Cucumber 7 agent | com.epam.reportportal:agent-java-cucumber7 | 5.4.10 (2026-07-06) | 5.4.9 | no `agent-java-cucumber8` (404) | 11 | Apache-2.0 (POM) |
| ReportPortal client | com.epam.reportportal:client-java | 5.4.15 (2026-06-16) | 5.4.12 (what agent-java-junit5/testng 5.x resolve) | - | NOT VERIFIED (not measured) | Apache-2.0 |
| ReportPortal Logback appender | com.epam.reportportal:logger-java-logback | 5.4.0 (2025-09-26) | 5.3.0 | - | NOT VERIFIED | Apache-2.0 |
| ReportPortal Log4j 2 appender | com.epam.reportportal:logger-java-log4j | 5.4.0 (2025-09-28) | 5.3.x | - | NOT VERIFIED | Apache-2.0 |
| ChainTest | com.aventstack:chaintest-core, -junit5, -testng, -cucumber-jvm | 1.0.12 (2025-03-28) | 1.0.11 | - | 11 (baseline) | Apache-2.0 (GitHub) |
| ExtentReports | com.aventstack:extentreports | 5.1.2 (2024-06-26) | 5.1.1 | - | 11 (163 classes) | Apache-2.0 (GitHub) |
| JUnit Pioneer | org.junit-pioneer:junit-pioneer | 2.3.0 (2024-10-06) | 2.2.0 | 3.0.0-RC1 (2026-10-23; JUnit 6.1.0, Java 17) | 2.3.0: 11 (154 classes) | EPL-2.0 (POM) |
| Lombok (only as a pin for ExtentReports) | org.projectlombok:lombok | 1.18.48 (2026-09-01; changelog "JDK27 support added") | 1.18.46 | - | - | MIT |
| Playwright Java (re-check) | com.microsoft.playwright:playwright | 1.65.2 (catalog value, unchanged) | - | - | - | Apache-2.0 |
| Hamcrest (re-check) | org.hamcrest:hamcrest | 3.0 (2024-08-01) | 2.2 | - | - | BSD-3-Clause |
| Surefire (re-check) | org.apache.maven.plugins:maven-surefire-plugin | 3.6.1 (the generator's `PLUGIN_VERSIONS.surefire`) | 3.6.0 | - | - | Apache-2.0 |

Sources (all under https://repo1.maven.org/maven2/): `com/google/truth/truth/maven-metadata.xml`; `org/apache/logging/log4j/{log4j-core,log4j-slf4j2-impl,log4j-bom,log4j-api}/maven-metadata.xml`; `io/qameta/allure/{allure-bom,allure-jupiter,allure-testng,allure-rest-assured,allure-attachments,allure-java-commons,allure-commandline,allure-maven}/maven-metadata.xml`; `com/epam/reportportal/{agent-java-junit5,agent-java-testng,agent-java-cucumber7,client-java,logger-java-logback,logger-java-log4j}/maven-metadata.xml`; `com/aventstack/{chaintest-core,chaintest-junit5,chaintest-testng,chaintest-cucumber-jvm,extentreports}/maven-metadata.xml`; `org/junit-pioneer/junit-pioneer/maven-metadata.xml`; `org/projectlombok/lombok/maven-metadata.xml`; `org/hamcrest/hamcrest/maven-metadata.xml`; `com/microsoft/playwright/playwright/maven-metadata.xml`. npm: https://registry.npmjs.org/allure. POMs and jars at `<group>/<artifact>/<version>/<artifact>-<version>.pom|jar`.

Notes to the table:
1. **Allure Java 3.2.0 appeared on Central on 2026-12-04**, one day before this check. The catalog uses 3.1.1 (2026-11-04) for JUnit 6 and TestNG and 2.35.6 for JUnit 5. A one-day-old release is not "the most used version today" (G11), and every combo would change; see Ruling R-P1 in the plan.
2. Log4j: the download page says "Two Log4j release lines are currently maintained: Latest (2.26.1) ... Long-term support, LTS (2.25.6) ... which only receives bug and security fixes". 2.25.6 has a later Central date (2026-11-26) than 2.26.1 (2026-06-29) because it is a maintenance release of the older line. Both are far above the 2.17.1 floor in `decisions.md` step 12. Source: https://logging.apache.org/log4j/2.x/download.html
3. Allure 3 report: the migration guide says "Allure 3 maintains full compatibility with all official Allure integrations. The only thing that changes is the CLI report generator itself" and "you will get the exact same result files as with Allure 2". So Allure 3 reads the `allure-results` that allure-java 2.x and 3.x write; nothing changes on the Java side. Source: https://allurereport.org/docs/v3/migrate/
4. Truth 1.4.5 has no newer release; the repository is active (last commit 2026-12-04, not archived). Source: https://api.github.com/repos/google/truth
5. JUnit Pioneer: last stable 2.3.0 is built on the JUnit BOM 5.11.2; 3.0.0-RC1 is built on JUnit BOM 6.1.0. Repository active (last commit 2026-10-24). Sources: the two POMs; https://api.github.com/repos/junit-pioneer/junit-pioneer

## 2. Assertions (step 9)

### 2.1 Google Truth 1.4.5
1. Resolved compile tree: guava **33.4.3-android** (+ failureaccess 1.0.2, listenablefuture 9999.0, checker-qual 3.43.0, j2objc-annotations 3.0.0), jspecify 1.0.0, **junit:junit 4.13.2** (-> hamcrest-core 1.3), auto-value-annotations 1.11.0, error_prone_annotations **2.41.0**, asm 9.8. Source: https://repo1.maven.org/maven2/com/google/truth/truth/1.4.5/truth-1.4.5.pom and `mvn dependency:tree`.
2. Convergence at compile scope: 1 error (error_prone_annotations 2.36.0 via guava vs 2.41.0 direct). At **test scope: 0 errors** - the enforcer's `dependencyConvergence` skips scope `test` (confirmed again with enforcer 3.7.0, the generator's version). The catalog declares Truth at scope `test`.
3. Existing catalog pins that cover Truth if a pin is wanted for a deterministic runtime classpath: guava 33.8.0-jre (`webdrivermanager.yaml`, `guice.yaml`), error_prone_annotations 2.53.0 (`webdrivermanager.yaml`, `playwright.yaml`, `selenide.yaml`). Guava `-jre` instead of `-android` is the documented server flavour; Truth running on 33.8.0-jre is NOT VERIFIED (will be by the harness).
4. Truth brings **JUnit 4** (`junit:junit` 4.13.2) onto the test classpath. With JUnit 5/6 and TestNG (Surefire 3.6 runs TestNG on the JUnit Platform) no vintage engine is present, so JUnit 4 tests are not discovered; Surefire provider selection with `junit:junit` present is NOT VERIFIED (harness).
5. Soft assertions: Truth's soft-assertion class `Expect` is a JUnit 4 rule (`javap` on truth-1.4.5.jar: `public final class com.google.common.truth.Expect extends StandardSubjectBuilder implements org.junit.rules.TestRule`). No Truth soft-assertion API for JUnit Jupiter or TestNG was found in the jar, so a Truth-only project uses the runner's grouping (`Assertions.assertAll` / TestNG `SoftAssert`). Source: https://repo1.maven.org/maven2/com/google/truth/truth/1.4.5/truth-1.4.5.jar
6. Runners: no runner dependency except the transitive JUnit 4 jar; works with JUnit 5, JUnit 6 and TestNG; Java 17/21/25 above the floor (8). Java 25 run NOT VERIFIED locally.

### 2.2 Hamcrest (what exists)
1. No `hamcrest` option exists in `catalog/java/options` (only the app test fixture `packages/app/test/fixtures/catalog.ts` uses that id). `assertj.yaml` `details` already says "Hamcrest is not needed separately: it comes with REST Assured".
2. REST Assured brings it transitively: 6.3.0 -> `org.hamcrest:hamcrest` 2.2 (rest-assured-parent 6.3.0 `hamcrest.version`), 7.0.0 -> 3.0. REST Assured's own matchers API (`body("x", equalTo(...))`) uses it. Sources: https://repo1.maven.org/maven2/io/rest-assured/rest-assured-parent/6.3.0/rest-assured-parent-6.3.0.pom ; .../7.0.0/rest-assured-parent-7.0.0.pom
3. Truth adds hamcrest-core 1.3 (through JUnit 4), a different artifact with overlapping `org.hamcrest` classes; with REST Assured both are on the test classpath. Effect NOT VERIFIED (harness combo with Truth + REST Assured).

### 2.3 AssertJ (re-check)
`assertj-core` 3.27.7 is still the latest stable; `<release>` is 4.0.0-M1 (2026-01-24, milestone, binary incompatible per the existing `details`). Soft assertions: `SoftAssertions.assertSoftly(Consumer<SoftAssertions>)` works with any runner. Source: https://repo1.maven.org/maven2/org/assertj/assertj-core/maven-metadata.xml

## 3. Logging (step 12)

### 3.1 Log4j 2
1. `log4j-slf4j2-impl` 2.26.1 resolved tree: log4j-api 2.26.1, slf4j-api **2.0.17** (`slf4j2.version` in its own POM); `log4j-core` 2.26.1 has no compile dependencies. Convergence: 0 errors. Sources: https://repo1.maven.org/maven2/org/apache/logging/log4j/log4j-slf4j2-impl/2.26.1/log4j-slf4j2-impl-2.26.1.pom and `mvn dependency:tree`.
2. The catalog pins slf4j-api 2.0.20 (`slf4j-logback.yaml` and others), so a Log4j option declares slf4j-api 2.0.20 too (identical coordinate and version: written once).
3. Apache POI 6.0.0 (`data-excel` newer) brings log4j-api 2.26.1, 5.5.1 brings 2.24.3 (3c2 research 2.6). With the Log4j BOM imported, `log4j-api` follows the Log4j variant: the `previous` 2.25.6 would manage POI 6.0.0's log4j-api 2.26.1 down to 2.25.6. Runtime effect NOT VERIFIED; the Log4j docs say older API versions work with newer implementations, not the reverse.
4. SLF4J MDC with Log4j 2: `log4j-slf4j2-impl` maps `org.slf4j.MDC` to Log4j's `ThreadContext`, so the existing `MDC.put("testName", ...)` code should work unchanged with Log4j 2 (`%X{testName}` in the layout, `${ctx:testName}` in lookups). Page reachable (HTTP 200) but the mapping was not re-read word for word; the harness confirms it. Source: https://logging.apache.org/log4j/2.x/manual/thread-context.html
5. Runtime level changes: Log4j 2 `org.apache.logging.log4j.core.config.Configurator.setLevel(String, Level)` (log4j-core); Logback `((ch.qos.logback.classic.Logger) LoggerFactory.getLogger(name)).setLevel(Level)`. Both are public APIs of the backends the options already declare at compile scope.
6. Per-test log files: Logback `ch.qos.logback.classic.sift.SiftingAppender` with an MDC discriminator (in logback-classic); Log4j 2 `RoutingAppender` keyed on `${ctx:...}` (in log4j-core). No extra artifact for either. Closing the per-test appender: Logback `ClassicConstants.FINALIZE_SESSION_MARKER` (present in logback-classic 1.6.8, `javap`; the appenders manual page documents `SiftingAppender` but its use of the marker was not re-read); Log4j 2 `IdlePurgePolicy` (documented on the delegating-appenders page). Sources: https://logback.qos.ch/manual/appenders.html ; https://logging.apache.org/log4j/2.x/manual/appenders/delegating.html
7. No catalog library brings its own SLF4J binding: `dependency:tree` of serenity-core/serenity-cucumber 5.4.2, karate-junit6 2.1.4, selenide 7.19.3 and Pact `consumer:junit5` 4.7.7 contains no logback, log4j-core or slf4j-simple. ChainTest is the exception (section 4.4).

### 3.2 What the generator does today (Logback)
1. `templates/java/logging-logback/src/test/resources/logback-test.xml.hbs`: console + `target/logs/run.log` (overwritten each run), pattern with `%X{testName}`, base package at DEBUG, root INFO.
2. MDC `testName`: JUnit `tests.support.TestNameMdcExtension` (before/after each), TestNG `BaseTest` `@BeforeMethod/@AfterMethod(alwaysRun = true)`, Cucumber/Serenity `Hooks` (scenario name).
3. Missing against `decisions.md` step 12: the test log attached to the report, and log levels per environment through configuration. The README "Logging" section describes only the console and `run.log`.

## 4. Reports (step 13)

### 4.1 Allure (what exists)
1. `allure` option: adapters `allure-jupiter` (3.1.1 JUnit 6, 2.35.6 JUnit 5), `allure-testng` 3.1.1, via `allure-bom`; auto-includes `aspectj` (1.9.27, Surefire `-javaagent`) and `allure-cucumber` (hidden). Results go to `<root>/target/allure-results` (root POM system property).
2. Failure attachments today: screenshot for Playwright, Selenium and Selenide (`ScreenshotOnFailure`, classic and BDD hooks), HTTP request/response through `AllureRestAssured` (`api-rest-assured` `ApiClient`). Missing: page source and test log.
3. **The report generator today is Allure 3, not Allure 2.** The generated root POM declares `allure-maven` 3.2.0 without `reportVersion`; the plugin README at tag 3.2.0 says "By default, the plugin uses Allure 3 ... blank or unset: Allure 3 `3.33.0` ... `2.x`: Allure 2 commandline", and it provisions a private Node.js into `.allure/`. Allure Maven 3.0.0 (2026-05-01) introduced this ("Add support for Allure 3", "Require Java 17+"). So `decisions.md` 13.1 "Allure Report 2 (default)" is not what generated projects build today. Sources: https://raw.githubusercontent.com/allure-framework/allure-maven/3.2.0/README.md ; https://api.github.com/repos/allure-framework/allure-maven/releases
4. Allure 2 via the same plugin: `reportVersion` 2.46.2 selects the Allure 2 commandline zip from Maven Central (needs a JRE, no Node.js). Allure 3: `reportVersion` 3.33.0 or blank. The plugin auto-detects `allurerc.{js,mjs,cjs,json,yaml,yml}` in the project root for Allure 3.
5. Allure 3 report generation was not run in this check (needs a download of Node.js and the npm package). NOT VERIFIED: it was not run locally or in CI, and needs a manual run by the user.
6. Allure 3.x adds `allure-playwright`, `allure-okhttp3`, `allure-java-httpclient`, `allure-selenium-bidi` (allure-bom 3.1.1). Not used in plan 3d.

### 4.2 ReportPortal agents
1. `agent-java-junit5` 5.5.8 and `agent-java-testng` 5.6.8: compile `client-java` 5.4.12, runtime slf4j-api 2.0.7 and commons-lang3 3.19.0. `client-java` 5.4.12 resolves jackson-databind 2.18.6, rxjava 2.2.21 (-> reactive-streams 1.0.3), jakarta.annotation-api 3.0.0, retrofit 2.11.0, okhttp 4.12.0, converter-jackson/scalars 2.11.0, adapter-rxjava2, logging-interceptor 4.12.0, aspectjweaver 1.9.19 (runtime), kotlin-stdlib 1.8.21/1.9.10 (through okio). `agent-java-cucumber7` 5.4.10 uses client-java 5.4.15 (jackson-databind 2.21.1) and cucumber-gherkin 7.21.1 (runtime).
2. Convergence: 2 errors at compile scope (kotlin-stdlib-jdk8 1.8.21/1.9.10, reactive-streams), **0 at test scope**. Catalog options with overlapping libraries: `retrofit` 3.0.0/2.12.0, `okhttp` 4.12.0, `jackson2` 2.21.9. In a generated project the project's own declaration is nearer and wins; the agents are declared `test`.
3. JUnit 6: no `agent-java-junit6`; the repository description is "JUnit 5 and 6 integration", README and CHANGELOG say nothing about JUnit 6 (baseline G9: ⚠ with JUnit 6). The JUnit 5 agent POM has no compile dependency on JUnit.
4. Cucumber 8 (the catalog's line for JUnit 6 and TestNG): no `agent-java-cucumber8` on Central; running `agent-java-cucumber7` on Cucumber 8 NOT VERIFIED.
5. Configuration: `reportportal.properties` on the classpath; precedence JVM `-D` > environment variable (`rp.endpoint` -> `RP_ENDPOINT`) > file; `rp.enable=false` disables reporting ("Any other value means 'false'"; absent = enabled). Required keys when enabled: `rp.endpoint`, `rp.api.key` (or OAuth), `rp.launch`, `rp.project`. Source: https://github.com/reportportal/client-java (README, "Properties file", table).
6. Registration: JUnit - `@ExtendWith(ReportPortalExtension.class)` or the ServiceLoader file `META-INF/services/org.junit.jupiter.api.extension.Extension` plus `junit.jupiter.extensions.autodetection.enabled=true`; TestNG - `@Listeners(ReportPortalTestNGListener.class)` or `META-INF/services/org.testng.ITestNGListener` ("for TestNG 7.1.0 and higher"). Logging appenders: `com.epam.reportportal.logback.appender.ReportPortalAppender`; Log4j 2 `<ReportPortalLog4j2Appender name="ReportPortalAppender">`. Sources: READMEs of agent-java-junit5, agent-java-testng, logger-java-logback, logger-java-log4j (GitHub `develop`).
7. Telemetry: client-java README "We use Google Analytics for sending anonymous usage information ... after a successful launch start". With `rp.enable=false` no launch starts. An opt-out switch is NOT VERIFIED (not found in the README).
8. Server: not part of 3d (step 18).

### 4.3 ExtentReports 5.1.2
1. Compile tree: rxjava3 3.1.6 (-> reactive-streams 1.0.4), freemarker 2.3.32, **lombok 1.18.26 (compile, not provided)**, gson 2.10.1. Convergence 0 errors. Source: https://repo1.maven.org/maven2/com/aventstack/extentreports/5.1.2/extentreports-5.1.2.pom
2. Lombok 1.18.26 on the test-compile classpath: javac discovers annotation processors on the classpath; Lombok added JDK 21 support in 1.18.30 and JDK 25 support in 1.18.40 (changelog), so 1.18.26 can break `test-compile` on Java 21/25. A pin to 1.18.48 avoids that. Whether javac actually runs the processor in the generated build (maven-compiler-plugin 3.16.0 defaults) is NOT VERIFIED - the harness decides.
3. Status: GitHub description "Project has been sunset and being replaced by ChainTest"; last commit 2025-01-07; not archived. G13 ⚠ (user decision). No runner adapter of its own: the report is built through the `ExtentReports` + `ExtentSparkReporter` API from a JUnit extension or a TestNG listener.
4. Java floor 11 (bytecode). Runners: none required. Gson: the catalog `gson` option is 2.15.0; Extent asks 2.10.1.

### 4.4 ChainTest 1.0.12
1. Status unchanged since the baseline: last release and last commit 2025-03-28 (GitHub API), not archived; README still says it is in active development. G13 ⚠ (user decision 2026-12-03).
2. Modules: `chaintest-junit5` (junit-jupiter-api/engine `${junit-jupiter.version}`, junit-platform-launcher **1.10.5**, slf4j-api 2.0.16, **logback-classic** compile), `chaintest-testng` (testng 7.10.2), `chaintest-cucumber-jvm` (cucumber-core/java/plugin and **cucumber-junit** (JUnit 4 runner), logback-classic). No JUnit 6 module.
3. `chaintest-core` brings jackson-databind 2.18.0, snakeyaml 2.3, freemarker 2.3.33, slf4j-api 2.0.16, **azure-storage-blob, azure-storage-common, azure-identity 1.13.3, AWS SDK `s3` and `apache-client` 2.29.39** at compile scope (optional cloud storage of the report). Resolved tree: ~100 artifacts (netty 4.1.110, reactor, msal4j, httpcore ...). Convergence: **22 errors at compile scope, 0 at test scope**.
4. Configuration: `chaintest.properties` on the classpath, keys (from `Config.md`): `chaintest.project.name`, `chaintest.storage.service.enabled=false`, `chaintest.generator.chainlp.enabled=false`, `chaintest.generator.simple.enabled=true`, `chaintest.generator.simple.output-file=target/chaintest/Index.html`, `chaintest.generator.email.enabled`. Registration: JUnit 5 `@ExtendWith(ChainTestExecutionCallback.class)` (`com.aventstack.chaintest.plugins`), TestNG `@Listeners(ChainTestListener.class)`. Sources: https://github.com/anshooarora/chaintest (Readme.md, Config.md, plugins/*/Readme.md).
5. `chaintest-junit5` on JUnit 5.14.5 (the catalog's JUnit 5): junit-platform-launcher 1.10.5 is managed to 1.14.5 by `junit-bom`; running it there NOT VERIFIED (harness). With Log4j 2 selected, `logback-classic` from `chaintest-junit5` would be a second SLF4J provider.

### 4.5 Automatic reports (13.2)
1. Surefire XML: always (`target/surefire-reports`), unchanged.
2. Cucumber HTML/JSON: `cucumber.plugin=pretty, html:target/cucumber-report.html, json:target/cucumber.json` (runner-jupiter `junit-platform.properties`), unchanged.
3. Serenity: `SerenityReporterParallel`, `target/site/serenity`, unchanged.
4. Playwright trace and video: no tracing in templates today (`PlaywrightFactory` creates a plain context). API confirmed with `javap` on playwright-1.65.2.jar: `BrowserContext.tracing()`; `Tracing.start(Tracing.StartOptions)` with `setScreenshots`, `setSnapshots`, `setSources`, `setTitle`, `setName`; `Tracing.stop()` and `stop(Tracing.StopOptions)` with `setPath(Path)` (stop without a path discards the trace); `Browser.NewContextOptions.setRecordVideoDir(Path)` / `setRecordVideoSize`; `Page.video()` -> `Video` with `path()`, `saveAs(Path)`, `delete()`. The video file is complete only after the context is closed. "trace on first retry" (`retries` + `trace: 'on-first-retry'`) is a Playwright Test (Node) runner setting; Playwright Java has no test runner and no retry concept, so "retain on failure" is implemented by the framework: start tracing for every test, save on failure, discard on success.

## 5. Retries (step 14 part C)
1. **Surefire `rerunFailingTestsCount`**: docs (3.6.1) "This feature is supported for JUnit 4.x (4.12+), JUnit 5.x, and TestNG"; a test that passes on a re-run is reported as a flake (`Flakes: 1`, `flakyFailure` in the XML), the build passes. Since 3.6.0 TestNG runs through the JUnit Platform (TestNG engine). Rerunning Cucumber scenarios (cucumber-junit-platform-engine) is NOT VERIFIED. Sources: https://maven.apache.org/surefire/maven-surefire-plugin/examples/rerun-failing-tests.html ; https://maven.apache.org/surefire/maven-surefire-plugin/examples/testng.html
2. **JUnit Pioneer**: `@RetryingTest` (`value`/`maxAttempts`, `minSuccess`, `suspendForMs`, `onExceptions`, `name`; `javap` on 2.3.0). 2.3.0 is built for JUnit 5 (BOM 5.11.2; runtime deps junit-jupiter-api/params, junit-platform-launcher, no compile deps). Convergence 0. For JUnit 6 only 3.0.0-RC1 exists (pre-release, G11: not offered). Running 2.3.0 on JUnit 5.14.5 NOT VERIFIED (harness).
3. **TestNG `IRetryAnalyzer`**: `boolean retry(ITestResult)`; helper base `org.testng.util.RetryAnalyzerCount` (`javap` on testng-7.12.0.jar). Attached per test with `@Test(retryAnalyzer = ...)`; a retried failure is reported as skipped. Registering an `IAnnotationTransformer` (global retry) needs `testng.xml`, the command line or the ServiceLoader; how it behaves under the TestNG JUnit Platform engine is NOT VERIFIED.
4. **Retries and traces**: each attempt is a separate test invocation (Pioneer: test template invocations; TestNG: re-invocation; Surefire: re-execution in the same forked JVM after the first pass). With one artifact file per attempt (`<name>.zip`, `<name>-2.zip`, ...) every failed attempt keeps its trace and the passing attempt leaves none - the Java equivalent of `retain-on-failure`. Stacking two mechanisms (Surefire re-run of a Pioneer test) multiplies attempts.

## 6. TMS integrations (13.3)
Not re-verified in this pass: moved to plan 3d2 (Ruling R-P2 in the plan). The 2026-12-03 baseline in `docs/verification/part-4-steps-13-14.md` stays the reference. The spec (`docs/superpowers/specs/2026-12-03-framework-builder-design.md` §7) puts TMS in Release 2.

## 7. Java and runner compatibility summary

| Option | JUnit 5 | JUnit 6 | TestNG | Cucumber / Serenity | Java 17 / 21 / 25 |
|---|---|---|---|---|---|
| Truth 1.4.5 | yes | yes | yes | n/a (assertions in steps) | floor 8; 25 run NOT VERIFIED |
| Log4j 2.26.1 / 2.25.6 | yes | yes | yes | yes | floor 8; 25 run NOT VERIFIED |
| Allure (adapters) | 2.35.6 | 3.1.1 | 3.1.1 | allure-cucumber7/8-jvm | 3.x floor 17 |
| Allure Report 2 / 3 (generator) | any (reads results) | any | any | any | plugin JDK 17; Allure 3 Node >= 22.18 (private) |
| ReportPortal | 5.5.8 | 5.5.8 undocumented (⚠) | 5.6.8 | Cucumber 7 agent only; Cucumber 8: none | floor 11 |
| ExtentReports 5.1.2 | via own extension | via own extension | via own listener | no adapter | floor 11; Lombok pin for 21/25 |
| ChainTest 1.0.12 | yes | no module | yes | `chaintest-cucumber-jvm` (JUnit 4 runner) | floor 11 |
| JUnit Pioneer 2.3.0 | yes | RC only | no | no | floor 11 |
| TestNG retry analyzer | no | no | yes | no | - |
| Surefire re-run | yes | yes | yes (docs) | NOT VERIFIED | - |

## 8. NOT VERIFIED (collected)
1. Allure Report 3 generation from this project's results (needs Node.js download; not run locally or in CI, needs a manual run by the user).
2. Allure 2 commandline minimum JRE.
3. Truth on guava 33.8.0-jre; Surefire provider selection with `junit:junit` 4.13.2 on the classpath; Truth + REST Assured hamcrest/hamcrest-core overlap.
4. Log4j 2 `previous` 2.25.6 managing POI 6.0.0's log4j-api 2.26.1 down.
5. ReportPortal JUnit 5 agent on JUnit 6; agent-java-cucumber7 on Cucumber 8; a telemetry opt-out switch; client-java and logger bytecode floors.
6. ExtentReports: whether javac runs Lombok's processor in the generated build; behaviour on Java 25.
7. ChainTest on JUnit 5.14.5 / launcher 1.14.5; behaviour with the Azure/AWS SDKs on the test classpath.
8. JUnit Pioneer 2.3.0 on JUnit 5.14.5; TestNG global retry through the JUnit Platform engine; Surefire re-run of Cucumber scenarios.
9. Every Java 25 run (no JDK 25 locally; CI only).
