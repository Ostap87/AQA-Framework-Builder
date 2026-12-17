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
