# Plan 9b: Python parity, stage 2 — Python 3.15, pytest plugins, browsers, package managers, multi-module projects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the second stage of the user-approved Python list (`9b`): Python 3.15, the pytest plugins pytest-xdist,
pytest-rerunfailures and pytest-timeout, a browsers step (Chrome, Microsoft Edge, Firefox, WebKit; Chromium without a
choice), a package manager step (uv without a choice, Poetry, pip) and the `multi` structure. Java and TypeScript
output stays byte-identical; a Python selection without the new options generates the same files as plan 9a apart
from `catalogVersion` and documented prose changes.

**Architecture:** as the TypeScript stages 7b and 7b2. Package managers and browsers are tables in the generator keyed
by the tool or browser id (`packages/generator/src/python/package-manager.ts`, `browsers.ts`); templates read
`py.pm.*` / `py.browsers.*` and never branch on a tool name. The multi-module layout is
`packages/generator/src/python/layout.ts` over the engine's module tree (no engine change). The catalog stays data.

**Tech Stack:** as plan 9a (uv 0.13.15, pytest, pytest-playwright), plus Python 3.15, Poetry 2.x and pip (current
releases, pinned; verify on PyPI on the day), pytest-xdist, pytest-rerunfailures, pytest-timeout.

## Global Constraints

- Branch `plan/9b-python`, stacked on `plan/9a-python`; merged into main only after the TypeScript stack and 9a, with
  the user's permission. Each stream works on its own branch and worktree (below) forked from `plan/9b-python`.
- Java and TypeScript byte-identity (`harness/generate-all.mjs` + `harness/compare-trees.mjs`); the 11 `py-*` combos
  of 9a unchanged apart from documented differences. Baseline trees of 9a: `C:\fb9b\old` (do not delete).
- `packages/engine` and `packages/generator` stay pure; no option id in engine, CLI or app logic (generator tables keyed
  by tool / browser ids are allowed, as in Java and TypeScript).
- Every new option: `summary` / `details` in `en` and `uk` ("Why chosen / What is generated / When not"), `verifiedAt`,
  `sourceUrls`, `license`, `pricing`, `docsUrl`, `githubRepo` where one exists. Versions pinned exactly and checked on
  PyPI on the day. Ukrainian texts follow the style of the existing Python catalog ("демосервіс", "вебтести").
- TDD: a failing test first for every generator, engine, app and harness change.
- Do not run `playwright install`; local web runs use `PW_CHANNEL=msedge` (Edge is installed). Firefox and WebKit are
  checked by generation tests and run in CI only.
- No push, no PR, no CI run, no full harness: only the combos a stream adds or changes, once.
- **Shared files are integrated by the coordinator, not edited by the streams:** `docs/decisions.md`, root
  `README.md`, `CONTRIBUTING*.md`, `docs/roadmap*`, `catalog/python/catalog.json` (`catalogVersion`, `structures`),
  `catalog/python/changelog.yaml` / `CHANGELOG.md`. Each stream reports its rulings (R-P numbers from its own range),
  limitations and doc lines in its final report instead.
- Step orders (already set on `plan/9b-python`): build 1, **buildtool 2**, runner 3, web 4, **browsers 5**, api 6,
  assertions 7, data 8, config 9, logging 10, reports 11, quality 12, vcs 13, ci 14, learning 15.

## Rulings (fixed for all streams)

> **Numbering (integration).** R-P32 was already taken by plan 9a, so the rulings of this plan were renumbered in
> `docs/decisions.md` from R-P33 in stream order; the summaries below are superseded by the stream rulings there.
> Plan R-P32 → R-P33, R-P33 → R-P34, R-P34 → R-P37, R-P35 → R-P41 … R-P43, R-P45 … R-P50, R-P36 → R-P51 … R-P58, R-P37 → R-P44.
> Stream D: R-P38 … R-P43 → R-P33 … R-P38, R-P60 → R-P39, R-P61 → R-P40. Stream E: R-P44 … R-P49 → R-P41 … R-P46,
> R-P59 … R-P62 → R-P47 … R-P50. Stream F: R-P50 … R-P57 → R-P51 … R-P58. Stream G: R-P70 … R-P75 → R-P59 … R-P64,
> its QA fixes → R-P65 … R-P69 (the plan R-P36 also maps to R-P59 … R-P69).

- **R-P32** Python 3.15: option `python-315` (build id scheme R-P17); 3.14 stays the default.
- **R-P33** pytest plugins are add-ons of the `runner` step: the step becomes `select: multi` (pytest stays required and
  the default), options `pytest-xdist`, `pytest-rerunfailures`, `pytest-timeout`, each `requiresAnyOf: [pytest]`
  (same step, so they do not count for `overloadAt`). Their settings go to `[tool.pytest.ini_options]` (`addopts`
  `-n auto` / `--reruns` / `timeout`), with the reasoning in `details`. Interaction with pytest-playwright tracing,
  pytest-html, allure-pytest and JUnit XML is verified, not assumed.
- **R-P34** Browsers: step `browsers` (optional, `select: multi`), options with the Java / TypeScript ids `chrome`,
  `edge`, `firefox`, `webkit`, each `requiresAnyOf: [playwright-web]`; none chosen keeps the 9a behaviour (Chromium).
  Every chosen browser runs every web test; tests without a browser run once. pytest-playwright's `--browser` is
  repeatable but `--browser-channel` is single: Chrome and Edge together need a mechanism the stream designs and
  verifies against the pytest-playwright source of the pinned version (record it as a ruling).
- **R-P35** Package manager: step `buildtool` (optional, `select: single`, `defaults` entry uv), options `poetry`, `pip`.
  uv without a choice generates exactly the 9a files. The commands (install, run, lock, add, the CI install lines, the
  README / TUTORIAL / init-git texts) come from one table; the lockfile rule is R-T7 / 9a (`uv.lock` / `poetry.lock`
  committed by `init-git`, never templated); pip has no lockfile (exact `==` pins in `pyproject.toml`; README says so).
  pip needs PEP 735 `--group` support: the minimum pip version is pinned and upgraded where the bundled one is older.
- **R-P36** `multi`: the engine's module tree (the Java one: framework-core, framework-ui, framework-api, ui-tests,
  api-tests, e2e-tests; renames; one-child groups collapsed) becomes one Python distribution per module, each with its
  own `pyproject.toml` and import package, naming only the modules it imports. uv: a workspace
  (`[tool.uv.workspace]`, `[tool.uv.sources] … { workspace = true }`); Poetry: path dependencies
  (`develop = true`); pip: editable installs of every module. One build backend for all three tools, pinned (the stream
  chooses and justifies it). Ruff, mypy, pytest configuration and the CI files stay at the root.
- **R-P37** Harness: Poetry runs as `uv tool run --from poetry==<pinned> poetry` (no separate install); pip runs in a
  `python -m venv` of the uv-managed interpreter. New combo files only; counts from one real run.

## Streams

| Stream | Worktree / branch | Scope | Owns (may create / edit) | R-P range |
|---|---|---|---|---|
| D | `C:\Dev\AQA-py9b-d` / `plan/9b-py-d` | R-P32, R-P33, R-P34 | `catalog/python/options/{build,runner,browsers}/**`, `catalog/python/steps/{runner,browsers}.yaml`, `packages/generator/src/python/browsers.ts`, browser / plugin parts of `templates/python/**` (conftest, `[tool.pytest.ini_options]`, CI browser install lines), `packages/generator/test/generate-python-browsers.test.ts`, new `harness/combos/py-*` | R-P38 … R-P43 |
| E | `C:\Dev\AQA-py9b-e` / `plan/9b-py-e` | R-P35, R-P37 | `catalog/python/options/buildtool/**`, `catalog/python/steps/buildtool.yaml`, `packages/generator/src/python/package-manager.ts`, command lines of `templates/python/**` (README, TUTORIAL, CI install/run lines, init-git, `pyproject.toml` tool sections), `harness/python-combo.mjs` + `run-harness.mjs` Python part, `packages/generator/test/generate-python-pm.test.ts`, new `harness/combos/py-*` | R-P44 … R-P49 |
| F | `C:\Dev\AQA-py9b-f` / `plan/9b-py-f` | R-P36 for uv | `packages/generator/src/python/layout.ts`, file placement in `generate-py.ts`, module `pyproject.toml` files, import lines of `templates/python/**/*.py.hbs`, `packages/generator/test/generate-python-multi.test.ts`, new `harness/combos/py-*-multi` | R-P50 … R-P55 |

Overlap rules: `generate-py.ts`, `pyproject.ts`, `templates/python/core/README.md.hbs`, `pyproject.toml.hbs` and the CI
templates are touched by more than one stream — keep each change small and local (new helper functions, new template
blocks), do not reformat or move existing lines. Stream F tests `multi` with uv only and does not enable `multi` in
`catalog.json` (tests use a fixture catalog or override `structures`); Poetry / pip for `multi` are done after the
merge of D, E and F (Integration).

## Tasks

### Task D — Python 3.15, pytest plugins, browsers (stream D)

- [x] `python-315` option (versions, `requires-python`, `.python-version`, ruff `target-version`, mypy
      `python_version`); every pinned dependency installs on 3.15 (wheels or sdist build) — checked by a real
      `uv sync` on 3.15.
- [x] Runner step `select: multi`; options `pytest-xdist`, `pytest-rerunfailures`, `pytest-timeout` (R-P33).
- [x] Step `browsers` and the four options; `browsers.ts` (table: pytest-playwright flags or fixtures, CI install
      lists, prose); templates read it (R-P34).
- [x] Generator tests; Java / TypeScript identity; the 11 9a `py-*` combos unchanged without the new options.
- [x] New combos (for example `py-315-xdist-reruns-timeout-single`, `py-browsers-chrome-edge-single`,
      `py-browsers-firefox-webkit-single`), run once where the browsers exist locally; counts recorded.

### Task E — package managers (stream E)

- [x] `package-manager.ts`: `pythonPackageManagerOf(resolved)` (uv without an option; two options — error) and the
      command table; templates switched to `{{py.pm.*}}`.
- [x] Step `buildtool` with `poetry`, `pip`; Poetry-specific `pyproject.toml` sections only if Poetry requires them
      (verify with the pinned Poetry: `poetry check`, `poetry install`, `poetry run pytest`).
- [x] pip: venv creation, `pip install` with the dev group, pinned pip upgrade, run commands, no lockfile.
- [x] CI install / cache lines for all 7 CI systems with each tool; `init-git` writes `poetry.lock` for Poetry.
- [x] Harness: run a Python combo with uv, Poetry (R-P37) or pip by the generated project; pure helpers tested in
      `packages/cli/test/python-combo.test.ts`.
- [x] Generator tests (uv byte-identity with 9a, Poetry, pip); new combos (for example `py-poetry-gitlab-single`,
      `py-pip-jenkins-single`) run once.

### Task F — multi-module projects with uv (stream F)

- [x] `layout.ts`: modules from the engine's tree, placement of every path, the import package of each module, the
      dependency closure; single layout is the identity.
- [x] Generator: module `pyproject.toml` files, root workspace, placed templates, imports across modules, pytest
      `testpaths` / `pythonpath`, ruff `src`, mypy `files` / `mypy_path` for the tree.
- [x] README / TUTORIAL blocks for the module tree (new `{{#if}}` blocks only).
- [x] Tests in `generate-python-multi.test.ts` (placement, renames, collapsed groups, imports, errors); generated
      multi projects pass `uv sync`, `uv run pytest -m smoke`, ruff and mypy locally (Edge).

### Integration (coordinator)

- [x] Merge D, E, F into `plan/9b-python`; resolve overlaps.
- [x] `multi` with Poetry and pip (R-P36), `structures: ["single", "multi"]`, wizard default structure.
- [ ] `catalogVersion` and changelog entry, decisions R-P32 …, README, CONTRIBUTING, roadmap.
- [ ] `npm test`, typecheck, `catalog:validate`, Java / TypeScript identity, the new combos once, app e2e.
- [ ] QA review and an independent expert review; findings fixed.

## Report format (every stream)

1. Commits (hash, subject) on the stream branch.
2. Rulings in the stream's R-P range: one line each, "— ціна помилки: …" in Ukrainian, ready for `docs/decisions.md`.
3. Known limitations (Ukrainian, one line each).
4. Verification: commands and results (tests, typecheck, catalog:validate, identity, combos with counts).
5. Doc lines for the shared files (root README, CONTRIBUTING), as text, not edits.

## Next stages (not in this plan)

9c … 9i from `files/python-parity-list.md` (API and protocols, databases, data and reports, utilities and quality,
further web engines, infrastructure, presets and tooling).
