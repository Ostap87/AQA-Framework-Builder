# Changelog: Java catalog

All notable changes to the Java catalog of AQA Framework Builder (`catalog/java`), newest first. The
format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar
versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records
its catalog version in `framework-builder.json`.

Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status
and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are
described by the summaries and notes only.

Generated from `changelog.yaml` (which also has the Ukrainian texts) by `npm run catalog:changelog`; do not
edit this file by hand.

## 2026.12.42 - 2026-12-26

Java: libraries with a known critical or high vulnerability that arrive through another library are pinned to the fixed release: FreeMarker 2.3.35, Bouncy Castle 1.87, Netty 4.1.142.Final, json-smart 2.6.1, jsoup 1.24.1, snappy-java 1.1.10.13, lz4-java 1.11.4, and Guava 33.8.0 with Pact. _(plan v5: vulnerable transitive libraries)_

- Existing projects: take over the new entries of dependencyManagement (Maven) or of the constraints and gradle/libs.versions.toml (Gradle). Only projects with Pact, ChainTest, Extent Reports, Selenium-Jupiter, Serenity, Kafka, or Allure 2 together with REST Assured change. Lettuce or Gatling next to Pact or ChainTest get netty-bom 4.2.19.Final, the line they need.

### Changed

- **Allure Report 2** (`allure`): generated output changed (see the notes).
- **ChainTest** (`chaintest`): generated output changed (see the notes).
- **ExtentReports** (`extentreports`): generated output changed (see the notes).
- **Gatling** (`gatling`): generated output changed (see the notes).
- **Apache Kafka (kafka-clients)** (`kafka-clients`): generated output changed (see the notes).
- **Lettuce** (`lettuce`): generated output changed (see the notes).
- **Pact JVM** (`pact`): generated output changed (see the notes).
- **Selenium-Jupiter** (`selenium-jupiter`): generated output changed (see the notes).
- **Serenity BDD** (`serenity`): generated output changed (see the notes).

## 2026.12.41 - 2026-12-26

Java: a session that the browser farm, the Selenium Grid or Appium refuses no longer prints the capabilities with the access key; the Playwright server address with a password is refused; no text advises a secret as a -D property. With ALLURE_TOKEN set, the Playwright trace is no longer attached to the results that go to Allure TestOps. _(plan v5: secrets in the reports)_

- Existing projects: take over ui.remote.RemoteBrowser and mobile.MobileDriverFactory, and pass secrets as environment variables: Surefire writes the -D properties into its XML reports. Selenide starts the browser itself, so its error still lists the capabilities; the README says so. Allure TestOps: a trace holds the request headers (tokens) and the typed passwords, so it stays in target/traces; take over Config.attachPlaywrightTrace and its use in PlaywrightTest or Hooks, or set SEND_PLAYWRIGHT_TRACES=true to send it as before. Delete earlier traces from TestOps if they hold real secrets, and replace those secrets.
- MongoDB is now marked as an option with a restrictive licence: the driver is Apache-2.0, but the MongoDB server and the mongo:8.0 image are under SSPL-1.0, which is not OSI-approved. The generated code is the same. The documentation links of Prowide Core and OkHttp lead to pages that exist again.

### Changed

- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **Appium — Android (UiAutomator2)** (`appium-android`): generated output changed (see the notes).
- **Appium — iOS (XCUITest)** (`appium-ios`): generated output changed (see the notes).
- **BrowserStack Automate** (`browserstack-web`): generated output changed (see the notes).
- **MongoDB** (`mongodb`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).
- **Sauce Labs** (`sauce-labs-web`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **SonarQube Server / SonarQube Cloud** (`sonar`): generated output changed (see the notes).
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`): generated output changed (see the notes).
- **Typesafe Config** (`typesafe-config`): generated output changed (see the notes).

## 2026.12.40 - 2026-12-26

Java: .env.example names every variable that Docker Compose passes to the tests, log4j2 writes the lines logged outside a test to target/logs/outside-tests.log, and the Xray upload runs only with both secrets. _(plan v5: leftovers)_

### Changed

- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **SLF4J + Log4j 2** (`log4j2`): generated output changed (see the notes).
- **Xray** (`xray`): generated output changed (see the notes).

## 2026.12.39 - 2026-12-26

Generated GitLab CI, Azure Pipelines, Jenkins, TeamCity, CircleCI and Bitbucket Pipelines configurations check the container files (docker compose config, docker build) nightly and on manual runs, and all but Bitbucket run the docker tests when RUN_DOCKER_TESTS is true, never for a pull request. ReportPortal is off for pull requests in these systems. The Selenium texts name the images that also run on arm64. _(plan v5: Docker checks in the other CI systems, results of pull requests)_

### Changed

- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).

## 2026.12.38 - 2026-12-25

Generated CI: a run started by a pull request no longer sends results to Qase or Allure TestOps. In GitHub Actions their tokens reach only the nightly and the manual runs, as already with TestRail, Xray and Zephyr Scale. _(plan v5: Qase and Allure TestOps on pull requests)_

- Qase in the other CI systems: GitLab, Bitbucket, Azure Pipelines and Jenkins set `QASE_MODE=off` in a run of a pull request, even when the variables of the project say `testops`. CircleCI and TeamCity build every push, so Qase stays off there except in the nightly run and in a run started by hand that asks for it (`qase` = `on`, `env.QASE_MODE` = `testops`).
- Allure TestOps outside GitHub Actions: the generated configuration does not run allurectl; the README asks to run it only in nightly and manual runs.
- No versions change.

### Changed

- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).

## 2026.12.37 - 2026-12-25

Generated CI: a pull request run no longer uploads results to TestRail, Xray or Zephyr Scale, the Xray and Zephyr Scale secrets are no longer process arguments, and GitLab keeps artifacts 7 days. _(plan h2: test management uploads and GitLab artifacts)_

- Test management uploads (GitHub Actions): the results go to TestRail, Xray and Zephyr Scale only from the nightly and the manual runs, never from a pull request, whose results are not the branch's. Without a report the step is skipped.
- The secrets of Xray and Zephyr Scale and the Xray token reach jq and curl through environment variables and stdin, not as process arguments, which the process list of the machine shows; the README commands do the same. A failed login or an empty token stops the step.
- With Maven the Xray reports are imported through the Xray Cloud REST API, as with Gradle, instead of `xray-maven-plugin`, which took the client secret as a `-D` argument. Each report is its own test execution, as before. The option text no longer describes the plugin route for Xray Server/Data Center.
- GitLab CI/CD keeps the artifacts (reports, logs) 7 days instead of 14; change `expire_in` to keep them longer.
- No versions change.

### Changed

- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **TestRail** (`testrail`): generated output changed (see the notes).
- **Xray** (`xray`): generated output changed (see the notes).
- **Zephyr Scale** (`zephyr-scale`): generated output changed (see the notes).

## 2026.12.36 - 2026-12-25

Generated CI: the gitleaks `secrets` job gets a 10-minute timeout in every CI system, and every GitHub Actions job now has a timeout. The Jenkins nightly run builds only `main`. The GitHub Actions test job writes the JUnit counts and up to 30 failed tests to the run summary. GitHub Actions and Azure Pipelines run on `ubuntu-24.04` instead of `ubuntu-latest`. The CODEOWNERS files of GitHub, GitLab and Bitbucket also cover the root CI files and `.gitleaks.toml`. Sonar is marked restrictive: its analyzers are under the Sonar Source-Available License v1.0, which is not OSI-approved. This release also records earlier changes that had no entry: hardened `AuthClient` and CI secrets, Testcontainers ports on 127.0.0.1 only, masked credentials of REST Assured, migrations of external databases only with `db.migrate=true`, and the variables of `.env.example` in the tests container. _(CI backlog: timeouts, nightly on main, test summary, CODEOWNERS, Edge, ubuntu-24.04, licences (C-4, C-5, C-6, C-9, R-6); packages Y and Z)_

- Timeouts: `secrets` 10 minutes (GitHub Actions `timeout-minutes`, GitLab `timeout`, Bitbucket `max-time`, Azure Pipelines `timeoutInMinutes`, CircleCI `timeout 600` around gitleaks, Jenkins `timeout`, TeamCity `executionTimeoutMin`); in GitHub Actions the non-functional job gets 60 minutes and all other jobs 30.
- Jenkins: `cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')`. A Multibranch Pipeline no longer runs the nightly suite on every branch and pull request; it registers the timer of `main` after the first build of `main`, and a Pipeline from SCM (no BRANCH_NAME) still builds nightly.
- The summary step is a Python script of the runner (no third-party action), runs unless the run is cancelled and never fails the job: a report that cannot be read gives a warning and a line in the summary, a directory matching the glob is skipped, and without a report file it says "No JUnit report found". Test names are escaped for Markdown and HTML.
- CODEOWNERS lists `/.gitlab-ci.yml`, `/bitbucket-pipelines.yml`, `/azure-pipelines.yml`, `/Jenkinsfile`, `/.teamcity/` and `/.circleci/` only for the chosen CI. The GitHub header says that code owners need GitHub Pro, Team or Enterprise for a private repository; the GitLab header and option text say that Code Owners is a GitLab Premium/Ultimate feature and has no effect on GitLab Free. Azure Repos has no CODEOWNERS: the README suggests a branch policy with automatically included reviewers for the CI files. The GitLab option text no longer says that the wizard does not generate `.gitlab-ci.yml`.
- Microsoft Edge: as before, the GitHub Actions and Azure Pipelines jobs install it with Playwright only when the hosted image does not have it.
- Sonar: the licence note says that the SonarScanner is LGPL-3.0 but the language analyzers it downloads are SSAL v1, the engine of a SonarQube Community Build is LGPL-3.0, and SonarQube Cloud is a freemium hosted service. The option is marked restrictive, like the Oracle driver.
- Oracle JDBC (ojdbc17 23.26.4.0.0): the licence is the Oracle Free Distribution, Hosting, and Use Terms and Conditions v1.0 of META-INF/license.txt in the jar, not the Free Use Terms named in the Maven metadata. The note covers the nontransferable licence, the export control and sanctions clause and that a separate Oracle agreement applies instead.
- TestRail and Xray (from plan z1a): the GitHub Actions TestRail step passes the server, user, project and API key to trcli through the `TR_CLI_*` variables, so the key is no longer on the trcli command line, and the README shows the same call; the Xray step of a Gradle project masks its token in the log. The project name reaches CI script lines only as the `PROJECT_NAME` variable or in a comment, where a backslash becomes a slash. TestNG (plan z1d): the comment in `testng-smoke.xml` and `testng-regression.xml` suggests `parallel="classes"` instead of `parallel="methods"`, because the test classes keep the page or the driver in fields.
- Security (plan Y1): the GitHub Actions workflow checks the downloaded allurectl against its pinned SHA-256 and gives each secret (Sonar, test-management and reporting tokens) only to the step that uses it, and the Jenkinsfile skips the Sonar stage on pull request builds, so code from a fork never gets the token. AuthClient refuses an @ in the query of a token URL (percent-encode it as %40) and shows a URL in errors only up to its path.
- Behaviour change (plan Y1): a token endpoint discovered from an https issuer must be https, even on localhost and with AUTH_ALLOW_HTTP=true. If a local TLS terminator stands in front of a provider that announces http addresses, set AUTH_TOKEN_URL or make the provider announce https.
- Behaviour change (plan z1c): with Flyway or Liquibase only an embedded H2 database is migrated automatically. Any other database at `DB_URL` stays unchanged, with a warning, until `db.migrate=true` (`DB_MIGRATE=true`) is set.
- REST Assured (plan z1b): the new class `api.HttpRedaction` masks credential headers and cookies in the log and in the Allure report. Add the credential headers of your API to `HttpRedaction.HEADERS`; URLs, parameters and bodies are not masked.
- Docker: with a local Docker engine the Testcontainers ports are published on 127.0.0.1 only; a remote engine and Testcontainers Cloud work as before. The tests container gets every variable of `.env.example` for the chosen options, plus `RP_*` for ReportPortal and `LOG_LEVEL`, and the `.env.*` files no longer get into the image.
- Industry presets (plan Y2): government, media, edtech and medical name the accessibility laws that apply, with their dates, and say what Playwright can and cannot check of DRM; the text reaches README.md of a project made from the preset.
- Only generated files change; no versions change. In projects with ADRs the version control record has the new GitLab text, the code quality record a new date when Sonar is chosen, and the database record that lists Oracle the new Oracle text.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **Auth0** (`auth0`): generated output changed (see the notes).
- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Azure DevOps Repos** (`azure-repos`): generated output changed (see the notes).
- **Bitbucket Cloud** (`bitbucket`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **OWASP Dependency-Check** (`dependency-check`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Flyway** (`flyway`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **GitHub** (`github`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **GitLab** (`gitlab`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Gitleaks** (`gitleaks`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **Apache Kafka (kafka-clients)** (`kafka-clients`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Liquibase** (`liquibase`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Oracle Database** (`oracle`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).
- **RabbitMQ (Java client)** (`rabbitmq`): generated output changed (see the notes).
- **REST Assured** (`rest-assured`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **SonarQube Server / SonarQube Cloud** (`sonar`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **TestNG** (`testng`): generated output changed (see the notes).
- **TestRail** (`testrail`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).
- **Xray** (`xray`): generated output changed (see the notes).
- **ZAP (dynamic security scan)** (`zap`): generated output changed (see the notes).
- **Zephyr Scale** (`zephyr-scale`): generated output changed (see the notes).

## 2026.12.35 - 2026-12-25

A failed `@BeforeEach`, `@AfterEach` or `@AfterMethod` now leaves the same evidence as a failed UI test: screenshot, page source and, with Playwright, trace and video. The tests in the container run as an unprivileged user, and Docker Compose passes on the settings it used to drop, such as `MOBILE_PLATFORM_NAME`. _(UI failure evidence and the test container (plan w3))_

- Evidence (Playwright, Selenide, Selenium): the original error stays the error of the test. A test skipped by an assumption in `@BeforeEach` leaves none. In TestNG a failed `@BeforeMethod` was covered before.
- Container: the user is `pwuser` in the Playwright image and `tests` in the Temurin image; the Selenium image already had `seluser`. If you mount a report folder on a Linux host, run the container as your user: the README has the commands, also for Podman and for the Allure results of a multi-module project.
- Docker Compose now also passes, where the project reads them, `MOBILE_DEVICE_NAME`, `MOBILE_PLATFORM_VERSION`, `QASE_*`, `RP_LAUNCH`, `UI_ENGINE`, `QAT_*`, `DB_MIGRATE`, `TIMEOUT_SECONDS`, `API_*_TIMEOUT_SECONDS`, `PLAYWRIGHT_TRACE`, `PLAYWRIGHT_VIDEO`, `VAULT_MOUNT`, `VAULT_NAMESPACE` and `AWS_SECRETS_ENDPOINT`.
- A project with PMD and `AuthClient`, Vault, AWS Secrets Manager or a remote Selenium browser passes its own `verify` again. The README of a Karate project names more limits of the credential mask. Only generated files change; no versions change.

### Changed

- **Appium — Android (UiAutomator2)** (`appium-android`): generated output changed (see the notes).
- **Appium — iOS (XCUITest)** (`appium-ios`): generated output changed (see the notes).
- **Auth0** (`auth0`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **BrowserStack Automate** (`browserstack-web`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Karate** (`karate`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Playwright for Java** (`playwright`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **Sauce Labs** (`sauce-labs-web`): generated output changed (see the notes).
- **Selenide** (`selenide`): generated output changed (see the notes).
- **Selenium WebDriver 4** (`selenium`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`): generated output changed (see the notes).

## 2026.12.34 - 2026-12-25

API clients have timeouts: 10 seconds for the connection and 30 seconds for the server by default (`api.connect.timeout.seconds`, `api.read.timeout.seconds`). `AuthClient` refuses placeholders left in its settings and tokens that are not Bearer. Karate masks credentials in its log and reports. _(API client timeouts, AuthClient checks and Karate masking (plan w3))_

- Before, the clients set no timeouts of their own: REST Assured and the Java HttpClient could wait for a hanging server for ever, and Retrofit and OkHttp used the 10-second defaults of OkHttp. The timeouts are whole seconds from 1 to 86400. A REST Assured request with its own `config(...)` must start it from `ApiClient.config()`. The README names what each library limits, and the limits of REST Assured 7 and Karate 2.1.4 with a response that stops inside its body.
- `AuthClient` (Keycloak, Entra ID, Okta, Auth0, generic OIDC): an unfilled placeholder such as `<tenant-id>` or `${AUTH_CLIENT_SECRET}` stops it before any request, with an error that names the setting and not its value. Short-lived tokens are cached until half their lifetime, parallel tests share one request and its failure, and `invalidate(token)` drops only the rejected token.
- Karate: the new `karate-config.js` masks the credential headers of `HttpRedaction` and the token, secret, password and API key fields of JSON, form and XML bodies. The README lists what is not masked.
- Only generated files change; no versions change.

### Changed

- **Auth0** (`auth0`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **Java HttpClient** (`java-httpclient`): generated output changed (see the notes).
- **Karate** (`karate`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **OkHttp** (`okhttp`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Playwright API (APIRequestContext)** (`playwright-api`): generated output changed (see the notes).
- **REST Assured** (`rest-assured`): generated output changed (see the notes).
- **Retrofit** (`retrofit`): generated output changed (see the notes).

## 2026.12.33 - 2026-12-22

README (ReportPortal): the ReportPortal server is not part of the project; run it separately, as the ReportPortal documentation describes (Docker or Kubernetes). The old text promised it in a later release of the generator. _(Audit quick fixes (P1-3, P1-4, P1-6))_

- fb validate rejects promises of later releases ("planned for later", "a later release", "заплановано на потім" and similar) in catalog texts and templates.
- The wizard estimates the complexity from all direct dependencies with limits per language (Java: Lean up to 20 points, Moderate up to 51 instead of 45, so the default selection keeps a margin and half of the domain presets stay Moderate); the build time was re-measured on 24 harness combos with JDK 21, so the Heavy level has its own estimate.
- Only README.md changes, in projects with ReportPortal; no versions change.

### Changed

- **ReportPortal** (`reportportal`): generated output changed (see the notes).

## 2026.12.32 - 2026-12-21

New option Loadable Component (Selenium only): LoginPageLoadable with load() and isLoaded() and a smoke test. The README gets an "Architecture and patterns" section: the built-in patterns of the project (Page Object, Base Page, Page Component, Facade, Template Method, the factories, Builder, Service Object, Strategy, Singleton configuration, listeners, and the Appium Screen Object, Base Screen and MobileDriverFactory), the chosen ones and the ones deliberately not used, with the reason. Page Factory is marked as legacy in the Selenium documentation. _(Design patterns parity across Java, TypeScript and Python)_

- Loadable Component needs Selenium WebDriver and is disabled with Serenity BDD, like Page Factory. Without examples it adds no class, and the README describes the pattern without naming example classes.
- "Deliberately not used" names a Singleton WebDriver, assertions in page objects, and Thread.sleep or implicit waits, each with the reason.
- The patterns decision record (adr) lists the built-in patterns that apply to the selection, the same ones as the README and the wizard: UI patterns only with a UI engine, example-only patterns only with the examples, Strategy only with two or more web engines, Facade not with BDD.
- The wizard shows the "Always included" patterns above the option cards, as a collapsible list with a count (open in learning mode), and lists only the patterns that apply to the selection; a neutral hint explains that the options of a step with a default replace it rather than add to it.
- Only generated files change (README.md, the patterns ADR; new files with Loadable Component); no versions change.

### Added

- **Loadable Component** (`loadable-component`), step `patterns`: n/a.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Appium — Android (UiAutomator2)** (`appium-android`): generated output changed (see the notes).
- **Appium — iOS (XCUITest)** (`appium-ios`): generated output changed (see the notes).
- **Page Factory** (`page-factory`): generated output changed (see the notes).
- **Playwright for Java** (`playwright`): generated output changed (see the notes).
- **Selenide** (`selenide`): generated output changed (see the notes).
- **Selenium WebDriver 4** (`selenium`): generated output changed (see the notes).

## 2026.12.31 - 2026-12-21

GitHub Actions: projects with containers or Docker-tagged tests get a nightly and manual `docker` job (30-minute timeout, read-only token) that validates `docker-compose.yml`, builds the Dockerfile under a local tag (never pushed) and, only when the repository or organisation variable `RUN_DOCKER_TESTS` is true, 1 or yes, runs the `docker` profile on the environment of the run; without it the job installs nothing and says in its summary how to enable the tests. README (HashiCorp Vault): the BUSL-1.1 licence, switching to OpenBao, and, with GitHub Actions, logging in to Vault through GitHub OIDC with a dedicated audience and claims pinned to an environment or branch instead of a long-lived token. _(Docker job in GitHub Actions and the Vault README (F2, F6, F7))_

- The job runs only on the schedule and on manual runs, never on pushes or pull requests. It has `permissions: contents: read` and a 30-minute timeout. It is generated with GitHub Actions when the project has Docker or Podman (`docker-compose.yml` and the Dockerfile) or tests tagged `docker` (Testcontainers, Kafka, RabbitMQ, Toxiproxy, Selenium Grid, Playwright Server, Keycloak, HashiCorp Vault). Without examples, or with Cucumber or Serenity, the project has no docker-tagged tests, so the job only checks the compose file and builds the image. Set `RUN_DOCKER_TESTS` to `true`, `1` or `yes` (any case) to run `-Pdocker`. `false`, `0`, `no` or no value skips the tests with a notice; any other value skips them with a warning that shows a cleaned copy of the value. The JDK and Maven or Gradle are set up only when the tests run.
- The README's non-functional section says that only the GitHub Actions `docker` job runs the Toxiproxy `docker` profile; with another CI it says that the CI does not run it.
- With HashiCorp Vault, the README says that the `hashicorp/vault` server image is under BUSL-1.1. It also says how to use OpenBao instead: the same KV v2 API through `VAULT_ADDR`, the image `openbao/openbao:2.7.4`, and the dev root token in `BAO_DEV_ROOT_TOKEN_ID`. With GitHub Actions, it shows how to replace a long-lived `VAULT_TOKEN` secret with a GitHub OIDC login: `hashicorp/vault-action@v4` with `method: jwt` and a dedicated `jwtGithubAudience`, `id-token: write` on that job only, a role whose claims pin a protected environment or a branch, and a short `token_ttl`. The generated workflow itself does not change and requests no `id-token`.
- Only generated files change (`.github/workflows/tests.yml`, README.md), plus the catalogVersion string; no versions change. The other CI systems (GitLab CI, CircleCI, Bitbucket Pipelines, Jenkins, Azure Pipelines, TeamCity) are not changed: they still skip the Docker tests.

### Changed

- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Apache Kafka (kafka-clients)** (`kafka-clients`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (Java client)** (`rabbitmq`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.30 - 2026-12-20

Hardening: Docker Compose publishes every service port on 127.0.0.1 only; AuthClient accepts https only (http to localhost, 127.0.0.1 and ::1, or anywhere with AUTH_ALLOW_HTTP=true), checks the issuer of the discovery document, follows no redirects and refuses URLs with user info without echoing them; Selenium Grid in SeleniumGridContainerTest is published on 127.0.0.1 and RemoteBrowser masks hub credentials; Playwright 1.66.0 for Playwright for Java, the Playwright API and the Playwright server in Docker (image mcr.microsoft.com/playwright:v1.66.0-noble); the GitHub Actions workflow no longer keeps the git token after checkout (persist-credentials: false) and keeps uploaded artifacts 7 days instead of 90, and the Jenkinsfile deletes archived artifacts after 7 days. _(Пункти 30–32: hardening (Java hardening, Playwright 1.66.0, GitHub Actions))_

- Behaviour change: AuthClient checks the issuer of the discovery document, so Microsoft Entra ID needs the tenant ID (GUID) in auth.issuer (https://login.microsoftonline.com/<tenant-GUID>/v2.0); a domain-name tenant or common / organizations, which worked before, now fails (or set auth.token.url). The issuer must be a URL without a query or fragment, a token URL without a fragment; a token is cached for one day at most and a non-numeric expires_in is an error. AuthClient.Settings has a new allowHttp component (the 8-argument constructor stays); SimpleJson reads integers beyond the range of a long as BigInteger.
- Tests in the compose tests service reach Keycloak as http://keycloak:8080, so they need AUTH_ALLOW_HTTP=true and AUTH_ISSUER=http://keycloak:8080/realms/aqa (the compose file passes both). To reach a compose service from another machine, change its port mapping or use an SSH tunnel.
- The Playwright 1.66 breaking changes (locator.waitForFunction awaits a returned promise, aria snapshots with [required] and option labels, the RFC 6265 default cookie path) do not touch generated code. Screenshot baselines recorded with Playwright 1.65.2 (Chromium 159) may differ under 1.66.0 (Chromium 160): re-record them once with -Dvisual.update=true.
- GitHub Actions artifacts of earlier runs keep their 90-day retention; delete them by hand if they may hold tokens. Jenkins keeps the artifacts of the last successful and last stable build, and JUnit results (with test output) live as long as the build (up to 30 builds), not 7 days.

### Changed

- **Playwright for Java** (`playwright`): 1.65.2 → 1.66.0.
- **Playwright API (APIRequestContext)** (`playwright-api`): 1.65.2 → 1.66.0.
- **Playwright server (Docker)** (`playwright-server`): 1.65.2 → 1.66.0.

## 2026.12.29 - 2026-12-20

Fixed: the axe recommendations of the Government preset tied Section 508 to WCAG 2.1 AA, but Section 508 requires WCAG 2.0 AA. They now say WCAG 2.1 AA in the EU (EN 301 549) and WCAG 2.0 AA in the US (Section 508), as the preset note does. Media preset: the DRM note named only Playwright's bundled Chromium as a limit. It now maps Widevine, PlayReady and FairPlay to the browsers and devices that play them and says that Playwright's WebKit build cannot replace Safari for DRM; the WebKit recommendation says so too. The GitHub metrics now use the renamed repositories of Podman, TestRail (trcli) and Xray (xray-junit-extensions); the Xray repository is archived upstream. _(fix: preset wording, githubRepo renames)_

- Only the README.md of projects generated with the Government or Media preset changes (Domain notes and the reasons of the recommended options), plus the catalogVersion string. The repository renames affect only the GitHub metrics shown in the wizard, which now marks Xray as archived.

## 2026.12.28 - 2026-12-19

ZAP security scan: the generated ZapSecurityTest starts ZAP with -silent, so ZAP no longer downloads add-on updates at start; a newly published update of its network add-on restarted the proxy on its default port and broke the scan. _(fix: ZAP -silent)_

- Only ZapSecurityTest.java changes (and the catalogVersion string); the image stays zaproxy/zap-stable:2.17.1 and runs the add-ons it ships with.

## 2026.12.27 - 2026-12-12

Multi-language catalogs: catalog.json gets a title and a wizard order, and the option schema gets the npm fields packages and scripts (used by the new TypeScript catalog); no Java option changed. _(plan 7a)_

- Java projects are generated as before; only the catalogVersion string changes (framework-builder.json, README.md, ADRs). The catalog schema also allows structures (the project structures a language supports).

## 2026.12.26 - 2026-12-12

Gradle projects and the wizard with Gradle selected describe the Gradle setup: 71 options and 3 steps get Gradle texts (textsWith), with Gradle plugin ids, versions from gradlePlugins and Gradle commands instead of Maven plugins, Surefire and POM wording. Maven texts are unchanged. _(PR: plan 6c Gradle texts)_

## 2026.12.25 - 2026-12-12

Domain presets for Government / Public sector, Media / Streaming, Gaming and Travel / Hospitality, and a Streaming manifests option (HLS with m3u8-parser 0.30, DASH with the JDK XML parser). _(plan 3m)_

### Added

- Domain preset `gaming`.
- Domain preset `government`.
- Domain preset `media`.
- Domain preset `travel`.
- **Streaming manifests (HLS, DASH)** (`streaming-manifests`), step `protocols`: 0.30.

## 2026.12.24 - 2026-12-12

Gradle builds now support Serenity BDD, Gatling, OWASP Dependency-Check, gRPC, Protobuf, Avro, SonarQube, Xray and the re-run of failed tests (Gradle test-retry plugin). _(plan 6b)_

- Maven builds are unchanged; the options use the Gradle plugins of the same tools, checked by the freshness bot on the Gradle Plugin Portal.

## 2026.12.23 - 2026-12-11

Build tool step: Gradle 9.9.4 with the Kotlin DSL as an alternative to Maven; options Gradle does not support yet conflict with it. _(plan 6a)_

- Maven stays the default: existing selections, share links and starters generate the same project.

### Added

- Wizard step `buildtool`.
- **Gradle (Kotlin DSL)** (`gradle`), step `buildtool`: 9.9.4.

## 2026.12.22 - 2026-12-11

Learning step with English and Ukrainian TUTORIAL.md options; beginner explanations for every step. _(plan 5d)_

### Added

- Wizard step `learning`.
- **Tutorial in English** (`tutorial-en`), step `learning`: n/a.
- **Tutorial in Ukrainian** (`tutorial-uk`), step `learning`: n/a.

## 2026.12.21 - 2026-12-11

Gitleaks secret scanning: config, pre-commit hook and CI jobs. _(plan 5a)_

### Added

- **Gitleaks** (`gitleaks`), step `quality`: 8.30.1.

## 2026.12.20 - 2026-12-10

Ten domain presets with HAPI FHIR and Prowide SWIFT options. _(plan 3l)_

### Added

- Domain preset `automotive`.
- Domain preset `ecommerce`.
- Domain preset `edtech`.
- Domain preset `finance`.
- Domain preset `health-fitness`.
- Domain preset `insurance`.
- Domain preset `logistics`.
- Domain preset `medical`.
- Domain preset `sport-betting`.
- Domain preset `telecom`.
- **HAPI FHIR (FHIR R4)** (`hapi-fhir`), step `protocols`: 9.0.0.
- **Prowide Core (SWIFT MT)** (`prowide-swift`), step `protocols`: SRU2025-10.3.20.

## 2026.12.19 - 2026-12-10

Infrastructure step: remote browsers, containers, secret stores and identity providers, and its starter. _(plan 3k)_

### Added

- Wizard step `infrastructure`.
- Starter `web-infrastructure`.
- **Auth0** (`auth0`), step `infrastructure`: n/a.
- **AWS Secrets Manager** (`aws-secrets-manager`), step `infrastructure`: 2.59.16.
- **BrowserStack Automate** (`browserstack-web`), step `infrastructure`: n/a.
- **Docker (Dockerfile + Compose)** (`docker`), step `infrastructure`: n/a.
- **Microsoft Entra ID** (`entra-id`), step `infrastructure`: n/a.
- **Generic OIDC provider** (`generic-oidc`), step `infrastructure`: n/a.
- **HashiCorp Vault** (`hashicorp-vault`), step `infrastructure`: 2.2.2.
- **Keycloak** (`keycloak`), step `infrastructure`: 26.8.2.
- **Okta** (`okta`), step `infrastructure`: n/a.
- **Playwright server (Docker)** (`playwright-server`), step `infrastructure`: 1.65.2.
- **Podman** (`podman`), step `infrastructure`: n/a.
- **Sauce Labs** (`sauce-labs-web`), step `infrastructure`: n/a.
- **Selenium Grid 4** (`selenium-grid`), step `infrastructure`: 4.54.0.
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`), step `infrastructure`: n/a.

## 2026.12.18 - 2026-12-10

Non-functional step: accessibility, visual, performance, security scans and fault injection, and its starter. _(plan 3j)_

### Added

- Wizard step `nonfunctional`.
- Starter `web-nonfunctional`.
- **axe-core for Playwright** (`axe-playwright`), step `nonfunctional`: 4.14.1.
- **axe-core for Selenium / Selenide** (`axe-selenium`), step `nonfunctional`: 4.14.1.
- **OWASP Dependency-Check** (`dependency-check`), step `nonfunctional`: 13.0.0.
- **Gatling** (`gatling`), step `nonfunctional`: 3.16.1.
- **Toxiproxy (Testcontainers)** (`toxiproxy`), step `nonfunctional`: 2.0.5.
- **Own VisualComparator (screenshot comparison)** (`visual-comparator`), step `nonfunctional`: n/a.
- **ZAP (dynamic security scan)** (`zap`), step `nonfunctional`: 1.17.0.

## 2026.12.17 - 2026-12-09

Protocols step: gRPC, GraphQL, SOAP, WebSocket, Kafka, RabbitMQ, Avro and Protobuf, and its starter. _(plan 3i)_

### Added

- Wizard step `protocols`.
- Starter `protocols`.
- **Apache Avro** (`avro`), step `protocols`: 1.12.2.
- **GraphQL over REST Assured** (`graphql-rest-assured`), step `protocols`: n/a.
- **gRPC (grpc-java)** (`grpc-java`), step `protocols`: 1.86.0.
- **Apache Kafka (kafka-clients)** (`kafka-clients`), step `protocols`: 4.4.0.
- **WebSocket in the browser (Playwright routeWebSocket)** (`playwright-websocket`), step `protocols`: n/a.
- **Protocol Buffers (protobuf-java)** (`protobuf-java`), step `protocols`: 4.36.2.
- **RabbitMQ (Java client)** (`rabbitmq`), step `protocols`: 5.38.0.
- **SOAP over REST Assured (XmlPath)** (`soap-rest-assured`), step `protocols`: n/a.
- **WebSocket (OkHttp)** (`websocket-okhttp`), step `protocols`: 4.12.0.
- **WebSocket (Jakarta WebSocket, Tyrus)** (`websocket-tyrus`), step `protocols`: 2.2.2.

## 2026.12.16 - 2026-12-09

Hardware / QAT step with Modbus, MQTT, OPC UA, SNMP, SCPI and serial options, and its starter. _(plan 3h)_

### Added

- Wizard step `hardware`.
- Starter `hardware-qat`.
- **Modbus TCP (j2mod)** (`modbus-j2mod`), step `hardware`: 3.4.0.
- **MQTT (HiveMQ MQTT Client)** (`mqtt-hivemq`), step `hardware`: 1.4.2.
- **OPC UA (Eclipse Milo)** (`opcua-milo`), step `hardware`: 1.1.8.
- **SCPI over TCP (generated)** (`scpi-socket`), step `hardware`: n/a.
- **Serial ports (jSerialComm)** (`serial-jserialcomm`), step `hardware`: 2.11.4.
- **SNMP (SNMP4J)** (`snmp-snmp4j`), step `hardware`: 3.13.2.

## 2026.12.15 - 2026-12-08

Mobile step (Appium Android and iOS, BrowserStack, Sauce Labs) and the Mobile + API starter. _(plan 3g)_

### Added

- Wizard step `mobile`.
- Starter `mobile-api`.
- **Appium — Android (UiAutomator2)** (`appium-android`), step `mobile`: 11.1.0.
- **Appium — iOS (XCUITest)** (`appium-ios`), step `mobile`: 11.1.0.
- **BrowserStack App Automate** (`browserstack`), step `mobile`: n/a.
- **Sauce Labs Real Device Cloud** (`sauce-labs`), step `mobile`: n/a.

## 2026.12.14 - 2026-12-08

Browsers step and a per-browser CI matrix. _(plan 3e3)_

### Added

- Wizard step `browsers`.
- **Chrome** (`chrome`), step `browsers`: n/a.
- **Microsoft Edge** (`edge`), step `browsers`: n/a.
- **Firefox** (`firefox`), step `browsers`: n/a.
- **WebKit (Playwright)** (`webkit`), step `browsers`: n/a.

## 2026.12.13 - 2026-12-07

Comparison tiers 2 and 3: GitHub metrics, sourced criteria and approximate build time; no option changes. _(plan 3f2)_

- New metrics.json and build-time.json data files.

## 2026.12.12 - 2026-12-07

More CI systems (GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI), Sonar and Azure Test Plans. _(plan 3e2)_

### Added

- **Azure Pipelines** (`azure-pipelines`), step `ci`: n/a.
- **Azure Test Plans** (`azure-test-plans`), step `tms`: n/a.
- **Bitbucket Pipelines** (`bitbucket-pipelines`), step `ci`: n/a.
- **CircleCI** (`circleci`), step `ci`: n/a.
- **GitLab CI/CD** (`gitlab-ci`), step `ci`: n/a.
- **SonarQube Server / SonarQube Cloud** (`sonar`), step `quality`: 5.9.0.7382.
- **TeamCity (Kotlin DSL)** (`teamcity`), step `ci`: 2026.03.

## 2026.12.11 - 2026-12-07

Default patterns and the Screenplay pattern for Serenity. _(plan 3d4)_

### Added

- **Screenplay (Serenity BDD)** (`screenplay`), step `patterns`: 5.4.2.

## 2026.12.10 - 2026-12-06

Wizard features: starters, generated ADRs, option comparison, complexity and staleness data. _(plan 3f)_

- Options gain complexity and verification metadata (not tracked here).

### Added

- Starter `api-db`.
- Starter `api-only`.
- Starter `bdd-cucumber`.
- Starter `legacy-testng`.
- Starter `minimal`.
- Starter `web-api`.
- **Architecture decision records (ADRs)** (`adr`), step `patterns`: n/a.

## 2026.12.9 - 2026-12-06

Version control, Jenkins and Code quality steps. _(plan 3e)_

### Added

- Wizard step `quality`.
- Wizard step `vcs`.
- **Azure DevOps Repos** (`azure-repos`), step `vcs`: n/a.
- **Bitbucket Cloud** (`bitbucket`), step `vcs`: n/a.
- **Checkstyle** (`checkstyle`), step `quality`: 14.5.0, 12.3.1.
- **Dependabot** (`dependabot`), step `quality`: n/a.
- **GitHub** (`github`), step `vcs`: n/a.
- **GitLab** (`gitlab`), step `vcs`: n/a.
- **Jenkins (declarative pipeline)** (`jenkins`), step `ci`: 2.580.3.
- **PMD** (`pmd`), step `quality`: 7.30.0.
- **Renovate** (`renovate`), step `quality`: n/a.
- **SpotBugs** (`spotbugs`), step `quality`: 4.10.5.0.
- **Spotless** (`spotless`), step `quality`: 3.12.0.

## 2026.12.8 - 2026-12-06

Test management and Patterns steps, and AGENTS.md. _(plan 3d3)_

### Added

- Wizard step `patterns`.
- Wizard step `tms`.
- **AGENTS.md for coding agents** (`agents-md`), step `patterns`: n/a.
- **Allure TestOps** (`allure-testops`), step `tms`: n/a.
- **Object Mother** (`object-mother`), step `patterns`: n/a.
- **Page Factory** (`page-factory`), step `patterns`: n/a.
- **Qase** (`qase`), step `tms`: 4.1.67.
- **TestRail** (`testrail`), step `tms`: n/a.
- **Xray** (`xray`), step `tms`: 1.1.0, 0.12.0.
- **Zephyr Scale** (`zephyr-scale`), step `tms`: n/a.

## 2026.12.7 - 2026-12-06

Utilities in groups A-H: processors, cloud SDKs, security and test tools. _(plan 3d2)_

### Added

- **Angus Mail** (`angus-mail`), step `utilities`: 2.0.5.
- **Awaitility** (`awaitility`), step `utilities`: 4.4.0.
- **AWS SDK for Java 2 (S3)** (`aws-sdk`), step `utilities`: 2.59.16.
- **Azure SDK for Java (Blob Storage)** (`azure-sdk`), step `utilities`: 1.3.10.
- **Bouncy Castle** (`bouncy-castle`), step `utilities`: 1.87.
- **ClassGraph** (`classgraph`), step `utilities`: 6.0.2, 5.0.2.
- **Apache Commons IO** (`commons-io`), step `utilities`: 2.22.0.
- **Apache Commons Lang3** (`commons-lang3`), step `utilities`: 3.22.0.
- **Apache Commons Text** (`commons-text`), step `utilities`: 1.15.0.
- **Google Cloud Storage** (`google-cloud`), step `utilities`: 26.94.0.
- **GreenMail** (`greenmail`), step `utilities`: 2.1.16.
- **Guava** (`guava`), step `utilities`: 33.8.0-jre.
- **Hibernate Validator** (`hibernate-validator`), step `utilities`: 9.2.0.Final.
- **JSch** (`jsch`), step `utilities`: 2.28.9.
- **jsoup** (`jsoup`), step `utilities`: 1.24.1.
- **Lombok** (`lombok`), step `utilities`: 1.18.48.
- **Manifold** (`manifold`), step `utilities`: 2026.1.16.
- **MapStruct** (`mapstruct`), step `utilities`: 1.6.3.
- **MinIO Java SDK** (`minio`), step `utilities`: 9.0.4.
- **Mockito** (`mockito`), step `utilities`: 5.25.0.
- **Mockito extension for JUnit** (`mockito-junit`), step `utilities`: 5.25.0 (hidden companion option).
- **Nimbus JOSE + JWT** (`nimbus-jose-jwt`), step `utilities`: 10.11.
- **Apache PDFBox** (`pdfbox`), step `utilities`: 3.0.8.
- **Reflections** (`reflections`), step `utilities`: 0.10.2 (deprecated).

## 2026.12.6 - 2026-12-06

Assertions, logging, reports and retries, and the Utilities step. _(plan 3d)_

### Added

- Wizard step `utilities`.
- **Allure Report 3** (`allure3`), step `reports`: 3.33.0.
- **ChainTest** (`chaintest`), step `reports`: 1.0.12 (deprecated).
- **ExtentReports** (`extentreports`), step `reports`: 5.1.2 (deprecated).
- **JUnit Pioneer (retrying tests)** (`junit-pioneer`), step `utilities`: 2.3.0.
- **SLF4J + Log4j 2** (`log4j2`), step `logging`: 2.26.1, 2.25.6.
- **ReportPortal** (`reportportal`), step `reports`: 5.6.8, 5.5.8.
- **ReportPortal appender for Log4j 2** (`reportportal-log4j`), step `reports`: 5.4.0 (hidden companion option).
- **ReportPortal appender for Logback** (`reportportal-logback`), step `reports`: 5.4.0 (hidden companion option).
- **Surefire re-run of failed tests** (`surefire-rerun`), step `utilities`: 3.6.1.
- **TestNG retry analyzer** (`testng-retry`), step `utilities`: 7.12.0.
- **Google Truth** (`truth`), step `assertions`: 1.4.5.

## 2026.12.5 - 2026-12-05

Test data, Configuration and DI steps. _(plan 3c2)_

### Added

- Wizard step `config`.
- Wizard step `data`.
- **cucumber-guice** (`cucumber-guice`), step `config`: 8.1.0, 7.34.9 (hidden companion option).
- **cucumber-picocontainer** (`cucumber-picocontainer`), step `config`: 8.1.0, 8.0.4, 7.34.9 (hidden companion option).
- **cucumber-spring** (`cucumber-spring`), step `config`: 8.1.0 (hidden companion option).
- **CSV test data** (`data-csv`), step `data`: 1.14.1.
- **Excel test data** (`data-excel`), step `data`: 6.0.0, 5.5.1.
- **JSON test data** (`data-json`), step `data`: 3.1.9, 2.21.9, 2.15.0.
- **YAML test data** (`data-yaml`), step `data`: n/a.
- **Datafaker** (`datafaker`), step `data`: 3.0.0, 2.7.0.
- **dotenv-java** (`dotenv`), step `config`: 3.2.0.
- **EasyRandom** (`easy-random`), step `data`: 6.0.1.
- **Guice** (`guice`), step `config`: 7.0.0 (deprecated).
- **Instancio** (`instancio`), step `data`: 6.2.2, 5.6.0.
- **Jackson 2 YAML** (`jackson2-yaml`), step `data`: 2.21.9 (hidden companion option).
- **Jackson 3 YAML** (`jackson3-yaml`), step `data`: 3.3.0, 3.1.9 (hidden companion option).
- **Owner** (`owner`), step `config`: 1.0.12 (deprecated).
- **PicoContainer (Cucumber / Serenity)** (`picocontainer`), step `config`: 2.16, 2.15.2.
- **SmallRye Config** (`smallrye-config`), step `config`: 4.3.0, 3.18.3.
- **Spring (dependency injection)** (`spring-di`), step `config`: 7.1.0.
- **Typesafe Config** (`typesafe-config`), step `config`: 1.4.10.

## 2026.12.4 - 2026-12-05

Database step: JDBC drivers, access libraries, migrations, Redis and MongoDB clients and Testcontainers. _(plan 3c)_

### Added

- Wizard step `db`.
- **Flyway** (`flyway`), step `db`: 13.13.0, 12.11.0.
- **Flyway MySQL and MariaDB support** (`flyway-mysql`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway Oracle support** (`flyway-oracle`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway PostgreSQL support** (`flyway-postgresql`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway SQL Server support** (`flyway-sqlserver`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **H2 (demo database)** (`h2`), step `db`: 2.5.252, 2.4.240.
- **Hibernate ORM** (`hibernate`), step `db`: 7.4.17.Final, 6.6.59.Final.
- **HikariCP** (`hikaricp`), step `db`: 7.1.0 (hidden companion option).
- **JDBC** (`jdbc`), step `db`: JDK.
- **Jdbi** (`jdbi`), step `db`: 3.55.0.
- **Jedis** (`jedis`), step `db`: 8.1.0, 7.5.3.
- **Lettuce** (`lettuce`), step `db`: 7.9.0.RELEASE, 6.9.0.RELEASE.
- **Liquibase** (`liquibase`), step `db`: 5.0.4, 4.33.0.
- **MariaDB** (`mariadb`), step `db`: 4.0.0, 3.5.11.
- **MongoDB** (`mongodb`), step `db`: 5.16.0.
- **Microsoft SQL Server** (`mssql`), step `db`: 13.6.3.jre11.
- **MyBatis** (`mybatis`), step `db`: 3.6.0.
- **MySQL** (`mysql`), step `db`: 26.10.0, 9.7.0.
- **Oracle Database** (`oracle`), step `db`: 23.26.4.0.0.
- **PostgreSQL** (`postgresql`), step `db`: 42.7.15.
- **Spring JdbcTemplate** (`spring-jdbc`), step `db`: 7.1.0.
- **SQLite** (`sqlite`), step `db`: 3.54.1.0.
- **Testcontainers** (`testcontainers`), step `db`: 2.0.5, 1.21.4.
- **Testcontainers MariaDB module** (`testcontainers-mariadb`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers MongoDB module** (`testcontainers-mongodb`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers SQL Server module** (`testcontainers-mssql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers MySQL module** (`testcontainers-mysql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers Oracle Database Free module** (`testcontainers-oracle`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers PostgreSQL module** (`testcontainers-postgresql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).

## 2026.12.3 - 2026-12-05

API clients, JSON libraries and API extras (Karate, Pact, JSON Schema validation and others). _(plan 3b2)_

### Added

- **Gson** (`gson`), step `api`: 2.15.0 (deprecated).
- **Jackson 3** (`jackson3`), step `api`: 3.3.0, 3.1.9.
- **Java HttpClient** (`java-httpclient`), step `api`: JDK.
- **JSON Schema Validator (REST Assured)** (`json-schema-validator`), step `api`: 6.3.0.
- **JsonUnit** (`jsonunit`), step `api`: 6.4.1.
- **Karate** (`karate`), step `api`: 2.1.4.
- **OkHttp** (`okhttp`), step `api`: 4.12.0.
- **Pact JVM** (`pact`), step `api`: 4.7.7.
- **Playwright API (APIRequestContext)** (`playwright-api`), step `api`: 1.65.2.
- **Retrofit** (`retrofit`), step `api`: 3.0.0, 2.12.0.

## 2026.12.2 - 2026-12-04

Web UI engines: Selenide, Selenium-Jupiter and WebDriverManager; Stagehand is listed as deprecated. _(plan 3b)_

### Added

- **Selenide** (`selenide`), step `web`: 7.19.3.
- **Selenium-Jupiter** (`selenium-jupiter`), step `web`: 6.3.2.
- **stagehand** (`stagehand`), step `web`: 2.1.0 (deprecated).
- **WebDriverManager** (`webdrivermanager`), step `web`: 6.4.1.

## 2026.12.1 - 2026-12-04

Runners and BDD approaches: JUnit 5, Cucumber and Serenity, and the new Approach step. _(plan 3a)_

- Allure Report gets the 2.35.6 adapter line, used with JUnit 5.

### Added

- Wizard step `approach`.
- **Allure adapter for Cucumber** (`allure-cucumber`), step `reports`: 3.1.1, 2.35.6 (hidden companion option).
- **Classic tests** (`classic`), step `approach`: n/a.
- **Cucumber (BDD)** (`cucumber`), step `approach`: 8.1.0, 7.34.9.
- **JUnit 5** (`junit5`), step `runner`: 5.14.5.
- **Serenity BDD** (`serenity`), step `approach`: 5.4.2.

### Changed

- **Allure Report** (`allure`): 3.1.1 → 3.1.1, 2.35.6.

## 2026.12.0 - 2026-12-04

First Java catalog: build, runner, web, API, assertions, logging, reports and CI steps with one or two options each. _(plans 1-2)_

### Added

- Wizard step `api`.
- Wizard step `assertions`.
- Wizard step `build`.
- Wizard step `ci`.
- Wizard step `logging`.
- Wizard step `reports`.
- Wizard step `runner`.
- Wizard step `web`.
- **Allure Report** (`allure`), step `reports`: 3.1.1.
- **AspectJ Weaver** (`aspectj`), step `reports`: 1.9.27.
- **AssertJ** (`assertj`), step `assertions`: 3.27.7.
- **GitHub Actions** (`github-actions`), step `ci`: n/a.
- **Jackson 2** (`jackson2`), step `api`: 2.21.9.
- **Java 17 LTS** (`java-17`), step `build`: 17.
- **Java 21 LTS** (`java-21`), step `build`: 21.
- **Java 25 LTS** (`java-25`), step `build`: 25.
- **JUnit 6** (`junit6`), step `runner`: 6.1.3.
- **Playwright for Java** (`playwright`), step `web`: 1.65.2.
- **REST Assured** (`rest-assured`), step `api`: 7.0.0, 6.3.0, 5.5.7.
- **Selenium WebDriver 4** (`selenium`), step `web`: 4.54.0.
- **SLF4J + Logback** (`slf4j-logback`), step `logging`: 1.6.8.
- **TestNG** (`testng`), step `runner`: 7.12.0.
