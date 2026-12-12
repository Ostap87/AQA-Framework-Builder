# Plan 6b research: Gradle support for the options plan 6a deferred

Verified on 2026-12-12. Every plugin version is the latest stable release on the Gradle Plugin Portal (read from
`https://plugins.gradle.org/m2/<id as path>/<id>.gradle.plugin/maven-metadata.xml`); no release candidates. Every
plugin was run on Gradle 9.9.4 (the 6a wrapper) with JDK 17, 21 and 25 through the harness combos listed below. With
`--warning-mode=all`, `compileTestJava` on seven of these combos (Gatling, Dependency-Check, Protobuf, gRPC, Avro,
Sonar, test-retry, Serenity, Xray) and `test` (test-retry), `test aggregate` (Serenity) and `check -x test` (Sonar,
multi-module) print no deprecation warning. The other tasks (`gatlingRun`, `dependencyCheckAnalyze`, `sonar`) were not
run with that flag.

## Versions

| Option | Gradle plugin | Version | Notes | Source |
|---|---|---|---|---|
| `serenity` | `net.serenity-bdd.serenity-gradle-plugin` | 5.4.2 (= Serenity 5.4.2) | brings serenity-core 5.4.2 onto the build classpath | https://plugins.gradle.org/plugin/net.serenity-bdd.serenity-gradle-plugin, https://github.com/serenity-bdd/serenity-gradle-plugin |
| `gatling` | `io.gatling.gradle` | 3.16.1 | plugin release line of Gatling 3.16 | https://plugins.gradle.org/plugin/io.gatling.gradle, https://docs.gatling.io/reference/integrations/build-tools/gradle-plugin/ |
| `dependency-check` | `org.owasp.dependencycheck` | 13.0.0 | supports Gradle 7.6.4–9.x | https://plugins.gradle.org/plugin/org.owasp.dependencycheck, https://dependency-check.github.io/DependencyCheck/dependency-check-gradle/ |
| `protobuf-java`, `grpc-java` | `com.google.protobuf` | 0.10.1 | protoc and protoc-gen-grpc-java from Maven Central | https://plugins.gradle.org/plugin/com.google.protobuf, https://github.com/google/protobuf-gradle-plugin |
| `avro` | none (the Avro compiler `org.apache.avro:avro-compiler`, same version as `avro`) | 1.12.x from the catalog | any | https://avro.apache.org/docs/1.12.0/getting-started-java/ |
| `sonar` | `org.sonarqube` | 7.6.0.18749 | root project only | https://plugins.gradle.org/plugin/org.sonarqube, https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/scanners/sonarscanner-for-gradle |
| `surefire-rerun` | `org.gradle.test-retry` | 1.6.6 | | https://plugins.gradle.org/plugin/org.gradle.test-retry, https://github.com/gradle/test-retry-gradle-plugin |
| `xray` | none (Xray Cloud REST API v2 with `curl`) | — | — | https://docs.getxray.app/display/XRAYCLOUD/Import+Execution+Results+-+REST+v2 |
| (Allure) | `io.qameta.allure` | 4.3.1, not used (R-G14) | — | https://plugins.gradle.org/plugin/io.qameta.allure |

Plugin versions that are not the library version (Gatling 3.16.1 plugin with the catalog's Gatling libraries,
dependency-check-gradle 13.0.0 with the 13.x engine, protobuf-gradle-plugin 0.10.1 with any protoc) are separate
`gradlePlugins` versions the freshness bot checks on the Plugin Portal. The Serenity plugin is released with Serenity
and puts serenity-core of its own version on the build classpath (the report task runs in the Gradle JVM), so it must
keep the Serenity version: `followsVariant: true` (validation requires equality; the bot moves both together).

## Mapping (Maven → Gradle)

| Option | Maven (unchanged) | Gradle (6b) |
|---|---|---|
| Serenity BDD | `serenity-maven-plugin` `aggregate` bound to `post-integration-test`; `./mvnw verify` builds `target/site/serenity` | the plugin registers `aggregate`, `reports`, `checkOutcomes`, `clearReports`; the generated fragment makes `check` depend on `aggregate` (after every `Test` task) and declares `target/site/serenity` as a `Test` output; `./gradlew aggregate` builds the report on demand |
| Gatling | `gatling-maven-plugin` `test` goal in the `perf` profile; tests skipped there | `gatlingRun` with `gatlingRuntimeClasspath = sourceSets["test"].runtimeClasspath` (the simulation lives in `src/test/java`, as with Maven, not in `src/gatling`); `-Pperf` makes `check` depend on `gatlingRun` and disables `test`; report in `target/gatling` |
| OWASP Dependency-Check | `dependency-check-maven` `aggregate` in the `security` profile; report `target/dependency-check-report.*` | the plugin on the root project, `dependencyCheckAggregate` under `-Psecurity` (`check` depends on it; multi-module roots register their own `check`); report `target/dependency-check/dependency-check-report.*` (an own subfolder, see below); `failBuildOnCVSS = 7`, `NVD_API_KEY`, `-Ddependency-check.skip=true` |
| Protobuf / gRPC | `protobuf-maven-plugin` (ascopes) with protoc and `protoc-gen-grpc-java` from Maven Central | `com.google.protobuf` with `protoc` and the `grpc` plugin artifacts from Maven Central, for the `test` source set of the test modules (`applyTo: tests`); output `target/generated/sources/proto/test/` |
| Avro | `avro-maven-plugin` `schema` goal, `stringType=String` | a `generateAvroJava` task in the test modules calling `SpecificCompiler` (avro-compiler on the build script classpath through the new `classpath` fragment), `StringType.String`; output `target/generated-test-sources/avro`, added to the `test` source set |
| SonarQube | `sonar-maven-plugin` by coordinates: `./mvnw verify sonar:sonar` | `org.sonarqube` on the root project: `./gradlew check sonar -x test`; the key defaults to `group:rootProject.name` (= `groupId:artifactId` of the Maven project) |
| Re-run of failed tests | Surefire `rerunFailingTestsCount=2` | `org.gradle.test-retry`: `maxRetries = 2`, `failOnPassedAfterRetry = false`, `reports.junitXml.mergeReruns = true` |
| Xray | `xray-maven-plugin:0.11.3:import-results` by coordinates in GitHub Actions and the README | the same reports imported with `curl`: `POST /api/v2/authenticate` (client id and secret) then `POST /api/v2/import/execution/junit?projectKey=…` per report |

## Findings

- **Plugin scope.** Most 6a plugins (Spotless, SpotBugs, Checkstyle, PMD) belong in every jar module. The 6b plugins
  do not: Sonar and Dependency-Check analyse the whole build from the root project, and Serenity, Gatling and Protobuf
  belong only in the modules that get the option's test sources. A new data field `applyTo: modules | root | tests`
  on `gradlePlugins` places them; no option id is read by the generator.
- **Build script classpath.** Gradle 9 deprecates the Ant integration (removed in Gradle 10), which the Avro Gradle
  examples use (`ant.taskdef`). The generated build instead puts `avro-compiler` on the `buildscript { dependencies }`
  classpath (new `classpath` fragment section, root only) and calls `SpecificCompiler` in a task. No third-party Avro
  Gradle plugin is used: the common one (`com.github.davidmc24.gradle.plugin.avro`) is archived (last push 2023-12-28).
- **Project fragment.** Root-level blocks (`dependencyCheck { }`, the Sonar comment) are a new `project` fragment
  section, rendered after the plugins block of the root build.
- **Stale-output cleanup.** On its first execution Gradle deletes files under the build folder in a task's declared
  outputs that no known task produced. Two consequences:
  - the Serenity results written by the test JVM were wiped by the first `aggregate` run (empty report); the fix is
    declaring `target/site/serenity` as an output of the `Test` tasks;
  - dependency-check's output folder must not be `target/` itself (it would wipe the test reports), so the report goes
    to `target/dependency-check/`. CI artifact paths and the README use that path with Gradle.
- **test-retry counts.** With `mergeReruns` the JUnit XML has one `<testcase>` per test with a `flakyFailure`, as
  Surefire writes, but the suite's `tests` attribute counts the failed attempt as well: 26 instead of 25 smoke tests
  in `gradle-retry-surefire-testng-single`, 69 instead of 68 in the Playwright multi combo (`expectSet` in the combos).
  Retries run in a new test JVM, so the example test keeps its attempt count in `target/retry-example.properties`
  (deleted before each test task).
- **Generated code and static analysis.** Checkstyle and PMD check every source of a source set with Gradle, including
  the generated Protobuf/Avro classes (Maven's plugins read only `src/`). The quality fragments exclude files under the
  build folder when the project has generated code (`has.generatedCode`).
- **Sonar.** The `sonar` task contacts the server before anything else (also with `-Dsonar.scanner.dumpToFile`), so a
  real analysis needs SonarQube Server or Cloud credentials. Locally verified: the task resolves, reads `SONAR_TOKEN`,
  `SONAR_HOST_URL` and `-Dsonar.organization`, and fails only on the missing organization/authentication.
- **Xray.** The Xray Maven plugin cannot run without a Maven build, and Xray publishes no Gradle plugin. The REST API
  (two `curl` calls) imports the same JUnit XML; GitHub Actions runners have `curl` and `jq`.
- **Allure plugin.** `io.qameta.allure` 4.3.1 adds the Allure adapters and the AspectJ agent itself and downloads the
  Allure command line for `allureReport`. The catalog already adds the adapters and the agent for both build tools, so
  the plugin would duplicate them; the 6a Allure CLI path is kept (R-G14).

## Harness coverage (new `gradle-*` combos)

Each mirrors an existing Maven combo (same options, JDK, module layout and expectations) with `gradle` added:
`gradle-bdd-serenity-junit6-selenium-single`, `gradle-ci-azure-test-plans-serenity-java25-single`,
`gradle-patterns-screenplay-serenity-quality-java17-single` (Serenity; Maven Serenity is single-module only),
`gradle-nf-all-selenium-junit6-single`, `gradle-nf-api-junit5-java25-multi`,
`gradle-nf-no-examples-playwright-java17-single`, `gradle-nf-playwright-testng-java17-multi`,
`gradle-nf-selenide-testng-java25-single` and the restored Gatling in `gradle-nf-web-junit6-single` (Gatling and
Dependency-Check with the `perf`/`security` runs), `gradle-protocols-junit6-multi`,
`gradle-protocols-all-no-examples-junit5-java17-multi`, `gradle-protocols-grpc-web-testng-java25-multi`,
`gradle-protocols-quality-java25-single`, `gradle-protocols-web-testng-java17-single` (gRPC, Protobuf, Avro, with
Checkstyle/PMD/SpotBugs/Spotless on generated code), `gradle-ci-gitlab-sonar-cucumber-multi`,
`gradle-ci-bitbucket-pipelines-java17-single` (Sonar), `gradle-retry-surefire-testng-single`,
`gradle-retry-surefire-playwright-junit6-multi`, `gradle-retry-surefire-cucumber-junit6-single` (test-retry),
`gradle-tms-xray-junit6-single`, `gradle-tms-xray-junit5-multi` (Xray).
