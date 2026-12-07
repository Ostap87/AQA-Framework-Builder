# Plan 3e - VCS hosting, CI/CD and code quality (step 17): source verification (2026-12-06)

Method (same as the 3c/3d research docs):
- `maven-metadata.xml` per artifact (`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`) for version lists. `<latest>`/`<release>` are never taken blindly (for example, maven-site-plugin's `<release>` is 4.0.0-M16). search.maven.org was stale and was not used.
- The "Central date" is the artifact POM's `Last-Modified` header (the upload date).
- Java floor = bytecode major version of the released jar (class-file major minus 44, `META-INF/versions` excluded), measured from the artifact. Where the docs state a runtime requirement, that is quoted as well.
- Tool environment: `mvn -v` = Maven 3.9.11 on Temurin 21.0.12 (Windows 11), Node v24.22.3, `gh` authenticated. **Only JDK 21 is installed, so nothing was run on JDK 17 or JDK 25.** No Jenkins, GitLab, Azure DevOps, Bitbucket, TeamCity or CircleCI instance was available, so pipeline syntax is checked against the docs only. **No CI file in this document was executed.**
- Runtime trials of the quality plugins:
  - The repo was copied (without `.git`, `node_modules`, `docs`, `harness`) to `$env:TEMP\fb-research-ci`.
  - 3 projects were generated with the real CLI: `node packages/cli/src/main.ts generate --selection <harness combo>` for `defaults-multi`, `bdd-cucumber-junit5-selenium-java17-single` and `api-gson-testng-single`. Together they contain 126 `.java` files.
  - Spotless, Checkstyle, PMD, SpotBugs, Error Prone and JaCoCo were then run on these projects and on a scratch POM.
  - `git init` was run only inside the scratch directories. The scratch directory was deleted afterwards.
- Jenkins data sources:
  - `updates.jenkins.io/stable/latestCore.txt`.
  - The LTS update center `https://updates.jenkins.io/dynamic-stable-2.580.3/update-center.actual.json`, which gives the plugin versions, release dates and required core versions an LTS controller actually gets.
  - `plugins.jenkins.io/api/plugin/<id>` for the overall-latest plugin version.
  - jenkins.io docs pages for syntax.
- GitHub API (`gh api repos/<r>`, `/releases`) for licences, archive state and release dates.
- Vendor documentation pages (GitHub Docs, GitLab Docs, Microsoft Learn, Atlassian Support, CircleCI, Sonar, allurereport.org) were fetched on 2026-12-06 and are quoted in the notes.
- Anything not confirmed from a primary source is marked **NOT VERIFIED**. Proposals are labelled **PROPOSAL**.

Baselines compared:
- `docs/verification/part-5-steps-15-19.md` (step 17, 2026-12-03).
- `docs/decisions.md`: "Крок 17 — CI/CD і VCS", G8/G9/G12, the G9 Dependabot note, and the step 20 criterion "`.\mvnw.cmd test -Psmoke -Denv=dev` must pass immediately".

## 0. What the generator emits today (input for this plan)

| Item | Current state (repo HEAD ffe58f9) |
|---|---|
| Step `ci` | `catalog/java/steps/ci.yaml`: order 13, `select: single`, `required: false`. decisions.md 17.2 says **multi-select**, so this step must change. |
| Option `github-actions` | `catalog/java/options/ci/github-actions.yaml`: `default: true`, depth full, module root, template `ci-github-actions`, verifiedAt 2026-12-03. |
| Workflow template | `templates/java/ci-github-actions/.github/workflows/tests.yml.hbs` (details below). |
| Core quality files | `templates/java/core/`: `.editorconfig` (4 spaces; 2 for xml/json/yml; LF; CRLF for cmd/bat), `.gitignore` (target/, .allure/, .env*, IDE files), `.gitattributes` (`* text=auto eol=lf`, crlf for `*.cmd`/`*.bat`). Maven Wrapper 3.3.4 → Maven 3.9.16. |
| POM | `packages/generator/src/pom.ts`. Profiles `smoke` (Surefire `<groups>smoke</groups>`) and `regression`. Enforcer: `requireJavaVersion [javaVersion,)` and Maven `[3.9.0,)`. Surefire `argLine` = `@{argLine} ${argLine} -javaagent:aspectjweaver…` with an empty `argLine` property (R13), so a JaCoCo `prepare-agent` would work without changes. allure-maven 3.2.0 is in pluginManagement. **No quality plugin is emitted today.** |
| Generated code style | 4-space indent, lines up to about 120 columns, empty private constructors written as `{` newline `}`. |

What `tests.yml.hbs` does today:
- Triggers: `pull_request` runs the smoke suite; `schedule` cron `0 2 * * *` runs regression; `workflow_dispatch` has `env` (choice from `project.environments`, default `{{defaultEnv}}`) and `suite` (smoke/regression).
- Job setup: `permissions: contents: read`, `ubuntu-latest`, `actions/checkout@v7`, `actions/setup-java@v6` (temurin, `cache: maven`), `chmod +x mvnw`.
- Playwright only: `npx playwright@<minor> install-deps chromium`.
- Test run: `./mvnw -B test -P$SUITE -Denv=$ENV`.
- Artifacts:
  - `target/allure-results`, if Allure is selected.
  - `test-logs`, which includes `**/target/logs/`, `surefire-reports/`, `screenshots/`, `page-sources/`, the Playwright traces/videos, `site/serenity`, `extent` and `chaintest`.
- Not included: no matrix, no secrets block (`env` only), and the Allure report is not generated or published.

Any Jenkins or other CI template has to mirror exactly this feature set (§3.4).

## 1. Version table - code-quality Maven plugins and engines (stable only)

| Tool | Coordinates | Latest stable (Central date) | Previous (date) | Java floor (bytecode / docs) | Licence (source) |
|---|---|---|---|---|---|
| Spotless | com.diffplug.spotless:spotless-maven-plugin | 3.12.0 (2026-11-21) | 3.11.0 (2026-11-02) | 17 (bytecode). README: "Spotless requires Maven to be running on JRE 17+" (2.46.1 is the last for JRE 11) | Apache-2.0 (baseline) |
| google-java-format | com.google.googlejavaformat:google-java-format | 2.0.0 (2026-10-30) | 1.37.0 (2026-10-01) | **21** from 1.36.0 (2026-07-29). 1.27.0-1.35.0 (1.35.0 = 2026-03-03) are 17 | Apache-2.0 **NOT VERIFIED** this pass |
| palantir-java-format | com.palantir.javaformat:palantir-java-format | 2.103.0 (2026-10-27) | 2.102.0 (2026-10-05) | 11 | Apache-2.0 **NOT VERIFIED** this pass |
| Eclipse JDT formatter (through Spotless) | org.eclipse.jdt:org.eclipse.jdt.core | 3.47.0 is resolved by Spotless 3.12.0 by default (observed) | - | **NOT VERIFIED** | EPL-2.0 **NOT VERIFIED** |
| maven-checkstyle-plugin | org.apache.maven.plugins:maven-checkstyle-plugin | 3.6.0 (2024-10-22, unchanged) | 3.5.0 | 8. Built-in engine `checkstyleVersion` 9.3, Maven 3.6.3 prerequisite | Apache-2.0 |
| Checkstyle engine | com.puppycrawl.tools:checkstyle | 14.5.0 (2026-11-29) | 14.4.0 (2026-10-31) | **21** from 13.0.0 (2026-01-04). 12.3.1 (2025-12-31) is the last Java 17 release; 10.26.1 is the last Java 11 release | LGPL-2.1+ (baseline) |
| maven-pmd-plugin | org.apache.maven.plugins:maven-pmd-plugin | 3.28.0 (2025-10-07, unchanged) | 3.27.0 | 8. Default `pmdVersion` 7.17.0 | Apache-2.0 |
| PMD engine | net.sourceforge.pmd:pmd-java | 7.30.0 (2026-11-27) | 7.29.0 (2026-10-30) | 8 | BSD-style (baseline) |
| SpotBugs Maven plugin | com.github.spotbugs:spotbugs-maven-plugin | 4.10.5.0 (2026-10-12) | 4.10.4.1 (2026-09-05) | 11 | Apache-2.0 (POM) |
| SpotBugs engine | com.github.spotbugs:spotbugs | 4.10.5 (2026-10-12) | 4.10.4 | 11 | LGPL-2.1 (baseline) |
| Find Security Bugs | com.h3xstream.findsecbugs:findsecbugs-plugin | 1.14.0 (2025-04-20) | 1.13.0 (2024-02-26) | 8 | LGPL-3.0 **NOT VERIFIED** |
| Error Prone | com.google.errorprone:error_prone_core | 2.53.0 (2026-11-18) | 2.52.0 (2026-11-02) | **21** from 2.43.0 (2025-10-22); 2.42.0 is 17. Docs: "must be run on JDK 21 or newer" | Apache-2.0 (POM) |
| JaCoCo | org.jacoco:jacoco-maven-plugin | 0.8.16 (2026-10-26) | 0.8.15 (2026-06-04) | 8. Changelog: official Java 25 support since 0.8.14 (2025-10-11) | EPL-2.0 **NOT VERIFIED** this pass |
| OWASP Dependency-Check | org.owasp:dependency-check-maven | 13.0.0 (2026-08-03) | 12.2.2 (2026-05-03) | 11 | Apache-2.0 (baseline step 15). Cross-ref to step 15 only |
| SonarScanner for Maven | org.sonarsource.scanner.maven:sonar-maven-plugin | 5.9.0.7382 (2026-11-16, unchanged) | 5.8.0.7211 (2026-09-07) | 11 (bytecode). Analysis-side JRE requirement **NOT VERIFIED** | LGPL-3.0 (baseline) |

Non-Maven tools:

| Tool | Version / date | Licence / status | Source |
|---|---|---|---|
| Renovate | 45.16.1 (GitHub release 2026-12-06) | **AGPL-3.0** (GitHub API `license.spdx_id`), not archived | `gh api repos/renovatebot/renovate` |
| Dependabot | hosted GitHub service | ecosystems `maven` and `github-actions` exist in the options reference | https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference |
| Jenkins core LTS | 2.580.3 (released November 25, 2026). Weekly is 2.593 | MIT (GitHub API), not archived | https://www.jenkins.io/changelog-stable/ ; `updates.jenkins.io/stable/latestCore.txt` ; `gh api repos/jenkinsci/jenkins` |
| TeamCity | 2026.3 (2026-12-02, build 268273) | proprietary, freemium | `https://data.services.jetbrains.com/products/releases?code=TC&latest=true&type=release` |

Notes:

1. **google-java-format jumped to Java 21 and to a new layout engine.**
   - From 1.36.0 the jar is class-file major 65 (Java 21). The 2.0.0 release notes say: "replaces the formatter's layout engine … adds an optional cleanup pass that makes small non-whitespace changes, which is enabled by default … 2.0.0 reformats more existing co[de]" (`gh api repos/google/google-java-format/releases`).
   - 1.37.0 added `--max-line-length` and `--style=google|aosp`.
   - Spotless README: `maxLineLength` needs gjf 2.0.0+, and `reorderImports` is needed with AOSP.
   - When no version is configured, Spotless 3.12.0 resolved gjf **2.0.0** (observed). On a Java 17 JDK that default would then fail to load (bytecode 65). This failure is inferred from the bytecode; it was **NOT VERIFIED** at runtime because there is no JDK 17 here. For a Java 17 project the version must be pinned to 1.35.0.
   - Old JDK `--add-exports`: the `.mvn/jvm.config` `--add-exports jdk.compiler/...` list was needed for gjf < 1.x on JDK 16+ when run standalone. Whether Spotless 3.x still needs it: **NOT VERIFIED**. No such flag was needed in the observed Spotless runs on JDK 21 (palantir and gjf both ran without `jvm.config`).
2. **Checkstyle engine floor.**
   - The engine needs Java 21 from 13.0.0, so `java-17` projects must use 12.3.1.
   - maven-checkstyle-plugin 3.6.0 still defaults to engine 9.3. The usual practice is to override it through a plugin `<dependency>`.
3. **PMD.** maven-pmd-plugin 3.28.0 defaults to PMD 7.17.0. Overriding to 7.30.0 works (observed), but the plugin's built-in default ruleset then produces deprecation warnings for the rules `AvoidUsingOctalValues` and `UnnecessaryConversionTemporary` (observed). PMD 7.16.0+ supports Java 25 source (https://docs.pmd-code.org/latest/pmd_languages_java.html, table "25 → 7.16.0").
4. **SpotBugs JDK 25.** SpotBugs 4.10.x on Java 25 class files: **NOT VERIFIED** (release notes not checked). Checkstyle 14.x on Java 25 syntax: **NOT VERIFIED** (not found in the release notes text search).
5. **Error Prone.**
   - Docs (https://errorprone.info/docs/installation) require JDK 21+, the compiler args `-XDcompilePolicy=simple --should-stop=ifError=FLOW -Xplugin:ErrorProne` (plus `-XDaddTypeAnnotationsToSymbol=true` on JDK 21), `annotationProcessorPaths` error_prone_core, and a `.mvn/jvm.config` with 8 `--add-exports` and 2 `--add-opens` for `jdk.compiler`.
   - Observed: without `jvm.config` the build fails with `IllegalAccessError` (jdk.compiler does not export `com.sun.tools.javac.api`); with it the build succeeds.
   - Error Prone is not in decisions.md 17.3. Listed only as a candidate.

## 2. Runtime trials on freshly generated projects ("smoke passes immediately" risk)

The generator's step 20 criterion is that `mvnw test -Psmoke` passes immediately. `test` does not reach `verify`, so quality goals bound to `verify` never run there. The criterion only bites if a quality goal is bound to an earlier phase, or if CI runs `verify`. The trials below show what `verify` or `check` would do on the current generated code (126 files):

| Tool / config | Result on generated code | Consequence |
|---|---|---|
| Spotless "light" (removeUnusedImports, trimTrailingWhitespace, endWithNewline) | **0 files** to change, `check` passes | Safe default |
| + `importOrder()` | 14 files | The generator would have to sort imports |
| palantir-java-format 2.103.0 | 86 files (269+/200-): `private X() {\n}` → `{}`, call wrapping, `MDC.put(` splits | Templates would have to be pre-formatted, with a CI test that runs `spotless:check` on the harness output |
| gjf 2.0.0 AOSP, `maxLineLength` 120 | 122 files | Same, with more change |
| gjf AOSP (default 100) | 123 files | Same |
| Eclipse default profile | 126 files | Same |
| **Line endings** | Without a git repository on Windows, every LF file failed `spotless:check`. After `git init` + `.gitattributes eol=lf` everything passed | A ZIP download unpacked on Windows without `git init` can fail `spotless:check`. The Spotless `lineEndings` setting (for example `UNIX`) avoids this. Effect of that setting **NOT VERIFIED** at runtime |
| Checkstyle 14.5.0, `google_checks.xml` | 3913 violations (Indentation 3367, because Google style is 2-space; LineLength 444; MissingJavadocMethod 62; CustomImportOrder 27 …). Engine 12.3.1 gives the same 3913 | google_checks uses severity `warning`. The plugin default `violationSeverity` is `error` and `failOnViolation` is `true` (check-mojo docs), so google_checks **does not fail** the build by default, it only adds noise |
| Checkstyle 14.5.0, `sun_checks.xml` | 1788 violations, all severity error (LineLength 836, FinalParameters 258, JavadocMethod 233 …) | **Fails** the build. The generator must ship its own `checkstyle.xml` |
| PMD 7.30.0, plugin default ruleset, `includeTests=true` | 11 violations in 8 files: TooManyStaticImports 5, EmptyCatchBlock 3 (ArtifactPaths), AvoidUsingHardCodedIP 3 (`127.0.0.1` in ApiStubs) | `pmd:check` **fails** with the default `failurePriority` 5. Either fix the templates or ship a tuned ruleset. PMD skips `pom`-packaging modules |
| SpotBugs 4.10.5.0, `includeTests=true` (api-gson-testng-single) | 8 Medium bugs: EI_EXPOSE_REP, USO_UNSAFE_(STATIC_)METHOD_SYNCHRONIZATION, OS_OPEN_STREAM, ST_WRITE_TO_STATIC_FROM_INSTANCE_METHOD | `spotbugs:check` **fails**. It needs `test-compile`. Most of a test framework's code is in `src/test`, so with the default `includeTests=false` it checks almost nothing |
| Error Prone 2.53.0 | Fails without `.mvn/jvm.config`; succeeds with it (JDK 21) | Java 21+ only; adds a file to `.mvn/` |
| JaCoCo 0.8.16 | `prepare-agent` + `report` worked with the existing `@{argLine}` | Works, but adds little value (note 6) |

Plugin defaults (from the Maven site check-mojo pages):

| Plugin | Default phase | Other defaults |
|---|---|---|
| maven-checkstyle-plugin `check` | `verify` | `failOnViolation` true, `violationSeverity` error, `includeTestSourceDirectory` **false** |
| maven-pmd-plugin `check` | `verify` | `failurePriority` 5 (all), `includeTests` **false**, ruleset `/rulesets/java/maven-pmd-plugin-default.xml` |
| spotbugs-maven-plugin `check` | `verify` | `includeTests` **false**, `maxAllowedViolations` 0 |
| spotless `check` | `verify` (README) | - |

6. **JaCoCo relevance is low.**
   - It measures how much of the framework's own code (page objects, clients, helpers) the tests execute. It does not measure coverage of the system under test, which runs in another process or on another host.
   - For an AQA framework this number is misleading, so it is not proposed as an option. R13 already keeps `@{argLine}`, so users can add JaCoCo themselves.
7. **The `src/test` problem.** Checkstyle, PMD and SpotBugs all skip test sources by default. Generated frameworks put most of their code in `src/test/java` (single-module) or in `tests-*` modules. Every quality option must therefore emit `includeTestSourceDirectory`/`includeTests=true`, otherwise it is close to a no-op.

## 3. Jenkins (declarative pipeline) - Release 1

### 3.1 Core and Java

- **LTS 2.580.3, released November 25, 2026** (https://www.jenkins.io/changelog-stable/). "Tested Configurations: Platforms: Linux, Windows; JDKs: 21, 25". Weekly is 2.593.
- **Licence: MIT** (`gh api repos/jenkinsci/jenkins` → `license.spdx_id = MIT`, not archived, pushed 2026-12-05). The baseline marked this **NOT VERIFIED**; it is now **verified**.
- Java policy (https://www.jenkins.io/doc/book/platform-information/support-policy-java/):
  - Java 25 is supported from LTS 2.541.1 (Jan 2026); Java 21 from 2.479.1. Java 17 has been unsupported since 2.541.3 (Mar 2026).
  - The requirement applies to the controller, **all agents** and the CLI.
  - The JDK used by the build is independent of the agent JVM, except for the Maven Integration plugin (job type).
  - So a Jenkins agent runs on 21/25 and builds the project with whatever JDK `tools { jdk }`, the Docker image or `JAVA_HOME` provides. Java 17 projects are fine.

### 3.2 Plugins needed for the decisions.md 17.2 feature set

Versions come from the LTS 2.580.3 update center (what an LTS controller installs).

| Feature | Plugin (id) | Version (release date) | Min core | Notes / source |
|---|---|---|---|---|
| Declarative Pipeline | `workflow-aggregator` / `pipeline-model-definition` | 608.v67378e9d3db_1 (2025-03-19) / 2.2293.v6e7193cec599 (2026-08-12) | 2.479.3 / - | https://www.jenkins.io/doc/book/pipeline/syntax/ |
| JUnit results | `junit` | 1458.1460.vd53b_087eeb_2c (2026-11-12) | 2.555.3 | Overall latest is 1468.v4c2819b_c82de (2026-12-06) but it needs weekly core 2.589, so it is not offered to LTS. Step `junit testResults:, allowEmptyResults:, skipPublishingChecks:` (https://www.jenkins.io/doc/pipeline/steps/junit/) |
| Allure report | `allure-jenkins-plugin` (repo jenkinsci/allure-plugin) | 3.1.0 (2026-12-02); 3.0.0 (2026-09-07), 2.37.0 (2026-08-28) | 2.541.3 | Apache-2.0 (repo LICENSE; GitHub API reports NOASSERTION). Active. Step: `allure includeProperties: false, jdk: '', results: [[path: 'target/allure-results']]`; for Allure 3: `allure allureVersion: '3', …` (https://allurereport.org/docs/integrations-jenkins/). Allure 2 = global tool "Allure Commandline" (auto-install from Maven Central); Allure 3 = `allure` from PATH on the agent (`npm install -g allure`) |
| HTML reports (Serenity/Extent/ChainTest) | `htmlpublisher` | 429 (2026-08-14) | - | `publishHTML(reportDir:, reportFiles:, reportName:, keepAll:, alwaysLinkToLastBuild:, allowMissing:)` (https://www.jenkins.io/doc/pipeline/steps/htmlpublisher/). Jenkins' default CSP is `sandbox; default-src 'none'; …` with "No JavaScript allowed at all", so JS-based reports render broken unless an admin relaxes the CSP (https://www.jenkins.io/doc/book/security/configuring-content-security-policy/) |
| Workspace cleanup | `ws-cleanup` | 0.49 (2025-08-11) | - | `cleanWs()` (https://www.jenkins.io/doc/pipeline/steps/ws-cleanup/) |
| Timestamps | `timestamper` | 1.31 (2026-12-02) | - | `options { timestamps() }` (syntax page) |
| Utility steps | `pipeline-utility-steps` | 3.810.va_7672d206740 (2026-05-10) | - | Optional (readYaml etc.); not needed by the skeleton |
| Secrets | `credentials-binding` | 728.v902a_273b_8947 (2026-07-09) | - | `environment { X = credentials('id') }` (secret text; username/password exposes `X_USR`/`X_PSW`); `withCredentials([string(credentialsId:, variable:)])` (https://www.jenkins.io/doc/pipeline/steps/credentials-binding/) |
| Docker agent | `docker-workflow` | 653.v2f2c08eff0ec (2026-08-13) | 2.541.3 | `agent { docker { image '…' } }` (syntax page). Plugin is labelled **adopt-this-plugin** on plugins.jenkins.io, so it is a maintenance risk |
| Maven integration (optional) | `pipeline-maven` (`withMaven`) | 1760.v9a_a_e6dcb_0444 (2026-07-30) | - | Not needed with `./mvnw`. **PROPOSAL**: do not use it |
| Maven settings (optional) | `config-file-provider` | 1015.v4567853b_8df9 (2026-11-27) | - | Only for private registries |
| Git | `git` | 5.11.0 (2026-10-11) | - | Multibranch checkout |
| Artifacts | core `archiveArtifacts` | core | - | `archiveArtifacts artifacts:, allowEmptyArchive: true` (https://www.jenkins.io/doc/pipeline/steps/core/) |

### 3.3 Declarative directives used (all on https://www.jenkins.io/doc/book/pipeline/syntax/)

| Directive | Notes |
|---|---|
| `parameters { choice(name:, choices: [...], description:) }` | Values are read as `params.X`. The docs note the shell syntax differs: `${X}` in POSIX shells, `${Env:X}` in PowerShell, `%X%` in cmd. |
| `triggers { cron('H 2 * * *') }` | `H` is a hash that spreads load. Day-of-month `H` stays within 1-28. |
| `options { timestamps(); timeout(time:, unit:); disableConcurrentBuilds(abortPrevious: true); buildDiscarder(logRotator(numToKeepStr:)); skipDefaultCheckout() }` | - |
| `when { changeRequest() }` | Multibranch only: true for PR/MR builds; it uses the `CHANGE_*` env vars. |
| `when { triggeredBy 'TimerTrigger' }` | Also accepts `'UserIdCause'`. |
| `when { branch 'main' }` | Multibranch only. |
| `tools { maven '…'; jdk '…' }` | Needs tool installations configured on the controller. |
| `agent { docker { image '…'; reuseNode true } }` | Needs docker-workflow. |
| `parallel { … }` with `failFast true` | - |
| `matrix { axes { axis { name; values } } excludes { … } stages { … } }` | A matrix cannot be nested inside a parallel/matrix stage. |
| `post { always { … } }` | - |

Shell steps on Windows agents (`bat` vs `sh`, `isUnix()`): `sh` needs a POSIX shell, so Windows agents need `bat` or `powershell`. The usual cross-platform pattern is `isUnix() ? sh(...) : bat(...)` inside `script {}`. A primary doc page for `isUnix` was not fetched: **NOT VERIFIED**.

### 3.4 PROPOSAL - Jenkinsfile skeleton mirroring `tests.yml.hbs`

Assumptions:
- Multibranch Pipeline job (so `changeRequest()` works).
- Linux agent labelled `linux` with JDK `{{javaVersion}}` on PATH or `tools { jdk }`.
- `./mvnw` instead of a Maven tool.
- The generator renders the env list and the conditional blocks the same way as `tests.yml.hbs`.

**NOT VERIFIED**: this file has not been run on any Jenkins. In particular, the nightly-vs-PR suite selection through `currentBuild.getBuildCauses(...)` and the per-branch cron expression are unverified.

```groovy
// Jenkinsfile (generated) - declarative syntax: https://www.jenkins.io/doc/book/pipeline/syntax/
pipeline {
    agent { label 'linux' }                       // or: agent { docker { image 'eclipse-temurin:21-jdk'; reuseNode true } }
    options {
        timestamps()                              // timestamper plugin
        timeout(time: 60, unit: 'MINUTES')
        disableConcurrentBuilds(abortPrevious: true)
        buildDiscarder(logRotator(numToKeepStr: '30'))
    }
    parameters {
        choice(name: 'ENV',   choices: ['dev', 'stage'],          description: 'Target environment')   // {{#each project.environments}}
        choice(name: 'SUITE', choices: ['smoke', 'regression'],    description: 'Maven profile')
    }
    triggers {
        cron(env.BRANCH_NAME == 'main' ? 'H 2 * * *' : '')   // nightly regression on main only - NOT VERIFIED pattern
    }
    environment {
        // secrets from Jenkins credentials (credentials-binding); one line per declared secret
        // API_TOKEN = credentials('api-token')
        MAVEN_OPTS = '-Dmaven.repo.local=.m2/repository'      // workspace-local cache; see note 9
    }
    stages {
        stage('Test') {
            steps {
                script {
                    def nightly = !currentBuild.getBuildCauses('hudson.triggers.TimerTrigger$TimerTriggerCause').isEmpty()
                    env.RUN_SUITE = env.CHANGE_ID ? 'smoke' : (nightly ? 'regression' : params.SUITE)
                    env.RUN_ENV   = params.ENV ?: 'dev'                    // {{defaultEnv}}
                }
                sh 'chmod +x mvnw'
                // {{#if playwright}} sh 'npx playwright@<minor> install-deps chromium' {{/if}}  (needs root on the agent)
                sh './mvnw -B test -P"$RUN_SUITE" -Denv="$RUN_ENV"'
            }
            post {
                always {
                    junit testResults: '**/target/surefire-reports/*.xml', allowEmptyResults: true
                    archiveArtifacts artifacts: '**/target/logs/**, **/target/surefire-reports/**, **/target/screenshots/**, **/target/page-sources/**', allowEmptyArchive: true
                    // {{#if allure}}
                    allure includeProperties: false, jdk: '', results: [[path: 'target/allure-results']]   // multi-module: one entry per tests-* module
                    // {{/if}}
                    // {{#if serenity}} publishHTML(reportDir: 'target/site/serenity', reportFiles: 'index.html', reportName: 'Serenity', keepAll: true, allowMissing: true) {{/if}}
                }
            }
        }
    }
    post {
        cleanup { cleanWs() }                     // ws-cleanup
    }
}
```

8. **Matrix and parallel.** The GitHub Actions template has no matrix today, so the Jenkinsfile does not need one either. If 17.2's "parallel + matrix" is implemented, it should be a `matrix { axes { axis { name 'BROWSER'; values 'chromium', 'firefox' } } }` cell running `./mvnw … -Dbrowser=${BROWSER}`, mirrored by a `strategy.matrix` in GitHub Actions. That needs the framework to support a `browser` system property. **PROPOSAL**: defer to Release 2, or emit it only for UI options.
9. **Maven cache on Jenkins.** Persistent agents keep `~/.m2` by default. Docker agents lose it unless a volume is mounted (`args '-v $HOME/.m2:/root/.m2'`) or the repository is kept in the workspace. There is no built-in Jenkins cache primitive equivalent to `actions/setup-java cache: maven`. Cache plugins exist (`jobcacher`) but were **NOT VERIFIED**.
10. **Allure and the `allure-maven` mismatch.** The POM already pins `allure-maven` with a `reportVersion`. On Jenkins, the plugin builds the report itself, using the "Allure Commandline" tool (Allure 2) or `allure` on PATH (Allure 3). So the Allure version used on Jenkins is admin-controlled, not POM-controlled. The generated README must state which Allure line to install (2.x vs 3.x, the same as the step 13 report option).
11. **Windows agents.** The skeleton uses `sh`. For Windows agents, **PROPOSAL**: emit `bat '.\\mvnw.cmd -B test -P%RUN_SUITE% -Denv=%RUN_ENV%'` behind `isUnix()`, or document "Linux agents only" for Release 1 (R-P7).

### 3.5 Jenkins vs GitHub Actions feature parity (Release 1)

| GHA template feature | Jenkins equivalent | Parity |
|---|---|---|
| PR → smoke | multibranch + `env.CHANGE_ID` / `when { changeRequest() }` | yes (multibranch only) |
| cron 02:00 → regression | `triggers { cron('H 2 * * *') }` + TimerTrigger cause | yes; time is hashed, not exact |
| `workflow_dispatch` env/suite | `parameters { choice }`. Parameters only appear after the first build of a branch (known Jenkins behaviour, **NOT VERIFIED** in docs) | yes |
| `cache: maven` | agent `~/.m2` / volume | partial |
| `permissions: contents: read` | n/a (credentials scoped per folder) | - |
| upload allure-results / logs | `archiveArtifacts` + `allure` step (+ `junit`) | yes, and more: Jenkins renders the report |
| Playwright `install-deps` | needs root on agent or a Playwright Docker image | partial |

## 4. Other CI (Release 2) - key syntax and free tiers

| CI | JUnit publishing | Maven cache | Schedule | Manual run with parameters | Artifacts | Free tier (source, 2026-12-06) |
|---|---|---|---|---|---|---|
| GitLab CI (`.gitlab-ci.yml`) | `artifacts:reports:junit: '**/target/surefire-reports/TEST-*.xml'` (https://docs.gitlab.com/ci/testing/unit_test_reports/) | `cache: paths: [.m2/repository]` + `MAVEN_OPTS=-Dmaven.repo.local=…` (**NOT VERIFIED** this pass) | Pipeline schedules (UI/API) + `rules: if $CI_PIPELINE_SOURCE == "schedule"` (https://docs.gitlab.com/ci/pipelines/schedules/) | `spec:inputs` with `options:` (https://docs.gitlab.com/ci/inputs/) | `artifacts:paths`, `when: always` | Free: 400 compute minutes per top-level group per month (https://about.gitlab.com/pricing/) |
| Azure Pipelines (`azure-pipelines.yml`) | `PublishTestResults@2` (`testResultsFormat: JUnit`) (https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/publish-test-results-v2) | `Cache@2` with a Maven example (https://learn.microsoft.com/en-us/azure/devops/pipelines/release/caching) | `schedules: - cron:` + `always:` (default false) (https://learn.microsoft.com/en-us/azure/devops/pipelines/process/scheduled-triggers) | runtime `parameters:` with `values:` (https://learn.microsoft.com/en-us/azure/devops/pipelines/process/runtime-parameters) | `PublishPipelineArtifact` (**NOT VERIFIED** this pass) | Private projects: 1 Microsoft-hosted job, up to 60 min per run, 1,800 min per month, free tier must be **enabled**; self-hosted free tier automatic. "The same allocation applies to existing public projects after they convert to private in 2027" (https://learn.microsoft.com/en-us/azure/devops/pipelines/licensing/concurrent-jobs) |
| Bitbucket Pipelines (`bitbucket-pipelines.yml`) | automatic: "works with JUnit and Maven Surefire XML", default globs `./**/surefire-reports/**/*.xml` (https://support.atlassian.com/bitbucket-cloud/docs/test-reporting-in-pipelines/) | `caches: - maven` (predefined) (https://support.atlassian.com/bitbucket-cloud/docs/cache-dependencies/) | schedules configured in the UI (**NOT VERIFIED** this pass) | `custom:` pipelines with `variables` + `allowed-values` (https://support.atlassian.com/bitbucket-cloud/docs/pipeline-start-conditions/) | `artifacts:` (**NOT VERIFIED** this pass) | Free: 50 build minutes; Standard 500 (https://www.atlassian.com/software/bitbucket/pricing) |
| TeamCity (`.teamcity/settings.kts`, Kotlin DSL) | Maven runner imports Surefire automatically (**NOT VERIFIED**) | agent-local | `schedule` trigger (**NOT VERIFIED**) | `select` parameter (**NOT VERIFIED**) | artifact rules (**NOT VERIFIED**) | Current 2026.3 (2026-12-02). Professional free: 3 agents, 100 configs (baseline; **NOT VERIFIED** this pass) |
| CircleCI (`.circleci/config.yml`) | `store_test_results` (https://circleci.com/docs/collect-test-data/) | `save_cache`/`restore_cache` (**NOT VERIFIED** this pass) | schedule triggers (https://circleci.com/docs/guides/orchestrate/schedule-triggers/) | pipeline parameters (**NOT VERIFIED** this pass) | `store_artifacts` (**NOT VERIFIED** this pass) | Free: 30,000 credits, 5 active users (https://circleci.com/pricing/) |
| GitHub Actions (re-check) | - | - | - | - | - | Standard GitHub-hosted runners are free in public repos. Private repos get included compute of $12 (Free / Free for orgs) or $18 (Pro / Team) per month, plus 500 MB / 1 GB / 2 GB artifact storage and 10 GB cache per repo (https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

## 5. VCS hosting (17.1) - templates and code owners

| Host | PR/MR template | Issue templates | Code owners | Sources |
|---|---|---|---|---|
| GitHub | `pull_request_template.md` in root, `docs/` or `.github/`. Multiple templates go in a `PULL_REQUEST_TEMPLATE/` subdirectory and are chosen with the `template=` query parameter | `.github/ISSUE_TEMPLATE/*.md` or issue forms `*.yml`, plus `config.yml` | `CODEOWNERS` in `.github/`, root or `docs/`. gitignore-like patterns; **the last matching pattern wins**; invalid lines are skipped; size limit 3 MB; owners need write access. Available for public repos on Free, and for private repos on Pro/Team/Enterprise. "Require review from Code Owners" is a branch-protection setting | https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository ; …/configuring-issue-templates-for-your-repository ; https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners |
| GitLab | `.gitlab/merge_request_templates/<name>.md` (Free tier). A template named **`Default.md`** (case-insensitive) becomes the default description. Project-level default templates in settings are Premium | `.gitlab/issue_templates/<name>.md` | `CODEOWNERS` in root, `docs/` or `.gitlab/`. The **first file found is used**, the others are ignored. Supports **sections** `[Section name]`, optional sections `^[Section]` and section default owners. **Tier: Premium/Ultimate** (on Free, the file has no effect on approvals; whether it is shown at all is **NOT VERIFIED**) | https://docs.gitlab.com/user/project/description_templates/ ; https://docs.gitlab.com/user/project/codeowners/ ; https://docs.gitlab.com/user/project/codeowners/reference/ |
| Bitbucket Cloud | Repository-file PR templates: **NOT VERIFIED**. No Atlassian doc page found; the candidate URLs returned no content. Assume a "default description" in repository settings only (**NOT VERIFIED**) | n/a (Jira) | **`.bitbucket/CODEOWNERS`**. gitignore-like patterns without `!`, `[]` or `\#`; last match wins; owners are emails, `@username` or `@workspace/group`; selection strategies `:all`, `:random(N)`, `:least_busy(N)`; optional `.bitbucket/teams.yaml`. It adds **suggested reviewers** on new PRs. Plan restrictions **NOT VERIFIED** | https://support.atlassian.com/bitbucket-cloud/docs/set-up-and-use-code-owners/ |
| Bitbucket Data Center | **NOT VERIFIED** (default reviewers and descriptions are UI/plugin features) | n/a | **NOT VERIFIED** | - |
| Azure DevOps Repos | `pull_request_template.md` or `.txt` in `.azuredevops/`, `.vsts/`, `docs/` or root (searched in that order). Branch-specific templates in `<folder>/pull_request_template/branches/<branch>.md`. Additional templates can be picked from "Add a template". Templates are "advisory only" | n/a (Boards) | **No CODEOWNERS file.** Use the branch policy "Automatically included reviewers" with a **path filter** | https://learn.microsoft.com/en-us/azure/devops/repos/git/pull-request-templates ; https://learn.microsoft.com/en-us/azure/devops/repos/git/branch-policies |

12. **CODEOWNERS is generator-safe only as a commented placeholder.** Real owners (`@org/team`) are unknown at generation time. On GitHub, invalid lines are silently skipped. **PROPOSAL**: emit a file whose ownership lines are all commented out, with an example `# * @your-org/qa-team`, for GitHub, GitLab and Bitbucket. For Azure DevOps, emit no file and add a README note on the branch policy instead.

## 6. Dependency update bots (17.3)

- **Dependabot** is GitHub only. Today the generator would emit:
  ```yaml
  version: 2
  updates:
    - package-ecosystem: maven
      directory: /
      schedule: { interval: weekly }
    - package-ecosystem: github-actions
      directory: /
      schedule: { interval: weekly }
  ```
  - Both ecosystem keys exist (`maven`, `github-actions`) in https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference.
  - Running Dependabot on GitHub-hosted runners is free ("The use of standard GitHub-hosted runners is free … For Dependabot", GitHub Actions billing page).
  - For GitLab, Bitbucket and Azure DevOps, the G9 note in decisions.md says to use Renovate. The baseline found that Azure DevOps has only security updates, through paid GHAzDO. That was not re-checked: **NOT VERIFIED** this pass.
- **Renovate**: AGPL-3.0 (GitHub API), 45.16.1 released on 2026-12-06. It supports GitHub, GitLab, Bitbucket Cloud/DC, Azure DevOps, Gitea and Forgejo (baseline). The generator emits only a `renovate.json` config (for example `{"extends": ["config:recommended"]}`), so the AGPL licence has no effect on the generated project. AGPL matters only if a user self-hosts Renovate. Whether the hosted Mend Renovate App is free: **NOT VERIFIED** this pass.

## 7. SonarQube

- **SonarQube Cloud pricing** (https://www.sonarsource.com/plans-and-pricing/): free up to **50k LOC** ("No card, no expiry"); Team from **$34 monthly**. Unchanged vs the baseline.
- **Scanner**: sonar-maven-plugin 5.9.0.7382, invoked as `mvn verify sonar:sonar` with `sonar.token` (a personal access token; https://docs.sonarsource.com/sonarqube-cloud/advanced-setup/ci-based-analysis/sonarscanner-for-maven). The JRE requirement for the analysis was not found on the page: **NOT VERIFIED**.
- **For an AQA framework**, Sonar mainly reports code smells in test code. Coverage is meaningless (note 6). It also needs a server URL, project key and token, which are user-specific, so the option can only be `wired` (config + CI step guarded by a secret).

## 8. PROPOSALS - catalog modelling for step 17

### 8.1 Steps

| Step id | decisions.md | select | required | default | order (proposal) |
|---|---|---|---|---|---|
| `vcs` (new) | 17.1 | single | true | `github` | 13 (before `ci`) |
| `ci` (changed) | 17.2 | **multi** (was single) | false | `github-actions` | 14 |
| `quality` (new) | 17.3 | multi | false | `spotless` | 15 |

`.editorconfig`, `.gitignore` and `.gitattributes` stay in `templates/java/core`. They are always emitted and are not options, which matches "default" in 17.3 and the current behaviour.

### 8.2 Options

| Option id | Step | default | depth | Constraints (schema `constraints`) | Generated files / POM changes |
|---|---|---|---|---|---|
| `github` | vcs | true | full | - | `.github/pull_request_template.md`, `.github/CODEOWNERS` (commented) |
| `gitlab` | vcs | false | full | - | `.gitlab/merge_request_templates/Default.md`, `.gitlab/CODEOWNERS` (commented; warn that it needs Premium) |
| `bitbucket` | vcs | false | wired | - | `.bitbucket/CODEOWNERS` (commented); no PR template (**NOT VERIFIED** that none exists) |
| `azure-devops-repos` | vcs | false | wired | - | `.azuredevops/pull_request_template.md`; README note on "Automatically included reviewers" |
| `github-actions` | ci | true | full | `warnWith` [gitlab, bitbucket, azure-devops-repos] (GitHub Actions only runs on GitHub-hosted repos) | existing template |
| `jenkins` | ci | false | full (R1) | - | `Jenkinsfile` (§3.4); README section listing the required plugins (§3.2) |
| `gitlab-ci`, `azure-pipelines`, `bitbucket-pipelines`, `teamcity`, `circleci` | ci | false | `status: planned` (R2) | `gitlab-ci` requiresAnyOf [gitlab]; `bitbucket-pipelines` requiresAnyOf [bitbucket]; `azure-pipelines` warnWith non-azure hosts (it can build GitHub repos) | `.gitlab-ci.yml`, `azure-pipelines.yml`, `bitbucket-pipelines.yml`, `.teamcity/settings.kts`, `.circleci/config.yml` |
| `spotless` | quality | true | full | - | spotless-maven-plugin 3.12.0. Formatter per R-P1. `check` bound to `verify` (default) |
| `checkstyle` | quality | false | full | Versions: engine 14.5.0 `requiresAnyOf` [java-21, java-25]; previous 12.3.1 for java-17 | maven-checkstyle-plugin 3.6.0 + engine override, **own** `config/checkstyle/checkstyle.xml`, `includeTestSourceDirectory=true` |
| `pmd` | quality | false | full | - | maven-pmd-plugin 3.28.0 + pmd 7.30.0, own `config/pmd/ruleset.xml`, `includeTests=true` |
| `spotbugs` | quality | false | full | - | spotbugs-maven-plugin 4.10.5.0, `includeTests=true`, `config/spotbugs/exclude.xml`. Optional findsecbugs 1.14.0 |
| `sonar` | quality | false | wired | - | sonar-maven-plugin 5.9.0.7382 in pluginManagement, `sonar.*` properties, a CI step guarded by `SONAR_TOKEN` |
| `dependabot` | quality | false (or true when vcs=github, see R-P5) | full | `requiresAnyOf` [github], `fixStep: vcs`, `alternatives: [renovate]` | `.github/dependabot.yml` (maven + github-actions) |
| `renovate` | quality | false | full | `conflictsWith` [dependabot] (two bots open duplicate PRs), `fixStep: quality` | `renovate.json` |

Schema fit: all of the above can be expressed with the existing `constraints` (`requiresAnyOf`/`conflictsWith`/`warnWith` + `fixStep` + `alternatives`) and `versions[].requiresAnyOf`. No schema change is needed. Using `requiresAnyOf` against an option in another step (`github` in `vcs`) relies on the same cross-step mechanism that 3c/3d already use. Whether the validator resolves cross-step ids for these new steps: **NOT VERIFIED** (no code was run against new options).

### 8.3 Generator obligations (all options)

1. **Pre-formatted output.** With any formatter-based Spotless step, all `.hbs` Java output must already be formatted. Add a harness test that runs `spotless:check` on every combo. A light-only Spotless config (removeUnusedImports, trimTrailingWhitespace, endWithNewline) passes today without any template change.
2. **Line endings.** Set `<lineEndings>UNIX</lineEndings>` in the Spotless config, or document `git init` before running `verify`. This avoids the Windows ZIP failure observed in §2.
3. **Test sources.** Emit `includeTests`/`includeTestSourceDirectory=true` for Checkstyle, PMD and SpotBugs (note 7).
4. **Own rule files.** Ship a tuned `checkstyle.xml` (4 spaces, 120 columns, no Javadoc requirement) and a PMD ruleset. Fix the templates (or exclude the rules) for the 11 PMD and 8 SpotBugs findings, so the quality goals pass on a fresh project.
5. **CI templates call quality goals.** GitHub Actions and Jenkins get a `quality` job/stage running `./mvnw -B -DskipTests verify`, or `-Pquality verify` per R-P2, only when a quality option is selected.

## 9. Proposed rulings (open questions for the user)

- **R-P1 Spotless formatter.** Options: (a) light steps only, which pass today; (b) palantir-java-format 2.103.0 (Java 11 floor, works for all JDK options, 4 spaces and 120 columns by default, 86 files to re-format once); (c) gjf AOSP with `maxLineLength` 120 (Java 21 floor, so 1.35.0 for java-17, 122 files to change, and the 2.0.0 layout engine is new); (d) Eclipse. **PROPOSAL**: (b) palantir as the default, (a) as a fallback, gjf as an alternative.
- **R-P2 Where quality checks run.** Options: (a) bound to `verify` (plugin defaults, so `mvnw test -Psmoke` is unaffected); (b) a `-Pquality` profile; (c) `verify` locally plus `spotless:apply` advice. **PROPOSAL**:
  - Keep the plugin default `verify` binding, which leaves the step 20 smoke criterion unaffected.
  - Run `verify` with `-DskipTests` as a separate CI job.
  - Document `spotless:apply` locally.
  - Do not bind any goal before `test`.
- **R-P3 Should quality failures fail the build?** **PROPOSAL**: yes (`failOnViolation` true), but only after obligation 4 makes a fresh project clean. Otherwise emit `failOnViolation=false` until it does.
- **R-P4 Error Prone and JaCoCo.** **PROPOSAL**: Error Prone not in Release 1 (Java 21 floor, `.mvn/jvm.config` with 10 JDK flags). JaCoCo not offered (note 6).
- **R-P5 Dependabot default.** **PROPOSAL**: preselect `dependabot` when vcs=github, and `renovate` for all other hosts (G9). Neither is mandatory.
- **R-P6 CODEOWNERS.** **PROPOSAL**: emit a commented placeholder (note 12). On GitLab, add a warning that it needs Premium.
- **R-P7 Jenkins agent assumptions.** **PROPOSAL**:
  - Multibranch job, Linux agent with JDK = project Java, `./mvnw` (no `tools { maven }`).
  - Docker agent as a commented alternative, because docker-workflow is "adopt-this-plugin".
  - Allure through the allure-jenkins-plugin with the CLI version matching the step 13 option.
  - Windows agents documented as unsupported in Release 1.
- **R-P8 Release 1 scope.**
  - `vcs` step with all 4 hosts.
  - `ci` = GitHub Actions + Jenkins.
  - `quality` = spotless (default), checkstyle, pmd, spotbugs, dependabot, renovate.
  - Sonar and the other 5 CIs as `planned` (Release 2).
- **R-P9 Matrix.** **PROPOSAL**: no matrix in Release 1. Add a browser matrix in Release 2 for UI options (note 8).

## 10. Changes vs 2026-12-03 baseline (`docs/verification/part-5-steps-15-19.md`)

| Item | Baseline | Now (2026-12-06) |
|---|---|---|
| Spotless | 3.12.0 | unchanged. **New**: default gjf is 2.0.0 (Java 21) |
| google-java-format | not listed | 2.0.0 / 1.37.0. Java 21 floor from 1.36.0 |
| Checkstyle engine | 14.5.0 | unchanged. **New**: Java 21 floor from 13.0.0; last Java 17 release is 12.3.1 |
| maven-checkstyle-plugin | 3.6.0 | unchanged (still engine 9.3 by default) |
| PMD | 3.28.0 / 7.30.0 | unchanged |
| SpotBugs | 4.10.5.0 / 4.10.5 | unchanged. **New**: Java 11 floor measured |
| Sonar plugin | 5.9.0.7382 | unchanged. Cloud pricing unchanged (50k LOC free, $34 Team) |
| Renovate licence | AGPL-3.0 **NOT VERIFIED** | **verified** AGPL-3.0 (GitHub API) |
| Jenkins licence | MIT **NOT VERIFIED** | **verified** MIT (GitHub API) |
| Jenkins core | not pinned | LTS 2.580.3 (2026-11-25), tested on JDK 21/25 |
| GitHub Actions | $12/$18 | unchanged |
| GitLab | 400 compute-min | unchanged |
| Azure Pipelines | 1 hosted job / 1800 min | unchanged. **New**: free tier must be enabled; public projects converting to private in 2027 |
| Bitbucket | 50 build-min | unchanged |
| CircleCI | 30,000 credits, 5 users | unchanged |
| TeamCity | Java 21+ from 2026.1 | current 2026.3 (2026-12-02); free-tier terms not re-checked |
| Runtime behaviour | none | **New**: §2 trials (Spotless/Checkstyle/PMD/SpotBugs/Error Prone/JaCoCo on generated code) |

## 11. NOT VERIFIED (collected)

1. gjf 2.0.0 failing on a Java 17 JDK through Spotless: inferred from bytecode, not run (no JDK 17).
2. Whether Spotless 3.x needs `--add-exports` for gjf.
3. Effect of Spotless `lineEndings=UNIX` on the Windows ZIP case.
4. Licences of google-java-format, palantir-java-format, the Eclipse JDT formatter, findsecbugs (LGPL-3.0?) and JaCoCo (EPL-2.0?): not re-read this pass.
5. SpotBugs 4.10.x and Checkstyle 14.x support for Java 25.
6. SonarScanner for Maven analysis-side JRE requirement.
7. Mend Renovate App pricing (free?). Dependabot on Azure DevOps through GHAzDO (baseline claim, not re-checked).
8. Bitbucket Cloud repository-file PR templates (none found). Bitbucket Cloud CODEOWNERS plan restrictions. Bitbucket Data Center templates and code owners.
9. GitLab CODEOWNERS behaviour on the Free tier.
10. Jenkins: the whole §3.4 Jenkinsfile (never executed); `currentBuild.getBuildCauses(...)` for suite selection; the per-branch `cron(env.BRANCH_NAME == 'main' ? … : '')` pattern; parameters appearing only after the first build; the `isUnix()` doc page; the `jobcacher` plugin.
11. Other CI details marked in §4: the GitLab cache snippet, Azure `PublishPipelineArtifact`, Bitbucket schedules and artifacts, all TeamCity DSL items and the TeamCity free-tier terms, CircleCI cache/parameters/artifacts.
12. Whether the catalog validator resolves `requiresAnyOf` across the new `vcs`/`quality` steps.
13. Docker agent path: `docker-workflow` was not exercised.
