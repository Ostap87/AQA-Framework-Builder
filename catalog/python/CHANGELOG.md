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

## 2026.12.3 - 2026-12-17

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
