# Plan 9a: third language — Python + pytest + Playwright (core) Implementation Plan

**Goal:** Python is the third language of the generator, at the scope TypeScript had in plan 7a: web + API tests,
reports, lint/type check, four VCS, seven CIs, offline demo SUT, en/uk tutorial; selectable in the wizard and the CLI.
Java and TypeScript output stay byte-identical for every existing combo (no catalog change in either).

**Architecture:** the multi-language core of plan 7a is reused unchanged: `catalog/python/`, `templates/python/`,
`Selection.language: 'python'`, `generate()` dispatches to `packages/generator/src/python/generate-py.ts`. PyPI
packages are `VersionVariant.packages` (`dev: true` → the `dev` dependency group). The generated project is a uv
project (`pyproject.toml`, PEP 621 + PEP 735 dependency groups), not an installable package.

**Tech stack of the generated project** (PyPI, checked 2026-12-15, `files/py-stats.json` of the session): Python
3.12 / 3.13 / 3.14 (default), uv 0.13.15, pytest 9.2.0, pytest-playwright 0.10.0, playwright 1.66.0, requests 2.34.2
(ships its own types, R-P19), pydantic 2.14.4, jsonschema 4.26.0 (+ types-jsonschema 4.26.0.20261006),
faker 40.69.0, python-dotenv 1.2.4, loguru 0.8.0, pytest-html 4.2.0, allure-pytest 2.16.2, ruff 0.17.7, mypy 2.4.1.

**Spike (2026-12-15, `C:\Dev\tmp-pyspike`):** uv 0.13.15 + Python 3.14.11 + pytest 9.2.0 + pytest-playwright 0.10.0
+ playwright 1.66.0 with `PW_CHANNEL=msedge` → 1 passed; ruff 0.17.7 `check` and `format --check`, mypy 2.4.1 pass.
Findings: (1) a UTF-8 BOM in `pyproject.toml` breaks uv ("Invalid statement at line 1") — generated files never have a
BOM; (2) ruff 0.17 reports unsorted imports (I001) — templates keep isort order; (3) pytest-playwright 0.10.0 emits
`PytestRemovedIn10Warning` (its own session fixtures) — never `-W error` / `filterwarnings = error`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure (no `fs`, `path`, `process`, DOM).
- Catalog is data: no Python option id in engine, generator, CLI or app logic. Template flags are generic
  (`has.<id>`, camelCase alias, `has.<stepId>`), as `tsTemplateFlags`.
- **Java and TypeScript byte-identity:** every existing Java and TypeScript harness combo generates byte-for-byte the
  same tree as on main `ed33a7f`, `catalogVersion` included (neither catalog changes in 9a). Proof:
  `harness/compare-trees.mjs` at integration.
- Every Python option YAML: `summary`/`details` in `en` and `uk`, `verifiedAt: "2026-12-15"`, `sourceUrls` (the
  `https://pypi.org/project/<name>/` page of every package at minimum), `license.spdx`, `pricing`, `artifacts: []`,
  `packages` (absent for built-ins). Package names are PEP 503 normalized (lowercase, `-`).
- Generated Python projects: English code and comments; README English, TUTORIAL in the tutorial's language;
  `uv sync` then `uv run pytest -m smoke` passes offline; `uv run pytest` runs everything; `ENV` selects
  `.env.<env>` (default: first environment). Every generated `.py` passes `ruff check`, `ruff format --check`
  (when `ruff` is chosen) and `mypy` strict (when `mypy` is chosen) on every Python version of the catalog.
- No BOM, LF line endings (CRLF only `*.cmd`/`*.bat`), `*.sh` mode 0755.
- The browser ZIP stays byte-identical to the CLI ZIP for every harness combo (zip-parity test covers `py-*`).
- Ukrainian text is UTF-8; after writing any Ukrainian file, re-read it and check there is no `???` / mojibake.
- Local checks: `$env:PW_CHANNEL='msedge'`; never `playwright install` on this PC. uv:
  `C:\Dev\tools\uv\uv.exe`, Pythons in `C:\Dev\tools\uv\python` (`UV_PYTHON_INSTALL_DIR`), cache
  `C:\Dev\tools\uv\cache` (`UV_CACHE_DIR`), `UV_PYTHON_DOWNLOADS=never`. Anaconda is first on PATH: never rely on
  `python` from PATH.
- Commits: `git -c user.name=Ostap87 -c user.email=Ostap87@users.noreply.github.com commit`; trailer
  `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`. Never change git config.
- No full Java/TypeScript harness in 9a (identity proof instead); Python combos run once at integration.

## Rulings

- **R-P1** `Language` gets `'python'` (`LANGUAGES` order java, typescript, python); `catalog/python/catalog.json`:
  `catalogVersion` `2026.12.1`, `title` Python/Python, `order` 3, `structures: ["single"]` (uv workspaces: 9b).
- **R-P2** PyPI packages reuse `VersionVariant.packages: [{ name, version, dev? }]`; `dev: true` → `[dependency-groups]
  dev`, else `[project] dependencies`; exact `==` pins, sorted by name. `acceptPeers`, `blockedScripts`,
  `allowedScripts`, `scripts`, `taggedRuns` are not used by Python options in 9a.
- **R-P3** The Python version is the `build` option's variant `version` (`"3.12"`, `"3.13"`, `"3.14"`); the generator
  reads it from the resolved `build` option, never from `runtimeVersion` (`parseInt("3.14")` is 3; the engine is not
  changed). `requires-python = ">=3.X"`, `.python-version` = `3.X`, ruff `target-version = "py3X"`, mypy
  `python_version = "3.X"`.
- **R-P4** uv is the package manager of 9a: every `build` option variant has `packageManager: "uv@0.13.15"`; the
  `packageManager` pattern in every `option.schema.json` copy becomes `^(pnpm|yarn|uv)@[0-9]+\.[0-9]+\.[0-9]+$`
  (copies stay byte-identical; Java/TypeScript data unchanged). Poetry and pip: 9b (`buildtool` step).
- **R-P5** Not a package: `[tool.uv] package = false`, no `[build-system]`; framework code in `src/<pkg>/`, importable
  through `[tool.pytest.ini_options] pythonpath = ["src"]`, mypy `mypy_path = "src"`, ruff `src = ["src", "tests"]`.
  `<pkg>` = artifactId with `-` → `_` (artifactId is `^[a-z][a-z0-9-]{1,63}$`), `_pkg` suffix when it is a Python
  keyword or soft keyword (`keyword.kwlist` + `keyword.softkwlist` as a constant list in the generator).
- **R-P6** `pyproject.toml` is a Handlebars template of `core` (`pyproject.toml.hbs`): the generator supplies the
  dependency lists and TOML-safe strings, `{{#if has.x}}` blocks add `[tool.*]` sections. Tool options with no files of
  their own (ruff, mypy, pytest-html, allure-pytest) have `templates: []` and act only through `has.*`.
- **R-P7** No lock file in the generated project (README: commit `uv.lock`). CIs run `uv sync --locked` when `uv.lock`
  exists, else `uv sync`. The harness runs `uv sync`.
- **R-P8** Browsers: `PW_CHANNEL` env → the `browser_type_launch_args` fixture adds `channel`; else Playwright's
  Chromium (README: `uv run playwright install chromium`). CI: `uv run playwright install --with-deps chromium`
  (Jenkins/TeamCity without `--with-deps`, as R-T24).
- **R-P9** Offline demo SUT: `demo_sut/server.py` on `http.server.ThreadingHTTPServer`, the same pages and JSON stubs
  as `templates/typescript/core/demo-sut` (GET `/health`, `/`, `/login`, `/api/users/<id>`, POST `/api/users`,
  DELETE `/api/users/<id>`, POST `/api/login`). `tests/conftest.py` starts it in a daemon thread on `127.0.0.1` port 0
  (an ephemeral port: no port clashes, no harness port management) unless `BASE_URL` is set; the session-scoped
  `base_url` fixture returns the URL either way.
- **R-P10** Markers: `smoke` registered in `[tool.pytest.ini_options] markers`, `--strict-markers` in `addopts`.
  Smoke run: `uv run pytest -m smoke`. A non-smoke test exists so the full run exceeds smoke.
- **R-P11** `includeExamples: false` → no example tests; `tests/conftest.py` keeps a `pytest_sessionfinish` hook that
  turns exit status 5 (no tests collected) into 0 (pytest has no `--pass-with-no-tests`).
- **R-P12** JUnit XML `test-results/junit.xml` (`--junitxml` in `addopts`) whenever a CI option is chosen (as
  R-T25); pytest-html → `--html=reports/report.html --self-contained-html`; allure-pytest → `--alluredir=allure-results`.
- **R-P13** Steps of 9a (13, as R-T11): `build` (Python), `runner`, `web`, `api`, `assertions`, `data`, `config`,
  `logging`, `reports`, `quality`, `vcs`, `ci`, `learning`. No presets/starters (9i).
- **R-P14** Freshness bot, `fb metrics`/`status`/`upgrade` stay Java/TypeScript only in 9a (9i). `fb validate`, the
  Catalog PR check and the app cover the Python catalog.
- **R-P15** Python 3.15 and 3.11 are out of 9a (3.15: 9b; 3.11 ends 2027-10 and is not offered).
- **R-P16** Harness: combos `harness/combos/py-*.json` (`"language": "python"`) run in `runPythonCombo`: generate →
  `uv sync` (Python from `.python-version`, `UV_PYTHON_DOWNLOADS=never`) → static checks (`uv run ruff check .`,
  `uv run ruff format --check .` with `ruff`; `uv run mypy` with `mypy`) → `uv run pytest -m smoke
  --junitxml=<out>/smoke.xml` → `uv run pytest --junitxml=<out>/full.xml`; counts from the JUnit XML (`tests`,
  `failures`, `errors`, `skipped`); `smokeTestsMin/Max`, `fullTestsMin/Max` expectations as TypeScript combos. Missing
  uv or Python → SKIP (FAIL with `HARNESS_REQUIRE_ALL`). uv is found through `HARNESS_UV` (path) else `uv` on PATH.
- **R-P17** Build option ids are `python-312`, `python-313`, `python-314` (the option-id pattern
  `^[a-z0-9]+(-[a-z0-9]+)*$` forbids dots; the pattern is not relaxed); the variant `version` stays `3.12`/`3.13`/`3.14`.
- **R-P18** `playwright-request` carries its own packages `playwright==1.66.0` and `pytest-playwright==0.10.0` (dev; identical
  pins dedup) and does not require `playwright-web`: an API-only project is valid, as in TypeScript.
- **R-P19** The `requests` option has no `types-requests`: requests 2.34+ ships `py.typed` and the stubs (for
  requests~=2.33) would shadow the inline hints. `types-jsonschema` stays (jsonschema 4.26.0 has no `py.typed`).
- **R-P20** `github-actions` is the default CI option, as in Java and TypeScript.

## Option ids and template folders (shared contract of streams B and C)

| Step | Option id (default `*`) | Packages (`dev` = D) | `templates` |
|---|---|---|---|
| build | `python-312`, `python-313`, `python-314`* | — (`packageManager: uv@0.13.15`) | `[]` |
| runner | `pytest`* | pytest 9.2.0 D | `[]` (core is always rendered) |
| web | `playwright-web`* | pytest-playwright 0.10.0 D, playwright 1.66.0 D | `[]` (pages + web tests are in `core` under `has.web`) |
| api | `playwright-request`* | — (Playwright `APIRequestContext`) | `[]` (api client + tests in `core` under `has.playwrightRequest`) |
| api | `requests` | requests 2.34.2 D | `[requests]` |
| assertions | `pydantic` | pydantic 2.14.4 D | `[pydantic]` |
| assertions | `jsonschema` | jsonschema 4.26.0 D, types-jsonschema 4.26.0.20261006 D | `[jsonschema]` |
| data | `faker` | faker 40.69.0 D | `[faker]` |
| config | `python-dotenv`* | python-dotenv 1.2.4 D | `[]` (config module in `core` under `has.pythonDotenv`) |
| logging | `loguru` | loguru 0.8.0 D | `[loguru]` |
| reports | `pytest-html` | pytest-html 4.2.0 D | `[]` |
| reports | `allure-pytest` | allure-pytest 2.16.2 D | `[]` |
| quality | `ruff` | ruff 0.17.7 D | `[]` |
| quality | `mypy` | mypy 2.4.1 D | `[]` |
| vcs | `github`*, `gitlab`, `bitbucket`, `azure-repos` | — | `[vcs-<id>]` |
| ci | `github-actions`*, `gitlab-ci`, `jenkins`, `azure-pipelines`, `circleci`, `teamcity`, `bitbucket-pipelines` | — | `[ci-github-actions]`, `[ci-gitlab]`, `[ci-jenkins]`, `[ci-azure-pipelines]`, `[ci-circleci]`, `[ci-teamcity]`, `[ci-bitbucket-pipelines]` |
| learning | `tutorial-en`, `tutorial-uk` | — | `[tutorial-en]`, `[tutorial-uk]` |

All packages are `dev` (a test project has no runtime consumers; `uv sync` installs the `dev` group by default).
`module`/`depth` values as the TypeScript option of the same role. Constraints: `requests`/`playwright-request` both
allowed; `pydantic`/`jsonschema` both allowed; `allure-pytest`/`pytest-html` both allowed; vcs ↔ ci pairing as the
TypeScript data; the `playwright-request` and `requests` example tests need `api`; the web pages need `web`.

## Generated project layout (single)

```
pyproject.toml            .python-version        README.md            framework-builder.json
.gitignore  .gitattributes  .editorconfig  .env.example  .env.<env>  init-git.sh  init-git.ps1
demo_sut/server.py  demo_sut/index.html  demo_sut/login.html
src/<pkg>/__init__.py  src/<pkg>/py.typed
src/<pkg>/config/__init__.py  src/<pkg>/config/env.py
src/<pkg>/pages/__init__.py  base_page.py  home_page.py  login_page.py          (has.web)
src/<pkg>/api/__init__.py  api_client.py  users_api.py                          (has.playwrightRequest)
tests/__init__.py  tests/conftest.py  tests/test_config.py
tests/web/__init__.py  tests/web/test_login.py                                 (has.web, includeExamples)
tests/api/__init__.py  tests/api/test_users.py                                 (has.playwrightRequest, includeExamples)
tests/e2e/__init__.py  tests/e2e/test_new_user.py                              (has.web + api, includeExamples)
```

Path token `{{pkg}}` (in addition to `{{env}}`) expands to `<pkg>` in template paths.

## Interfaces

**Stream A (engine/CLI/app/harness/CI-of-repo) produces:**
- `Language` / `LANGUAGES` with `'python'` (skeleton commit already has it).
- Every place that enumerates languages or catalogs works with three (CLI `validate` without `--catalog`, app
  bundles + language picker, `catalog-pr.yml`, `ci.yml` harness job: `astral-sh/setup-uv` + `uv python install 3.12
  3.13 3.14` and `HARNESS_UV`), tests updated (`language.test`, `languages.test`, `bundle-parity`, `zip-parity`,
  schemas test lists).
- `harness/run-harness.mjs`: `runPythonCombo(name)` per R-P16, dispatch by `comboLanguage(name) === 'python'`,
  `harness/combos/py-*.json` (see Task 6 list), `HARNESS_OUT_DIR` respected.
- The app e2e: pick Python, step through, download ZIP, check `pyproject.toml`.

**Stream B (catalog data only) produces:** `catalog/python/**` per the table, `catalog.json` (R-P1),
`changelog.yaml` + `CHANGELOG.md` (entry 2026.12.1 dated 2026-12-15), `schema/*` byte-identical copies of the Java
schemas with the R-P4 pattern (Java and TypeScript copies changed the same way), `steps/*.yaml` (13, ids/order/
`select`/`required` as the TypeScript steps of the same id; texts rewritten for Python).

**Stream C (generator + templates) produces:**
- `packages/generator/src/python/generate-py.ts`: `generatePython(resolved, templates, meta): FileTree`, same
  algorithm as `generateTypeScript` (core, option folders in resolution order, learning last, blank render skipped,
  `{{env}}`/`{{pkg}}` path tokens, LF, 0755 `*.sh`, duplicate path error).
- `packages/generator/src/python/pyproject.ts`: `pythonVersionOf(resolved): string` (`"3.14"`),
  `pythonPackageOf(artifactId): string` (R-P5), `pythonDependencies(resolved): { main: string[]; dev: string[] }`
  (`name==version`, sorted, deduplicated; conflicting versions → throw), `uvVersionOf(resolved): string`.
- Template context `PyTemplateContext` = the TypeScript context minus `pm`/`pnpmSettings`/`browsers`/`layout`/`scripts`
  /`taggedRuns`, plus `py: { version: string; target: string /* py314 */; package: string; uv: string;
  dependencies: string[]; devDependencies: string[]; nameToml: string; descriptionToml: string }`
  (`*Toml` = `JSON.stringify` of the value: a valid TOML basic string).
- `templates/python/**`: `core`, option folders of the table, seven `ci-*`, four `vcs-*`, `tutorial-en/uk`.
- Generator tests (Vitest, `packages/generator/test/generate-python*.test.ts`) with an in-memory Python catalog
  fixture built from stream B's contract (do not import `catalog/python`, which lands in another stream).

**Integration (me) produces:** merge of the three streams, `fb validate` of all catalogs, identity proof, Python
combos once, docs (`docs/decisions.md` block "План 9a" in Ukrainian, README, CONTRIBUTING en/uk, roadmap), PR.

## Tasks

### Task A — multi-language core for Python, app, harness (stream A)
Files: `packages/engine/**` (only if a language list needs it), `packages/cli/**`, `packages/app/**`,
`harness/run-harness.mjs`, `harness/combos/py-*.json`, `.github/workflows/{ci,catalog-pr}.yml`, their tests.
Combos (`HARNESS_OUT_DIR`, each Python option in at least one): `py-defaults-single` (3.14, defaults),
`py-312-requests-pydantic-single`, `py-313-jsonschema-faker-loguru-single`, `py-reports-html-allure-single`,
`py-quality-ruff-mypy-single`, `py-no-examples-single`, `py-tutorial-en-github-actions-single`,
`py-tutorial-uk-gitlab-single`, `py-ci-jenkins-teamcity-single`, `py-ci-azure-circleci-bitbucket-single`
(vcs: github/gitlab/bitbucket/azure-repos spread over them).
- [ ] tests first; implement; `npm test`, `npm run typecheck` green (Python catalog-dependent tests may use a fixture
  until integration); commit `Plan 9a: Python in engine, CLI, app and harness`.

### Task B — Python catalog (stream B)
- [ ] `catalog/python/**`; schema pattern R-P4 in all copies; `schemas.test.ts` stays green; option YAMLs validate
  against `option.schema.json` (ajv) — full `fb validate` (templates, combos) runs at integration.
- [ ] commit `Plan 9a: Python catalog`.

### Task C — Python generator and templates (stream C)
- [ ] `generate-py.ts`, `pyproject.ts`, `templates/python/**`, tests; generate every Python combo of Task A's list with
  a local selection file and run `uv sync`, ruff, mypy, `pytest -m smoke`, `pytest` on 3.12 and 3.14.
- [ ] commit `Plan 9a: Python generator and templates`.

### Integration
- [ ] merge A, B, C into `plan/9a-python`; `npm test`, typecheck, `npm run catalog:validate`, app e2e;
  Java+TypeScript identity vs `ed33a7f`; Python combos via the harness (`HARNESS_REQUIRE_ALL=1`); docs; PR (base
  `main`, merged after the TypeScript stack).
