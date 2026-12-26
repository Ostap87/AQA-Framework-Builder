# Changelog: Python catalog

All notable changes to the Python catalog of AQA Framework Builder (`catalog/python`), newest first. The
format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar
versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records
its catalog version in `framework-builder.json`.

Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status
and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are
described by the summaries and notes only.

Generated from `changelog.yaml` (which also has the Ukrainian texts) by `npm run catalog:changelog`; do not
edit this file by hand.

## 2026.12.21 - 2026-12-26

Python: the values of SECRET_VARIABLES (the secrets of the chosen options) are masked in everything the Qase and ReportPortal clients send, in the reasons of xfail and in collection errors; Qase no longer gets Playwright traces. _(plan v5: secrets in the reports)_

- Existing projects: qase-pytest read the exception itself, not the masked pytest report, so a secret in the text of a failed test could reach Qase. Take over infra/redact.py, infra/client_redaction.py and the two lines of conftest.py (pytest_plugins, final_redaction). If earlier results in Qase or ReportPortal show a secret, delete them and replace the secret. A Playwright trace holds the request headers (tokens) and the typed passwords: take over the fixture _no_playwright_traces_in_qase of conftest.py and send_playwright_traces of config/env.py; SEND_PLAYWRIGHT_TRACES=true sends the traces as before.
- MongoDB is now marked as an option with a restrictive licence: the driver is Apache-2.0, but the MongoDB server and the mongo:8.0 image are under SSPL-1.0, which is not OSI-approved. The generated code is the same. The documentation links of Authlib and axe-core for Playwright lead to pages that exist again.

### Changed

- **OIDC token client** (`auth-client`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Playwright Workspaces** (`azure-playwright`): generated output changed (see the notes).
- **BrowserStack Automate** (`browserstack-web`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **MongoDB (PyMongo)** (`mongodb`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).
- **Sauce Labs** (`sauce-labs-web`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`): generated output changed (see the notes).

## 2026.12.20 - 2026-12-26

New option pytest-check in the Assertions step: soft assertions for pytest, with the secrets of environment variables masked in failed checks. _(plan v5: pytest-check)_

### Added

- **pytest-check** (`pytest-check`), step `assertions`: 3.2.0.

## 2026.12.19 - 2026-12-26

Python: the Xray and Zephyr Scale commands of the README run in a subshell, so set -e does not stay in the terminal. _(plan v5: leftovers)_

### Changed

- **Xray** (`xray`): generated output changed (see the notes).
- **Zephyr Scale** (`zephyr-scale`): generated output changed (see the notes).

## 2026.12.18 - 2026-12-26

Generated GitLab CI, Azure Pipelines, Jenkins, TeamCity, CircleCI and Bitbucket Pipelines configurations check the container files (docker compose config, docker build) nightly and on manual runs, and all but Bitbucket run the docker tests when RUN_DOCKER_TESTS is true, never for a pull request. The results of a pull request no longer go to Qase or ReportPortal in these systems. _(plan v5: Docker checks in the other CI systems, results of pull requests)_

### Changed

- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **Qase** (`qase`): generated output changed (see the notes).
- **ReportPortal** (`reportportal`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).

## 2026.12.17 - 2026-12-25

Generated CI: GitLab keeps artifacts 7 days instead of 14. _(plan h2: test management uploads and GitLab artifacts)_

- GitLab CI/CD keeps the artifacts (reports, logs) 7 days instead of 14; change `expire_in` to keep them longer.
- No versions change.

### Changed

- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).

## 2026.12.16 - 2026-12-25

Generated CI: the gitleaks `secrets` job gets a 10-minute timeout in every CI system, and every GitHub Actions job now has a timeout. The Jenkins nightly run builds only `main`. The GitHub Actions test job writes the JUnit counts and up to 30 failed tests to the run summary. GitHub Actions and Azure Pipelines run on `ubuntu-24.04` instead of `ubuntu-latest`. The CODEOWNERS files of GitHub, GitLab and Bitbucket also cover the root CI files and `.gitleaks.toml`. Sonar is marked restrictive: its analyzers are under the Sonar Source-Available License v1.0, which is not OSI-approved. This release also records earlier changes that had no entry: a hardened auth client, Testcontainers ports on 127.0.0.1 only, `.env.<ENV>` in the tests container, and two option sets that could not be generated. _(CI backlog: timeouts, nightly on main, test summary, CODEOWNERS, Edge, ubuntu-24.04, licences (C-4, C-5, C-6, C-9, R-6); packages Y and Z)_

- Timeouts: `secrets` 10 minutes (GitHub Actions `timeout-minutes`, GitLab `timeout`, Bitbucket `max-time`, Azure Pipelines `timeoutInMinutes`, CircleCI `timeout 600` around gitleaks, Jenkins `timeout`, TeamCity `executionTimeoutMin`); in GitHub Actions the non-functional job gets 60 minutes and all other jobs 30.
- Jenkins: `cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')`. A Multibranch Pipeline no longer runs the nightly suite on every branch and pull request; it registers the timer of `main` after the first build of `main`, and a Pipeline from SCM (no BRANCH_NAME) still builds nightly.
- The summary step is a Python script of the runner (no third-party action), runs unless the run is cancelled and never fails the job: a report that cannot be read gives a warning and a line in the summary, a directory matching the glob is skipped, and without a report file it says "No JUnit report found". Test names are escaped for Markdown and HTML.
- With pytest-rerunfailures the summary counts the last result of each test and adds a "Reruns" count.
- CODEOWNERS lists `/.gitlab-ci.yml`, `/bitbucket-pipelines.yml`, `/azure-pipelines.yml`, `/Jenkinsfile`, `/.teamcity/` and `/.circleci/` only for the chosen CI. The GitHub header says that code owners need GitHub Pro, Team or Enterprise for a private repository; the GitLab header and option text say that Code Owners is a GitLab Premium/Ultimate feature and has no effect on GitLab Free. Azure Repos has no CODEOWNERS: the README suggests a branch policy with automatically included reviewers for the CI files.
- Microsoft Edge: the hosted Ubuntu images of GitHub Actions and Azure Pipelines already have it, so the jobs install it with Playwright only when `microsoft-edge-stable` is missing; the other browsers are installed as before. With Edge as the only browser of a job they also download the ffmpeg of Playwright, which records videos. Container-based CI systems are unchanged.
- Sonar: the licence note says that the SonarScanner is LGPL-3.0 but the language analyzers it downloads are SSAL v1, the engine of a SonarQube Community Build is LGPL-3.0, and SonarQube Cloud is a freemium hosted service. The option is marked restrictive, like the Oracle driver.
- Starter `web-infrastructure` (plan Y3): it now also selects the Playwright API client (`playwright-request`), and its description says what the smoke run and the Docker run check. A project generated from the same choices is unchanged.
- Behaviour change (plan Y1): endpoints discovered from an https issuer must be https, even on localhost and with AUTH_ALLOW_HTTP=1, and a discovery document with a refused endpoint fails `discovery()` as a whole. A token URL with an @ in its query is refused (percent-encode it as %40); errors and the `repr()` of the settings show a URL only up to its path. AUTH_ALLOW_HTTP accepts 1, true and yes.
- Docker: with a local Docker engine the test containers, Ryuk included, publish their ports on 127.0.0.1 only; with a remote engine nothing changes. The tests container reads `.env.<ENV>` again: a value from the shell or CI wins, the new `compose.env` lists the names it may take, and the README names Docker Compose 2.35 as the minimum.
- Page Object with both Playwright and Selenium, and Object Mother without Faker next to other test data options, can be generated.
- Industry presets (plan Y2): government, media, edtech and medical name the accessibility laws that apply, with their dates, and say what Playwright can and cannot check of DRM; the text reaches README.md of a project made from the preset.
- Apart from the starter and the preset texts, only generated files change; no versions change. In projects with ADRs the version control record has the new GitLab text and the code quality record a new date when Sonar is chosen.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Auth0** (`auth0`): generated output changed (see the notes).
- **AWS SDK for Python (boto3, S3)** (`aws-sdk`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Azure DevOps Repos** (`azure-repos`): generated output changed (see the notes).
- **Azure Storage Blob (azure-storage-blob)** (`azure-sdk`): generated output changed (see the notes).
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
- **gitleaks** (`gitleaks`): generated output changed (see the notes).
- **Google Cloud Storage (google-cloud-storage)** (`google-cloud`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **Apache Kafka (confluent-kafka)** (`kafka`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Mailpit (SMTP and API)** (`mailpit`): generated output changed (see the notes).
- **MinIO client** (`minio`): generated output changed (see the notes).
- **Object Mother** (`object-mother`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Page fixtures** (`page-object`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (pika)** (`rabbitmq`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **SonarQube (Cloud or Server)** (`sonar`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.15 - 2026-12-25

The test container can run as any user, so its reports in mounted folders belong to you on a Linux host. _(Containers and Docker tests (w4))_

- The README shows the command with --user "$(id -u):$(id -g)" -e HOME=/tmp, also for rootless Podman.

### Changed

- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).

## 2026.12.14 - 2026-12-25

The OAuth client of the identity providers refuses a `<placeholder>` left in the client secret, username or password too, and its error names only the setting, never its value. _(OAuth client safety (w4))_

- The README now says that a Playwright trace and DEBUG=pw:api show the token of authorized_request, and how to avoid it.

### Changed

- **Auth0** (`auth0`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).

## 2026.12.13 - 2026-12-22

New defaults, as in the Java catalog: a selection that keeps the defaults now gets Allure reports (allure-pytest), Faker test data, Loguru logging, Ruff, ADRs and AGENTS.md. _(Audit quick fixes (P1-3, P1-4, P1-6))_

- The Web UI + API starter lists the new defaults explicitly; the other starters and the presets keep their own choices, and an existing project keeps its selection on fb upgrade.
- The wizard shows the PyPI packages of an option in the comparison table and the summary and counts them in the complexity estimate (Python: Lean up to 10 points, Moderate up to 30); the build time was re-measured on 20 harness combos with uv, with Poetry and pip estimated from 4 paired combos.
- No generated file changes for an existing selection; no versions change.

## 2026.12.12 - 2026-12-21

The option page-object is now called Page fixtures (its id is unchanged): its Pages helper caches one page object per class for a test. The examples get a Page Component (LoginForm, which LoginPage uses) for Playwright and Selenium. The README gets an "Architecture and patterns" section: the built-in patterns, the chosen ones and the ones deliberately not used, with the reason. _(Design patterns parity across Java, TypeScript and Python)_

- The summaries of Playwright and Selenium say that the example tests add the demo page objects and the login test.
- The patterns decision record (adr) lists the built-in patterns that apply to the selection, the same ones as the README and the wizard: UI patterns only with a UI engine, example-only patterns only with the examples, Strategy only with two or more web engines, Facade not with BDD.
- The wizard shows the "Always included" patterns above the option cards, as a collapsible list with a count (open in learning mode), and lists only the patterns that apply to the selection; a neutral hint explains that the options of a step with a default replace it rather than add to it.
- Only generated files change (README.md, TUTORIAL.md, the ADRs, the example page objects and Page fixtures); no versions change.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Page fixtures** (`page-object`): generated output changed (see the notes).
- **Playwright browser tests** (`playwright-web`): generated output changed (see the notes).
- **Selenium WebDriver tests** (`selenium`): generated output changed (see the notes).

## 2026.12.11 - 2026-12-21

GitHub Actions: projects with Docker or Podman files or `docker`-marked tests get a nightly and manual `docker` job (30-minute timeout, read-only token) that validates `compose.yaml`, builds the image under a local tag (never pushed) and, only when the repository or organisation variable `RUN_DOCKER_TESTS` is true, 1 or yes, sets up uv, Poetry or pip and runs `pytest -m docker`; without it the job installs nothing and says in its summary how to enable the tests. README (HashiCorp Vault): the BUSL-1.1 licence of the Vault server (hvac stays Apache-2.0), switching to OpenBao, and, with GitHub Actions, logging in to Vault through GitHub OIDC with a dedicated audience and claims pinned to an environment or branch. _(Docker job in GitHub Actions and the Vault README (F2, F6, F7))_

- The job runs only on the schedule and on manual runs, never on pushes or pull requests. It has `permissions: contents: read` and a 30-minute timeout. It is generated with GitHub Actions when the project has Docker or Podman (`compose.yaml` and the Dockerfile) or `docker`-marked tests (Testcontainers, Kafka, RabbitMQ, Toxiproxy, Selenium Grid, Playwright Server, Keycloak, HashiCorp Vault, AWS Secrets Manager, the cloud SDKs, MinIO, Mailpit). Without examples the project has no `docker`-marked tests, except the Toxiproxy test, which is always generated; the job then only checks the compose file and builds the image. Set `RUN_DOCKER_TESTS` to `true`, `1` or `yes` (any case) to run `pytest -m docker`. `false`, `0`, `no` or no value skips the tests with a notice; any other value skips them with a warning that shows a cleaned copy of the value.
- With GitHub Actions and `docker`-marked tests, `.env.example` names the `docker` job and `RUN_DOCKER_TESTS` instead of saying that the CI never runs the Docker tests.
- With HashiCorp Vault, the README says that the `hashicorp/vault` server image is under BUSL-1.1, while the hvac client stays Apache-2.0. It also says how to use OpenBao instead: the same KV v2 API through `VAULT_ADDR`, the image `openbao/openbao:2.7.4`, and the dev root token in `BAO_DEV_ROOT_TOKEN_ID`. With GitHub Actions, it shows how to replace a long-lived `VAULT_TOKEN` secret with a GitHub OIDC login: `hashicorp/vault-action@v4` with `method: jwt` and a dedicated `jwtGithubAudience`, `id-token: write` on that job only, a role whose claims pin a protected environment or a branch, and a short `token_ttl`. The generated workflow itself does not change and requests no `id-token`.
- Only generated files change (`.github/workflows/tests.yml`, README.md, `.env.example`), plus the catalogVersion string; no versions change. The other CI systems (GitLab CI, CircleCI, Bitbucket Pipelines, Jenkins, Azure Pipelines, TeamCity) are not changed: they still skip the `docker`-marked tests.

### Changed

- **AWS SDK for Python (boto3, S3)** (`aws-sdk`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Storage Blob (azure-storage-blob)** (`azure-sdk`): generated output changed (see the notes).
- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **Google Cloud Storage (google-cloud-storage)** (`google-cloud`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Apache Kafka (confluent-kafka)** (`kafka`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Mailpit (SMTP and API)** (`mailpit`): generated output changed (see the notes).
- **MinIO client** (`minio`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Podman** (`podman`): generated output changed (see the notes).
- **RabbitMQ (pika)** (`rabbitmq`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **Testcontainers** (`testcontainers`): generated output changed (see the notes).
- **Toxiproxy (Testcontainers)** (`toxiproxy`): generated output changed (see the notes).

## 2026.12.10 - 2026-12-20

Python gains the fourteen domain presets and eight starters of Java and TypeScript; fb freshness, status and metrics check PyPI; fb upgrade upgrades Python projects; the wizard shows build-time estimates per package manager; the SNMP device works while Playwright's sync API runs an event loop. _(plan 9i)_

- Domain presets for Python: the fourteen domains of the Java and TypeScript catalogs pre-select their Python options (FHIR, Faker, axe, ZAP, pip-audit, Kafka, MQTT, gRPC, SNMP, SOAP, pypdf, Mailpit, joserfc, cryptography, tenacity, Locust, …) and write Domain notes into the README, each one a harness combo. A recommendation whose role a chosen option already fills (Playwright's request client next to Requests or HTTPX) stays a recommendation only.
- Python gains eight starters: web-api, api-only, minimal, api-db, hardware-qat, protocols, web-nonfunctional and web-infrastructure (Playwright variant; Vault under BUSL-1.1), each one a harness combo.
- Generated output change with `snmp`: `snmp/device.py` sends its asyncio SNMP request from a worker thread when the calling thread already runs an event loop (Playwright's sync API keeps one), which refused asyncio.run before; `tests/hardware/test_snmp.py` gains a test for it, so SNMP projects run one more test.
- fb freshness, status and metrics (and the weekly freshness bot) check the Python catalog on PyPI: PEP 440 final releases, no yanked releases, no release whose Requires-Python drops a Python minor of the build options; weekly downloads from pypistats.org (kept from the previous metrics.json when rate-limited); the setup-uv and setup-python pins and the Python minors on endoflife.date are reported. New catalog/python/metrics.json.
- `fb upgrade` now upgrades Python projects. When a pyproject.toml changes, UPGRADE.md names the command that refreshes the lockfile (uv lock / poetry lock, then uv sync / poetry install). fb upgrade never runs or edits a lockfile. pip projects get no note.
- Build-time estimates per package manager: the wizard shows the approximate install plus first smoke run of a Python project for uv, Poetry or pip (uv measured on 65 harness combos; Poetry estimated as uv + 35 s and pip as uv × 7.18, the median difference and ratio on 5 paired combos each). New catalog/python/build-time.json.

### Added

- Starter `api-db`.
- Starter `api-only`.
- Starter `hardware-qat`.
- Starter `minimal`.
- Starter `protocols`.
- Starter `web-api`.
- Starter `web-infrastructure`.
- Starter `web-nonfunctional`.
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

### Changed

- **SNMP (pysnmp)** (`snmp`): generated output changed (see the notes).

## 2026.12.9 - 2026-12-19

Python gains the infrastructure step: Docker/Podman images, a local Playwright server, four cloud browsers, Selenium Grid, identity providers and secret stores, and axe-core accessibility checks for Selenium and SeleniumBase (plan 9h). _(plan 9h)_

- New Python step `infrastructure` (order 22) with options `docker`, `podman` (both require playwright-web or playwright-request; non-root pwuser image, shm 2 GB), `playwright-server` (testcontainers 4.15.0 dev, taggedRuns [docker]; server published on 127.0.0.1:3000 only; plain ws:// for loopback or a non-numeric service name only), `azure-playwright`, `browserstack-web`, `sauce-labs-web`, `testmu-ai-web` (taggedRuns [cloud], `pytest -m cloud`, never on pull requests; connect errors name no key and conftest masks the keys and user names in the test reports).
- New Python infrastructure options `keycloak`, `auth0`, `okta`, `entra-id`, `generic-oidc` (group auth, on the hidden `auth-client`: authlib 1.9.11, types-authlib 1.9.10.20261123, requests 2.34.2), `hashicorp-vault` (hvac 2.4.0, types-hvac 2.4.0.20261102; server BUSL-1.1) and `aws-secrets-manager` (boto3 1.45.0, boto3-stubs 1.44.23, mypy-boto3-secretsmanager 1.45.0) (group secrets); Keycloak, Vault and moto run under `pytest -m docker` with testcontainers 4.15.0, cloud checks under `pytest -m cloud`.
- New Python infrastructure option `selenium-grid` (group remote-browsers, requires selenium or seleniumbase): Remote WebDriver on the Grid of BROWSER_REMOTE_URL (basic authentication through ClientConfig, http:// only to localhost unless BROWSER_REMOTE_ALLOW_HTTP=1, credentials never shown), SeleniumBase through --server/--port/--protocol, local browsers when the URL is empty; `pytest -m docker` starts selenium/standalone-chrome (Grid 4.55.0) with testcontainers 4.15.0 behind a random user and password.
- New Python nonfunctional option `axe-selenium` (group a11y, requires selenium or seleniumbase): vendored axe-core 4.14.1 (MPL-2.0, SHA-256 and version checked) sent through the WebDriver with every scan and run in a scope of its own, failing when a page script could intercept it while it loads and hidden from the page during the run; report names checked up front; report URLs without user info, query and fragment; JSON reports with URL and axe-core version in nonfunctional-reports/a11y; `pytest -m a11y`; Renovate custom manager for AXE_VERSION.
- Report masking (the conftest hook of `infra/redact.py`) also comes without a remote Playwright browser, with any auth or secrets option or `selenium-grid`: AUTH_CLIENT_SECRET, AUTH_PASSWORD, VAULT_TOKEN, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN and the whole BROWSER_REMOTE_URL of the Grid become *** in the test reports (whole values only); the docker test of `playwright-server` publishes the server port through publish_port (127.0.0.1 with a local engine); without playwright-web (Selenium, SeleniumBase, Stagehand, browser-use or API only) the auth options give the token client and the API helpers but no Playwright storage state; the generated code passes ruff format, ruff check, mypy, Bandit and Vulture with every infrastructure option, alone or together, with each web engine the option allows, with or without an API option and the examples (a one-name SECRET_VARIABLES stays on its lines; imports of the generated packages in the templates of these options wrap past 120 columns, so with them artifactIds up to 64 characters pass; the older Stagehand and browser-use templates can still exceed 120 columns with such names).
- With `allure-pytest` the report masking also covers allure-results: the result model (status message and trace, steps, parameters) is masked before it is written and text attachments are rewritten after; masking never fails a run: a text attachment or result file it cannot mask is deleted with a warning naming only the file (binary attachments, test ids, Playwright traces and the log records the ReportPortal agent sends while a test runs are not masked); with `playwright-server` the whole PW_TEST_CONNECT_WS_ENDPOINT is masked too; the Docker/Podman `.dockerignore` leaves out `.auth/`; AWS_SECRETS_ENDPOINT must be https, http to localhost or http with AWS_SECRETS_ALLOW_HTTP=1, without user info.
- SeleniumBase and ReportPortal now conflict (a python-main defect fixed in 9h): seleniumbase 4.60.2 requires certifi>=2026.11.20, while pytest-reportportal 5.6.13 pins reportportal-client 5.7.12 (and 5.8.0 too), which allows only certifi 2026.10.19 to 2026.10.23, so such a project could not be installed; report SeleniumBase tests with Allure or pytest-html, or use plain Selenium with ReportPortal.

### Added

- Wizard step `infrastructure`.
- **OIDC token client** (`auth-client`), step `infrastructure`: 1.9.11 (hidden companion option).
- **Auth0** (`auth0`), step `infrastructure`: n/a.
- **AWS Secrets Manager** (`aws-secrets-manager`), step `infrastructure`: 1.45.0.
- **axe-core for Selenium / SeleniumBase** (`axe-selenium`), step `nonfunctional`: 4.14.1.
- **Azure Playwright Workspaces** (`azure-playwright`), step `infrastructure`: n/a.
- **BrowserStack Automate** (`browserstack-web`), step `infrastructure`: n/a.
- **Docker (Dockerfile + Compose)** (`docker`), step `infrastructure`: n/a.
- **Microsoft Entra ID** (`entra-id`), step `infrastructure`: n/a.
- **Generic OIDC provider** (`generic-oidc`), step `infrastructure`: n/a.
- **HashiCorp Vault** (`hashicorp-vault`), step `infrastructure`: 2.4.0.
- **Keycloak** (`keycloak`), step `infrastructure`: 26.8.2.
- **Okta** (`okta`), step `infrastructure`: n/a.
- **Playwright server (Docker)** (`playwright-server`), step `infrastructure`: 1.66.0.
- **Podman** (`podman`), step `infrastructure`: n/a.
- **Sauce Labs** (`sauce-labs-web`), step `infrastructure`: n/a.
- **Selenium Grid 4** (`selenium-grid`), step `infrastructure`: 4.55.0.
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`), step `infrastructure`: n/a.

## 2026.12.8 - 2026-12-17

Python gains four web engines: Selenium and SeleniumBase, and the AI engines Stagehand and browser-use with LLM tests only in the ai run (plan 9g). _(plan 9g)_

- New Python web options `selenium` (selenium 4.55.0) and `seleniumbase` (seleniumbase 4.60.2 on selenium 4.55.0; conflicts with playwright-web and playwright-request); new variants pytest 9.1.1 and pytest-html 4.0.2, used only with SeleniumBase; New Python web options `stagehand` (stagehand 4.5.0, local mode, declares pydantic 2.14.4; conflicts with browser-use) and `browser-use` (browser-use 1.0.12; conflicts with stagehand, pydantic and seleniumbase); both have `taggedRuns: [ai]`, the ai run is not in CI; `seleniumbase` and `pydantic` gain a conflict with browser-use; the Assertions step texts no longer promise Playwright's expect() without Playwright.

### Added

- **browser-use (AI browser agent)** (`browser-use`), step `web`: 1.0.12.
- **Selenium WebDriver tests** (`selenium`), step `web`: 4.55.0.
- **SeleniumBase browser tests** (`seleniumbase`), step `web`: 4.60.2.
- **Stagehand (AI browser automation)** (`stagehand`), step `web`: 4.5.0.

### Changed

- **pytest** (`pytest`): 9.2.0 → 9.2.0, 9.1.1.
- **pytest-html** (`pytest-html`): 4.2.0 → 4.2.0, 4.0.2.

## 2026.12.7 - 2026-12-17

Hardware (Modbus, MQTT, OPC UA, SCPI over a socket, serial, SNMP, each against an in-process simulator); utilities (cloud storage SDKs, SSH, HTML and PDF parsing, Mailpit, JWT, cryptography, HTTP mocking, retries, time control); non-functional checks (axe, visual comparison, Locust, ZAP baseline, Toxiproxy, pip-audit) as tagged runs; patterns (ADRs, AGENTS.md, object mothers, page objects); quality adds Pyright, Bandit, Vulture, deptry, pre-commit, Sonar, gitleaks, Dependabot and Renovate. _(plan 9f)_

- Tagged runs (docker, visual, security, a11y, perf) are not run by the harness; visual baselines depend on the OS, browser and fonts.

### Added

- Wizard step `hardware`.
- Wizard step `nonfunctional`.
- Wizard step `patterns`.
- Wizard step `utilities`.
- **Architecture decision records (ADRs)** (`adr`), step `patterns`: n/a.
- **AGENTS.md (instructions for AI coding agents)** (`agents-md`), step `patterns`: n/a.
- **AWS SDK for Python (boto3, S3)** (`aws-sdk`), step `utilities`: 1.45.0.
- **axe-core for Playwright** (`axe-playwright`), step `nonfunctional`: 0.1.10.
- **Azure Storage Blob (azure-storage-blob)** (`azure-sdk`), step `utilities`: 12.31.1.
- **Bandit** (`bandit`), step `quality`: 1.9.4.
- **Beautiful Soup** (`beautifulsoup`), step `utilities`: 4.15.0.
- **cryptography** (`cryptography`), step `utilities`: 51.0.1.
- **Dependabot** (`dependabot`), step `quality`: n/a.
- **deptry** (`deptry`), step `quality`: 0.25.1.
- **FreezeGun** (`freezegun`), step `utilities`: 1.5.5.
- **gitleaks** (`gitleaks`), step `quality`: 8.30.1.
- **Google Cloud Storage (google-cloud-storage)** (`google-cloud`), step `utilities`: 3.18.1.
- **joserfc (JOSE)** (`joserfc`), step `utilities`: 1.8.0.
- **Locust** (`locust`), step `nonfunctional`: 2.48.0.
- **Mailpit (SMTP and API)** (`mailpit`), step `utilities`: 1.35.1.
- **MinIO client** (`minio`), step `utilities`: 7.2.20.
- **Modbus TCP (pymodbus)** (`modbus`), step `hardware`: 3.16.3.
- **MQTT (paho-mqtt)** (`mqtt`), step `hardware`: 2.2.0.
- **Object Mother** (`object-mother`), step `patterns`: n/a.
- **OPC UA (asyncua)** (`opcua`), step `hardware`: 2.2.0.
- **Page fixtures (Page Object)** (`page-object`), step `patterns`: n/a.
- **Paramiko (SSH)** (`paramiko`), step `utilities`: 5.1.0.
- **pip-audit (dependency audit)** (`pip-audit`), step `nonfunctional`: 2.10.1.
- **pre-commit** (`pre-commit`), step `quality`: 4.7.0.
- **PyJWT** (`pyjwt`), step `utilities`: 2.15.1.
- **pypdf** (`pypdf`), step `utilities`: 7.4.0.
- **Pyright** (`pyright`), step `quality`: 1.1.414.
- **pytest-mock** (`pytest-mock`), step `utilities`: 3.17.0.
- **Renovate** (`renovate`), step `quality`: n/a.
- **responses (mocks for requests)** (`responses`), step `utilities`: 0.26.3.
- **RESPX (mocks for httpx)** (`respx`), step `utilities`: 0.23.1.
- **SCPI over TCP (generated)** (`scpi-socket`), step `hardware`: n/a.
- **Serial ports (pyserial)** (`serial`), step `hardware`: 3.5.
- **SNMP (pysnmp)** (`snmp`), step `hardware`: 7.1.36.
- **SonarQube (Cloud or Server)** (`sonar`), step `quality`: 1.11.0.6012.
- **tenacity** (`tenacity`), step `utilities`: 9.2.1.
- **time-machine** (`time-machine`), step `utilities`: 3.6.0.
- **Toxiproxy (Testcontainers)** (`toxiproxy`), step `nonfunctional`: 2.13.0.
- **Visual comparison (pixelmatch)** (`visual-comparator`), step `nonfunctional`: 0.4.0.
- **Vulture** (`vulture`), step `quality`: 2.16.
- **ZAP (dynamic security scan)** (`zap`), step `nonfunctional`: 2.17.1.

## 2026.12.6 - 2026-12-17

Assertions (assertpy, PyHamcrest, dirty-equals); test data (factory_boy or polyfactory, Hypothesis, CSV / JSON / YAML / Excel files per environment); pydantic-settings configuration checks; structlog as the alternative to loguru; ReportPortal and Allure Report 3; a tms step (Xray, Zephyr Scale, TestRail, Qase, Allure TestOps, Azure Test Plans) whose uploads run only on nightly and manual runs. _(plan 9e)_

- TMS uploads are not checked against live accounts; ReportPortal and Qase stay off until enabled. GitHub Actions workflows now check out with persist-credentials: false.

### Added

- Wizard step `tms`.
- **Allure TestOps** (`allure-testops`), step `tms`: 2.24.4.
- **Allure Report 3** (`allure3`), step `reports`: 3.34.1.
- **assertpy** (`assertpy`), step `assertions`: 2.36.1.
- **Azure Test Plans** (`azure-test-plans`), step `tms`: n/a.
- **CSV test data (csv module)** (`data-csv`), step `data`: n/a.
- **Excel test data (openpyxl)** (`data-excel`), step `data`: 3.1.5.
- **JSON test data (json module)** (`data-json`), step `data`: n/a.
- **YAML test data (PyYAML)** (`data-yaml`), step `data`: 6.0.4.
- **dirty-equals** (`dirty-equals`), step `assertions`: 0.11.0.
- **factory_boy (test data factories)** (`factory-boy`), step `data`: 3.3.3.
- **Hypothesis (property-based tests)** (`hypothesis`), step `data`: 6.173.3.
- **polyfactory (typed test data factories)** (`polyfactory`), step `data`: 3.5.0.
- **pydantic-settings (validated environment variables)** (`pydantic-settings`), step `config`: 2.16.4.
- **PyHamcrest** (`pyhamcrest`), step `assertions`: 2.1.0.
- **Qase** (`qase`), step `tms`: 9.0.5.
- **ReportPortal** (`reportportal`), step `reports`: 5.6.13.
- **structlog** (`structlog`), step `logging`: 26.1.0.
- **TestRail** (`testrail`), step `tms`: 1.16.1.
- **Xray** (`xray`), step `tms`: n/a.
- **Zephyr Scale** (`zephyr-scale`), step `tms`: n/a.

## 2026.12.5 - 2026-12-17

Python gains the Database step: SQL drivers, SQLAlchemy, SQLModel, peewee, Alembic, MongoDB, Redis and Testcontainers (plan 9d). _(plan 9d)_

- New Python step `db` (order 8) with 13 options and 7 hidden `testcontainers-<db>` companions; Testcontainers tests carry the `docker` tag and run only with `pytest -m docker`.

### Added

- Wizard step `db`.
- **Alembic** (`alembic`), step `db`: 1.20.1.
- **MariaDB (PyMySQL)** (`mariadb`), step `db`: 1.2.4.
- **MongoDB (PyMongo)** (`mongodb`), step `db`: 4.20.3.
- **SQL Server (pymssql)** (`mssql`), step `db`: 2.4.7.
- **MySQL (PyMySQL)** (`mysql`), step `db`: 1.2.4.
- **Oracle Database (python-oracledb)** (`oracle`), step `db`: 26.2.0.
- **peewee** (`peewee`), step `db`: 4.5.3.
- **PostgreSQL (psycopg 3)** (`postgresql`), step `db`: 3.3.10.
- **Redis (redis-py)** (`redis`), step `db`: 8.2.0.
- **SQLAlchemy** (`sqlalchemy`), step `db`: 2.1.10.
- **SQLite (sqlite3)** (`sqlite`), step `db`: n/a.
- **SQLModel** (`sqlmodel`), step `db`: 0.0.50.
- **Testcontainers** (`testcontainers`), step `db`: 4.15.0.
- **Testcontainers MariaDB module** (`testcontainers-mariadb`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers MongoDB module** (`testcontainers-mongodb`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers SQL Server module** (`testcontainers-mssql`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers MySQL module** (`testcontainers-mysql`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers Oracle Database module** (`testcontainers-oracle`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers PostgreSQL module** (`testcontainers-postgresql`), step `db`: 4.15.0 (hidden companion option).
- **Testcontainers Redis module** (`testcontainers-redis`), step `db`: 4.15.0 (hidden companion option).

## 2026.12.4 - 2026-12-17

Python gains five API options (httpx, Pact, DeepDiff, Schemathesis, openapi) and the Other protocols step: GraphQL, gRPC, Protobuf, Avro, Kafka, RabbitMQ, WebSocket, SOAP, FHIR and streaming manifests (plan 9c). _(plan 9c)_

- New Python step `protocols` (order 7) with 11 options: gql 4.4.0, grpc 1.86.1, protobuf 7.37.0, avro 1.14.0, kafka 2.16.2, rabbitmq 1.5.1, websockets 17.4, playwright-websocket, soap 5.0.0, fhir 8.4.0, streaming-manifests 6.0.0; new api options httpx 0.29.0, pact 4.2.0, deepdiff 9.3.0, schemathesis 4.36.1, openapi 0.30.0. Kafka and RabbitMQ tests carry the `docker` tag, Schemathesis tests the `property` tag.

### Added

- Wizard step `protocols`.
- **Avro payloads (fastavro)** (`avro`), step `protocols`: 1.14.0.
- **DeepDiff** (`deepdiff`), step `api`: 9.3.0.
- **FHIR (fhir.resources)** (`fhir`), step `protocols`: 8.4.0.
- **GraphQL (gql)** (`gql`), step `protocols`: 4.4.0.
- **gRPC (grpcio)** (`grpc`), step `protocols`: 1.86.1.
- **HTTPX** (`httpx`), step `api`: 0.29.0.
- **Apache Kafka (confluent-kafka)** (`kafka`), step `protocols`: 2.16.2.
- **OpenAPI client (openapi-python-client)** (`openapi`), step `api`: 0.30.0.
- **Pact (pact-python)** (`pact`), step `api`: 4.2.0.
- **WebSocket in the browser (Playwright)** (`playwright-websocket`), step `protocols`: n/a.
- **Protobuf payloads (protobuf)** (`protobuf`), step `protocols`: 7.37.0.
- **RabbitMQ (pika)** (`rabbitmq`), step `protocols`: 1.5.1.
- **Schemathesis (property-based API tests)** (`schemathesis`), step `api`: 4.36.1.
- **SOAP (zeep)** (`soap`), step `protocols`: 5.0.0.
- **Streaming manifests (m3u8, mpegdash)** (`streaming-manifests`), step `protocols`: 6.0.0.
- **WebSocket (websockets)** (`websockets`), step `protocols`: 17.4.

## 2026.12.3 - 2026-12-17

Python: a multi project without examples now passes ruff format (no extra blank line in the root conftest.py); PW_CHANNEL appears only in projects with Playwright web; Settings no longer shows APP_PASSWORD in repr() or in pytest's comparison of Settings objects; the GitHub Actions workflow keeps reports 7 days, does not persist the checkout token and pins astral-sh/setup-uv by commit; the Jenkinsfile deletes archived reports after 7 days. _(plan 9b-fix)_

- dataclasses.asdict(), astuple(), vars() and __dict__ of Settings still contain the password: do not assert on them. Python projects with example tests get one more test (tests/test_config.py::test_settings_never_show_the_password, not in the smoke suite), so the full run reports one test more and the default project's smoke run prints 4 passed, 5 deselected. GitHub Actions artifacts of earlier runs keep their 90-day retention; delete them by hand if they may hold tokens.

## 2026.12.2 - 2026-12-16

Python 3.15; Poetry 2.5.3 and pip 26.3.1 next to uv (a buildtool step); the multi structure, where the framework and test modules are installed in place (a uv workspace, Poetry path dependencies with develop = true, or pip install --no-deps -e for every module); a browsers step (Chromium / Chrome, Microsoft Edge, Firefox, WebKit) and the pytest plugins pytest-xdist, pytest-rerunfailures and pytest-timeout. _(plan 9b)_

- pip writes no lockfile, so transitive versions are resolved at every install; with Poetry in multi, run poetry lock after editing a module's pyproject.toml (poetry check --lock does not see it).
- Python 3.15 is not the default: libraries added by the user may not have wheels for it yet.

### Added

- Wizard step `browsers`.
- Wizard step `buildtool`.
- **Chromium / Chrome** (`chrome`), step `browsers`: n/a.
- **Microsoft Edge** (`edge`), step `browsers`: n/a.
- **Firefox (Playwright)** (`firefox`), step `browsers`: n/a.
- **pip** (`pip`), step `buildtool`: 26.3.1.
- **Poetry** (`poetry`), step `buildtool`: 2.5.3.
- **pytest-rerunfailures (retries)** (`pytest-rerunfailures`), step `runner`: 16.7.
- **pytest-timeout (per-test timeout)** (`pytest-timeout`), step `runner`: 2.4.0.
- **pytest-xdist (parallel tests)** (`pytest-xdist`), step `runner`: 3.9.0.
- **Python 3.15** (`python-315`), step `build`: 3.15.
- **WebKit (Playwright)** (`webkit`), step `browsers`: n/a.

## 2026.12.1 - 2026-12-15

First Python catalog: Python 3.12/3.13/3.14 with uv, pytest with Playwright web and API tests or requests, response validation with Pydantic or jsonschema, test data, configuration, logging, reports, code quality, four code hosts, seven CIs and tutorials. _(plan 9a)_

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
- **Allure Report (allure-pytest)** (`allure-pytest`), step `reports`: 2.16.2.
- **Azure Pipelines** (`azure-pipelines`), step `ci`: n/a.
- **Azure DevOps Repos** (`azure-repos`), step `vcs`: n/a.
- **Bitbucket Cloud** (`bitbucket`), step `vcs`: n/a.
- **Bitbucket Pipelines** (`bitbucket-pipelines`), step `ci`: n/a.
- **CircleCI** (`circleci`), step `ci`: n/a.
- **Faker** (`faker`), step `data`: 40.69.0.
- **GitHub** (`github`), step `vcs`: n/a.
- **GitHub Actions** (`github-actions`), step `ci`: n/a.
- **GitLab** (`gitlab`), step `vcs`: n/a.
- **GitLab CI/CD** (`gitlab-ci`), step `ci`: n/a.
- **Jenkins (declarative pipeline)** (`jenkins`), step `ci`: 2.580.3.
- **jsonschema** (`jsonschema`), step `assertions`: 4.26.0.
- **Loguru** (`loguru`), step `logging`: 0.8.0.
- **mypy** (`mypy`), step `quality`: 2.4.1.
- **Playwright APIRequestContext** (`playwright-request`), step `api`: 1.66.0.
- **Playwright browser tests** (`playwright-web`), step `web`: 1.66.0.
- **Pydantic** (`pydantic`), step `assertions`: 2.14.4.
- **pytest** (`pytest`), step `runner`: 9.2.0.
- **pytest-html** (`pytest-html`), step `reports`: 4.2.0.
- **Python 3.12** (`python-312`), step `build`: 3.12.
- **Python 3.13** (`python-313`), step `build`: 3.13.
- **Python 3.14** (`python-314`), step `build`: 3.14.
- **python-dotenv** (`python-dotenv`), step `config`: 1.2.4.
- **Requests** (`requests`), step `api`: 2.34.2.
- **Ruff** (`ruff`), step `quality`: 0.17.7.
- **TeamCity (Kotlin DSL)** (`teamcity`), step `ci`: 2026.03.
- **Tutorial in English** (`tutorial-en`), step `learning`: n/a.
- **Tutorial in Ukrainian** (`tutorial-uk`), step `learning`: n/a.
