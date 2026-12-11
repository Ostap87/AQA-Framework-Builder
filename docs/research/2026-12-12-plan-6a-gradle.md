# Plan 6a research: Gradle (Kotlin DSL) as the build tool

Verified on 2026-12-12. Every version below was read from the official source in the table; no release candidates.

## Versions

| What | Version | Source |
|---|---|---|
| Gradle (distribution `-bin`) | 9.9.4 | https://services.gradle.org/versions/current, https://gradle.org/releases/ |
| Distribution SHA-256 | `b2e9488498a2495d12f499d55c9a16fc48b1961ef051d384e13276e333de9f9b` | https://services.gradle.org/distributions/gradle-9.9.4-bin.zip.sha256 |
| Gradle wrapper jar (from `gradle wrapper` 9.9.4) | SHA-256 `621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8`, 49 154 B | generated locally with the verified distribution |
| Java to run Gradle / toolchain | JVM 17–27 run Gradle 9.9; Java 25 is supported since 9.1 | https://docs.gradle.org/current/userguide/compatibility.html |
| `com.diffplug.spotless` | 8.12.0 | https://plugins.gradle.org/plugin/com.diffplug.spotless |
| `com.github.spotbugs` | 6.5.15 (SpotBugs 4.10.5, the same engine as spotbugs-maven-plugin 4.10.5.0) | https://plugins.gradle.org/plugin/com.github.spotbugs |
| `checkstyle`, `pmd` | built into Gradle (no JaCoCo option in the catalog); tool versions from the catalog (Checkstyle 14.5.0 / 12.3.1, PMD 7.30.0) | https://docs.gradle.org/current/userguide/checkstyle_plugin.html, https://docs.gradle.org/current/userguide/pmd_plugin.html |
| `io.qameta.allure` / `io.qameta.allure-report` | 4.3.1 (not used, see R-G8) | https://plugins.gradle.org/plugin/io.qameta.allure |
| `org.gradle.test-retry` | 1.6.6 (6b: the `surefire-rerun` equivalent) | https://plugins.gradle.org/plugin/org.gradle.test-retry |
| `org.sonarqube` | 7.6.0.18749 (6b) | https://plugins.gradle.org/plugin/org.sonarqube |
| `com.google.protobuf` | 0.10.1 (6b) | https://plugins.gradle.org/plugin/com.google.protobuf |
| `io.gatling.gradle` | 3.16.1 (6b) | https://plugins.gradle.org/plugin/io.gatling.gradle |
| `org.owasp.dependencycheck` | 13.0.0 (6b) | https://plugins.gradle.org/plugin/org.owasp.dependencycheck |
| `io.freefair.lombok` | 9.8.3 (not needed: Lombok is a plain `annotationProcessor`) | https://plugins.gradle.org/plugin/io.freefair.lombok |

Plugin versions come from `https://plugins.gradle.org/m2/<id as path>/<id>.gradle.plugin/maven-metadata.xml`.

## Wrapper

- The Maven projects ship the Maven Wrapper 3.3.4 in `only-script` mode (`mvnw`, `mvnw.cmd`,
  `.mvn/wrapper/maven-wrapper.properties`); no jar.
- The Gradle Wrapper has no script-only mode: `gradlew` and `gradlew.bat` start `gradle/wrapper/gradle-wrapper.jar`
  (`-classpath ... -jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar"`). So the generated project must contain the jar.
- The jar is Apache-2.0 (Gradle's license); redistributing it unchanged is what every Gradle project does.
- The template tree must stay text (the browser bundle imports every template as a raw string), so the jar is stored as
  `gradle-wrapper.jar.base64` and decoded by the generator into bytes; the CLI and the browser ZIP decode the same text,
  so they stay byte-identical. A unit test pins the decoded SHA-256.
- `gradle-wrapper.properties` pins `distributionUrl` (`gradle-9.9.4-bin.zip`) and `distributionSha256Sum`, so a changed
  or swapped distribution fails the download; `validateDistributionUrl=true`, `networkTimeout=10000`.
- `gradlew` is emitted with mode 0755 in the ZIP, like `mvnw`.

## Maven → Gradle mapping

| Maven (today) | Gradle (6a) |
|---|---|
| `pom.xml` (root, aggregators, modules) | `settings.gradle.kts` (every jar module, flat, `projectDir` = its folder) + `build.gradle.kts` per jar module + root `build.gradle.kts`; aggregator folders are only folders |
| `<properties>` versions | `gradle/libs.versions.toml` (`[versions]`, `[libraries]`, `[plugins]`) |
| `<dependencyManagement>` BOM imports | `platform(libs.x)` in a non-resolvable `managedVersions` configuration that every classpath extends |
| `<dependencyManagement>` version pins (`managedOnly`) | `constraints { }` in `managedVersions` |
| exclusions | `exclude(group, module)` at the declaration |
| scope `compile` | `implementation` (one module) / `api` (multi-module, `java-library`) |
| scope `test` | `testImplementation` |
| scope `runtime` | `runtimeOnly` |
| `annotationProcessorPaths` | `annotationProcessor` + `testAnnotationProcessor` |
| `-javaagent` argLine (AspectJ, Mockito) | non-transitive `javaAgents` configuration + `jvmArgumentProviders` |
| `maven.compiler.release` | `options.release` |
| Surefire (JUnit Platform, TestNG engine) | `test { useJUnitPlatform() }` / `useTestNG()` (native) |
| `target/surefire-reports/TEST-*.xml` | the same path: `layout.buildDirectory = target`, JUnit XML in `target/surefire-reports` |
| `target/allure-results` | the same path (`allure.results.directory` system property) |
| `./mvnw test -Psmoke` | `./gradlew test -Psmoke` (project property → include tag `smoke`) |
| `-Pdocker`, `-Pmobile`, `-Pcloud`, `-Pa11y`, `-Pvisual`, `-Psecurity` | the same project properties: run only that tag |
| `-Denv=dev`, `-Dvisual.update=true`, any `-D` | the same: every `-D` given to Gradle is passed to the test JVM |
| `./mvnw test -Dtest=LoginTest` | `./gradlew test --tests LoginTest` |
| `./mvnw verify` | `./gradlew check` |
| `./mvnw verify -DskipTests` | `./gradlew check -x test` |
| `./mvnw spotless:apply` | `./gradlew spotlessApply` |
| `./mvnw -N allure:serve` | `allure serve target/allure-results` (Allure CLI) |
| `-B` (batch mode) | not needed (`--console=plain` in CI is optional) |
| Maven cache `~/.m2/repository` | `~/.gradle/caches` + `~/.gradle/wrapper` (`actions/setup-java` `cache: gradle`) |

## Rulings

- **R-G1** A new optional single-select step `buildtool` (order 2) with one option `gradle`; Maven is the read-only
  step default. Old selections, share links and starters keep generating Maven.
- **R-G2** Options whose Maven build has no Gradle counterpart in 6a declare `conflictsWith: [gradle]` (data, with the
  reason and `fixStep: buildtool`): Serenity BDD, Gatling, OWASP Dependency-Check, gRPC, Protobuf, Avro, SonarQube,
  Surefire re-run, Xray.
- **R-G3** `layout.buildDirectory = target`: reports, `.gitignore`, CI artifact paths and the harness read the same
  paths for both tools.
- **R-G4** The command vocabulary stays the same: `-Psmoke`, `-P<tag>`, `-D<prop>`; the README, tutorial, CI and Javadoc
  commands go through one `cmd` helper that translates the Maven form.
- **R-G5** Versions live in `gradle/libs.versions.toml`; BOM-managed libraries have no version there.
- **R-G6** Plugins come from catalog data (`gradlePlugins` on a version variant); per-tool configuration comes from
  template fragments `gradle-build/<root|library|tests>/<plugins|dependencies|test>.kts[.hbs]`. With Gradle, a template
  folder that has `pom/` fragments but no `gradle-build/` is a generator error.
- **R-G7** The wrapper jar is shipped (base64 in the template tree, decoded to bytes), Apache-2.0, distribution checksum
  pinned.
- **R-G8** Allure: the results directory is the same; the report is opened with the Allure CLI. The allure-gradle plugin
  is not applied (it adds its own adapters and downloads the Allure commandline).
- **R-G9** TestNG runs on Gradle's native TestNG support (`useTestNG`), not through the JUnit Platform TestNG engine.
- **R-G10** Profiles are Gradle project properties with the same names: `-Psmoke` keeps only the smoke tag/group, the
  opt-in suites (`-Pdocker`, `-Pmobile`, `-Pa11y`, `-Pvisual`, `-Pperf`, `-Psecurity`, `-Pcloud`) run only their tag
  and exclude it otherwise, as the Maven profiles do; every `-D` system property given to Gradle is forwarded to the test JVM (`-Denv=dev`,
  `-Dvisual.update=true`). No extra `smokeTest` tasks, so every README, CI and tutorial command is the Maven one with
  `./gradlew` and the Gradle task names (`verify` → `check`, `-Dtest=` → `--tests`).
- **R-G11** One translation table (`WORDING` in `commands.ts`) turns the generic Maven wording around the commands
  ("the Maven Wrapper", "Maven profile", "Surefire reports") into the Gradle one; texts that differ more get an
  `{{#if has.gradle}}` in the template. Maven texts pass through untouched (byte identity).
- **R-G12** Caches in the generated CI: GitHub Actions `setup-java` `cache: gradle`, GitLab and Azure Pipelines a
  `GRADLE_USER_HOME` inside the workspace with their cache, CircleCI `~/.gradle/caches` + `~/.gradle/wrapper`, Jenkins,
  Bitbucket and TeamCity as for Maven (agent-local cache, `gradle` cache definition in Bitbucket). The repository CI caches
  `~/.gradle/caches` and `~/.gradle/wrapper` with `actions/cache` next to `setup-java`'s Maven cache (`setup-java`
  caches only one tool per step).
- **R-G13** The harness runs Gradle combos online, like Maven ones (`-o` is not used for Maven either), through the
  generated wrapper. The Windows workaround `MAVEN_ARGS=-DargLine=-Djdk.net.unixdomain.tmpdir=…` of this host (Surefire's
  forked JVM fails to open the JDK's Unix-domain-socket pipe here) is not needed for Gradle: Gradle ignores `MAVEN_ARGS`,
  and all Gradle combos pass without an equivalent.

## Deferred to plan 6b

serenity, gatling, dependency-check, grpc-java, protobuf-java, avro, sonar, surefire-rerun, xray; the freshness bot does
not check `gradlePlugins` versions yet.

## Known limits

- Option descriptions in the catalog keep the Maven wording (e.g. "Maven profile"); the generated README and tutorial
  use Gradle commands.
- Gradle `constraints` only raise a version (Maven's `dependencyManagement` can also lower one).
- Maven `dependencyManagement` exclusions also cut a library that arrives transitively; Gradle's exclusions apply at the
  declaration.
