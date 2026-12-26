# Changelog: TypeScript catalog

All notable changes to the TypeScript catalog of AQA Framework Builder (`catalog/typescript`), newest first. The
format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar
versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records
its catalog version in `framework-builder.json`.

Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status
and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are
described by the summaries and notes only.

Generated from `changelog.yaml` (which also has the Ukrainian texts) by `npm run catalog:changelog`; do not
edit this file by hand.

## 2026.12.43 - 2026-12-26

TypeScript: with Prisma, effect and mysql2, which the Prisma CLI brings, are pinned to releases without known high vulnerabilities (3.22.6 and 3.26.6). _(plan v5: vulnerable transitive libraries)_

- Existing projects with Prisma: take over the overrides of package.json or pnpm-workspace.yaml (Yarn: resolutions) and update the lock file. Other projects do not change.

### Changed

- **Prisma ORM** (`prisma`): generated output changed (see the notes).

## 2026.12.42 - 2026-12-26

TypeScript: ReportPortal, Qase and Allure TestOps no longer get Playwright traces (they hold request headers and typed passwords), PW_TEST_CONNECT_WS_ENDPOINT with a password is refused without showing it, and AuthClient masks the secret in the provider's error text. _(plan v5: secrets in the reports)_

- Existing projects: set uploadTrace to false in reportPortal.ts. For Qase and Allure TestOps take over src/reporting (withoutTraces.ts with qaseReporter.ts or allureReporter.ts), the reporter lines of playwright.config.ts and sendPlaywrightTraces (allureTestops) of env.ts; SEND_PLAYWRIGHT_TRACES=true sends the traces to Qase or TestOps as before. The traces stay in test-results and in the HTML report. Delete earlier traces from these services if they hold real secrets, and replace those secrets.
- MongoDB is now marked as an option with a restrictive licence: the driver is Apache-2.0, but the MongoDB server and the mongo:8.0 image are under SSPL-1.0, which is not OSI-approved. The generated code is the same. The documentation links of Azure Playwright Workspaces lead to pages that exist again.

### Changed

- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **OIDC token client** (`auth-client`): generated output changed (see the notes).
- **MongoDB (Node.js driver)** (`mongodb`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).

## 2026.12.41 - 2026-12-26

TypeScript: the README section Framework modules has subsections, and the Xray upload runs only with both secrets. _(plan v5: leftovers)_

### Changed

- **Xray** (`xray`): generated output changed (see the notes).

## 2026.12.40 - 2026-12-26

Generated GitLab CI, Azure Pipelines, Jenkins, TeamCity, CircleCI and Bitbucket Pipelines configurations check the container files (docker compose config, docker build) nightly and on manual runs, and all but Bitbucket run the docker tests when RUN_DOCKER_TESTS is true, never for a pull request. The results of a pull request no longer go to ReportPortal or Azure Test Plans in any CI system. _(plan v5: Docker checks in the other CI systems, results of pull requests)_

### Changed

- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Azure Test Plans** (`azure-test-plans`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).

## 2026.12.39 - 2026-12-25

Generated CI: a run started by a pull request no longer sends results to Qase or Allure TestOps. In GitHub Actions their tokens reach only the nightly and the manual runs, as already with TestRail, Xray and Zephyr Scale. _(plan v5: Qase and Allure TestOps on pull requests)_

- Qase in the other CI systems: GitLab, Bitbucket, Azure Pipelines and Jenkins set `QASE_MODE=off` in a run of a pull request, even when the variables of the project say `testops`. CircleCI and TeamCity build every push, so Qase stays off there except in the nightly run and in a run started by hand that asks for it (`qase` = `on`, `env.QASE_MODE` = `testops`).
- Allure TestOps outside GitHub Actions: the generated configuration does not run allurectl; the README asks to run it only in nightly and manual runs.
- No versions change.

### Changed

- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).

## 2026.12.38 - 2026-12-25

Generated CI: a pull request run no longer uploads results to TestRail, Xray or Zephyr Scale, the Xray and Zephyr Scale secrets are no longer process arguments, and GitLab keeps artifacts 7 days. _(plan h2: test management uploads and GitLab artifacts)_

- Test management uploads (GitHub Actions): the results go to TestRail, Xray and Zephyr Scale only from the nightly and the manual runs, never from a pull request, whose results are not the branch's.
- The secrets of Xray and Zephyr Scale and the Xray token reach jq and curl through environment variables and stdin, not as process arguments, which the process list of the machine shows; the README commands do the same. A failed login or an empty token stops the step.
- GitLab CI/CD keeps the artifacts (reports, logs) 7 days instead of 14; change `expire_in` to keep them longer.
- No versions change.

### Changed

- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **TestRail** (`testrail`): generated output changed (see the notes).
- **Xray** (`xray`): generated output changed (see the notes).
- **Zephyr Scale** (`zephyr-scale`): generated output changed (see the notes).

## 2026.12.37 - 2026-12-25

Generated CI: the gitleaks `secrets` job gets a 10-minute timeout in every CI system, and every GitHub Actions job now has a timeout. The Jenkins nightly run builds only `main`. The GitHub Actions test job writes the JUnit counts and up to 30 failed tests to the run summary. GitHub Actions and Azure Pipelines run on `ubuntu-24.04` instead of `ubuntu-latest`. The CODEOWNERS files of GitHub, GitLab and Bitbucket also cover the root CI files and `.gitleaks.toml`. Sonar is marked restrictive: its analyzers are under the Sonar Source-Available License v1.0, which is not OSI-approved. This release also records earlier changes that had no entry: a hardened `AuthClient`, container ports on 127.0.0.1 only, `.env.<ENV>` in the tests container, and presets that recommend the accessibility, security and load tools they describe. _(CI backlog: timeouts, nightly on main, test summary, CODEOWNERS, Edge, ubuntu-24.04, licences (C-4, C-5, C-6, C-9, R-6); packages Y and Z)_

- Timeouts: `secrets` 10 minutes (GitHub Actions `timeout-minutes`, GitLab `timeout`, Bitbucket `max-time`, Azure Pipelines `timeoutInMinutes`, CircleCI `timeout 600` around gitleaks, Jenkins `timeout`, TeamCity `executionTimeoutMin`); in GitHub Actions the non-functional job gets 60 minutes and all other jobs 30.
- Jenkins: `cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')`. A Multibranch Pipeline no longer runs the nightly suite on every branch and pull request; it registers the timer of `main` after the first build of `main`, and a Pipeline from SCM (no BRANCH_NAME) still builds nightly.
- The summary step is a Python script of the runner (no third-party action), runs unless the run is cancelled and never fails the job: a report that cannot be read gives a warning and a line in the summary, a directory matching the glob is skipped, and without a report file it says "No JUnit report found". Test names are escaped for Markdown and HTML.
- CODEOWNERS lists `/.gitlab-ci.yml`, `/bitbucket-pipelines.yml`, `/azure-pipelines.yml`, `/Jenkinsfile`, `/.teamcity/` and `/.circleci/` only for the chosen CI. The GitHub header says that code owners need GitHub Pro, Team or Enterprise for a private repository; the GitLab header and option text say that Code Owners is a GitLab Premium/Ultimate feature and has no effect on GitLab Free. Azure Repos has no CODEOWNERS: the README suggests a branch policy with automatically included reviewers for the CI files. The configuration file that CODEOWNERS names is the one of the chosen runner (Playwright Test, Vitest or Jest).
- Microsoft Edge: the hosted Ubuntu images of GitHub Actions and Azure Pipelines already have it, so the jobs install it with Playwright only when `microsoft-edge-stable` is missing; the other browsers are installed as before. With Edge as the only browser of a job they also download the ffmpeg of Playwright, which records videos. Container-based CI systems are unchanged.
- Sonar: the licence note says that the SonarScanner is LGPL-3.0 but the language analyzers it downloads are SSAL v1, the engine of a SonarQube Community Build is LGPL-3.0, and SonarQube Cloud is a freemium hosted service. The option is marked restrictive, like the Oracle driver.
- Starter `web-infrastructure` (plan Y3): it now also selects Chrome and Firefox (the Chromium and Firefox projects of Playwright) and the Playwright API client (`playwright-request`), and its description says what the smoke run and the Docker run check. A project generated from the same choices is unchanged.
- TestRail (from plan z1a): the GitHub Actions step passes the server, user, project and API key to trcli through the `TR_CLI_*` variables, so the key is no longer on the trcli command line, and the README shows the same call. The project name reaches CI script lines only as the `PROJECT_NAME` variable or in a comment, where a backslash becomes a slash.
- Security (plan Y1): the GitHub Actions workflow checks the downloaded allurectl against its pinned SHA-256 and gives each secret (Sonar, test-management and reporting tokens) only to the step that uses it, and the Jenkinsfile skips the Sonar stage on pull request builds, so code from a fork never gets the token.
- Behaviour change (plan Y1): AuthClient accepts only https, except localhost or with AUTH_ALLOW_HTTP=true, follows no redirects and requires https for endpoints discovered from an https issuer, even on localhost. A provider that announces http addresses behind a local TLS terminator needs AUTH_TOKEN_URL. The object returned by `discovery()` is frozen.
- Errors no longer show secrets: AuthClient shows a URL only up to its path, `authSettings()` prints without the client secret and the password, and the errors of `authorizedRequest` and `toBeOK()` no longer show the bearer token. Traces, HTML and blob reports still contain it; the README says how to avoid that.
- Docker: `compose.yaml` and, with a local Docker engine, Testcontainers publish ports on 127.0.0.1 only (new helper `src/docker/localContainer.ts`; with a remote engine the ports stay on every interface). The tests container reads `.env.<ENV>` again: a value from the shell or CI wins, the new `compose.env` lists the names it may take, and the README names Docker Compose 2.35 as the minimum. The container uses the first environment of the project and gets DEMO_SUT and DEMO_SUT_PORT.
- Industry presets (plan Y2): government, media, edtech and medical name the accessibility laws that apply, with their dates, and say what Playwright can and cannot check of DRM; the text reaches README.md of a project made from the preset. Eleven of the fourteen presets now recommend axe, ZAP, the dependency audit, k6, visual comparison or Vault where their descriptions named such checks; Vault is not preselected.
- Apart from the starter and the presets, only generated files change; no versions change. In projects with ADRs the version control record has the new GitLab text and the code quality record a new date when Sonar is chosen.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Allure TestOps** (`allure-testops`): generated output changed (see the notes).
- **Auth0** (`auth0`): generated output changed (see the notes).
- **AWS SDK for JavaScript v3 (Amazon S3)** (`aws-sdk-s3`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Azure DevOps Repos** (`azure-repos`): generated output changed (see the notes).
- **Azure Blob Storage** (`azure-storage-blob`): generated output changed (see the notes).
- **Bitbucket Cloud** (`bitbucket`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **GitHub** (`github`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **GitLab** (`gitlab`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Gitleaks** (`gitleaks`): generated output changed (see the notes).
- **Google Cloud Storage** (`google-cloud-storage`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **Apache Kafka (Confluent client)** (`kafka`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Mailpit** (`mailpit`): generated output changed (see the notes).
- **MinIO client** (`minio`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (amqplib)** (`rabbitmq`): generated output changed (see the notes).
- **SonarQube Server / SonarQube Cloud** (`sonar`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **TestRail** (`testrail`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.36 - 2026-12-25

The test:docker script no longer passes silently without Docker, the test image runs as an unprivileged user, and PW_CHANNEL no longer breaks tests that use a Playwright server. _(Containers and Docker tests (w4))_

- test:docker fails with the reason when no container runtime answers. REQUIRE_DOCKER=1 asks for the same in any run; under Playwright and Vitest, REQUIRE_DOCKER=0 brings the skipping back. Ordinary runs skip these tests as before.
- The image now runs as pwuser. To keep reports in mounted folders on a Linux host, run it with --user "$(id -u):$(id -g)" -e HOME=/tmp; the README has the full command, also for rootless Podman.
- PW_CHANNEL applies only to browsers started on this machine; a Playwright server uses its own browsers.

### Changed

- **AWS SDK for JavaScript v3 (Amazon S3)** (`aws-sdk-s3`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Blob Storage** (`azure-storage-blob`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Google Cloud Storage** (`google-cloud-storage`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Apache Kafka (Confluent client)** (`kafka`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Mailpit** (`mailpit`): generated output changed (see the notes).
- **MinIO client** (`minio`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (amqplib)** (`rabbitmq`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.35 - 2026-12-25

The OAuth client of the identity providers is stricter and reuses tokens better: a setting still holding a `<placeholder>` stops it before any request, only Bearer tokens are accepted, and short-lived tokens are cached. _(OAuth client safety (w4))_

- The error names only the AUTH_* variable, never its value. A token is renewed 30 seconds before it expires, or after half its lifetime when that is shorter; parallel callers share one request.
- authClient() now returns one client per worker process, so its tests share the cached token. A test that revokes its token or logs out should use new AuthClient(authSettings()).
- The token still reaches Playwright traces, reports that contain them and the DEBUG=pw:api output; the README says how to keep them private.

### Changed

- **Auth0** (`auth0`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).

## 2026.12.34 - 2026-12-22

New defaults, as in the Java catalog: a selection that keeps the defaults now gets Allure Playwright reports, pino logging, Faker test data, ESLint and Prettier. The Playwright Test description no longer calls it the only runner: Vitest and Jest are in the runner step, and Cypress is not offered. _(Audit quick fixes (P1-3, P1-4, P1-6))_

- The Web UI + API starter lists the new defaults explicitly; the other starters and the presets keep their own choices, and an existing project keeps its selection on fb upgrade.
- allure-playwright needs Playwright Test: with Vitest or Jest the wizard says to choose Playwright Test or to untick allure-playwright in the Reports step.
- The wizard shows the npm packages of an option in the comparison table and the summary and counts them in the complexity estimate (TypeScript: Lean up to 13 points, Moderate up to 32); the build time was re-measured on 26 harness combos (npm, pnpm, Yarn), so the Heavy level has its own estimate.
- For an existing selection only the Playwright Test description changes, in README.md, TUTORIAL.md and the runner ADR (docs/adr/0002-runner.md, which also lists it as the alternative to Vitest and Jest); no versions change.

### Changed

- **Playwright Test** (`playwright-test`): generated output changed (see the notes).

## 2026.12.33 - 2026-12-21

New option Page fixtures (Playwright Test with Playwright browser tests): test.extend hands a test its opened page objects through a cached Pages helper. The examples get a Page Component (LoginForm, which LoginPage uses) for Playwright, Selenium WebDriver and WebdriverIO, and a BasePage for Selenium WebDriver and WebdriverIO. The README gets an "Architecture and patterns" section: the built-in patterns, the chosen ones and the ones deliberately not used, with the reason, naming only the files the project has. _(Design patterns parity across Java, TypeScript and Python)_

- Fixtures (dependency injection) is listed only with Playwright Test: the Vitest and Jest adapter has no fixtures. Without examples the README no longer names src/pages/ folders that are not generated.
- The summaries of Playwright, Selenium WebDriver, WebdriverIO and Stagehand say that the example tests add the demo page objects and the login test.
- The patterns decision record (adr) lists the built-in patterns that apply to the selection, the same ones as the README and the wizard: UI patterns only with a UI engine, example-only patterns only with the examples, Strategy only with two or more web engines, Facade not with BDD.
- The wizard shows the "Always included" patterns above the option cards, as a collapsible list with a count (open in learning mode), and lists only the patterns that apply to the selection; a neutral hint explains that the options of a step with a default replace it rather than add to it.
- Only generated files change (README.md, TUTORIAL.md, the ADRs, the example page objects; new files with Page fixtures); no versions change.

### Added

- **Page fixtures** (`page-fixtures`), step `patterns`: n/a.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Playwright browser tests** (`playwright-web`): generated output changed (see the notes).
- **Selenium WebDriver** (`selenium-webdriver`): generated output changed (see the notes).
- **Stagehand (AI browser automation)** (`stagehand`): generated output changed (see the notes).
- **WebdriverIO** (`webdriverio`): generated output changed (see the notes).

## 2026.12.32 - 2026-12-21

GitHub Actions: projects with Docker or Podman files or `@docker` tests get a nightly and manual `docker` job (30-minute timeout, read-only token) that validates `compose.yaml`, builds the Dockerfile under a local tag (never pushed) and, only when the repository or organisation variable `RUN_DOCKER_TESTS` is true, 1 or yes, runs `test:docker`; without it the job installs nothing and says in its summary how to enable the tests. README (HashiCorp Vault): the BUSL-1.1 licence, switching to OpenBao (compose and Testcontainers), and, with GitHub Actions, logging in to Vault through GitHub OIDC with a dedicated audience and claims pinned to an environment or branch. _(Docker job in GitHub Actions and the Vault README (F2, F6, F7))_

- The job runs only on the schedule and on manual runs, never on pushes or pull requests. It has `permissions: contents: read` and a 30-minute timeout. It is generated with GitHub Actions when the project has Docker or Podman (`compose.yaml` and the Dockerfile) or `@docker` tests (Testcontainers, Kafka, RabbitMQ, Toxiproxy, Playwright Server, Keycloak, HashiCorp Vault, AWS Secrets Manager, the cloud storage SDKs, MinIO, Mailpit). Without examples the project has no `@docker` tests, so the job only checks the compose file and builds the image. Set `RUN_DOCKER_TESTS` to `true`, `1` or `yes` (any case) to run `test:docker`. `false`, `0`, `no` or no value skips the tests with a notice; any other value skips them with a warning that shows a cleaned copy of the value. Node.js and the package manager are set up only when the tests run.
- With HashiCorp Vault, the README says that the `hashicorp/vault` server image is under BUSL-1.1. It also says how to use OpenBao instead: the same KV v2 API through `VAULT_ADDR`, the image `openbao/openbao:2.7.4` in `compose.yaml` and in the Testcontainers test, and the dev root token in `BAO_DEV_ROOT_TOKEN_ID`. With GitHub Actions, it shows how to replace a long-lived `VAULT_TOKEN` secret with a GitHub OIDC login: `hashicorp/vault-action@v4` with `method: jwt` and a dedicated `jwtGithubAudience`, `id-token: write` on that job only, a role whose claims pin a protected environment or a branch, and a short `token_ttl`. The generated workflow itself does not change and requests no `id-token`.
- Only generated files change (`.github/workflows/tests.yml`, README.md), plus the catalogVersion string; no versions change. The other CI systems (GitLab CI, CircleCI, Bitbucket Pipelines, Jenkins, Azure Pipelines, TeamCity) are not changed: they still skip the `@docker` tests.

### Changed

- **AWS SDK for JavaScript v3 (Amazon S3)** (`aws-sdk-s3`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Blob Storage** (`azure-storage-blob`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Google Cloud Storage** (`google-cloud-storage`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Apache Kafka (Confluent client)** (`kafka`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Mailpit** (`mailpit`): generated output changed (see the notes).
- **MinIO client** (`minio`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (amqplib)** (`rabbitmq`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.31 - 2026-12-21

Safer non-functional nightly runs on GitHub Actions: job nonfunctional installs the Gatling JS bundle itself (the zip is downloaded once per version into the Actions cache) and checks its SHA-256 on every run before perf:gatling uses it, and job visual warns in the run summary instead of failing while no screenshot baselines are committed; a manual run with "Record the visual baselines" records them in the Playwright image for you to commit. The README and compose.yaml now name only what the project has. _(TS starters follow-ups (review F1, F3–F5, F8))_

- With Gatling JS and GitHub Actions: a zip whose SHA-256 does not match, from the cache too, is never installed and fails the job (for a cache entry, with the `gh cache delete` command); the cache key holds the start of the SHA-256. The job fails when `@gatling.io/cli` is no longer the version of the bundle in the workflow (3.16.102), until the version and the SHA-256 in its Gatling steps follow it; job tests checks the same on pull requests, after the tests, so a Dependabot or Renovate bump fails before it is merged. It also fails when `GATLING_HOME` is set to anything other than `~/.gatling`. Dependabot and Renovate send the `@gatling.io/*` updates in a pull request of their own (group `gatling`), with any CI.
- With the screenshot comparison and GitHub Actions: once the baselines are committed, set the repository variable `VISUAL_REQUIRE_BASELINES` to `true` (or `1`, `yes`, in any case), so that a run that finds no `*-snapshots/` folder fails instead of warning; any value other than these and `false`, `0`, `no` is taken as `false`, with a warning. The job looks for Playwright's default `<spec>-snapshots/` folders: with `snapshotPathTemplate` or `snapshotDir` in `playwright.config.ts`, change the search in its "Look for committed baselines" step. The `visual-baselines` artifact is kept 7 days, like the reports. The README and the visual spec re-record the baselines through the test:visual script (`npm run test:visual -- --update-snapshots=all`).
- The README lists, under "Added by the chosen options", the files of the non-functional, accessibility and infrastructure options and points only to the sections it has; the Quick start, the project tree and the "Put …" hint name only the web or API code the project contains, and the screenshot comparison names the CI artifact with the actual and expected images (`visual-reports` on GitHub Actions, `nonfunctional-reports` on Azure Pipelines). The `compose.yaml` header lists only the fixed image versions of its own services and takes its tag example from the chosen database.
- Only generated files change (`.github/workflows/tests.yml`, README.md, compose.yaml, `.github/dependabot.yml`, renovate.json and the visual spec), plus the catalogVersion string; no version changes. The other CI systems (GitLab CI, CircleCI, Bitbucket Pipelines, Jenkins, Azure Pipelines, TeamCity) are not changed yet: their first perf:gatling run still downloads the bundle without a checksum, and their screenshot comparison fails until baselines are committed.

### Changed

- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Gatling JS** (`gatling-js`): generated output changed (see the notes).
- **Playwright screenshot comparison** (`playwright-visual`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).

## 2026.12.30 - 2026-12-20

Hardening: Playwright 1.66.0 for @playwright/test (Playwright Test, browser tests, APIRequestContext, screenshot comparison with the CI image mcr.microsoft.com/playwright:v1.66.0-noble) and the Playwright server in Docker, and axe-core for Playwright pins playwright-core 1.66.0 (the hold on 1.66.0, R-T10, is lifted); the GitHub Actions workflow no longer keeps the git token after checkout in any job (persist-credentials: false) and keeps uploaded reports 7 days instead of 90, and the Jenkinsfile deletes archived artifacts after 7 days. _(Пункти 31–32: hardening (Playwright 1.66.0, GitHub Actions))_

- Node.js 20 or newer is still enough (engines.node >=20, unchanged). The Playwright 1.66 breaking changes (locator.waitForFunction, aria snapshots, the default cookie path) do not touch generated code; screenshot baselines recorded in the v1.65.2 image may need to be re-recorded once (Chromium 160).
- BrowserStack lists Playwright up to 1.65, TestMu AI publishes no list of supported Playwright versions and Azure Playwright Workspaces documents only a minimum (1.50): cloud runs there may not start until the service supports 1.66.
- GitHub Actions artifacts of earlier runs keep their 90-day retention; delete them by hand if they may hold tokens. Jenkins keeps the artifacts of the last successful and last stable build, and JUnit results (with test output) live as long as the build (up to 30 builds), not 7 days.

### Changed

- **Playwright APIRequestContext** (`playwright-request`): 1.65.2 → 1.66.0.
- **Playwright server (Docker)** (`playwright-server`): 1.65.2 → 1.66.0.
- **Playwright Test** (`playwright-test`): 1.65.2 → 1.66.0.
- **Playwright screenshot comparison** (`playwright-visual`): 1.65.2 → 1.66.0.
- **Playwright browser tests** (`playwright-web`): 1.65.2 → 1.66.0.

## 2026.12.29 - 2026-12-20

Fixed: the DRM note of the Media preset named only Playwright's bundled Chromium as a limit. It now maps Widevine, PlayReady and FairPlay to the browsers and devices that play them and says that Playwright's WebKit build cannot replace Safari for DRM; the WebKit recommendation says so too. The GitHub metrics of TestRail (trcli) now use its renamed repository. _(fix: preset wording, githubRepo renames)_

- Only the README.md of projects generated with the Media preset changes (Domain notes and the WebKit reason), plus the catalogVersion string. The repository rename affects only the GitHub metrics shown in the wizard.

## 2026.12.28 - 2026-12-20

Two more starters for TypeScript, as in the Java catalog: Web with non-functional checks (axe-core, Playwright screenshot comparison and Gatling JS) and Web with containers and infrastructure (Docker, a Playwright server, Keycloak and HashiCorp Vault), each one a harness combo that builds and tests exactly that selection. _(TS starters parity)_

- Gatling JS stands in for the Gatling of the Java starter (the same engine and HTML report); its first perf:gatling run downloads the Gatling bundle with its own GraalVM (about 400 MB); the licence terms of that Oracle GraalVM runtime are NOT VERIFIED, so check them before you run it, also in CI. The infrastructure starter has no API client and runs the web tests in the default browser (Chromium); the Playwright request client or more browsers are one click away. HashiCorp Vault is BUSL-1.1; OpenBao is its MPL-2.0 fork.

### Added

- Starter `web-infrastructure`.
- Starter `web-nonfunctional`.

## 2026.12.27 - 2026-12-15

Domain presets for TypeScript: the fourteen domains of the Java catalog (Medical, Health & Fitness, Finance, Insurance, Automotive, Sport betting, E-commerce, Telecom, Government, Media, Gaming, EdTech, Logistics, Travel) pre-select their TypeScript options and write Domain notes into the README, each one a harness combo. _(plan 7i1b)_

- Java options without a TypeScript counterpart in the catalog (Appium, Prowide, Bouncy Castle, Awaitility) are not recommended; the notes name the Node.js way instead (expect.poll and toPass for polling, node:crypto for cryptography). The counterparts of axe, Gatling, ZAP, visual comparison, OWASP Dependency-Check and HashiCorp Vault (axe-playwright, gatling-js, zap, playwright-visual, dependency-audit, hashicorp-vault; 2026.12.13 and 2026.12.14) are not recommended by the presets yet.

### Added

- Domain preset `automotive`.
- Domain preset `ecommerce`.
- Domain preset `edtech`.
- Domain preset `finance`.
- Domain preset `gaming`.
- Domain preset `government`.
- Domain preset `health-fitness`.
- Domain preset `insurance`.
- Domain preset `logistics`.
- Domain preset `media`.
- Domain preset `medical`.
- Domain preset `sport-betting`.
- Domain preset `telecom`.
- Domain preset `travel`.

## 2026.12.26 - 2026-12-15

Starters for TypeScript: Web UI + API, API only, Minimal, API + database, Hardware QAT and API and protocols set every step at once on the wizard's first screen, each one a harness combo that builds and tests exactly that selection. _(plan 7i1a)_

- The Java starters BDD with Cucumber, Mobile + API and TestNG + Selenium have no TypeScript counterpart (BDD, mobile and TestNG are outside the TypeScript catalog; Selenium has been in it since 2026.12.11). The Infrastructure and Non-functional testing steps reached the TypeScript catalog in 2026.12.13 and 2026.12.14; TypeScript starters for them, like the Java web starters with non-functional checks and with infrastructure, are not added yet.

### Added

- Starter `api-db`.
- Starter `api-only`.
- Starter `hardware-qat`.
- Starter `minimal`.
- Starter `protocols`.
- Starter `web-api`.

## 2026.12.25 - 2026-12-15

Stricter and faster code checks in the Code quality step: the strict type-checked rules of typescript-eslint, Biome (lint and format in one tool, instead of ESLint and Prettier), Knip (unused files, exports and dependencies) and a Husky + lint-staged pre-commit hook. _(plan 7f1d2)_

- Biome excludes ESLint and Prettier. The new group Git hooks holds Husky + lint-staged, which needs ESLint, Prettier or Biome: before every commit lint-staged fixes and checks the staged files (after the Gitleaks scan when Gitleaks is chosen). lint-staged 17 needs Node.js 22.22.1 or later, so Node.js 22 gets lint-staged 16. With Yarn the postinstall script turns the hook on, because Yarn does not run prepare.

### Added

- **Biome** (`biome`), step `quality`: 2.6.11.
- **Strict type-checked lint rules** (`eslint-strict`), step `quality`: 8.75.0.
- **Husky + lint-staged** (`husky`), step `quality`: 9.1.7.
- **Knip** (`knip`), step `quality`: 6.55.0.

## 2026.12.24 - 2026-12-15

Dependency updates, secret scanning and Sonar in the Code quality step: Dependabot or Renovate, Gitleaks (a pre-commit hook and a CI job) and SonarQube Server / SonarQube Cloud (the SonarScanner for npm and a CI job). _(plan 7f1d1)_

- The step now groups its options: checks (ESLint, Prettier), dependency updates, the analysis platform and secret scanning. The Sonar and secret-scan jobs run in each of the seven CI systems with the CI's test trigger (GitHub Actions, Azure Pipelines and GitLab: pull requests and manual runs; Bitbucket: pull requests; CircleCI: every push; Jenkins and TeamCity: every build or commit), never on the nightly run; the Sonar job skips the analysis until the SONAR_TOKEN secret exists. Dependabot needs the GitHub host.

### Added

- **Dependabot** (`dependabot`), step `quality`: n/a.
- **Gitleaks** (`gitleaks`), step `quality`: 8.30.1.
- **Renovate** (`renovate`), step `quality`: n/a.
- **SonarQube Server / SonarQube Cloud** (`sonar`), step `quality`: 5.1.0.

## 2026.12.23 - 2026-12-15

Cloud storage and mail in the Utilities step: Amazon S3 (AWS SDK v3), the MinIO client, Azure Blob Storage, Google Cloud Storage, Nodemailer and Mailpit, each with an example spec. _(plan 7f1c2)_

- The service tests are tagged @docker and run through test:docker against containers: RustFS as the S3-compatible server (MinIO no longer publishes server images), Azurite, fake-gcs-server and Mailpit. Without Docker they are skipped. The smoke examples need no service. Mailpit is the test mail server (the analog of GreenMail); Nodemailer sends the mail (the analog of Angus Mail).

### Added

- **AWS SDK for JavaScript v3 (Amazon S3)** (`aws-sdk-s3`), step `utilities`: 3.1189.0.
- **Azure Blob Storage** (`azure-storage-blob`), step `utilities`: 12.34.0.
- **Google Cloud Storage** (`google-cloud-storage`), step `utilities`: 9.0.0.
- **Mailpit** (`mailpit`), step `utilities`: 1.35.1.
- **MinIO client** (`minio`), step `utilities`: 8.0.7.
- **Nodemailer** (`nodemailer`), step `utilities`: 10.6.6.

## 2026.12.22 - 2026-12-15

A Utilities step: lodash, Day.js, cheerio, pdf.js, jose, ssh2, Mock Service Worker and Sinon, each with an example spec, and the built-in helpers (expect.poll and toPass, retries, node:crypto, node:fs/promises) listed read-only. _(plan 7f1c1)_

- The examples need no service: the PDF is built in code and SSH runs against an in-process server. The install scripts of ssh2 and cpu-features never run. pdf.js needs Node.js 22.13 or later and MSW 22.12 or later; MSW intercepts every call of the test process, the request fixture included, but not the browser.

### Added

- Wizard step `utilities`.
- **cheerio** (`cheerio`), step `utilities`: 1.2.0.
- **Day.js** (`dayjs`), step `utilities`: 1.11.23.
- **jose (JWT, JWS, JWE)** (`jose`), step `utilities`: 6.3.1.
- **lodash** (`lodash`), step `utilities`: 4.18.1.
- **Mock Service Worker (MSW)** (`msw`), step `utilities`: 3.0.10.
- **pdf.js (pdfjs-dist)** (`pdfjs-dist`), step `utilities`: 6.5.438.
- **Sinon.JS** (`sinon`), step `utilities`: 22.1.0.
- **ssh2** (`ssh2`), step `utilities`: 1.17.0.

## 2026.12.21 - 2026-12-15

A Hardware / QAT step: device clients and in-process simulators for Modbus TCP, MQTT, OPC UA, SNMP, SCPI and serial ports, and a QAT core (limits with pass, marginal and fail, every measurement collected before the verdict, JSON evidence) the procedures share. _(plan 7f1b)_

- The examples run against local simulators, so no device is needed. serialport has prebuilt native bindings; pnpm and Yarn block its build script and the prebuilds still load. MQTT (Aedes) needs Node.js 22.19 or later and OPC UA 22.13 or later.

### Added

- Wizard step `hardware`.
- **Modbus TCP (modbus-serial)** (`modbus-serial`), step `hardware`: 8.0.25.
- **MQTT (MQTT.js)** (`mqtt`), step `hardware`: 5.17.0.
- **SNMP (net-snmp)** (`net-snmp`), step `hardware`: 3.29.3.
- **OPC UA (node-opcua)** (`node-opcua`), step `hardware`: 2.193.0.
- **SCPI over TCP (generated)** (`scpi-socket`), step `hardware`: n/a.
- **Serial ports (serialport)** (`serialport`), step `hardware`: 13.0.0.

## 2026.12.20 - 2026-12-15

A Patterns step: it describes the patterns every project uses (Page Object, fixtures, Service Object, test isolation, one configuration module, reporters) and offers architecture decision records in docs/adr/, AGENTS.md (with CLAUDE.md) for AI coding agents and an Object Mother (UserMother) for named test users. _(plan 7f1a)_

- The new options add no package. ADRs and AGENTS.md are on by default; AGENTS.md follows the package manager and the layout and stays under 8 KiB. UserMother builds on Fishery, else on Faker, else on the run id alone.

### Added

- Wizard step `patterns`.
- **Architecture decision records (ADRs)** (`adr`), step `patterns`: n/a.
- **AGENTS.md for coding agents** (`agents-md`), step `patterns`: n/a.
- **Object Mother** (`object-mother`), step `patterns`: n/a.

## 2026.12.19 - 2026-12-15

Xray, Zephyr Scale, TestRail and Azure Test Plans in the Test management step: Playwright writes test-results/junit.xml with the annotations of a test as properties, which the GitHub Actions workflow imports into Xray, Zephyr Scale or TestRail; the Azure Test Plans reporter publishes the results of the linked test cases to a test run when AZURE_TEST_PLAN_ID is set. _(plan 7e4)_

- Xray, Zephyr Scale and TestRail add no package: a test links to Xray with the test_key and requirements annotations, to TestRail with test_id (trcli 1.16.1, --case-matcher property) and to Zephyr Scale by the case key at the start of the test name. The JUnit report is written even without a CI.
- Azure Test Plans uses @alex_neo/playwright-azure-reporter 1.23.0 and the TestCase annotation; Azure Pipelines signs in with the job access token (System.AccessToken) and takes the test plan from the testPlan parameter, other CI servers use a personal access token.

### Added

- **Azure Test Plans** (`azure-test-plans`), step `tms`: 1.23.0.
- **TestRail** (`testrail`), step `tms`: n/a.
- **Xray** (`xray`), step `tms`: n/a.
- **Zephyr Scale** (`zephyr-scale`), step `tms`: n/a.

## 2026.12.18 - 2026-12-14

ReportPortal and test management: the ReportPortal agent sends the results to a launch when RP_ENABLE=true, the Qase reporter sends them to a Qase test run when QASE_MODE is not off, and Allure TestOps receives allure-results/ from allurectl in the CI; a new step "Test management" holds Qase and Allure TestOps. _(plan 7e3)_

- Without RP_ENABLE=true the ReportPortal agent is not loaded, so the tests run without a server; with it, a missing RP_ENDPOINT, RP_API_KEY or RP_PROJECT stops the run at start. REPORTPORTAL_CLIENT_JS_NO_ANALYTICS=true switches off the Google Analytics event that the ReportPortal client sends when a launch starts.
- playwright-qase-reporter is pinned to 2.10.0: 2.11.0 depends on qase-javascript-commons ~2.13.0, which is not published. The reporter is added only when QASE_MODE is report or testops, because in the off mode it still prints a line for every test.
- Allure TestOps needs allure-playwright (Reports step); the GitHub Actions workflow installs allurectl 2.24.3 and runs the tests through allurectl watch once the ALLURE_TOKEN secret exists.

### Added

- Wizard step `tms`.
- **Allure TestOps** (`allure-testops`), step `tms`: n/a.
- **Qase** (`qase`), step `tms`: 2.10.0.
- **ReportPortal** (`reportportal`), step `reports`: 5.5.0.

## 2026.12.17 - 2026-12-14

Configuration layers and winston: envalid checks the environment variables at start and lists all wrong ones at once, node-config and convict read config/<env>.json (the non-secret settings per environment, read after the environment variables and before the defaults), and winston writes the same JSON logs as pino to the console and test-results/logs/. _(plan 7e2)_

- The lookup order of a setting is the environment variable, then .env.<env> (with dotenv, which loads it into the environment), then config/<env>.json (with node-config or convict), then the default; .env.<env> keeps only the credentials when a config file is chosen. node-config and convict exclude each other.
- convict validates config/<env>.json strictly: an unknown key or a wrong format (a port outside 0-65535) fails at start with the key; it reads neither process.env nor the command line, so the order above holds.
- winston writes every line synchronously to test-results/logs/<process id>.log, because its File transport loses the last lines when a Playwright worker exits; the Logger API (logger, componentLogger, child) is the one of pino.

### Added

- **convict** (`convict`), step `config`: 6.2.5.
- **envalid** (`envalid`), step `config`: 9.0.0.
- **node-config** (`node-config`), step `config`: 5.0.1.
- **winston** (`winston`), step `logging`: 3.19.0.

## 2026.12.16 - 2026-12-14

Test data files and factories: JSON, YAML (yaml), CSV (csv-parse) and Excel (read-excel-file) readers of the users of testdata/<env>/ with a data-driven example that runs one test per user, and Fishery factories (users and orders with overrides, lists, associations, transient parameters and an afterBuild hook) that start from Faker's newUser() when Faker is chosen. _(plan 7e1)_

- Every environment has its own testdata/<env>/ folder at the project root, also in a multi-module project; ENV selects the folder. A missing file fails with its path, a user without id, name or email with the file and the row.
- Excel needs no workbook in the repository: writeWorkbook (src/data/workbook.ts, fflate 0.8.4) writes a one-sheet .xlsx of text cells, and the example writes the workbook it then reads. read-excel-file is pinned to 9.3.26: 9.3.28 is younger than the three-day release-age gate of Yarn and pnpm.
- Fishery ids start with the run id of src/config/env.ts (RUN_ID) and a random part of the worker process, so parallel workers never build the same id; without Faker the user factory builds its values from the Fishery sequence.

### Added

- **CSV test data (csv-parse)** (`data-csv`), step `data`: 7.0.3.
- **Excel test data (read-excel-file)** (`data-excel`), step `data`: 9.3.26.
- **JSON test data** (`data-json`), step `data`: n/a.
- **YAML test data (yaml)** (`data-yaml`), step `data`: 2.9.1.
- **Fishery (test data factories)** (`fishery`), step `data`: 2.4.0.

## 2026.12.15 - 2026-12-14

Prisma ORM for PostgreSQL, MySQL, MariaDB, SQL Server and SQLite: a schema.prisma and SQL migrations per provider, a client generated on every install (postinstall, db:generate) that reaches the database through the driver adapter of the URL scheme, and prisma migrate deploy for the migrations. With the examples it comes with a users model and migration and the users checks on a SQLite file and, with Testcontainers, on every chosen database but Oracle in a container. _(plan 7d4)_

- Prisma 7.10.1 (prisma, @prisma/client and the driver adapters) has no Oracle adapter: openPrisma rejects oracle:// URLs and the wizard warns when Oracle is chosen. The generated clients go to src/db/prisma/generated/, which git and ESLint ignore. The SQLite adapter takes the catalog's better-sqlite3 through an override (pinDependencies); @prisma/engines and prisma may run their install scripts.
- The Prisma CLI takes its own URLs: prismaCliUrl turns mariadb:// into mysql://, mssql:// into a sqlserver:// string (encrypt=false trusts the certificate, as the client does) and sqlite: into a file: URL with the absolute path.

### Added

- **Prisma ORM** (`prisma`), step `db`: 7.10.1.
- **Prisma driver adapter for SQL Server** (`prisma-mssql`), step `db`: 7.10.1 (hidden companion option).
- **Prisma driver adapter for MySQL and MariaDB** (`prisma-mysql`), step `db`: 7.10.1 (hidden companion option).
- **Prisma driver adapter for PostgreSQL** (`prisma-postgresql`), step `db`: 7.10.1 (hidden companion option).
- **Prisma driver adapter for SQLite** (`prisma-sqlite`), step `db`: 7.10.1 (hidden companion option).

## 2026.12.14 - 2026-12-14

Non-functional checks: axe accessibility scans and Playwright screenshot comparison as tagged runs; k6, Gatling JS and Artillery load tests; Lighthouse audits through the installed browser; the ZAP baseline scan in Docker; the package manager's audit with OSV-Scanner in CI; Toxiproxy fault injection with Testcontainers. Each tool runs from its own package.json script, with a demo scenario against the demo application when the examples are chosen. _(plan 7f2)_

### Added

- Wizard step `nonfunctional`.
- **Artillery** (`artillery`), step `nonfunctional`: 2.0.34.
- **axe-core for Playwright** (`axe-playwright`), step `nonfunctional`: 4.14.1.
- **Dependency audit (package manager and OSV-Scanner)** (`dependency-audit`), step `nonfunctional`: 2.7.1.
- **Gatling JS** (`gatling-js`), step `nonfunctional`: 3.16.102.
- **Grafana k6** (`k6`), step `nonfunctional`: 2.4.0.
- **Lighthouse** (`lighthouse`), step `nonfunctional`: 13.8.0.
- **Playwright screenshot comparison** (`playwright-visual`), step `nonfunctional`: 1.65.2.
- **Toxiproxy (Testcontainers)** (`toxiproxy`), step `nonfunctional`: 2.13.0.
- **ZAP (dynamic security scan)** (`zap`), step `nonfunctional`: 2.17.1.

## 2026.12.13 - 2026-12-14

Infrastructure step: Docker or Podman files (a Dockerfile on the Playwright image of the project's version, a compose file with the chosen databases and brokers in profiles), a Playwright server, cloud browsers (BrowserStack, Sauce Labs, TestMu AI, Azure Playwright Workspaces), identity providers (Keycloak, Auth0, Okta, Microsoft Entra ID, any OIDC provider) through one fetch-based token client, and secrets from HashiCorp Vault and AWS Secrets Manager. With the examples Keycloak, the Playwright server, Vault and LocalStack run in containers in the @docker tests; the paid services have @cloud tests that skip themselves without credentials. _(plan 7h)_

### Added

- Wizard step `infrastructure`.
- **OIDC token client** (`auth-client`), step `infrastructure`: n/a (hidden companion option).
- **Auth0** (`auth0`), step `infrastructure`: n/a.
- **AWS Secrets Manager** (`aws-secrets-manager`), step `infrastructure`: 3.1189.0.
- **Azure Playwright Workspaces** (`azure-playwright`), step `infrastructure`: 1.1.6.
- **BrowserStack Automate** (`browserstack-web`), step `infrastructure`: 1.81.8.
- **Docker (Dockerfile + Compose)** (`docker`), step `infrastructure`: n/a.
- **Microsoft Entra ID** (`entra-id`), step `infrastructure`: n/a.
- **Generic OIDC provider** (`generic-oidc`), step `infrastructure`: n/a.
- **HashiCorp Vault** (`hashicorp-vault`), step `infrastructure`: 2.2.2.
- **Keycloak** (`keycloak`), step `infrastructure`: 26.8.2.
- **Okta** (`okta`), step `infrastructure`: n/a.
- **Playwright server (Docker)** (`playwright-server`), step `infrastructure`: 1.65.2.
- **Podman** (`podman`), step `infrastructure`: n/a.
- **Sauce Labs** (`sauce-labs-web`), step `infrastructure`: n/a.
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`), step `infrastructure`: n/a.

## 2026.12.11 - 2026-12-14

Test runners and web engines: Vitest 5 and Jest 30 run the API, database, protocol and Testcontainers examples through a Playwright-style test API (src/fixtures.ts), with the same test, test:smoke and test:docker scripts; WebdriverIO and Selenium WebDriver (BROWSER picks Chrome, Edge or Firefox) and Stagehand, Browserbase's AI browser automation whose @ai tests run only through test:ai, work in any runner. With Vitest or Jest the options that need Playwright Test are unavailable, with the reason. _(plan 7g)_

- Vitest needs vite (8.4.2, a required peer that pnpm and Yarn do not install by themselves); Jest runs as native ES modules with Node's type stripping (no ts-jest, which needs TypeScript below 6), so enum, namespace and decorators are not supported. Tests a tag filter leaves out are reported as skipped (Vitest) or pending (Jest); without Docker, Jest's @docker suites fail instead of skipping.
- The WebDriver engines and Stagehand exclude the Playwright browser projects. Stagehand loads an unpacked extension, which a managed Edge or Chrome may forbid (then set STAGEHAND_BROWSER_PATH); its @ai tests cost LLM tokens and the CI does not run them.

### Added

- **Jest** (`jest`), step `runner`: 30.5.2.
- **Selenium WebDriver** (`selenium-webdriver`), step `web`: 4.55.0.
- **Stagehand (AI browser automation)** (`stagehand`), step `web`: 4.5.0.
- **Playwright-style test API for Vitest and Jest** (`test-adapter`), step `runner`: 1 (hidden companion option).
- **Vitest** (`vitest`), step `runner`: 5.1.2.
- **WebdriverIO** (`webdriverio`), step `web`: 10.2.0.

## 2026.12.10 - 2026-12-14

Catalog tooling for npm: GitHub and npm metrics (weekly downloads) and build time per package manager for the wizard; the freshness bot, fb status and fb metrics check the npm registry. _(plan 7i2)_

- metrics.json: stars, last push and latest release of every package repository, and weekly npm downloads of every package.
- build-time.json: dependency install plus the first smoke run per complexity level, measured by the harness for npm, pnpm and Yarn.

## 2026.12.9 - 2026-12-14

ORMs: Drizzle ORM (typed queries on a schema per dialect, SQL migrations written by drizzle-kit) for PostgreSQL, MySQL, MariaDB, SQL Server and SQLite, and TypeORM (EntitySchema entities, migration classes) for every SQL database; the URL scheme selects the driver. With the examples each comes with a users migration and the users checks on SQLite in memory and, with Testcontainers, on every chosen database it supports in a container. _(plan 7d3)_

- Drizzle is pinned to 1.0.0-rc.6 (drizzle-orm and drizzle-kit): the stable 0.x line has no drivers for node-mssql and node:sqlite. It has no Oracle dialect: openDrizzle rejects oracle:// URLs and the wizard warns when Oracle is chosen. The users example rethrows the driver error that Drizzle wraps, so the duplicate checks see the database's message.
- TypeORM 1.1.4 maps the entities with EntitySchema, not decorators: neither Node.js type stripping nor the Playwright runner runs TypeORM's decorators, and nothing needs reflect-metadata. The migration classes are listed in typeOrmOptions and recorded in typeorm_migrations; better-sqlite3 comes automatically for SQLite, and mysql2 for MariaDB (with Drizzle too).

### Added

- **Drizzle ORM** (`drizzle`), step `db`: 1.0.0-rc.6.
- **TypeORM** (`typeorm`), step `db`: 1.1.4.

## 2026.12.8 - 2026-12-14

Query builders and migrations: Knex (openKnex and knex migrations) and Kysely (typed queries, the Kysely Migrator) for the chosen SQL databases, whose URL scheme selects the client or dialect; Umzug runs .ts migrations through the sql tag on every SQL database, node-pg-migrate on PostgreSQL. With the examples each comes with a users migration and the users checks on SQLite in memory and, with Testcontainers, on every chosen database in a container. _(plan 7d2)_

- The drivers that Knex and Kysely need come automatically: tedious for SQL Server (and tarn for Kysely), better-sqlite3 13.2.0 for SQLite (neither has a client for node:sqlite; its prebuilt binary needs no install script), mysql2 for MariaDB with Kysely.
- Kysely has no working Oracle dialect: openKysely rejects oracle:// URLs and the wizard warns when Oracle is chosen. Umzug and node-pg-migrate exclude each other; with either, the users example table comes from the migrations instead of createUsersTable (node-pg-migrate: on PostgreSQL), and the suite checks that applying them again changes nothing.

### Added

- **better-sqlite3** (`better-sqlite3`), step `db`: 13.2.0 (hidden companion option).
- **Knex** (`knex`), step `db`: 3.3.0.
- **Kysely** (`kysely`), step `db`: 0.29.9.
- **mysql2 for MariaDB** (`mariadb-mysql2`), step `db`: 3.26.6 (hidden companion option).
- **node-pg-migrate** (`node-pg-migrate`), step `db`: 9.0.1.
- **tarn** (`tarn`), step `db`: 3.1.2 (hidden companion option).
- **tedious** (`tedious`), step `db`: 20.4.4 (hidden companion option).
- **Umzug (migrations)** (`umzug`), step `db`: 3.8.3.

## 2026.12.7 - 2026-12-14

Databases as in Java, in a new db step: SQL through openDatabase(DB_URL), whose URL scheme selects the driver (PostgreSQL pg, MySQL mysql2, MariaDB, SQL Server mssql, Oracle node-oracledb in Thin mode, SQLite with the built-in node:sqlite), and the sql tag that turns every value into a bind parameter; MongoDB with the official driver; Redis behind one KeyValueStore with ioredis or node-redis; Testcontainers starts each chosen database in a container in the @docker tests. _(plan 7d)_

- The settings DB_URL, MONGODB_URI and REDIS_URL come with the chosen clients; with SQLite, DB_URL defaults to sqlite::memory:, so the example suite runs in every test run without Docker. The error for an unknown URL scheme masks the password.
- The container images are postgres:17-alpine, mysql:8.4, mariadb:11.4, SQL Server 2022, gvenzl/oracle-free:23-slim-faststart, mongo:8.0 and redis:7-alpine; the SQL Server and Oracle images are about 1 GB each. SQLite on Node.js 22 needs 22.13 or later and prints an ExperimentalWarning for node:sqlite.
- The wizard steps after protocols move one place down (assertions is now step 9).

### Added

- Wizard step `db`.
- **Redis (ioredis)** (`ioredis`), step `db`: 6.1.1.
- **MariaDB (MariaDB Connector/Node.js)** (`mariadb`), step `db`: 3.5.5.
- **MongoDB (Node.js driver)** (`mongodb`), step `db`: 7.10.0.
- **SQL Server (node-mssql)** (`mssql`), step `db`: 12.8.4.
- **MySQL (mysql2)** (`mysql`), step `db`: 3.26.6.
- **Redis (node-redis)** (`node-redis`), step `db`: 6.4.0.
- **Oracle Database (node-oracledb)** (`oracle`), step `db`: 26.1.0.
- **PostgreSQL (node-postgres)** (`postgresql`), step `db`: 8.23.1.
- **SQLite (node:sqlite)** (`sqlite`), step `db`: n/a.
- **Testcontainers** (`testcontainers`), step `db`: 12.2.2.
- **Testcontainers MariaDB module** (`testcontainers-mariadb`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers MongoDB module** (`testcontainers-mongodb`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers SQL Server module** (`testcontainers-mssql`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers MySQL module** (`testcontainers-mysql`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers Oracle Database Free module** (`testcontainers-oracle`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers PostgreSQL module** (`testcontainers-postgresql`), step `db`: 12.2.2 (hidden companion option).
- **Testcontainers Redis module** (`testcontainers-redis`), step `db`: 12.2.2 (hidden companion option).

## 2026.12.6 - 2026-12-14

Message brokers as in Java: Kafka (the Confluent client @confluentinc/kafka-javascript) and RabbitMQ (amqplib) in a new group of the protocols step; smoke tests check the message mapping without a broker, and the @docker tests start a real broker with Testcontainers through the new script test:docker. _(plan 7c3)_

- test and test:smoke leave the @docker tests out, and they skip themselves when Docker is not running; the CI does not run them. With them, ESLint allows the conditional test.skip of Playwright.
- The install script of the Kafka client (it fetches the prebuilt librdkafka) is allowed for npm, pnpm and Yarn; those of the Testcontainers dependencies never run. Testcontainers 12 asks for Node.js 22.22 or newer.

### Added

- **Apache Kafka (Confluent client)** (`kafka`), step `protocols`: 1.11.1.
- **RabbitMQ (amqplib)** (`rabbitmq`), step `protocols`: 2.4.4.

## 2026.12.5 - 2026-12-14

Protocols as in Java, without Docker: GraphQL (graphql-request), gRPC (grpc-js), Protobuf (protobufjs), Avro (avsc), WebSocket (ws and Playwright's routeWebSocket in the browser), SOAP (node-soap), FHIR (fhir-kit-client) and HLS/DASH manifests (m3u8-parser, mpd-parser), in a new step protocols; each example test runs against an in-process server or a local file, so no network is needed. _(plan 7c2)_

- Multi-module projects get the modules framework-protocols (src/protocols) and protocols-tests; the browser WebSocket mock goes to the UI module and needs Playwright for the web.
- The install script of protobufjs that @grpc/proto-loader pulls in never runs (npm allowScripts, pnpm allowBuilds). Kafka and RabbitMQ follow with Testcontainers in plan 7c3.

### Added

- Wizard step `protocols`.
- **Avro (avsc)** (`avsc`), step `protocols`: 5.7.9.
- **FHIR (fhir-kit-client)** (`fhir-kit-client`), step `protocols`: 2.0.3.
- **GraphQL (graphql-request)** (`graphql-request`), step `protocols`: 7.4.0.
- **gRPC (grpc-js)** (`grpc-js`), step `protocols`: 1.14.7.
- **WebSocket in the browser (Playwright)** (`playwright-websocket`), step `protocols`: n/a.
- **Protobuf (protobufjs)** (`protobufjs`), step `protocols`: 8.8.1.
- **SOAP (soap)** (`soap`), step `protocols`: 1.14.2.
- **Streaming manifests (m3u8-parser, mpd-parser)** (`streaming-manifests`), step `protocols`: 7.2.1.
- **WebSocket (ws)** (`ws`), step `protocols`: 8.23.2.

## 2026.12.4 - 2026-12-14

API clients as in Java: fetch (built into Node.js), SuperTest, PactumJS, Pact consumer contracts and a typed OpenAPI client (openapi-typescript and openapi-fetch) with the api:types scripts, each with an example test against the demo API. _(plan 7c)_

- Runtime clients that the framework code imports (SuperTest, PactumJS, openapi-fetch) are dependencies; Pact and openapi-typescript are devDependencies.
- openapi-typescript 7 declares a TypeScript 5 peer: npm overrides and pnpm settings let it use the project TypeScript 6; Yarn only warns (YN0060). The install script of @scarf/scarf (a Pact dependency) never runs.

### Added

- **fetch (Node.js)** (`fetch`), step `api`: n/a.
- **OpenAPI types (openapi-typescript, openapi-fetch)** (`openapi`), step `api`: 7.13.0.
- **Pact JS** (`pact`), step `api`: 17.1.4.
- **PactumJS** (`pactum`), step `api`: 3.9.1.
- **Supertest** (`supertest`), step `api`: 7.3.2.

## 2026.12.3 - 2026-12-14

Multi-module projects: the framework and the tests as workspace packages (npm and Yarn workspaces, pnpm-workspace.yaml), modules framework-core, framework-ui, framework-api and ui-tests, api-tests, e2e-tests as in Java, module renames, and an end-to-end example that creates a user through the API and logs in with the browser. _(plan 7b2)_

- The structure stays single-module by default; choose Multi-module on the Project step.

## 2026.12.2 - 2026-12-14

Package managers, Node.js 26 and browsers: pnpm or Yarn instead of npm (through Corepack), Node.js 26 LTS, the Browsers step (Chromium, Microsoft Edge, Firefox, WebKit as Playwright projects) and package-manager-neutral option texts. _(plan 7b)_

### Added

- Wizard step `browsers`.
- Wizard step `buildtool`.
- **Chromium / Chrome** (`chrome`), step `browsers`: n/a.
- **Microsoft Edge** (`edge`), step `browsers`: n/a.
- **Firefox (Playwright)** (`firefox`), step `browsers`: n/a.
- **Node.js 26 LTS** (`node-26`), step `build`: 26.
- **pnpm** (`pnpm`), step `buildtool`: 12.29.0.
- **WebKit (Playwright)** (`webkit`), step `browsers`: n/a.
- **Yarn** (`yarn`), step `buildtool`: 4.19.0.

## 2026.12.1 - 2026-12-12

First TypeScript catalog: Node.js 22/24, Playwright Test with web and API tests, schema validation, test data, configuration, logging, reports, code quality, four code hosts, seven CIs and tutorials. _(plan 7a)_

- Single-project structure only; presets and starters come in a later release.

### Added

- Wizard step `api`.
- Wizard step `assertions`.
- Wizard step `build`.
- Wizard step `ci`.
- Wizard step `config`.
- Wizard step `data`.
- Wizard step `learning`.
- Wizard step `logging`.
- Wizard step `quality`.
- Wizard step `reports`.
- Wizard step `runner`.
- Wizard step `vcs`.
- Wizard step `web`.
- **Ajv** (`ajv`), step `assertions`: 8.20.0.
- **Allure Report (allure-playwright)** (`allure-playwright`), step `reports`: 3.16.0.
- **Axios** (`axios`), step `api`: 1.22.0.
- **Azure Pipelines** (`azure-pipelines`), step `ci`: n/a.
- **Azure DevOps Repos** (`azure-repos`), step `vcs`: n/a.
- **Bitbucket Cloud** (`bitbucket`), step `vcs`: n/a.
- **Bitbucket Pipelines** (`bitbucket-pipelines`), step `ci`: n/a.
- **CircleCI** (`circleci`), step `ci`: n/a.
- **dotenv** (`dotenv`), step `config`: 18.0.10.
- **ESLint + typescript-eslint** (`eslint`), step `quality`: 10.16.0.
- **Faker (@faker-js/faker)** (`faker`), step `data`: 10.6.0.
- **GitHub** (`github`), step `vcs`: n/a.
- **GitHub Actions** (`github-actions`), step `ci`: n/a.
- **GitLab** (`gitlab`), step `vcs`: n/a.
- **GitLab CI/CD** (`gitlab-ci`), step `ci`: n/a.
- **Jenkins (declarative pipeline)** (`jenkins`), step `ci`: 2.580.3.
- **Monocart Reporter** (`monocart-reporter`), step `reports`: 2.15.1.
- **Node.js 22 LTS** (`node-22`), step `build`: 22.
- **Node.js 24 LTS** (`node-24`), step `build`: 24.
- **pino** (`pino`), step `logging`: 10.4.0.
- **Playwright APIRequestContext** (`playwright-request`), step `api`: 1.65.2.
- **Playwright Test** (`playwright-test`), step `runner`: 1.65.2.
- **Playwright browser tests** (`playwright-web`), step `web`: 1.65.2.
- **Prettier** (`prettier`), step `quality`: 3.10.2.
- **TeamCity (Kotlin DSL)** (`teamcity`), step `ci`: 2026.03.
- **Tutorial in English** (`tutorial-en`), step `learning`: n/a.
- **Tutorial in Ukrainian** (`tutorial-uk`), step `learning`: n/a.
- **Zod** (`zod`), step `assertions`: 4.6.7.
