# Python and TypeScript as target languages: feasibility and cost (2026-12-06)

Question: is it realistic to add **Python** and **TypeScript** as target languages of the Framework Builder (today only Java/Maven, G2), and what would it cost?

Method:
- Codebase facts: read-only inspection of `C:\Dev\AQA-Framework-Builder-copilot` (file:line references below; counts measured with PowerShell `Get-Content | Measure-Object` on 2026-12-06).
- Package facts: PyPI JSON API `https://pypi.org/pypi/<pkg>/json` (`info.version`, upload time of the first file of that version, `license_expression`/`license`, `requires_python`), npm registry `https://registry.npmjs.org/<pkg>` (`dist-tags.latest`, `time[<version>]`, `license`, `engines`), GitHub API `gh api repos/<owner>/<repo>` (`archived`, `pushed_at`, licence). All fetched on 2026-12-06.
- Usage signal (G4 ranking only, not market share): npm `https://api.npmjs.org/downloads/point/last-month/<pkg>` (window 2026-11-06..2026-12-05) and pypistats `https://pypistats.org/api/packages/<pkg>/recent` (`last_month`). Downloads are dominated by CI and transitive installs; they are a ranking hint, not a measure of how many QA teams use a tool.
- Runtime lifecycle: Python `https://peps.python.org/api/release-cycle.json` (the data behind `https://devguide.python.org/versions/`), Node.js `https://raw.githubusercontent.com/nodejs/Release/main/schedule.json` (the data behind `https://nodejs.org/en/about/previous-releases`).
- Docs quotes from the official sites, linked inline.
- Labels: **RECOMMENDATION**, **PROPOSAL**, **ESTIMATE** mark opinions; anything not confirmed is **NOT VERIFIED**.
- None of the GitHub repositories listed in sections 3 and 4 is archived (`archived: false` for all 96 repositories queried).

---

## 1. Summary verdict

**RECOMMENDATION**

1. **Feasible, but not "drop-in".** D3 split only the *folders* (`catalog/java/`, `templates/java/`); the engine types, the catalog schema, the generator, the app's project form, the harness and CI are all Maven-shaped (section 2). A second language first needs one refactoring plan ("L0: language seam") that keeps the Java output byte-identical, then a foundation plan per language, then 3–4 step plans per language.
2. **TypeScript first, Python second.** Reasons:
   - The builder itself is Node/TypeScript: the harness is a Node script (`harness/run-harness.mjs`), CI already installs Node 24 (`.github/workflows/ci.yml:16-18, 31-34, 60-63`), and the Playwright CLI is already used in CI (`ci.yml:91-98`). A TS harness needs no new toolchain; a Python harness needs `actions/setup-python` / `astral-sh/setup-uv` and a second browser install.
   - **Playwright Test collapses many Java steps** (runner + web + API client + assertions + retries + parallelism + HTML report are one dependency, section 4.2). Fewer independent choices → smaller catalog, fewer harness combos, cheaper G9 upkeep. `@playwright/test` is the strongest signal in the npm data (579.7 M downloads/month, vs `cypress` 31.2 M and `webdriverio` 14.1 M).
   - Python has a large testing market (`pytest` ≈ 1.01 B downloads/month on pypistats), but its step structure is closer to Java (separate runner, web engine, HTTP client, assertion, BDD, report plugins), packaging is fragmented (uv / Poetry / pip+venv / Hatch), and several libraries have Python-version floors and ceilings (G8 work, section 3.3). It is more work per step than TS.
3. **Do not start before the Java scope is decided.** The Java catalog implements 13 of the 20 agreed steps (`catalog/java/steps/*.yaml`: build, runner, approach, web, api, db, assertions, data, config, logging, reports, utilities, ci; steps 5 Mobile, 7 Other protocols, 14–19 are not in the catalog yet). G2 says "Java first"; a second language competes with finishing Java.
4. **Cost (ESTIMATE):** L0 ≈ 1 plan; TypeScript ≈ 4 plans; Python ≈ 5 plans. For calibration, Java so far = 8 plans / 66 tasks (section 5).

---

## 2. Codebase coupling analysis

### 2.1 Size of what exists (measured 2026-12-06)

| Item | Count | How measured |
|---|---|---|
| Engine source | 10 files, 960 lines | `packages/engine/src/*.ts` |
| Engine tests | 8 files, 2,143 lines | `packages/engine/test` |
| Generator source | 7 files, 923 lines (of which `pom.ts` 443, `generate.ts` 340) | `packages/generator/src` |
| Generator tests | 24 files, 7,862 lines (almost all assert Java/POM output) | `packages/generator/test` |
| App source / unit tests / E2E | 30 files 2,367 lines / 21 files 1,971 lines / 4 files 525 lines | `packages/app/{src,test,e2e}` |
| CLI source / tests | 4 files 257 lines / 2 files 607 lines | `packages/cli` |
| Catalog | 13 step YAMLs, 92 option YAMLs, 5,794 YAML lines, 2 JSON schemas, `catalog.json` | `catalog/java` |
| Templates | 185 files, 12,360 lines, 50 template folders; 139 `.java(.hbs)` files = 10,135 lines (82 %); 7 POM fragments; `mvnw` + `mvnw.cmd` + `.mvn/wrapper`; `README.md.hbs` 840 lines | `templates/java` |
| Harness | `run-harness.mjs` 294 lines, 76 combos | `harness/` |
| Plans | 8 plans, 66 tasks (`### Task` headings) | `docs/superpowers/plans/` |

Language-neutral today (reusable as is or nearly): Handlebars rendering and the template walk (`generator/src/render.ts`, `generate.ts:252-330` minus the POM branch), `{{env}}` file expansion, ZIP (`generator/src/zip.ts`), option status/pricing/licence/constraints/auto-include/version variants (`engine/src/evaluate.ts`, `auto-include.ts`, `versions.ts`), the whole wizard flow, share links, persistence, i18n, the `demo-sut` HTML pages and `.feature` files (5 files, 86 lines) as content.

### 2.2 Coupling table

| Component | Java/Maven-specific parts (refs) | What a second language needs | ESTIMATE |
|---|---|---|---|
| Engine types | `MavenArtifact {groupId, artifactId, scope: compile/test/runtime/provided/import, type: pom/jar, bomManaged, managedOnly}` (`packages/engine/src/types.ts:7-20`); `VersionVariant.artifacts: MavenArtifact[]` (`:26`); `ModuleKind` = Maven module kinds (`:5`); `templates` documented as `templates/java/` (`:73`); `Catalog.language: 'java'` (`:89`); `ProjectInfo {artifactId, groupId, basePackage}` (`:94-103`) | A discriminated package type: `{ecosystem:'maven', groupId, artifactId, scope…} \| {ecosystem:'pypi', name, extras?, group: 'main'\|'dev'…} \| {ecosystem:'npm', name, dev: boolean}`; `language: 'java'\|'typescript'\|'python'`; per-language project identity fields | M |
| Catalog JSON schema | `$id …/java/option.schema.json` (`catalog/java/schema/option.schema.json:3`); `module` enum (`:40`); artifact requires `groupId`, `artifactId` (`:93-96`); `scope`/`type`/`bomManaged` (`:98-100`) | One schema per language folder (D3 already allows `catalog/<lang>/schema`), sharing the option/step core via `$ref`; package sub-schema per ecosystem | S |
| Catalog validation | Rule 3 "one version and scope per Maven coordinate", key `groupId:artifactId:type` (`packages/engine/src/catalog-validate.ts:96-135`) | Key by ecosystem package name; "one version per package" still applies (pip/npm cannot install two versions side by side in one environment either) | S |
| Resolve | `javaVersion: 17 \| 21 \| 25` parsed from the build variant (`engine/src/resolve.ts:12, 84`); `build` and `runner` steps mandatory (`:80-83`) | `platformVersion` (Python 3.x / Node major) as a string; keep "build step required"; for TS the runner may be implied by the web choice (Playwright Test) | S |
| Project identity | `JAVA_KEYWORDS`, `GROUP_ID`, `ARTIFACT_ID`, `JAVA_IDENT`, `derivePackage()` (`engine/src/project.ts:54-107`); artifactId vs module clash (`engine/src/evaluate.ts:123-139`) | Python: distribution name + import package name (keyword check against Python keywords); npm: package name rules (lower-case, optional `@scope/`). Per-language `validateProject` | M |
| Module tree | `packaging: 'pom' \| 'jar'`, Maven aggregator layout `framework/{framework-core,-ui,-api,-db}` + `tests/{ui,api,db,e2e}-tests` (`engine/src/modules.ts:6, 34-35, 41, 84-102`) | Python: uv workspace members ("a collection of one or more packages … managed together", https://docs.astral.sh/uv/concepts/projects/workspaces/); npm workspaces (https://docs.npmjs.com/cli/v11/using-npm/workspaces). **PROPOSAL:** single-package only in the first release of each language (multi = later) | S (single only) / M (workspaces) |
| Generator: manifest | `pom.ts` (443 lines) is 100 % Maven: plugin versions incl. Surefire/Enforcer (`pom.ts:18-19`), `dependencyManagement` (`:239-259`), `pluginManagement` + Surefire config (`:261-300`), Enforcer (`:311`), `smoke`/`regression` profiles via Surefire `<groups>` (`:331-349`), `maven.compiler.release` (`:402`), `buildPom()` (`:394-425`) | New `pyproject.ts` (PEP 621 `[project].dependencies`, PEP 735 `[dependency-groups]` (https://packaging.python.org/en/latest/specifications/dependency-groups/), `[tool.pytest.ini_options]` markers, `[tool.ruff]`) and `package-json.ts` (`dependencies`/`devDependencies`, `scripts`, `engines`) + `playwright.config.ts` from fragments | M per language |
| Generator: layout | Placement by `src/main/**` vs `src/test/**` and per-module routing (`generator/src/generate.ts:1-30, 60-84, 313-317`); POM fragment regex `pom/(root\|library\|tests)/(plugins\|profiles\|dependencies\|smoke\|surefire)` (`:46, 288-309`); `mvnw` executable bit (`:261`); `pom.xml` per module (`:331-339`); README structure tree hard-codes `src/main/java/` etc. (`:113-118`); `MODULE_NOTES` mention POMs (`:88-99`) | Split `generate()` into a neutral core (walk, render, env expansion, emit, collision checks) + a per-language "layout" (placement, manifest fragments, executable files, structure tree) | M |
| Generator: derived flags | Template flags computed from hard-coded Java option ids: `jupiter`, `bdd`, `bddDi`, `multiWeb`, `httpApi` (`rest-assured`, `retrofit`, …), `relationalDb` (`jdbc`, `hibernate`, …), `retry` (`junit-pioneer`, `surefire-rerun`, …) (`generate.ts:174-218`) | Move flags into the catalog (e.g. option `tags: [httpApi]`) or per-language flag modules | S–M |
| Generator: render | `javaVersion` in the template context (`generator/src/render.ts:6`), `escapeJava` / `{{java}}` helper (`:60-68`) | `{{py}}` / `{{ts}}` string-escape helpers; `platformVersion` | S |
| Templates | 185 files / 12,360 lines, 82 % Java source; Maven wrapper; POM fragments | A new template set per language (ESTIMATE section 5.2). Reusable as content: demo SUT HTML, `.feature` files, `.env.example`, `.editorconfig`, `.gitattributes`, `init-git.*`, CI skeleton | L |
| Catalog content | 92 option YAMLs, each with Maven `versions[].artifacts`; en/uk texts | A new catalog per language with en/uk texts, G9 verification, G12 pricing, G14 licences | L |
| App | Eager bundling of `catalog/java/**` and `templates/java/**` (`packages/app/src/data/catalog-bundle.ts:28-37`, `template-bundle.ts:3-11, 34-35`); project fields `artifactId/groupId/basePackage` (`components/ProjectFields.tsx:19-20`, `model/state.ts:12-19, 71-76, 132-133`); "Maven" strings (`i18n/ui.ts:43-45, 53-58, 73` and uk `:154-156, 164-169, 184`); `coordinates()` renders `groupId:artifactId` (`components/Summary.tsx:2, 11-22, 77-81`); ZIP named by `artifactId` (`model/build.ts:10`, `ProjectStep.tsx:64, 139`) | Language choice before step 1 (or as step 1), per-language bundles loaded lazily (non-eager `import.meta.glob`) so the download does not triple, per-language project fields and dependency display, share/persist format with a `language` field | M |
| CLI | Default `catalog/java`, `templates/java` (`packages/cli/src/main.ts:31-32, 120-121`) | `--lang` flag or read `language` from the selection file | S |
| Harness | Maven goals (`harness/run-harness.mjs:36`), JDK discovery `JAVA_HOME_<N>_X64` (`:9-10, 43-60`), Surefire XML counting (`:15-17`), `-Pdocker` run (`:20-22`) | Per-language runner: `uv run pytest -m smoke` / `npx playwright test --grep @smoke`; pytest `--junitxml` and the Playwright `junit` reporter emit JUnit XML, so the test-count checks can probably be reused (**NOT VERIFIED** against the current parser) | M |
| CI | `actions/setup-java` with JDK 17/25/21 + Maven cache keyed on `catalog/java/**`, `templates/java/**` (`.github/workflows/ci.yml:65-78`); ZIP check of `mvnw`/`mvnw.cmd` (`:82-89`); Playwright OS deps resolved from `catalog/java/options/web/playwright.yaml` (`:91-98`) | Python: `actions/setup-python` (v7.1.0, 2026-10-22) or `astral-sh/setup-uv` (v10.4.2, 2026-12-03); Node is already set up (`actions/setup-node` v7.2.0, 2026-12-02); per-language harness jobs; caches keyed on `catalog/<lang>`. Sources: `gh api repos/<r>/releases/latest` | S |
| Tests | 7,862 lines of generator tests assert Java/POM output; `zip-parity` and `bundle-parity` tests (`packages/app/test/zip-parity.test.ts`, `bundle-parity.test.ts`) | Java tests stay as the regression net for L0 (they must pass unchanged); new per-language generator tests | M per language |

Conclusion of section 2: the **engine** is mostly neutral (S–M changes), the **generator** needs a seam (M), the **app** needs a language dimension (M), and the real cost is **content** (catalog + templates + harness combos), which is L per language.

---

## 3. Python: step mapping with verified package facts

### 3.1 Runtime (python.org release cycle, `https://peps.python.org/api/release-cycle.json`)

| Version | Status on 2026-12-06 | First release | End of life |
|---|---|---|---|
| 3.16 | feature (in development) | 2027-10-06 (planned) | 2032-10 |
| 3.15 | bugfix | 2026-10-09 | 2031-10 |
| 3.14 | bugfix | 2025-10-07 | 2030-10 |
| 3.13 | security | 2024-10-07 | 2029-10 |
| 3.12 | security | 2023-10-02 | 2028-10 |
| 3.11 | security | 2022-10-24 | 2027-10 |
| 3.10 | end-of-life | 2021-10-04 | 2026-10-01 |

Which Python version is "most used today" (G11 default) is **NOT VERIFIED** (no usage survey fetched). **PROPOSAL:** current = 3.14, previous = 3.13, newer = 3.15. Floors measured from `requires_python`: most packages below need ≥ 3.10; `SQLAlchemy`, `pydantic-settings`, `pymongo`, `redis`, `black`, `pytest-httpserver` need **≥ 3.11**; `dynaconf` 3.3.5 declares **`<3.15`** (→ disabled with Python 3.15, G8); `polyfactory` and `poetry` declare `<4.0`.

### 3.2 Packages per step (latest stable; date = PyPI upload of that version)

Source for every row: the linked PyPI JSON; maintenance = `gh api repos/<repo>` (`archived`, `pushed_at`); downloads = pypistats `last_month`.

| Java step → Python counterpart | Package | Latest (date) | Licence (PyPI) | requires_python | Repo (last push) | Downloads/month | Notes |
|---|---|---|---|---|---|---|---|
| 1 Build/packaging | [uv](https://pypi.org/pypi/uv/json) | 0.13.13 (2026-12-04) | MIT OR Apache-2.0 | ≥3.8 | astral-sh/uv (2026-12-06) | 205.4 M | "uv will automatically download Python versions when they are required" (https://docs.astral.sh/uv/guides/install-python/) — the closest thing to `mvnw`. 0.x version line |
| | [poetry](https://pypi.org/pypi/poetry/json) | 2.5.2 (2026-11-21) | MIT | <4.0,≥3.10 | python-poetry/poetry (2026-11-23) | 43.0 M | |
| | [pip](https://pypi.org/pypi/pip/json) (+ venv) | 26.3 (2026-11-02) | MIT | ≥3.10 | pypa/pip (2026-11-30) | **NOT VERIFIED** (not queried) | no lockfile of its own |
| | [hatch](https://pypi.org/pypi/hatch/json) | 1.18.2 (2026-10-28) | MIT | ≥3.10 | pypa/hatch (2026-12-04) | **NOT VERIFIED** | |
| 2 Runner | [pytest](https://pypi.org/pypi/pytest/json) | 9.2.0 (2026-10-27) | MIT | ≥3.10 | pytest-dev/pytest (2026-12-06) | 1,009.3 M | de facto single choice; stdlib `unittest` is the only alternative |
| 3 Approach (BDD / keyword) | [pytest-bdd](https://pypi.org/pypi/pytest-bdd/json) | 9.0.1 (2026-10-31) | MIT | ≥3.10 | pytest-dev/pytest-bdd (2026-11-30) | 4.2 M | reuses pytest fixtures as step DI ("fixtures written for unit tests can be reused … with dependency injection", https://pytest-bdd.readthedocs.io/en/stable/) |
| | [behave](https://pypi.org/pypi/behave/json) | 1.3.3 (2025-09-04) | BSD-2-Clause (GitHub: NOASSERTION) | ≥2.7 excl. 3.0–3.2 | behave/behave (2026-12-06) | 3.9 M | own runner (not pytest) → own report adapters |
| | [robotframework](https://pypi.org/pypi/robotframework/json) | 7.5.1 (2026-11-02) | Apache-2.0 | ≥3.8 | robotframework/robotframework (2026-11-18) | 3.7 M | keyword-driven; own runner, own reports; would be a third "approach" |
| 4 Web UI | [playwright](https://pypi.org/pypi/playwright/json) + [pytest-playwright](https://pypi.org/pypi/pytest-playwright/json) | 1.65.3 (2026-12-01) + 0.10.0 (2026-10-08) | Apache-2.0 | ≥3.10 | microsoft/playwright-python (2026-12-04), microsoft/playwright-pytest (2026-11-26) | 143.0 M / 13.9 M | pytest-playwright: "A pytest wrapper with fixtures for Playwright" (PyPI summary) |
| | [selenium](https://pypi.org/pypi/selenium/json) | 4.54.0 (2026-11-23) | Apache-2.0 | ≥3.10 | SeleniumHQ/selenium (2026-12-06) | 27.1 M | |
| | [seleniumbase](https://pypi.org/pypi/seleniumbase/json) | 4.59.2 (2026-11-29) | MIT | ≥3.10 | seleniumbase/SeleniumBase (2026-12-05) | 0.75 M | pytest-based framework on top of Selenium |
| 5 Mobile (not in Java catalog yet) | [Appium-Python-Client](https://pypi.org/pypi/Appium-Python-Client/json) | 6.7.0 (2026-12-01) | Apache-2.0 | — | **NOT VERIFIED** | **NOT VERIFIED** | |
| 6 API client | [requests](https://pypi.org/pypi/requests/json) | 2.34.2 (2026-05-14) | Apache-2.0 | ≥3.10 | psf/requests (2026-12-03) | 1,465.1 M | |
| | [httpx](https://pypi.org/pypi/httpx/json) | 0.29.0 (2026-11-26) | BSD-3-Clause | ≥3.10 | encode/httpx (2026-11-26) | 859.3 M | 0.x version line |
| | Playwright `APIRequestContext` | (same as web) | | | | | documented for Python: https://playwright.dev/python/docs/api-testing |
| 6 JSON models / schema | [pydantic](https://pypi.org/pypi/pydantic/json) | 2.14.4 (2026-11-19) | MIT | ≥3.10 | pydantic/pydantic (2026-12-05) | 1,224.0 M | replaces Jackson/Gson + POJOs |
| | [jsonschema](https://pypi.org/pypi/jsonschema/json) | 4.26.0 (2026-01-07) | MIT | ≥3.10 | python-jsonschema/jsonschema (2026-12-05) | 696.6 M | |
| B1 demo SUT / API stubs | [pytest-httpserver](https://pypi.org/pypi/pytest-httpserver/json) | 1.2.1 (2026-11-10) | MIT | ≥3.11 | csernazs/pytest-httpserver (2026-12-01) | 4.5 M | real local HTTP server (WireMock counterpart) |
| | [responses](https://pypi.org/pypi/responses/json) / [respx](https://pypi.org/pypi/respx/json) | 0.26.3 (2026-08-26) / 0.23.1 (2026-04-08) | Apache-2.0 / BSD-3-Clause | ≥3.8 | getsentry/responses (2026-12-04), lundberg/respx (2026-07-21) | 72.9 M / 33.8 M | in-process mocks for requests / httpx (no real socket) |
| 8 DB access | [SQLAlchemy](https://pypi.org/pypi/SQLAlchemy/json) | 2.1.10 (2026-12-04) | MIT | ≥3.11 | sqlalchemy/sqlalchemy (2026-12-04) | 439.0 M | Core (SQL) + ORM in one |
| 8 Drivers | [psycopg](https://pypi.org/pypi/psycopg/json) | 3.3.9 (2026-11-12) | **LGPL-3.0-only** | ≥3.10 | psycopg/psycopg (2026-12-05) | **NOT VERIFIED** | G14: LGPL is not in the current restrictive list (AGPL/FSL/proprietary) — ruling needed |
| | [PyMySQL](https://pypi.org/pypi/PyMySQL/json) | 1.2.4 (2026-11-09) | MIT | ≥3.9 | PyMySQL/PyMySQL (2026-11-09) | **NOT VERIFIED** | |
| | [pymongo](https://pypi.org/pypi/pymongo/json), [redis](https://pypi.org/pypi/redis/json) | 4.20.2 (2026-11-25), 8.2.0 (2026-11-23) | Apache-2.0, MIT | ≥3.11 | mongodb/mongo-python-driver, redis/redis-py (both 2026-12) | **NOT VERIFIED** | |
| 8 Migrations | [alembic](https://pypi.org/pypi/alembic/json) | 1.20.1 (2026-10-22) | MIT | ≥3.10 | sqlalchemy/alembic (2026-12-02) | **NOT VERIFIED** | Flyway/Liquibase counterpart |
| 8 Containers | [testcontainers](https://pypi.org/pypi/testcontainers/json) | 4.15.0 (2026-07-24) | Apache-2.0 | ≥3.10 | testcontainers/testcontainers-python (2026-12-01) | 40.3 M | |
| 9 Assertions | plain `assert` (pytest assertion rewriting) | — | — | — | — | — | default |
| | [assertpy](https://pypi.org/pypi/assertpy/json) | 2.36.1 (2026-11-16) | BSD-3-Clause | ≥3.10 | assertpy/assertpy (2026-12-01) | 1.1 M | fluent, AssertJ-like |
| | [pytest-check](https://pypi.org/pypi/pytest-check/json) | 3.2.0 (2026-12-03) | PyPI: empty; GitHub: MIT | ≥3.10 | okken/pytest-check (2026-12-03) | 3.4 M | soft assertions |
| | [PyHamcrest](https://pypi.org/pypi/PyHamcrest/json) | 2.1.0 (**2023-10-22**) | BSD | ≥3.6 | hamcrest/PyHamcrest (2026-12-05) | 2.5 M | no release for 3 years → G10 candidate (repo still pushed) |
| 10 Test data | [Faker](https://pypi.org/pypi/Faker/json) | 40.69.0 (2026-12-02) | MIT | ≥3.10 | joke2k/faker (2026-12-02) | 76.4 M | Datafaker counterpart |
| | [factory-boy](https://pypi.org/pypi/factory-boy/json) | 3.3.3 (**2025-02-03**) | MIT | ≥3.8 | FactoryBoy/factory_boy (2026-01-01) | 24.8 M | 22 months without release → G10 watch |
| | [polyfactory](https://pypi.org/pypi/polyfactory/json) | 3.5.0 (2026-10-21) | MIT | <4.0,≥3.9 | litestar-org/polyfactory (2026-11-30) | 13.4 M | builds pydantic/dataclass instances (Instancio counterpart) |
| 11 Config | [pydantic-settings](https://pypi.org/pypi/pydantic-settings/json) | 2.16.4 (2026-12-03) | MIT | ≥3.11 | pydantic/pydantic-settings (2026-12-04) | 532.2 M | typed config from env/.env |
| | [python-dotenv](https://pypi.org/pypi/python-dotenv/json) | 1.2.4 (2026-10-01) | BSD-3-Clause | ≥3.10 | theskumar/python-dotenv (2026-11-09) | 782.6 M | |
| | [dynaconf](https://pypi.org/pypi/dynaconf/json) | 3.3.5 (2026-08-05) | MIT | **<3.15**,≥3.10 | dynaconf/dynaconf (2026-12-01) | 5.2 M | layered per-env files (Typesafe Config counterpart) |
| 11 DI | pytest fixtures (built-in, https://docs.pytest.org/en/stable/how-to/fixtures.html) | — | — | — | — | — | default; replaces PicoContainer/Guice/Spring |
| | [dependency-injector](https://pypi.org/pypi/dependency-injector/json) | 4.49.1 (2026-06-18) | BSD | ≥3.8 | ets-labs/python-dependency-injector (2026-11-01) | 11.0 M | |
| 12 Logging | stdlib `logging` | — | — | — | — | — | default (no facade/backend split like SLF4J) |
| | [loguru](https://pypi.org/pypi/loguru/json) | 0.8.0 (2026-11-11) | MIT | ≥3.5 | Delgan/loguru (2026-12-05) | 94.0 M | 0.x |
| | [structlog](https://pypi.org/pypi/structlog/json) | 26.1.0 (2026-06-06) | MIT OR Apache-2.0 | ≥3.10 | hynek/structlog (2026-12-01) | 131.9 M | |
| 13 Reports | [allure-pytest](https://pypi.org/pypi/allure-pytest/json) (+ [allure-pytest-bdd](https://pypi.org/pypi/allure-pytest-bdd/json), [allure-behave](https://pypi.org/pypi/allure-behave/json)) | 2.16.2 (2026-09-29) | Apache-2.0 | not declared | allure-framework/allure-python (2026-12-02) | 6.5 M | report rendered by the Allure CLI as in Java |
| | [pytest-reportportal](https://pypi.org/pypi/pytest-reportportal/json) | 5.6.13 (2026-10-26) | Apache 2.0 | not declared | reportportal/agent-python-pytest (2026-10-26) | 0.79 M | |
| | [pytest-html](https://pypi.org/pypi/pytest-html/json) | 4.2.0 (2026-01-19) | MPL-2.0 | ≥3.9 | pytest-dev/pytest-html (2026-10-26) | 16.2 M | ExtentReports-like single HTML |
| 13+ Retries / parallel | [pytest-rerunfailures](https://pypi.org/pypi/pytest-rerunfailures/json) | 16.7 (2026-09-17) | MPL-2.0 | ≥3.10 | pytest-dev/pytest-rerunfailures (2026-10-07) | 46.9 M | Surefire-rerun counterpart |
| | [pytest-xdist](https://pypi.org/pypi/pytest-xdist/json) | 3.8.0 (2025-07-01) | MIT | ≥3.9 | pytest-dev/pytest-xdist (2026-12-02) | 230.3 M | parallel runs |
| | [tenacity](https://pypi.org/pypi/tenacity/json) | 9.2.1 (2026-10-07) | Apache-2.0 | ≥3.10 | jd/tenacity (2026-12-01) | **NOT VERIFIED** | code-level retry/polling (Awaitility counterpart) |
| New: lint / format / types | [ruff](https://pypi.org/pypi/ruff/json) | 0.17.6 (2026-11-19) | MIT | ≥3.7 | astral-sh/ruff (2026-12-06) | 447.6 M | lint + format in one; 0.x |
| | [mypy](https://pypi.org/pypi/mypy/json) | 2.4.1 (2026-10-28) | MIT | ≥3.10 | python/mypy (2026-12-04) | 201.8 M | |
| | [black](https://pypi.org/pypi/black/json) | 26.12.0 (**2026-12-06**, today) | MIT | ≥3.11 | psf/black (2026-12-06) | 107.5 M | G11: released today → not the default version |
| 17 CI | `actions/setup-python` v7.1.0 (2026-10-22); `astral-sh/setup-uv` v10.4.2 (2026-12-03) | | | | | | `gh api repos/<r>/releases/latest` |

### 3.3 Python-specific structural notes

- **No scopes/BOMs.** Runtime vs test/dev split = PEP 735 `[dependency-groups]` in `pyproject.toml` (https://packaging.python.org/en/latest/specifications/dependency-groups/). In a test-automation project almost everything is "main", so the split matters less than in Maven. No BOM concept; version alignment is by the resolver + lockfile (`uv.lock`).
- **No lockfile from the browser.** The builder cannot run a resolver in the browser (architecture A), so the ZIP would contain exact top-level pins (`==`) and no lockfile; the lockfile appears on the first `uv sync`. Transitive versions therefore float until then — unlike Maven, where the POM pins direct versions and transitive ones are fixed by the published POMs. **Risk** for "smoke passes immediately" over time (G9 bot + harness must catch it).
- **Smoke equivalent:** `uv run pytest -m smoke` with markers registered in `[tool.pytest.ini_options]` (marker selection documented at https://docs.pytest.org/en/stable/example/markers.html: `pytest -m webtest`, `-m "not webtest"`). Environment: **PROPOSAL** a `--env` pytest option or `ENV=dev`.
- **Page objects / DI:** pytest fixtures inject `page`, clients and config; the Java DI step (PicoContainer/Guice/Spring) mostly disappears.
- **Wrapper:** no `mvnw` equivalent in the generated repo; uv can fetch the interpreter itself (quote above) but uv itself must be installed. Playwright for Python needs `playwright install` for browsers (as Playwright for Java downloads them on first run, `ci.yml:91-93`).
- **Sync vs async API:** Playwright for Python offers sync and async APIs (`pytest-playwright-asyncio` exists, https://playwright.dev/python/docs/test-runners). **PROPOSAL:** sync only.

---

## 4. TypeScript: step mapping with verified package facts

### 4.1 Runtime (Node.js release schedule, `https://raw.githubusercontent.com/nodejs/Release/main/schedule.json`)

| Line | Start | Active LTS from | Maintenance from | End of life | Status on 2026-12-06 |
|---|---|---|---|---|---|
| 26 "Lithium" | 2026-05-05 | 2026-10-28 | 2027-10-20 | 2029-04-30 | Active LTS |
| 24 "Krypton" | 2025-05-06 | 2025-10-28 | 2026-10-20 | 2028-04-30 | Maintenance LTS (CI of this repo uses 24, `ci.yml:18`) |
| 22 "Jod" | 2024-04-24 | 2024-10-29 | 2025-10-21 | 2027-04-30 | Maintenance LTS |
| 20 "Iron" | 2023-04-18 | 2023-10-24 | 2024-10-22 | 2026-04-30 | end of life |
| 27 | 2027-04-22 (alpha 2026-10-28) | 2027-10-20 | — | 2030-04-30 | not released |

Node usage share per line is **NOT VERIFIED**. **PROPOSAL:** current = 24, previous = 22, newer = 26 (or current = 26 if the user prefers "newest LTS"). Package `engines` floors below already exclude Node 20 for many tools (e.g. `webdriverio` and `selenium-webdriver` `>=22.23.4 <23 || >=24.22.1 <25 || >=26.12.1`; `testcontainers` `>=22.22`; `undici` `>=22.19.0`; `allure` CLI `>=22.18.0`).

Corepack: "distributed with Node.js from version 14.19.0 up to (but not including) 25.0.0" (https://github.com/nodejs/corepack#readme; `https://nodejs.org/api/corepack.html` now redirects there). So with Node 26, pnpm/Yarn need an explicit install step; **npm is the zero-setup default**.

### 4.2 Packages per step (latest = npm `dist-tags.latest` unless noted; date = `time[version]`)

Source for every row: the linked npm registry document; maintenance = `gh api repos/<repo>`; downloads = npm downloads API, 2026-11-06..2026-12-05.

| Java step → TS counterpart | Package | Latest (date) | Licence | `engines.node` | Repo (last push) | Downloads/month | Notes |
|---|---|---|---|---|---|---|---|
| 1 Language | [typescript](https://registry.npmjs.org/typescript) | 7.0.2 (2026-07-08) | Apache-2.0 | ≥16.20.0 | microsoft/TypeScript (2026-12-05) | **NOT VERIFIED** | |
| | [tsx](https://registry.npmjs.org/tsx) | 4.23.15 (2026-09-20) | MIT | ≥18.0.0 | privatenumber/tsx (2026-09-25) | **NOT VERIFIED** | run TS helper scripts |
| 1 Package manager | [npm](https://registry.npmjs.org/npm) | 12.2.3 (2026-11-18) | Artistic-2.0 | ^22.22.2 \|\| ^24.15.0 \|\| ≥26 | npm/cli (2026-12-05) | — | ships with Node (which npm version ships with Node 26 is **NOT VERIFIED**) |
| | [pnpm](https://registry.npmjs.org/pnpm) | 12.26.0 (2026-12-02) | MIT | ≥18 | pnpm/pnpm (2026-12-06) | 1,477.2 M | CI: `pnpm/action-setup` v6.1.1 |
| | Yarn [@yarnpkg/cli-dist](https://registry.npmjs.org/@yarnpkg/cli-dist) | 4.19.0 (2026-11-21) | BSD-2-Clause | — | yarnpkg/berry (2026-12-03) | **NOT VERIFIED** | npm package `yarn` is the frozen 1.x line (1.22.22, 2024-03-09) |
| 2 Runner (+4 Web +6 API +9 Assertions +retries +parallel +HTML report) | [@playwright/test](https://registry.npmjs.org/@playwright/test) | 1.65.2 (2026-12-01) | Apache-2.0 | ≥20 | microsoft/playwright (2026-12-06) | 579.7 M | API: "`request` fixture will pick it up automatically" (https://playwright.dev/docs/api-testing); retries "configured in the configuration file" (https://playwright.dev/docs/test-retries); demo SUT: "`webServer` option … to launch a local dev server before running your tests" (https://playwright.dev/docs/test-webserver); reporters page lists Allure, ReportPortal, Monocart as third-party (https://playwright.dev/docs/test-reporters) |
| 2 Runner (non-browser) | [vitest](https://registry.npmjs.org/vitest) | 5.1.2 (2026-11-25) | MIT | ^22.12.0 \|\| ^24 \|\| ≥26 | vitest-dev/vitest (2026-12-04) | 802.0 M | API-only projects |
| | [jest](https://registry.npmjs.org/jest) | 30.5.2 (2026-09-18) | MIT | ^18.14 \|\| ^20 \|\| ^22 \|\| ≥24 | jestjs/jest (2026-12-05) | 258.6 M | |
| | [mocha](https://registry.npmjs.org/mocha) (+ [chai](https://registry.npmjs.org/chai) 6.3.0, 2026-09-30) | 12.0.3 (2026-10-01) | MIT | ^20.19.0 \|\| ≥22.12.0 | mochajs/mocha (2026-12-05) | 61.0 M | used under WebdriverIO |
| 3 Approach (BDD) | [playwright-bdd](https://registry.npmjs.org/playwright-bdd) | 9.2.1 (2026-09-06) | MIT | ≥20 | vitalets/playwright-bdd (2026-12-03) | 5.5 M | "BDD Testing with Playwright runner" (npm description) — keeps Playwright fixtures/reporters |
| | [@cucumber/cucumber](https://registry.npmjs.org/@cucumber/cucumber) | 13.3.0 (2026-10-05) | MIT | 22 \|\| 24 \|\| ≥26 | cucumber/cucumber-js (2026-12-04) | 11.1 M | own runner → browser lifecycle and reporters must be wired by hand |
| 4 Web (own runners) | [webdriverio](https://registry.npmjs.org/webdriverio) / [@wdio/cli](https://registry.npmjs.org/@wdio/cli) | 10.2.0 (2026-11-06) | MIT | ≥22.23.4 <23 \|\| ≥24.22.1 <25 \|\| ≥26.12.1 | webdriverio/webdriverio (2026-12-05) | 14.1 M | WebDriver/BiDi; Mocha/Jasmine/Cucumber frameworks |
| | [cypress](https://registry.npmjs.org/cypress) | 16.5.0 (2026-12-01) | MIT | ^22 \|\| ^24 \|\| ≥26 | cypress-io/cypress (2026-12-06) | 31.2 M | own runner; G12 pricing of Cypress Cloud **NOT VERIFIED** |
| | [selenium-webdriver](https://registry.npmjs.org/selenium-webdriver) | 4.54.0 (2026-11-23) | Apache-2.0 | ^22.23.4 \|\| ^24.22.1 \|\| ≥26.12.1 | SeleniumHQ/selenium (2026-12-06) | 8.8 M | needs a separate runner (Mocha/Vitest) |
| 6 API client (outside Playwright) | [axios](https://registry.npmjs.org/axios) | 1.22.0 (2026-12-02) | MIT | — | axios/axios (2026-12-04) | 616.3 M | |
| | [undici](https://registry.npmjs.org/undici) / native `fetch` | 8.14.1 (2026-12-04) | MIT | ≥22.19.0 | nodejs/undici (2026-12-06) | 1,473.0 M | |
| | [ky](https://registry.npmjs.org/ky) | 2.2.0 (2026-10-09) | MIT | ≥22 | sindresorhus/ky (2026-10-09) | 42.4 M | |
| | [supertest](https://registry.npmjs.org/supertest) | 7.3.2 (2026-11-07) | MIT | ≥14.18.0 | ladjs/supertest (2026-12-05) | 111.8 M | in-process Node apps |
| 6 Schema / models | [zod](https://registry.npmjs.org/zod) | 4.6.7 (2026-10-12) | MIT | — | colinhacks/zod (2026-12-02) | 1,949.3 M | typed models + validation |
| | [ajv](https://registry.npmjs.org/ajv) | 8.20.0 (2026-04-24) | MIT | — | ajv-validator/ajv (2026-09-06) | 2,264.9 M | JSON Schema validation |
| B1 API stubs | [msw](https://registry.npmjs.org/msw) | 3.0.9 (2026-12-05) | MIT | ≥22.12.0 | mswjs/msw (2026-12-05) | 148.9 M | request interception; or a tiny Node HTTP server started by `webServer` |
| 8 DB drivers | [pg](https://registry.npmjs.org/pg), [mysql2](https://registry.npmjs.org/mysql2), [mongodb](https://registry.npmjs.org/mongodb) | 8.23.1 (2026-09-30), 3.26.1 (2026-12-03), 7.10.0 (2026-12-03) | MIT, MIT, Apache-2.0 | ≥16 / ≥8 / ≥20.19.0 | brianc/node-postgres (2026-10-23), sidorares/node-mysql2, mongodb/node-mongodb-native (2026-12) | 438.1 M / 106.5 M / **NOT VERIFIED** | |
| 8 Query/ORM | [kysely](https://registry.npmjs.org/kysely) | 0.29.9 (2026-11-12) | MIT | ≥22.0.0 | kysely-org/kysely (2026-12-06) | 133.7 M | 0.x |
| | [drizzle-orm](https://registry.npmjs.org/drizzle-orm) | 0.45.4 (2026-10-08) | Apache-2.0 | — | drizzle-team/drizzle-orm (2026-12-04) | 209.8 M | 0.x |
| | [knex](https://registry.npmjs.org/knex) | 3.3.0 (2026-06-26) | MIT | ≥16 | knex/knex (**2026-06-26**) | 29.4 M | repo last push = last release → G10 watch |
| | Prisma [prisma](https://registry.npmjs.org/prisma) / [@prisma/client](https://registry.npmjs.org/@prisma/client) | stable **7.10.1** (2026-10-15); `prisma` `latest` tag = **8.0.0-rc.40** (2026-12-04) | Apache-2.0 | ^22.18.0 \|\| ^24.11.0 \|\| ≥26 (rc) | prisma/prisma (2026-12-05) | 109.4 M / 102.9 M | needs a schema + codegen step; `latest` dist-tag points at an RC → the G9 bot must not trust `dist-tags.latest` |
| | [typeorm](https://registry.npmjs.org/typeorm) | 1.1.4 (2026-12-03) | MIT | ^20.19.0 \|\| ^22.13.0 \|\| ≥24.11.0 | typeorm/typeorm (2026-12-04) | 30.3 M | |
| 8 Containers | [testcontainers](https://registry.npmjs.org/testcontainers) (+ [@testcontainers/postgresql](https://registry.npmjs.org/@testcontainers/postgresql)) | 12.2.2 (2026-11-19) | MIT | ≥22.22 | testcontainers/testcontainers-node (2026-12-04) | 51.0 M | |
| 9 Assertions | Playwright `expect` / Vitest `expect` / chai | — | — | — | — | — | built into the chosen runner; separate step disappears |
| 10 Test data | [@faker-js/faker](https://registry.npmjs.org/@faker-js/faker) | 10.6.0 (2026-08-14) | MIT | ^20.19.0 \|\| ^22.13.0 \|\| ^23.5.0 \|\| ≥24 | faker-js/faker (2026-12-05) | 107.8 M | |
| | [fishery](https://registry.npmjs.org/fishery) | 2.4.0 (2025-12-08) | MIT | — | thoughtbot/fishery (2026-02-26) | 6.1 M | object factories |
| 11 Config | [dotenv](https://registry.npmjs.org/dotenv) | 18.0.10 (2026-11-09) | BSD-2-Clause | ≥12 | motdotla/dotenv (2026-11-09) | 1,183.6 M | + zod for typed env |
| 11 DI | Playwright fixtures (built-in) | — | — | — | — | — | default |
| | [tsyringe](https://registry.npmjs.org/tsyringe) | 4.10.0 (**2025-04-16**) | MIT | ≥6.0.0 | Microsoft/tsyringe (2026-10-16) | 106.6 M | 20 months without release → G10 watch |
| | [inversify](https://registry.npmjs.org/inversify) | 8.3.1 (2026-12-04) | MIT | — | inversify/monorepo (2026-12-06) | 14.7 M | |
| 12 Logging | [pino](https://registry.npmjs.org/pino) | 10.4.0 (2026-10-02) | MIT | — | pinojs/pino (2026-11-27) | 339.2 M | |
| | [winston](https://registry.npmjs.org/winston) | 3.19.0 (2025-12-07) | MIT | ≥12.0.0 | winstonjs/winston (2026-07-20) | 154.5 M | |
| 13 Reports | Playwright built-in `html`, `junit`, `list` reporters | — | — | — | — | — | default |
| | [allure-playwright](https://registry.npmjs.org/allure-playwright) (+ [allure-cucumberjs](https://registry.npmjs.org/allure-cucumberjs), [allure-vitest](https://registry.npmjs.org/allure-vitest)) | 3.16.0 (2026-12-04) | Apache-2.0 | — | allure-framework/allure-js (2026-12-04) | 8.9 M / 0.43 M / **NOT VERIFIED** | released 2 days ago → G11 previous version needed |
| | [allure](https://registry.npmjs.org/allure) (Allure Report 3 CLI) | 3.33.0 (2026-11-05) | Apache-2.0 | ≥22.18.0 | allure-framework/allure3 (2026-12-04) | **NOT VERIFIED** | same CLI already used for Java Allure 3 (decisions.md:232) |
| | [@reportportal/agent-js-playwright](https://registry.npmjs.org/@reportportal/agent-js-playwright) (+ [agent-js-cucumber](https://registry.npmjs.org/@reportportal/agent-js-cucumber) 5.6.4) | 5.5.0 (2026-09-14) | Apache-2.0 | ≥16.x | reportportal/agent-js-playwright (2026-12-05) | 2.1 M | |
| | [monocart-reporter](https://registry.npmjs.org/monocart-reporter) | 2.15.1 (2026-10-19) | MIT | — | cenfun/monocart-reporter (2026-10-28) | 2.0 M | |
| New: lint / format | [eslint](https://registry.npmjs.org/eslint) + [typescript-eslint](https://registry.npmjs.org/typescript-eslint) + [eslint-plugin-playwright](https://registry.npmjs.org/eslint-plugin-playwright) | 10.16.0 (2026-11-27), 8.74.0 (2026-11-23), 2.12.2 (2026-11-02) | MIT | ^20.19 \|\| ^22.13 \|\| ≥24 (eslint) | eslint/eslint, typescript-eslint/typescript-eslint, mskelton/eslint-plugin-playwright (all 2026-12) | 888.8 M (eslint) | |
| | [prettier](https://registry.npmjs.org/prettier) | 3.10.2 (2026-12-03) | MIT | ≥14 | prettier/prettier (2026-12-03) | 804.9 M | |
| | [@biomejs/biome](https://registry.npmjs.org/@biomejs/biome) | 2.6.10 (2026-12-03) | MIT OR Apache-2.0 | ≥14.21.3 | biomejs/biome (2026-12-06) | 122.3 M | lint + format in one |
| 17 CI | `actions/setup-node` v7.2.0 (2026-12-02), `pnpm/action-setup` v6.1.1 (2026-11-03) | | | | | | `gh api repos/<r>/releases/latest` |

### 4.3 TypeScript-specific structural notes

- **No scopes/BOMs:** `dependencies` vs `devDependencies` only; a test project puts nearly everything in `devDependencies`. Version alignment comes from the lockfile (`package-lock.json`), which the browser cannot produce (same risk as Python, section 3.3).
- **Runner and web engine are coupled.** Playwright Test, WebdriverIO and Cypress each bring their own runner, config file, fixtures and reporter ecosystem. The Java model ("pick runner in step 2, any web engine in step 4, multi-select") does not hold: in TS the first real choice is the *tool* (Playwright Test / WebdriverIO / Cypress / Vitest-for-API-only), and multi-select of web engines is not meaningful.
- **Smoke equivalent:** tag `@smoke` in the title and run `npx playwright test --grep @smoke` (documented at https://playwright.dev/docs/test-annotations: "npx playwright test --grep @fast"); expose it as an npm script. Demo SUT start via the `webServer` config option.
- **Multi-module:** npm workspaces ("managing multiple packages from your local file system from within a singular top-level, root package", https://docs.npmjs.com/cli/v11/using-npm/workspaces) exist, but a Playwright framework is normally one package; **PROPOSAL:** single package only. (Superseded for
  TypeScript by plan 7b2, decision R-T46: `multi` as npm, pnpm or Yarn workspaces.)

---

## 5. Steps that collapse / disappear / are new

Java catalog steps (`catalog/java/steps/*.yaml`, order 1–13): build, runner, approach, web, api, db, assertions, data, config, logging, reports, utilities, ci.

| Java step | TypeScript (Playwright-first) | Python (pytest-first) |
|---|---|---|
| 1 build (Java version + Maven) | **Changes:** Node version + package manager (npm default; pnpm/Yarn) + TS | **Changes:** Python version + packaging tool (uv / Poetry / pip+venv) |
| 2 runner | **Collapses** into "test tool": Playwright Test / WebdriverIO / Cypress / Vitest (API-only) | Stays but trivial (pytest; stdlib unittest not worth offering) — **PROPOSAL:** fixed, shown as info |
| 3 approach | Stays: Classic / playwright-bdd / cucumber-js | Stays: Classic / pytest-bdd / behave (/ Robot Framework) |
| 4 web | **Collapses** into step "test tool" for Playwright/WDIO/Cypress; multi-select disappears | Stays: Playwright / Selenium / SeleniumBase |
| 6 api | Shrinks: Playwright `request` default; axios / fetch as extras; JSON library sub-step **disappears** (native JSON); zod / ajv as extras | Stays: requests / httpx / Playwright API; JSON library sub-step **disappears**; pydantic + jsonschema as extras |
| 8 db | Stays: driver + query builder/ORM + testcontainers; migrations via the ORM tool | Stays: SQLAlchemy + drivers + alembic + testcontainers |
| 9 assertions | **Disappears** (runner's `expect`) | Shrinks: plain `assert` default; assertpy / pytest-check extras |
| 10 data | Stays (faker, fishery; data files JSON/YAML/CSV) | Stays (Faker, factory-boy/polyfactory; data files) |
| 11 config + DI | Config stays (dotenv + zod); **DI disappears** (fixtures) | Config stays (pydantic-settings / python-dotenv / dynaconf); **DI disappears** (fixtures) |
| 12 logging | Shrinks (pino / winston / none) | Shrinks (stdlib logging / loguru / structlog); no facade/backend split |
| 13 reports | Shrinks: built-in HTML default; Allure, ReportPortal, Monocart extras | Stays: Allure, ReportPortal, pytest-html |
| 14 utilities (retries etc.) | **Disappears**: retries and parallelism are built-in config | Shrinks: pytest-rerunfailures, pytest-xdist |
| 17 ci | Stays (GitHub Actions template with setup-node) | Stays (setup-python / setup-uv) |
| — new | Lint/format/type-check (ESLint+typescript-eslint+Prettier / Biome; `tsc --noEmit`) | Lint/format/type-check (ruff / black / mypy) |
| 20 project | npm package name; no groupId/basePackage | distribution name + import package; no groupId |
| Structure single/multi | **PROPOSAL:** single only | **PROPOSAL:** single only |

Net effect (ESTIMATE): TS ≈ 9 steps (vs 13 Java), Python ≈ 11–12 steps.

---

## 6. ESTIMATE of work and risks

### 6.1 Plan-sized units

Calibration (facts): 8 Java plans, 66 tasks, merged 2026-12-03..2026-12-06 (`git log`, plans in `docs/superpowers/plans/`). Plan 1 (foundation: engine, generator, CLI, harness for a small catalog slice) = 12 tasks; step plans = 5–12 tasks (3b web 5, 3a/3b2/2 = 7, 3c/3c2 = 8, 3d = 12). Every step plan was preceded by a `docs/research/*-versions.md` verification doc.

| Unit | Content | Size (ESTIMATE) |
|---|---|---|
| **L0 Language seam** (shared) | `language` in types/schema/selection/share format; ecosystem-neutral package type with Maven as one implementation; per-language project identity; generator split into neutral core + `layout/maven`; option tags instead of hard-coded flag ids; lazy per-language bundles; CLI `--lang`; harness/CI per language. Exit criterion: all current Java tests + 76 harness combos pass unchanged, ZIP parity identical | 1 plan, ~10–12 tasks (like Plan 1) |
| **TS-1 Foundation** | `catalog/typescript` (build: Node 22/24/26 + npm; tool: Playwright Test), `templates/typescript/core` (package.json builder, `tsconfig`, `playwright.config.ts`, demo SUT via `webServer`, smoke tag, README), harness runner `npx playwright test --grep @smoke`, CI job | 1 plan, ~10 tasks |
| TS-2 Approach + alternative tools | playwright-bdd, cucumber-js; WebdriverIO and/or Cypress (each = own config/runner); Vitest for API-only | 1 plan, ~7–8 tasks |
| TS-3 API extras + DB + data + config | axios/fetch, zod/ajv, msw; pg/mysql2/mongodb + kysely/drizzle/Prisma + testcontainers; faker/fishery; dotenv+zod | 1 plan, ~8 tasks |
| TS-4 Reports, logging, lint, CI | Allure (allure-playwright + Allure 3 CLI), ReportPortal, Monocart; pino/winston; ESLint/Prettier/Biome; GitHub Actions template | 1 plan, ~7–8 tasks |
| **TypeScript total** | | **≈ 4 plans (~32–36 tasks) after L0** |
| **PY-1 Foundation** | `catalog/python` (3.13/3.14/3.15 + uv; pytest), `templates/python/core` (pyproject builder, conftest fixtures, demo SUT via pytest-httpserver or a local static server, markers, README), Playwright for Python, harness runner `uv run pytest -m smoke` incl. `playwright install`, CI job with setup-uv | 1 plan, ~11–12 tasks |
| PY-2 Approach + web alternatives | pytest-bdd, behave (own runner, own Allure adapter), Selenium, SeleniumBase | 1 plan, ~7–8 tasks |
| PY-3 API + JSON | requests/httpx/Playwright API, pydantic, jsonschema, stubs | 1 plan, ~6–7 tasks |
| PY-4 DB + data + config | SQLAlchemy, drivers, alembic, testcontainers; Faker/factory-boy/polyfactory; pydantic-settings/dotenv/dynaconf (G8 rule for `<3.15`) | 1 plan, ~8 tasks |
| PY-5 Assertions, logging, reports, retries, lint, CI | assertpy/pytest-check; logging/loguru/structlog; Allure/ReportPortal/pytest-html; rerunfailures/xdist; ruff/mypy | 1 plan, ~9–10 tasks |
| **Python total** | | **≈ 5 plans (~41–45 tasks) after L0** |

Content size (ESTIMATE): TS templates ≈ 50–70 files, catalog ≈ 35–45 option YAMLs, harness ≈ 15–25 combos; Python templates ≈ 70–90 files, catalog ≈ 45–60 option YAMLs, harness ≈ 25–40 combos (Java: 185 / 92 / 76).

### 6.2 Risks

1. **Java regression during L0.** The seam touches types, schema, generator and app. Mitigation: L0 changes no Java output; the 7,862 lines of generator tests, `zip-parity.test.ts`, `bundle-parity.test.ts` and 76 harness combos are the gate.
2. **Floating transitive versions** (no browser-side resolver → no lockfile in the ZIP) can break "smoke passes immediately" after the catalog date. Mitigation PROPOSAL: exact top-level pins; the weekly G9 bot (C2) runs the harness for every language.
3. **Registry `latest` is not "stable"** — `prisma` `latest` = 8.0.0-rc.40 while `@prisma/client` `latest` = 7.10.1. The G9 bot logic (today Maven `maven-metadata.xml`) needs npm/PyPI variants that filter pre-releases.
4. **Python version ceilings/floors** (`dynaconf <3.15`, several `≥3.11`) → G8 constraints on the build variant exactly like Java 17/21/25; the engine already supports `requiresAnyOf` per version variant (`types.ts:22-27`).
5. **CI time and matrix**: a third toolchain (Python + uv + Playwright-for-Python browsers) on ubuntu + windows. Current CI duration is **NOT VERIFIED** (Actions API returned 404 for `Ostap87/AQA-Framework-Builder` with the available token).
6. **App bundle size**: catalog and templates are bundled eagerly (`catalog-bundle.ts:30-34`, `template-bundle.ts:6-11`); three languages roughly triple the payload unless loaded lazily (in L0).
7. **i18n and G3 texts**: every option needs en/uk summary/details — the Java catalog is 5,794 YAML lines, largely prose.
8. **Scope competition with G2**: 7 of the 20 agreed Java steps are not implemented yet.
9. **Licences new to G14**: `psycopg` is LGPL-3.0-only; `pytest-html` and `pytest-rerunfailures` are MPL-2.0 (weak copyleft). G14 currently lists AGPL/FSL/proprietary only.

---

## 7. Proposed rulings (open questions for the user)

Numbering is local to this document (the earlier R-P1 in `decisions.md:346-354` is a different ruling).

| # | Question | PROPOSAL |
|---|---|---|
| R-P1 | Start a second language now, or after the remaining Java steps (5, 7, 14–19)? | After Java Release 1 scope is closed; do L0 only when the second language is scheduled |
| R-P2 | Which language first? | TypeScript (Playwright-first), then Python |
| R-P3 | Where is the language chosen? | A step 0 "Language" before step 1; switching language resets the selection (with confirmation) |
| R-P4 | Multi-module/workspaces for TS/Python? | Single package only in the first release of each language |
| R-P5 | TS: is the first step "test tool" (Playwright Test / WebdriverIO / Cypress / Vitest-API) instead of separate runner + web steps? | Yes; WebdriverIO and Cypress in TS-2, Playwright Test as default |
| R-P6 | Defaults for runtimes (G11) | Node: current 24, previous 22, newer 26. Python: current 3.14, previous 3.13, newer 3.15. Both need a usage source to confirm "most used" |
| R-P7 | Default package/packaging tool | TS: npm (ships with Node; Corepack not bundled from Node 25). Python: uv (downloads the interpreter itself) with Poetry and pip+venv as alternatives |
| R-P8 | Lockfiles | No lockfile in the ZIP; exact top-level pins; README tells to run `npm install` / `uv sync` and commit the lockfile |
| R-P9 | G14: treat LGPL-3.0 (psycopg) and MPL-2.0 (pytest-html, pytest-rerunfailures) as restrictive? | Show a ⚖ note for LGPL only (linking obligations), no badge for MPL-2.0 — user decision |
| R-P10 | G10 candidates found here: PyHamcrest (last release 2023-10-22), factory-boy (2025-02-03), tsyringe (2025-04-16), knex (repo idle since 2026-06-26) | Hide PyHamcrest; offer factory-boy and tsyringe with ⚠ (G13-style exception) or omit; re-check knex in G9 |
| R-P11 | Robot Framework for Python | Out of scope for the first Python release (own runner, own reports; a framework in itself) |
| R-P12 | Same option ids across languages (e.g. `allure`, `github-actions`) for shared presets / share links? | Language-prefixed ids are not needed if `language` is part of the selection; keep plain ids per catalog |

---

## 8. NOT VERIFIED

- Language market share for test automation (Java vs Python vs TypeScript); download counts above are only a ranking signal.
- Which Python minor version and which Node LTS line are "most used today" (G11 defaults).
- Monthly downloads of `pip`, `hatch`, `psycopg`, `PyMySQL`, `pymongo`, `redis`, `alembic`, `tenacity`, `typescript`, `tsx`, `@yarnpkg/cli-dist`, `mongodb` (npm), `allure` (npm), `allure-vitest` (not queried).
- Appium-Python-Client repository status and downloads (only the PyPI version/date/licence were read).
- `pytest-check` licence on PyPI (empty field; GitHub reports MIT).
- Which npm version ships with Node 26.
- G12 pricing of Cypress Cloud and any paid tiers of the listed tools.
- Whether the harness's Surefire-XML test counting can parse pytest `--junitxml` and the Playwright `junit` reporter output unchanged.
- Current CI duration of this repository (Actions API 404 with the available token).
- All ESTIMATE sizes in sections 5 and 6 are judgement, not measurements.
