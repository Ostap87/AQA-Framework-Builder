# Plan 9c–9f: Python parity, stages 3–6 — API and protocols, databases, data and reports, utilities and quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** stages 9c, 9d, 9e and 9f of the user-approved Python list (`files/python-parity-list.md`, rows 8–23): the
Python counterparts of the Java / TypeScript options of the steps `api`, `protocols`, `db`, `hardware`, `assertions`,
`data`, `config`, `logging`, `reports`, `utilities`, `tms`, `nonfunctional`, `patterns` and `quality`. Java and
TypeScript output stays byte-identical; a Python selection without the new options generates the same files as plan 9b
apart from `catalogVersion`.

**Architecture:** as plan 9a / 9b and the TypeScript stages 7c–7f. Every option is catalog data
(`catalog/python/options/<step>/<id>.yaml`) with `packages` (PyPI, pinned `==`), `templates`, `module` (for `multi`) and
`en` / `uk` texts; templates live in `templates/python/<template>/`. Generator code changes only where a template needs
data the generator does not yet pass (one helper per concern, no option id branches outside tables keyed by id, as in
`browsers.ts` / `package-manager.ts`). The option id is the Java / TypeScript id where the same tool or the same role
exists (for example `pact`, `postgresql`, `testcontainers-postgresql`, `kafka`, `allure-testops`, `gitleaks`), otherwise
the PyPI name.

**Tech Stack:** as plan 9b (uv 0.13.15, pytest, pytest-playwright, Python 3.12–3.15, uv / Poetry / pip, `multi`), plus
the libraries of rows 8–23 of the list; current releases, pinned, checked on PyPI on the day.

## Global Constraints

- Base: `plan/9b-python` after the merge of stream G (commit named in the kickoff). One branch per stage:
  `plan/9c-python`, `plan/9d-python`, `plan/9e-python`, `plan/9f-python` (9f from two streams, K1 and K2). Merged
  into main only after the TypeScript stack, 9a and 9b, with the user's permission.
- Step orders are final from the base (do not change them): build 1, buildtool 2, runner 3, web 4, browsers 5, api 6,
  **protocols 7**, **db 8**, **hardware 9**, assertions 10, data 11, config 12, logging 13, reports 14,
  **utilities 15**, **tms 16**, **nonfunctional 17**, **patterns 18**, quality 19, vcs 20, ci 21, infrastructure 22
  (9h), learning 23. A stream that adds a step creates its `steps/<id>.yaml` with this order (en / uk texts as the
  Java step of the same id).
- Java and TypeScript byte-identity (`harness/generate-all.mjs` + `harness/compare-trees.mjs`) against the base; the
  existing `py-*` combos unchanged without the new options.
- `packages/engine` and `packages/generator` stay pure; no option id in engine, CLI or app logic.
- Every new option: `summary` / `details` in `en` and `uk` ("Why chosen / What is generated / When not"), `verifiedAt`,
  `sourceUrls`, `license` (SPDX), `pricing`, `docsUrl`, `githubRepo` where one exists, `module`. Versions pinned exactly
  and checked on PyPI on the day; every pinned package installs on Python 3.12 and 3.15 (wheel or sdist build) — checked
  by a real `uv sync`. Ukrainian texts follow the style of the existing Python catalog.
- Every option works with uv, Poetry and pip and with `single` and `multi` (generation tests for all; real runs with uv
  `single` and one `multi` combo; Poetry / pip by generated files unless the option changes install commands).
- Mirror the Java / TypeScript option of the same id for what is generated (demo code, tests, `.env` keys, README
  section, CI services) unless Python needs a different design; record every difference as a ruling.
- Tests that need a service (database, broker, Mailpit, ZAP, Toxiproxy, a device simulator) follow the Java /
  TypeScript rule of the same option: Testcontainers or a CI service where Java / TypeScript use one, a pytest skip
  with a clear reason when the service is not configured. Docker is available locally (Docker 29, Linux engine).
- Tests that need Docker use the shared mechanism of 9b (R-P119–R-P124): `taggedRuns: [docker]` on the option's variant,
  `require_docker()` from `{{dockerHelper.module}}`, combos with `"expect": {"docker": true}`; no stream adds its own
  marker, `addopts -m` or Docker helper.
- TDD: a failing test first for every generator, engine, app and harness change.
- Do not run `playwright install`; local web runs use `PW_CHANNEL=msedge`.
- No push, no PR, no CI run, no full harness: only the combos a stream adds, once. Never touch the user's other
  folders (`C:\Dev\AQA-T1*`, `AQA-T3`, `AQA-X7*`, `tmp-7i2-apply`, `AQA-contrast`, `AQA-merge`, `tmp-7e2-review`).
- **Shared files are integrated by the coordinator, not edited by the streams:** `docs/decisions.md`, root
  `README.md`, `CONTRIBUTING*.md`, `docs/roadmap*`, `catalog/python/catalog.json`, `catalog/python/changelog.yaml` /
  `CHANGELOG.md`. Shared templates (`templates/python/core/README.md.hbs`, `pyproject.toml.hbs`, `.env*.hbs`,
  `conftest.py.hbs`, `env.py.hbs`, the CI templates, `TUTORIAL.md.hbs`) and `generate-py.ts` / `pyproject.ts` are edited
  by several streams: add new blocks or helpers only, do not reformat or move existing lines.
- Rulings use the stream's block; the numbers are final (gaps between blocks are allowed).

## Streams

| Stream | Stage | Worktree / branch | Scope | R-P block |
|---|---|---|---|---|
| H | 9c | `C:\Dev\AQA-py9c` / `plan/9c-python` | API and protocols | R-P70 … R-P99 |
| I | 9d | `C:\Dev\AQA-py9d` / `plan/9d-python` | databases, ORM, migrations, Testcontainers | R-P100 … R-P129 |
| J | 9e | `C:\Dev\AQA-py9e` / `plan/9e-python` | assertions, data, config, logging, reports, TMS | R-P130 … R-P159 |
| K1 | 9f | `C:\Dev\AQA-py9f1` / `plan/9f-py-k1` | utilities, hardware | R-P160 … R-P189 |
| K2 | 9f | `C:\Dev\AQA-py9f2` / `plan/9f-py-k2` | nonfunctional, patterns, quality | R-P190 … R-P219 |

## Tasks

### Task H — API and protocols (stage 9c)

- [ ] `api`: `httpx` (sync client next to Requests, same demo tests), `pact` (pact-python, consumer test writing the
      pact file, provider verification as in Java / TypeScript `pact`), `deepdiff` (structural comparison of
      responses, the role of Java `jsonunit`), `schemathesis` (property-based tests from the demo service's OpenAPI
      document), `openapi` (openapi-python-client: a generated client from the OpenAPI document, the role of TypeScript
      `openapi`).
- [ ] Step `protocols` (order 7) with `gql` (GraphQL), `grpc` (grpcio + grpcio-tools + protobuf; generated stubs
      not committed or committed — decide as TypeScript `grpc-js`), `protobuf`, `avro` (fastavro), `kafka`
      (confluent-kafka), `rabbitmq` (pika), `websockets` (websockets), `playwright-websocket`, `soap` (zeep), `fhir`
      (fhir.resources), `streaming-manifests` (m3u8 + mpegdash). Ids follow Java / TypeScript where the role matches.
- [ ] Generator tests; identity; new combos (for example `py-api-httpx-pact-single`, `py-protocols-multi`) run once.

### Task I — databases (stage 9d)

- [ ] Step `db` (order 8): drivers `postgresql` (psycopg 3), `mysql` and `mariadb` (PyMySQL), `mssql` (pymssql),
      `oracle` (python-oracledb), `sqlite` (`sqlite3`, no package), `mongodb` (PyMongo), `redis` (redis-py);
      `sqlalchemy` (Core and ORM), `sqlmodel`, `peewee`; migrations `alembic`; `testcontainers` and the per-database
      `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-mssql`, `-oracle`, `-mongodb`, `-redis` (testcontainers
      extras). `requires` / `requiresAnyOf` / `conflicts` as the Java / TypeScript `db` step.
- [ ] Generator tests; identity; new combos (for example `py-db-postgresql-sqlalchemy-alembic-single`,
      `py-db-testcontainers-mongodb-redis-multi`) run once with Docker.

### Task J — assertions, data, config, logging, reports, TMS (stage 9e)

- [ ] `assertions`: `assertpy`, `pyhamcrest`, `dirty-equals` (pytest `assert` stays the default).
- [ ] `data`: `factory-boy`, `polyfactory`, `hypothesis`, `data-csv` (`csv`), `data-excel` (openpyxl), `data-yaml`
      (PyYAML), `data-json` (`json`) — the Java `data-*` ids.
- [ ] `config`: `pydantic-settings`, `dynaconf` (python-dotenv stays the default).
- [ ] `logging`: `structlog` (`logging` stays the default, Loguru exists).
- [ ] `reports`: `reportportal` (pytest-reportportal), `allure3` if allure-pytest results feed Allure 3 as in Java.
- [ ] Step `tms` (order 16): `allure-testops`, `azure-test-plans`, `qase`, `testrail`, `xray`, `zephyr-scale`
      (row 18 of the list: allurectl, JUnit XML in Azure Pipelines, qase-pytest, trcli, Xray / Zephyr Scale REST
      import of JUnit XML).
- [ ] Generator tests; identity; new combos run once.

### Task K1 — utilities and hardware (stage 9f)

- [ ] Step `utilities` (order 15): `tenacity` (role of `awaitility`), `aws-sdk` (boto3), `azure-sdk`
      (azure-storage-blob), `google-cloud` (google-cloud-storage), `minio`, `paramiko` (role of `jsch`),
      `beautifulsoup` (beautifulsoup4 + lxml, role of `jsoup`), `pypdf` (role of `pdfbox`), `mailpit` (Mailpit API +
      `smtplib`, role of `greenmail`), `pyjwt` and `joserfc` (role of `nimbus-jose-jwt`), `cryptography` (role of
      `bouncy-castle`), `pytest-mock` (role of `mockito`), `responses` and `respx` (HTTP mocks), `time-machine` and
      `freezegun`.
- [ ] Step `hardware` (order 9): `modbus` (pymodbus), `mqtt` (paho-mqtt), `opcua` (asyncua), `scpi` (`socket`,
      PyVISA optional — decide), `serial` (pyserial), `snmp` (pysnmp); simulators and skips as Java plan 3h.
- [ ] Generator tests; identity; new combos run once.

### Task K2 — nonfunctional, patterns, quality (stage 9f)

- [ ] Step `nonfunctional` (order 17): `axe-playwright` (axe-playwright-python), `locust` (role of `gatling`), `zap`
      (ZAP in Docker / CI + zaproxy API), `pip-audit` (role of `dependency-check`), `toxiproxy` (HTTP API through the
      project's HTTP client), `visual-comparator` (pixelmatch + Pillow). `axe-selenium` waits for Selenium (9g).
- [ ] Step `patterns` (order 18): `adr`, `agents-md`, `object-mother`, `page-object` (Page Object through pytest
      fixtures, the role of `page-factory`); Screenplay excluded.
- [ ] `quality`: `pyright`, `bandit`, `pre-commit`, `vulture` + `deptry`, `sonar`, `gitleaks`, `dependabot`,
      `renovate` (Ruff and mypy exist).
- [ ] Generator tests; identity; new combos run once.

### Integration (coordinator, per stage)

- [ ] Merge the stream branch (9f: K1 and K2) into the stage branch; resolve overlaps.
- [ ] `catalogVersion` and changelog entry, decisions, README, CONTRIBUTING, roadmap.
- [ ] `npm test`, typecheck, `catalog:validate`, Java / TypeScript identity, the new combos once, app e2e.
- [ ] QA review and an independent expert review; findings fixed.
- [ ] Push, cancel CI, draft PR stacked on the 9b PR.

## Report format (every stream)

1. Commits (hash, subject) on the stream branch.
2. Rulings in the stream's R-P block: one line each, "— ціна помилки: …" in Ukrainian, ready for `docs/decisions.md`.
3. Known limitations (Ukrainian, one line each).
4. Verification: commands and results (tests, typecheck, catalog:validate, identity, combos with counts).
5. Doc lines for the shared files (root README, CONTRIBUTING), as text, not edits.

## Next stages (not in this plan)

9g (Selenium, SeleniumBase, Stagehand, browser-use, `axe-selenium`), 9h (infrastructure), 9i (presets, starters,
PyPI freshness bot, metrics, build time estimate, `fb upgrade`).
