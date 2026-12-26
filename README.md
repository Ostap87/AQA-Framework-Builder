# AQA-Framework-Builder
Step-by-step wizard that builds a production-ready test automation framework: pick your goals, tools and patterns, then download a working Maven or Gradle project (Java), npm project (TypeScript), uv, Poetry or pip project (Python) or .NET solution (C#) with expert-curated, compatibility-checked libraries.

Want to add or update a tool in the catalog? See [CONTRIBUTING.md](CONTRIBUTING.md)
(українською: [CONTRIBUTING.uk.md](CONTRIBUTING.uk.md)).

## Languages

The builder generates frameworks in four programming languages. Each language has its own catalog and template tree
(`catalog/<language>/`, `templates/<language>/`); the wizard and the CLI never mix the options of two catalogs.

| Language | Catalog | Project | Test runner | Structures |
|---|---|---|---|---|
| Java (default) | `catalog/java` | Maven or Gradle (Kotlin DSL), JDK 17/21/25 | JUnit 5/6 or TestNG (Cucumber, Serenity BDD and Karate as options) | single, multi-module |
| TypeScript | `catalog/typescript` | npm, pnpm or Yarn; Node.js 22, 24 or 26 | Playwright Test (default), Vitest or Jest | single, multi-module (workspaces) |
| Python | `catalog/python` | uv, Poetry or pip; Python 3.12, 3.13, 3.14 or 3.15 | pytest (pytest-playwright) | single, multi-module |
| C# | `catalog/csharp` | .NET 10 or 11 SDK, `.slnx` with Central Package Management | NUnit 4 (default), xUnit v3 or MSTest 4 | single, multi-project |

**Picking TypeScript.** In the wizard, choose the language in the header before step 1. Switching asks for
confirmation when the current selection differs from that language's defaults; the selection of each language stays
saved in the browser and comes back when you switch again. With the CLI, pass `--language typescript`, or use a
selection file with `"language": "typescript"` (the wizard's export, a share link's selection and a generated
project's `framework-builder.json` carry it):

```sh
npm run fb -- generate --selection harness/combos/ts-defaults-node24-single.json --out out
npm run fb -- generate --language typescript --selection my-selection.json --out out --zip
```

A selection without `language` is Java everywhere (old exports, share links and saved progress keep working).

**TypeScript test runners and web engines (plan 7g).** Playwright Test stays the default runner. Vitest 5 and
Jest 30 run the same API, database, protocol and Testcontainers examples: a generated `src/fixtures.ts` gives them the
part of Playwright Test's API the examples use (`test` with `{ tag }`, `describe`, `beforeAll`/`afterAll`, `skip`,
`expect`), the demo system starts in the runner's global setup, and the scripts keep their meaning (`test:smoke`,
`test`, `test:docker`, passing with no tests when generated without examples). Vitest filters by native tags; Jest has
none, so the tag goes into the test title and the scripts filter with `-t`. Jest runs as native ES modules with
Node's type stripping (no ts-jest or Babel). With Vitest or Jest the options that need Playwright Test (Playwright
browser tests, its request and WebSocket fixtures, the Allure and Monocart Playwright reporters, the browser projects
and the tutorial) are unavailable, and the wizard says why. Web engines that run in any runner: WebdriverIO and
Selenium WebDriver (`BROWSER` picks `chrome`, `edge` or `firefox`; the engine downloads its driver) and Stagehand,
Browserbase's AI browser automation (not the Java option `stagehand`): its example pages use plain locators, and only
`npm run test:ai` runs the `@ai` tests, which call an LLM with `STAGEHAND_API_KEY`.

**What a TypeScript project contains.** `package.json` with exact versions (no lockfile in the download: the
generated `init-git` script writes the chosen package manager's lockfile before the first commit), `tsconfig.json`, `playwright.config.ts`, page objects in
`src/pages`, API clients in `src/api`, configuration in `src/config/env.ts` (`ENV` selects `.env.<env>`, default
`dev`), web and API example tests tagged `@smoke` in `tests/`, and an offline demo system under test
(`demo-sut/server.mjs`, started by Playwright's `webServer`). Options add axios, zod, ajv, faker, pino, the Allure and
Monocart reporters, ESLint and Prettier, code-host files and one of seven CI configurations, plus an English or
Ukrainian `TUTORIAL.md`. After `npm install`, `npm run test:smoke` passes offline and `npm test` runs everything;
`npm run typecheck` (and `lint` / `format:check` when chosen) checks the code. The build step picks Node.js 22, 24 or
26 and npm, pnpm or Yarn (plan 7b; pnpm and Yarn run through Corepack, and the README and CI use that package
manager's commands). Browsers: without a choice in the browsers step the tests run in one Chromium project (set
`PW_CHANNEL` to `chrome` or `msedge` to use an installed browser, otherwise run `npx playwright install chromium`
once); choosing Chrome, Edge, Firefox and/or WebKit gives one Playwright project per browser, and CI runs them all.
Structure (plan 7b2): single-module by default; multi-module puts the framework (`framework/framework-core`,
`framework-ui`, `framework-api`) and the tests (`tests/ui-tests`, `api-tests`, `e2e-tests`) into npm, pnpm or Yarn
workspaces, one package `@<artifactId>/<module>` each, with the same module names and renames as Java. The npm
packages, `playwright.config.ts`, `tsconfig.json` and the scripts stay at the root, so the commands are the same; a
test imports the framework as `@<artifactId>/framework-ui/pages/LoginPage.ts`. With web and API together the
`e2e-tests` module gets an example that creates a user through the API and logs in with the browser.

**Picking Python (plan 9a).** The same way: choose Python in the wizard's header, or pass `--language python` (or a
selection with `"language": "python"`) to the CLI:

```sh
npm run fb -- generate --selection harness/combos/py-defaults-single.json --out out
npm run fb -- generate --language python --selection my-selection.json --out out --zip
```

**What a Python project contains.** The generated project needs [uv](https://docs.astral.sh/uv/) (the catalog pins
uv 0.13.15); uv installs the Python of `.python-version` itself. `pyproject.toml` (PEP 621, exact `==` pins, the test
tools in the `dev` dependency group; a test project, not an installable package: `[tool.uv] package = false`; no
lockfile in the download — `uv sync` writes `uv.lock`, and the generated `init-git` script writes it before the first
commit), `.python-version`, page objects in `src/<package>/pages`, API clients in `src/<package>/api`, configuration in
`src/<package>/config/env.py` (`ENV` selects `.env.<env>`, default the first environment), web and API example tests
marked `smoke` in `tests/`, and an offline demo system under test (`demo_sut/server.py` on Python's `http.server`,
started by `tests/conftest.py` on a free port unless `BASE_URL` is set). `<package>` is the artifactId with `-` → `_`
(`_pkg` is appended when that name is a Python keyword, a standard library module, a top-level name of the project or
the import name of a dependency). Options add requests, pydantic, jsonschema, faker, loguru, the pytest-html and
Allure reports, ruff and mypy (strict), code-host files and one of seven CI configurations, plus an English or
Ukrainian `TUTORIAL.md`. After `uv sync`, `uv run pytest -m smoke` passes offline and `uv run pytest` runs everything;
`uv run ruff check .`, `uv run ruff format --check .` and `uv run mypy` check the code when chosen. The build step picks
Python 3.12, 3.13, 3.14 (default) or 3.15. Browsers: set `PW_CHANNEL` to `chrome` or `msedge` to use an installed browser,
otherwise run `uv run playwright install chromium` once.

**Python plan 9b.** The build step also offers Python 3.15 (3.14 stays the default). The buildtool step replaces uv
with Poetry 2.5.3 (`[tool.poetry] package-mode = false`, `poetry.toml` keeps the environment in `.venv`, `poetry sync`;
`requires-python = ">=X,<4"`; the generated `init-git` writes `poetry.lock`; install the pinned Poetry yourself, e.g. `pipx install poetry==2.5.3`)
or pip 26.3.1 (`python -m venv .venv`, then `pip install --group dev`; every PyPI package is in the `dev` group; pip writes no lockfile, so transitive versions
are resolved at every install); the README, TUTORIAL and CI use the chosen tool's commands. The runner step adds
pytest-xdist (`--numprocesses=auto`), pytest-rerunfailures (`--reruns=2 --reruns-delay=1`) and pytest-timeout
(`timeout = 120`), all set in `[tool.pytest.ini_options]`. The browsers step picks Chrome, Edge, Firefox and/or
WebKit: every web test runs once per chosen browser (`test_login[chromium]`, `test_login[edge]`; `-k edge` runs one),
and without a choice it stays the one Chromium of 9a. The multi-module structure puts the framework
(`framework/framework-core`, `framework-ui`, `framework-api`) and the tests (`tests/ui-tests`, `api-tests`,
`e2e-tests`) into modules with their own `pyproject.toml`, installed in place: a uv workspace, Poetry path dependencies
with `develop = true` (after editing a module's `pyproject.toml`, run `poetry lock`), or `pip install --group dev`
then `pip install --no-deps -e <module> …` for every module (always install them all with that one command); the module
names and renames are the same as Java and TypeScript. An option's `taggedRuns` (as in TypeScript) turns its tests
into a pytest marker left out of the default run (one `addopts -m "not …"`); `pytest -m docker` runs the Docker
ones, which skip without Docker and fail on CI or with `REQUIRE_DOCKER=1`. Python has the fourteen domain presets of
Java and TypeScript and eight starters (plan 9i, see [Web app](#web-app)). `fb freshness`, `fb status` and `fb metrics`
(and the weekly freshness bot) check the Python catalog on PyPI (plan 9i): `Requires-Python` keeps the catalog's
Python minors, weekly downloads come from pypistats.org (kept from the previous `metrics.json` when it is
rate-limited), and the report lists the setup-uv/setup-python pins and the Python minors on endoflife.date.
`fb upgrade` upgrades Python projects too (plan 9i), see
[Upgrading a generated project](#upgrading-a-generated-project). `fb validate`, the Catalog PR check and the wizard
cover the Python catalog.

**Python plan 9b fixes.** Settings leaves APP_PASSWORD out of repr() and out of pytest's comparison of Settings objects,
so a failing assertion on settings never prints it (dataclasses.asdict(), astuple(), vars() and __dict__ still contain
it: do not assert on them); the GitHub Actions workflow keeps the uploaded reports 7 days, checks out without persisting
the git token and pins astral-sh/setup-uv by commit; the Jenkinsfile deletes archived reports after 7 days.

**Python plan 9c.** The Python catalog gains five API options and the Other protocols step (order 7). The API options
are httpx (the Requests demo tests on httpx), Pact (consumer contract plus provider verification), DeepDiff (whole-response
comparison), Schemathesis (property-based tests from the OpenAPI description) and openapi (a committed
openapi-python-client client of the same description). The protocols step has GraphQL (gql), gRPC (grpcio), Protocol
Buffers and Avro payloads, Kafka (confluent-kafka), RabbitMQ (pika), WebSocket (websockets, and Playwright's
`route_web_socket` in the browser), SOAP (zeep), FHIR (fhir.resources) and HLS/DASH manifests (m3u8, mpegdash). Each
protocol brings a client and an example test against a stub server in the test process. Kafka and RabbitMQ tests run
in Docker containers and carry the `docker` tag; Schemathesis tests carry the `property` tag, which the CI runs with the
full suite. The CI checks that the committed OpenAPI client matches its description (`regenerate.py --check`). The SOAP
client refuses DTDs, external entities and local imports. The FHIR helpers validate resource ids, and the DASH helper
expands number-based segment templates up to a `max_segments` limit.

**Python plan 9d.** The Python catalog gains the Database step (order 8): drivers for PostgreSQL (psycopg), MySQL and
MariaDB (PyMySQL), SQL Server (pymssql), Oracle (python-oracledb) and SQLite, the SQLAlchemy, SQLModel and peewee
libraries, Alembic migrations configured in code, MongoDB (pymongo), Redis and Testcontainers. One `sql()` layer runs
the same `?` statements on every driver (`??` writes a literal `?`), the DB_URL query reaches the driver's connect, and
messages mask passwords and secrets. Testcontainers tests carry the `docker` tag: default runs exclude them,
`pytest -m docker` runs them (`-n 0` with pytest-xdist), and with `REQUIRE_DOCKER=1` or on CI they fail instead of
skipping when Docker does not answer.

**Python plan 9e.** New steps and options mirror Java and TypeScript. Assertions: assertpy, PyHamcrest, dirty-equals.
Data: factory_boy or polyfactory, Hypothesis, and test data files from `testdata/<env>/` (CSV, JSON, YAML, and Excel
through openpyxl with defusedxml). Config: pydantic-settings checks the environment when the settings load. Logging:
structlog as the alternative to loguru. Reports: ReportPortal (off until `RP_ENABLE=true`) and Allure Report 3
(`npx allure@<version> … --host 127.0.0.1`). The new test management step: Xray, Zephyr Scale and TestRail import the
JUnit XML in a separate GitHub Actions job; Qase (`QASE_MODE` off by default) and Allure TestOps (`allurectl watch`,
the binary checked by SHA-256) report while the tests run; Azure Test Plans publishes runs in Azure Pipelines. Uploads
and ReportPortal run only on nightly and manual runs, so pull-request runs never receive their secrets; in the other CI
systems Qase and ReportPortal are switched off for pull requests too (CircleCI and TeamCity: for every push). All of them work
with uv, Poetry and pip, single and multi-module.

**Python plan 9f.** Four new steps mirror Java and TypeScript. Hardware (QAT): Modbus (pymodbus), MQTT (paho-mqtt),
OPC UA (asyncua), SCPI over a socket, serial (pyserial) and SNMP (pysnmp), each against a simulator in the test process.
Utilities: tenacity, boto3, azure-storage-blob, google-cloud-storage, minio, paramiko, beautifulsoup4, pypdf, Mailpit,
PyJWT, joserfc, cryptography, pytest-mock, responses, respx, time-machine and freezegun; the examples that start
containers use the shared `docker` tag. Non-functional: axe, a pixelmatch visual comparison, Locust, the ZAP baseline
scan in Docker, Toxiproxy and pip-audit, run as tagged tests in a separate non-functional CI job. Patterns: ADRs,
AGENTS.md, object mothers and page objects as fixtures. Quality adds Pyright, Bandit, Vulture, deptry, pre-commit, Sonar
(pysonar), gitleaks, Dependabot and Renovate.

**Python plan 9g (L1).** The Python web step gains two WebDriver engines: Selenium (selenium 4.55.0, Selenium Manager
downloads the driver, a function-scoped `driver` fixture, page objects and a screenshot of a failed test in
`test-results/selenium/`) and SeleniumBase (seleniumbase 4.60.2 on the same Selenium, its `sb` fixture, page objects and
`latest_logs/` of failed tests; it pins pytest 9.1.1 and pytest-html 4.0.2 and cannot share a project with the
Playwright options, which register the same `--browser` option). `BROWSER` picks the installed browser (chrome by
default, edge, firefox); Selenium runs next to Playwright once, in that browser. WebDriver-only projects install no
Playwright browsers: CI images get Google Chrome instead.

**Python plan 9g (L2).** The Python web step gains two AI engines whose LLM tests run only in the tagged `ai` run
(`pytest -m ai`, never in the default run, the harness or CI). Stagehand (stagehand 4.5.0, Browserbase's Python SDK in
local mode, no Browserbase account): a session helper and page objects with plain locators run in the default run
against the demo app; `act`/`extract` tests need `STAGEHAND_MODEL`/`STAGEHAND_API_KEY` and fail with a clear message without it. The SDK
starts a local Chrome; `STAGEHAND_BROWSER_PATH` points it to another Chromium (Chrome/Edge under group policy block its
extension). browser-use (browser-use 1.0.12): an AI agent logs in to the demo app in a local Chrome or Edge over CDP,
with `BROWSER_AGENT_MODEL`/`BROWSER_AGENT_API_KEY`; its smoke tests check the configuration only. browser-use cannot
share a project with Stagehand, the Pydantic option or SeleniumBase (its pins of websockets, pydantic and idna); both
engines combine with Playwright and Selenium, Stagehand also with SeleniumBase. The generated README explains costs,
keys and how to run `pytest -m ai`; secrets reach the LLM only as placeholder names, which is not a sandbox, so use
test-only credentials. browser-use also runs Python the model writes on the host (no sandbox), so the docs advise
the ai run only in a throwaway container or VM against trusted pages; `ai` tests never rerun and have their own
timeouts, and the API keys stay out of the settings' repr. Stagehand's LLM requests leave from its browser extension,
not from Python, so Python proxy or base-URL settings do not apply to them.

**Python plan 9h (M1).** The Python generator gains the `infrastructure` step (order 22; 24 in Java): `docker` or
`podman` (a Dockerfile on `mcr.microsoft.com/playwright/python:v<playwright>-noble` and a compose file; uv installs the
project's Python for every package manager, the tests run as the unprivileged `pwuser` with 2 GB of shared memory, and
the image ships Playwright's bundled browsers only, so compose clears `PW_CHANNEL`), `playwright-server` (tests connect
to a remote Playwright server through `PW_TEST_CONNECT_WS_ENDPOINT`; compose publishes it on `127.0.0.1:3000` only,
because the server has no authentication; `ws://` is accepted only for local hosts, anything else needs `wss://`), and
four cloud browsers: `azure-playwright`, `browserstack-web`, `sauce-labs-web`, `testmu-ai-web`. Clouds connect directly
through `BrowserType.connect` (no vendor SDK), take their keys from `.env.<env>` or CI secrets, and run only in the
tagged run `pytest -m cloud` with `CLOUD_BROWSER=<cloud>`, never in the default run, smoke or on pull requests;
without a key the tagged test fails and names the missing variable. Connection options never print their keys; a
failed connect names the endpoint without its query, and conftest hooks mask the cloud keys and user names (also
JSON-, repr- and URL-escaped) with `***` in the terminal, junit.xml and the HTML report; values shorter than 6
characters, the warnings summary and uncaptured output (`-s`, `log_cli`) are not masked (don't use
`pytest --full-trace` with real keys).

**Python plan 9h (M2).** The Python Infrastructure step gains an identity provider group and a secret store group.
Keycloak, Auth0, Okta, Microsoft Entra ID and any OpenID Connect provider share a generated token client on Authlib
1.9.11 (OIDC discovery, client credentials or the password grant of a test user, HTTP Basic client authentication, a
token cache of a day at most), provider presets selected by `AUTH_PROVIDER`, a browser storage state with the token
for web tests and a Playwright request context with the token. The client sends its secret only over https or to
localhost (`AUTH_ALLOW_HTTP=1` allows http to a test provider), refuses URLs with user info, an @ in the path or
fragment, a backslash, whitespace or control characters, a token URL with a fragment and an issuer with a query or
fragment, follows no redirect, and accepts only the discovery document of the configured issuer and Bearer tokens. An
error of the token endpoint shows a URL with a query only by its scheme; credentials never belong in a URL. Tokens are
`SecretText`, a `str` whose `repr()` is `'***'` (also in the browser storage state); a pytest hook hides them and URLs
with user info in failed comparisons, also nested in dataclasses, named tuples and containers, but derived strings
show the value, so tests check token lengths or claims, never the text. HashiCorp Vault (hvac 2.4.0, KV v2) and AWS
Secrets Manager (boto3 1.45.0, the pin of the `aws-sdk` option) implement one `SecretStore` protocol; the Vault
address follows the same URL rules, also without a query or fragment (`VAULT_ALLOW_HTTP=1` allows http to a test
server). Smoke tests run against in-process stubs; Keycloak, Vault and the moto emulator run in Docker under
`pytest -m docker`, which the generated CI runs only when `RUN_DOCKER_TESTS` is true, and real cloud services only under `pytest -m cloud`, which it never runs. With any
of these options the conftest hook of `infra/redact.py` masks `AUTH_CLIENT_SECRET`, `AUTH_PASSWORD`, `VAULT_TOKEN`
and the AWS secret keys with `***` in the terminal, junit.xml and the HTML report, also without a remote browser.

**Python plan 9h (Selenium Grid).** The Python Infrastructure step gains `selenium-grid`, which requires Selenium or
SeleniumBase. With `BROWSER_REMOTE_URL` set, Selenium opens a Remote WebDriver session on the Grid. The user and
password of the URL go to basic authentication through `ClientConfig`, and over http:// only to localhost unless
`BROWSER_REMOTE_ALLOW_HTTP=1`. They never appear in errors, repr, log lines, `settings` or `pytest -l` locals.
SeleniumBase gets the Grid through `--protocol`, `--server` and `--port`. An empty `BROWSER_REMOTE_URL` means local
browsers, so the default run and CI never need Docker or a Grid. `pytest -m docker` starts
`selenium/standalone-chrome:159.0-chromedriver-159.0-grid-4.55.0-20261212` (Grid 4.55.0 = the selenium pin) through
Testcontainers 4.15.0, behind a random user and password, with its port on 127.0.0.1 only on a local engine. The test
checks that a request without the credentials fails and logs in with them. Chrome only, one session. Docker/Podman stay
unavailable with Selenium (R-P325 holds). Rulings R-P400–R-P419.

**Python plan 9h (axe-selenium).** The Python Non-functional step gains `axe-selenium` (group a11y, requires Selenium
or SeleniumBase): the project carries axe-core 4.14.1 as `vendor/axe-core/axe.min.js` with its MPL-2.0 licence and a
README of its provenance and update, the checker `pages/webdriver_a11y.py` verifies its SHA-256, sends it with every
scan through the WebDriver (`execute_async_script`) and runs that copy in a scope of its own, so an axe-core the page
ships does not replace it, and fails when a script of the page could intercept that copy while it loads (an accessor
or read-only `window.axe`, accessors on `Object.prototype`), and hides it from the page before the run; a page that
tampers with built-ins such as `Promise` can still affect the result. It checks the version, scans the top document
(`iframes: false`) and writes the URL (without user info, query and fragment, also in errors), the axe-core version and the
violations to `nonfunctional-reports/a11y/<name>.json` (the name: 1 to 200 letters, digits, `_`, `.` or `-`, at most
200 bytes in UTF-8, checked before the scan); a navigation during the scan fails it, a script timeout names the timeout
and the page size. A smoke check stops on critical or serious violations of the login page, another plants a
`window.axe` in the page and shows it is not used, a third shows that hooks which could intercept axe-core fail the
scan, browser-free smoke tests check the checker, `pytest -m a11y` fails on any violation of the demo pages, per
engine. `.editorconfig` and `.gitattributes` leave `vendor/` untouched (no line-ending conversion, text diff off for
`axe.min.js`); with Renovate a custom manager tracks `AXE_VERSION`. The PyPI wrappers (axe-selenium-python,
selenium-axe-python, axe-core-python) bundle axe-core 4.10.2, 4.9.1 and 4.4.3 and are not used.

**Picking C# (plans 10a, 10b).** The same way: choose C# in the wizard's header, or pass `--language csharp` (or a
selection with `"language": "csharp"`) to the CLI:

```sh
npm run fb -- generate --selection harness/combos/cs-defaults-single.json --out out
npm run fb -- generate --language csharp --selection my-selection.json --out out --zip
```

**What a C# project contains.** The generated project needs the .NET 10 SDK, or the .NET 11 SDK with the option `dotnet-11` (`global.json` pins the
10.0.100 or 11.0.100 feature band with `rollForward: latestFeature`) and PowerShell 7 (`pwsh`) for Playwright's `playwright.ps1`. It is one solution
(`<Name>.slnx`) with one test project `tests/<Name>.Tests`, or, with the `multi` structure, the library `src/<Name>.Framework`
and the test projects `tests/<Name>.Web.Tests`, `tests/<Name>.Api.Tests` and `tests/<Name>.Mobile.Tests` (with Reqnroll one
`tests/<Name>.Tests`; `<Name>`, also the root
namespace, is the PascalCase of the artifact id, and an id that would shadow a type or namespace the code uses, such
as `task`, `path` or `serilog`, gets the suffix `Framework`: `TaskFramework`); every NuGet version is
pinned once in `Directory.Packages.props` (Central Package Management), the shared build settings are in
`Directory.Build.props` (nullable, analyzers, warnings as errors in CI) and `.editorconfig`. NUnit 4, xUnit.net v3 or MSTest runs the tests
(`dotnet test`; smoke tests carry the runner's category, `dotnet test --filter Category=Smoke`, with MSTest
`TestCategory=Smoke`), Playwright for .NET or Selenium WebDriver drives the browser (page objects in `Pages/`, a
base test in `Support/`: on Playwright's `PageTest`, or with Selenium on a `DriverFactory`), and the examples run
against a demo application (`DemoSut/`) the run starts on a free local port. The README of the project lists the IDE
versions for it (Visual Studio 2026 18.0+, for .NET 11 18.12+; Rider 2025.3+; VS Code with C# Dev Kit). The catalog has
25 options from 10a: .NET 10, NUnit, the classic approach, Playwright (web and API), RestSharp, AwesomeAssertions, Bogus,
JSON test data, Microsoft.Extensions.Configuration, DotNetEnv, Serilog, Allure, Chrome, Edge, Firefox and WebKit, `dotnet format`,
Docker, the English and Ukrainian tutorials, ADRs, `AGENTS.md`, and GitHub with GitHub Actions; 10b adds .NET 11, xUnit.net v3,
MSTest, Selenium WebDriver, retries of failed tests, Dependabot and gitleaks (both on by default), GitLab, Bitbucket and
Azure DevOps Repos, and GitLab CI/CD, Azure Pipelines, Bitbucket Pipelines, CircleCI, Jenkins and TeamCity, with the
starters `minimal` and `web-api`; 10d adds databases (ADO.NET, Dapper and Entity Framework Core on SQLite, PostgreSQL,
MySQL, MariaDB, SQL Server and Oracle, MongoDB, Redis, migrations with DbUp or FluentMigrator, and throwaway servers with
Testcontainers); 10e adds CSV, YAML and Excel test data, AutoFixture, dependency injection, NLog, Shouldly,
Snapshooter, Allure Report 3, ReportPortal and the test management step (Xray, Zephyr Scale, TestRail, Qase, Allure TestOps and
Azure Test Plans); 10f adds utilities (cloud storage SDKs, mail, SSH, PDF, HTML, JWT, mapping, test doubles), hardware
clients with simulators, non-functional checks (axe-core, k6, OWASP ZAP, Toxiproxy, visual comparison, NuGet audit),
StyleCop, Roslynator, .NET analyzers, Renovate, SonarQube, Object Mother and Loadable Component; 10g adds Atata, BDD with
Reqnroll (scenarios next to the test classes that need no scenario, on every runner) and mobile tests with Appium on Android
and iOS, on your own server or on BrowserStack or Sauce Labs devices; plan v3 adds Allure.Reqnroll (the Allure report of the
scenarios on every runner, with the secrets hidden before the results leave the build output); only packages that pass
the licence policy (MIT, Apache-2.0, BSD and similar; no FluentAssertions, Moq or other denied ids)
are offered, and the harness audits the licence of every resolved package.

**Starters, domains and upgrades for C# (plan 10i).** C# has eleven starters: the Java set with BDD with Reqnroll for
Cucumber, without TestNG + Selenium on Java 17, plus "Web UI + API, extended" (web and API tests with contract
and schema checks, a database, accessibility, Polly and Docker files). It has the fourteen domain presets of the other languages with .NET
libraries (RestSharp, Firely for FHIR, Bogus, k6, Polly, PdfPig) and simple mode in the wizard. Starters and domains
select free options only; a paid or restrictive one (HashiCorp Vault, TestRail) is named and stays your choice.
`fb freshness`, `fb metrics`, `fb status` and `fb upgrade` support C# through nuget.org, without a key. Newcomers
start with [C# for beginners](docs/guides/csharp-beginner.md) ([українською](docs/guides/csharp-beginner.uk.md)).

## Web app

The wizard runs in the browser. You choose the options step by step, fill in the project details and
download the generated project as a ZIP file.

Requirements: Node.js `^22.18.0` or `>=24.3.0`.

```sh
npm install
npm run app:dev       # development server with live reload
npm run app:build     # production build into packages/app/dist
npm run app:preview   # serves the production build locally
```

What the app offers:

- **Step-by-step choices.** Each option shows its badges and a short summary; an unavailable option
  explains why and links to the step that fixes it. When the cause is in the same step, one button replaces the
  conflicting option, for example "Replace Gson with Jackson 3".
- **Go to summary.** You need not walk through every step: the notice of an applied preset or domain and every step offer
  "Go to summary", the last step with the project details and the download.
- **Programming language.** The header switches between Java, TypeScript, Python and C# and says how many options each
  has. With the keyboard, Tab moves between the languages and Enter chooses one; the arrow keys change nothing. The first
  switch to a language keeps the tutorial you chose.
- **Step statuses.** The step list says in words, with an icon, where you are: "Current step", "Visited", "Skipped"
  (an optional step you left or passed without choosing anything) and "Not visited" (also for a step whose defaults
  you have not looked at yet). "Skipped" is about your choice: the project may still include the built-in tools such a
  step lists under "Always included". A step with a built-in default, such as Maven on the Build tool step, or with an
  option your other choices added automatically is never "Skipped". A problem comes first: "Required, not chosen" or
  "Needs attention". The statuses are kept in this browser only; links, exports and ZIPs do not carry them.
- **Domain.** The first step also asks for the domain of the system under test: Generic (default, changes
  nothing) or one of fourteen domain presets (Medical / Healthcare, Health & Fitness, Finance / Banking / FinTech,
  Insurance, Automotive, Sport / Betting, E-commerce / Retail, Telecom, Logistics, EdTech, Government / Public sector,
  Media / Streaming, Gaming, Travel / Hospitality). A domain pre-selects the
  options recommended for it, marks each recommendation with a 💡 badge and its reason, and adds "Domain notes" to the
  generated README (standards, tools that are not options, caveats). It only adds: it never overrides an option you
  chose, never pre-selects a paid or restrictive-license tool and never makes the selection invalid. A recommendation
  can name the options that already fill its role: with one of them chosen it stays a 💡 recommendation only (a Python
  domain does not pre-select Playwright's request client next to Requests or HTTPX). Switching the
  domain withdraws what the previous one added and you have not touched; a starter keeps the domain. The CLI applies a
  preset with `--preset <id>`; the `preset` key of a selection file alone only labels the domain. TypeScript has the
  same fourteen domains (plan 7i1b), recommending its own options (for example FHIR through fhir-kit-client, Faker,
  Kafka, gRPC, SOAP, axe-core, ZAP, k6) with notes rewritten for Node.js. Python has them too (plan 9i),
  recommending its own options (for example FHIR through fhir.resources, Faker, Kafka, gRPC, SNMP, Locust); mobile and
  SWIFT stay notes only. C# has them as well (plan 10i): FHIR through Firely, Bogus, Kafka, gRPC, SNMP, k6 and, unlike
  TypeScript and Python, Appium; SWIFT stays a note.
- **Starters.** The first step offers eleven preset selections (Web UI + API, API only, BDD with Cucumber,
  Minimal, TestNG + Selenium on Java 17, API + database, Mobile + API, Hardware QAT, API and protocols, Web with
  non-functional checks, Web with containers and infrastructure). A starter replaces the choices and keeps the
  project details; the notice offers your previous selection back. Each starter is a harness combo. TypeScript has
  eight of them: Web UI + API, API only, Minimal, API + database, Hardware QAT and API and protocols (plan 7i1a), and
  Web with non-functional checks and Web with containers and infrastructure (TS starters parity, catalog 2026.12.28).
  Python has eight (plan 9i): the Java set without BDD with Cucumber, TestNG + Selenium on Java 17 and Mobile + API;
  Web with containers and infrastructure uses Playwright. C# has eleven (plan 10i), see "Starters, domains and upgrades
  for C#" above.
- **Tutorial on the first screen.** Above the domain and the starters you can add the optional `TUTORIAL.md` (English or Ukrainian).
  It is the same choice as on the Tutorial step. A starter keeps it, and it does not affect "Matches your selection".
- **Compare options.** Each step with something to compare, the tool used by default included, has a "Compare options" table: license, pricing, status, version,
  Maven artifacts, constraints, the date the facts were verified and the documentation link. The Test runner,
  Web UI and Reports steps add sourced criteria (minimum Java, parallel execution, auto-waiting, browsers,
  report server, output), each with its source link and check date. A GitHub column shows stars, the latest
  release, the last push and the archived flag as of the date they were collected (`fb metrics`, below); the
  app never calls GitHub.
- **Complexity and freshness.** The Project step rates the selection Lean, Moderate or Heavy (options plus
  distinct dependencies), warns when a step has many tools, lists deprecated, restrictive-license and paid
  choices, and shows the catalog version with the verification dates. An option verified more than 90
  days ago gets a "Check freshness" badge. It also shows an approximate build time for the level: the
  smoke-run times of the harness combos of that level on one machine with a warm Maven cache (downloads
  excluded); for TypeScript and Python, install plus the first smoke run of the selected package manager
  (Python's Poetry and pip times are estimated from uv measurements).
  None of this blocks the build.
- **Download project (.zip).** The button on the Project step stays disabled while the selection has problems; each problem is listed with a
  link to its step. The ZIP is byte-identical to the one the CLI produces for the same selection
  (`npm run fb -- generate --selection <file> --out <dir> --zip`). `npm run fb -- --help` lists the commands and
  `npm run fb -- <command> --help` their options. The page confirms the download, or shows the reason why
  the project could not be built. If a part of the app itself did not load, for example after a site update, it asks you
  to reload the page: the selection is not the cause.
- **Saved progress.** Your progress is kept in the browser's local storage.
- **Start over.** "Start over" in the header puts back the default selection and project details of the current language
  and opens the first step. The replaced selection joins the list of "Bring back a replaced selection" below.
- **Export, import and share.** Export the selection as JSON, import it again later, or copy a link
  that contains the selection. The exported file can be passed to the CLI as is (`--selection`). Both
  the app and the CLI also read a bare selection and a generated project's `framework-builder.json`.
- **Bring back a replaced selection.** A share link or an import replaces your current selection. The replaced one stays in
  the browser's local storage, together with your saved selection of another language if the link or file overwrote it. A
  bar above the steps lists the replaced selections with their project name and language, also after a reload; "Bring back"
  opens any of them, and what you changed since then joins the list. Only the last five replaced selections are kept: a
  sixth one pushes out the oldest. If the browser storage is full or blocked, the wizard says so: some or all of them
  then last only until you reload the page, and one may not be brought back until there is room again.
- **Interface languages.** English and Ukrainian; the generated project is always in English (only the optional `TUTORIAL.md`
  follows the language you pick for it).
- **Learning mode.** Explains for beginners what each step is for. It is on when you open the wizard for the first time;
  the "Learning mode" button in the header switches it off and on, and the browser remembers your choice. It stays off
  when you already have saved progress. A link copied in learning mode opens it in a browser without a choice of its own
  (`&learning=on` at the end of the link); your own choice always wins. The preference is separate from the selection, so
  exports and ZIPs do not carry it.
- **Simple mode** (above the step list, off at first): the step list, Back and Next keep to the key steps (ten with Project).
  The first step, the open one and any step with a problem are always listed; the choices of the other steps stay.
- Steps with eight or more options have a search and the conditions "Free only" and "Without deprecated". Where options do the
  same job, a badge marks the one with the most npm / PyPI downloads or GitHub stars, with the number and its date.

What the generated project can use:

- **Build tool** (step 2, single choice, optional). Maven (default: `pom.xml` and the Maven Wrapper 3.3.4) or Gradle
  with the Kotlin DSL (Gradle 9.9.4: `settings.gradle.kts`, a `build.gradle.kts` per module, versions in
  `gradle/libs.versions.toml`, and `gradlew` / `gradlew.bat` with `gradle/wrapper/gradle-wrapper.jar` and the pinned
  distribution SHA-256). Gradle keeps the Maven command vocabulary: `./gradlew test -Psmoke`, `-Pdocker`
  and the other suite properties, and every `-D` (for example `-Denv=dev`) is passed to the test JVM. `./gradlew check` runs the code checks.
  Reports stay in `target/` (`target/surefire-reports`, `target/allure-results`), and the README, tutorial, CI and Docker
  files use the Gradle commands. Every option builds with Gradle too (plan 6b): Serenity BDD
  (serenity-gradle-plugin, `./gradlew aggregate`), Gatling (Gatling Gradle plugin, `-Pperf`), OWASP Dependency-Check
  (`-Psecurity`, report in `target/dependency-check/`), gRPC and Protobuf (protobuf-gradle-plugin), Avro (the Avro
  compiler in a build task), SonarQube (`./gradlew check sonar -x test`), the re-run of failed tests (Gradle test-retry
  plugin) and Xray (the reports imported through the Xray Cloud REST API with `curl`). With Gradle, the Allure report
  is opened with the Allure CLI (`allure serve target/allure-results`).
- **Runners.** JUnit 6 (default), JUnit 5 or TestNG.
- **Approaches** (step "Approach"). Classic (default); Cucumber (8.1.0 with JUnit 6 and TestNG, 7.34.9 with JUnit 5;
  with TestNG it is allowed with a ⚠, because `cucumber-testng` is deprecated for removal); Serenity BDD (5.4.2,
  JUnit 6 only; not available with Playwright or Selenide). Cucumber also writes `target/cucumber-report.html` and
  `target/cucumber.json`.
- **Web UI engines** (step "Web UI", multi-select). Playwright (default), Selenium WebDriver 4 and Selenide 7.19.3
  (on the same Selenium 4.54.0 line as Selenium). Playwright page objects use role-first locators
  (`getByLabel` / `getByRole`). With two or more engines the project gets a shared layer (`ui.UiEngine`,
  `ui.BrowserSession`, `ui.Ui`); the `ui.engine` key picks the engine (default: the first selected of Playwright,
  Selenium, Selenide), and Cucumber scenarios run on it (for example `-Dui.engine=selenide`).
- **Web extras.** WebDriverManager 6.4.1 (needs Selenium or Selenide; ⚠ with Serenity), Selenium-Jupiter 6.3.2
  (JUnit 6 and Selenium only) and stagehand 2.1.0 (⚠ deprecated, no release since 2022; needs Playwright). The
  extras are added as dependencies; WebDriverManager is also wired into the generated driver factories.
- **Browsers** (step 6, multi-select, optional; needs a web engine). Chrome, Firefox, Edge and WebKit (Playwright only).
  The first chosen is the default of the `browser.name` key (Chrome when none is chosen); `-Dbrowser.name=firefox` or
  the environment variable `BROWSER_NAME` switches the browser in every web engine (Serenity through a JUnit Platform
  launcher session listener). Playwright runs Edge as Chromium with the `msedge` channel.
- **Mobile** (step 7, multi-select, optional). Appium Android (UiAutomator2) and Appium iOS (XCUITest) on java-client
  11.1.0 (Selenium 4.50 or newer; it uses the catalog's Selenium 4.54.0 line), plus BrowserStack App Automate or Sauce
  Labs as capability presets (credentials only from environment variables; one cloud per project). The project gets a
  `framework-mobile` module (multi-module) with `MobileConfig`, `MobileCapabilities`, `MobileDriverFactory` and screen
  objects. The smoke tests check configuration, capabilities and screen-object wiring without a device; the device test
  (tag/group `mobile`) is excluded by default and runs with `-Pmobile` only when `APPIUM_URL` points to an Appium server
  you start yourself. No CI job starts an emulator, a simulator or a device. Not available with Serenity BDD; with
  Cucumber only the Appium layer is generated.
- **API** (step "API client"). JSON libraries: Jackson 2 (2.21.9), Jackson 3 (3.1.9) or Gson (2.15.0, deprecated:
  maintenance mode); only one per project. Clients: REST Assured (6.3.0 default, 7.0.0, 5.5.7; 5.5.7 needs Jackson 2
  or Gson), Java `HttpClient`, OkHttp 4.12.0, Retrofit (3.0.0 or 2.12.0; needs Jackson 2 or Gson, not Jackson 3),
  Playwright `APIRequestContext` (needs Playwright) and Karate 2.1.4 (JUnit 6 and Java 21+ only; not with Cucumber or
  Serenity). Without a JSON library the generated `User` is a plain record and there is no `Json` helper.
- **API extras.** REST Assured `json-schema-validator` (needs REST Assured), JsonUnit 6.4.1 (needs one JSON
  library) and Pact JVM 4.7.7 (JUnit 5 only; the example asserts on the body string and opts out of Pact telemetry).

- **Other protocols** (step 9, multi-select, optional; nothing is preselected). GraphQL and SOAP over REST Assured
  (queries in `src/main/resources/graphql/`, `XmlPath` with a WSDL in `src/main/resources/wsdl/`; need REST Assured),
  gRPC (grpc-java 1.86.0 with stubs generated from `src/test/proto` by `protobuf-maven-plugin`; adds Protocol
  Buffers), Protocol Buffers (protobuf-java and protobuf-java-util 4.36.2), Apache Avro 1.12.2 (classes generated from
  `src/test/avro`), WebSocket clients (OkHttp 4.12.0, Tyrus 2.2.2, Playwright `routeWebSocket`, which needs
  Playwright), Kafka (kafka-clients 4.4.0) and RabbitMQ (amqp-client 5.38.0, without Netty). Protocol helpers live in
  `framework-protocols` and the tests in `protocols-tests` (multi-module). The smoke tests talk each protocol in
  process: WireMock stubs for GraphQL and SOAP, an in-process gRPC server, a generated WebSocket echo server, Kafka's
  `MockProducer`/`MockConsumer`; the Kafka and RabbitMQ broker tests use Testcontainers (tag/group `docker`, run
  with `-Pdocker`, skipped without Docker). gRPC and Protocol Buffers exclude the Google Cloud option. MQTT is in the
  Hardware / QAT step. Industry standards: HAPI FHIR 9.0.0 (FHIR R4 resources: parse and encode, no REST client or
  validator), Prowide Core SRU2025-10.3.20 (SWIFT MT messages) and streaming manifests (HLS playlists with
  m3u8-parser 0.30, DASH MPD with the JDK XML parser; no playback, DRM or CDN checks), each with an offline smoke test.
  Spring GraphQL/WS/Kafka, Apache CXF, Confluent serializers, the WireMock gRPC extension, jPOS (ISO 8583, AGPL-3.0),
  dcm4che (DICOM) and ISO 20022 are not offered.
- **Database** (step "Database", multi-select, optional; nothing is preselected). Access: JDBC, Spring JDBC 7.1.0
  (without Spring Boot), Jdbi 3.55.0, MyBatis 3.6.0, Hibernate (7.4.17.Final or 6.6.59.Final; 6.6 is LGPL) and a hidden
  HikariCP 7.1.0 pool that the access options bring. Drivers: PostgreSQL, MySQL (GPL-2.0 with the Universal FOSS Exception,
  marked restrictive), MariaDB, Oracle (`ojdbc17`, Oracle Free Distribution, Hosting, and Use Terms and Conditions,
  marked restrictive), SQL Server, SQLite and H2. Migrations:
  Flyway 13.13.0 (or 12.11.0) or Liquibase 5.0.4 (FSL-1.1-ALv2, marked restrictive; 4.33.0 is Apache-2.0); one tool per
  project. Containers: Testcontainers 2.0.5 (or 1.21.4). NoSQL: MongoDB, Jedis (8.1.0 with `RedisClient`, 7.5.3 with
  `JedisPooled`) and Lettuce; one Redis client per project. A database project keeps the DB code in the one module (single-module) or gets the modules
  `framework-db` and `db-tests` (multi-module), an in-memory H2 demo database in the default environment (`db.url`, `db.user`,
  `db.password`), and `stage`/`prod` read `DB_URL`, `DB_USER` and `DB_PASSWORD` from the environment. `mongo.uri` and
  `redis.uri` are empty everywhere and are set through `MONGO_URI` / `REDIS_URI`. No
  database step definitions are generated for Cucumber.
- **Hardware / QAT** (step 11, multi-select, optional; nothing is preselected). Qualification and acceptance tests for
  devices and firmware: Modbus TCP (j2mod 3.4.0), MQTT 3.1.1 (HiveMQ MQTT Client 1.4.2), OPC UA (Eclipse Milo 1.1.8),
  SNMP v2c (SNMP4J 3.13.2), serial ports (jSerialComm 2.11.4, LGPL-3.0 or Apache-2.0) and SCPI over TCP (generated
  code, no library). The project gets a `framework-hardware` module (multi-module) with a QAT core (`Device`,
  `TestStation`, `Limits` with a marginal band, `Measurement`, a JSON `TestRecord` in `target/qat-records/`, attached to
  Allure when Allure is chosen) and, per protocol, a client and an in-process simulator. The smoke tests run every
  procedure against its simulator on loopback, so CI needs no hardware; no physical device, port or instrument is
  opened. MQTT and OPC UA share the Netty 4.2 line of the Azure SDK and exclude the AWS SDK and Google Cloud options.
  With Cucumber or Serenity BDD only the library is generated.
- **Test data** (step 13, "Test data", multi-select, optional). Generators: Datafaker (2.7.0, or 3.0.0; preselected),
  Instancio (6.2.2 with JUnit 6 or TestNG, 5.6.0 with JUnit 5; there is no TestNG module, so TestNG gets `instancio-core`
  only) and EasyRandom 6.0.1 (its README still says "maintenance mode"). Sources for data-driven tests: JSON (preselected;
  adds Jackson 2 unless Jackson 3 or Gson is selected), YAML (conflicts with Gson; adds Jackson 2 unless Jackson 3 is selected; Jackson YAML, hidden `jackson2-yaml` / `jackson3-yaml`), CSV
  (Commons CSV 1.14.1) and Excel (Apache POI 5.5.1 or 6.0.0). Every project, with or without a data option, gets the core
  classes `RunId`, `TestDataFactory` and `TeardownRegistry` (package `<package>.core.data`) and smoke tests for them: test
  data carries the run id as a prefix (`-Drun.id=<id>` sets it; otherwise a timestamp plus random characters), so parallel
  runs with the default prefix do not collide (a shared `-Drun.id` across several JVMs or modules shares the prefix, so ids can collide there), and the registry drains in the after-hook even when a test fails. A project with HTTP API options also
  gets the `UserLifecycleTest` teardown demo.
- **Configuration & DI** (step 14, "Configuration & DI", multi-select, optional). Configuration: the built-in `ConfigLoader`
  with `.properties` files plus `dotenv-java` 3.2.0 (preselected; the `.env` lookup stops after the project root; `.env` is
  git-ignored and `.env.example` lists the keys with empty values), Typesafe Config 1.4.10 (`.conf` files), SmallRye Config
  (4.3.0 or 3.18.3) and Owner 1.0.12 (⚠ deprecated, no release since 2020); one file layer per project. The precedence is the
  same with every option: `-D` > environment variable > `.env` > file. Dependency injection: Spring 7.1.0 (`spring-di`,
  JUnit 6 and TestNG only, not with Serenity), Guice 7.0.0 (⚠ deprecated, no release since 2023) and PicoContainer 2.16 (2.15.2 with JUnit 5)
  (added automatically with Cucumber or Serenity); one container per project. Cucumber uses the matching hidden
  `cucumber-picocontainer`, `cucumber-spring` or `cucumber-guice` module. Serenity works only with PicoContainer, through a
  generated `SerenityPicoObjectFactory`; step classes whose constructor takes Serenity's `Pages` object are not supported.
  Spring `@ConfigurationProperties` is not offered yet.
- **Assertions** (step 12). AssertJ 3.27.7 (default) and Google Truth 1.4.5 (test scope; it brings the JUnit 4 jar
  `junit:junit` 4.13.2, which no runner uses). Hamcrest has no option: it comes with REST Assured (2.2 with 6.3.0, 3.0
  with 7.0.0). `BaseTest.softly(...)` groups assertions: AssertJ `SoftAssertions` when AssertJ is selected, otherwise
  JUnit `assertAll` or TestNG `SoftAssert` (Truth's `Expect` is a JUnit 4 rule).
- **Logging** (step 15, single choice). SLF4J with Logback (default) or Log4j 2 (2.26.1, or 2.25.6 from the LTS line). Both
  write the console, `target/logs/run.log` and one file per test attempt, `target/logs/tests/<name>[-n].log`, keyed on the
  MDC key `testName`. The log level comes from the config key `log.level` (`DEBUG` in the default environment, `INFO` in
  the others) with the usual precedence `-D` > environment variable > `.env` > file, for example `-Dlog.level=TRACE`.
- **Reports** (step 16, multi-select). Allure Report 2 (default; adapters 3.1.1 with JUnit 6 and TestNG, 2.35.6 with
  JUnit 5; the report runtime is pinned to Allure 2.46.2, because `allure-maven` 3.x builds Allure 3 when no version
  is set) and Allure Report 3 (3.33.0; needs Allure Report 2 (its adapters write the results); `allure-maven` downloads its own Node.js, 22.18 or newer).
  ReportPortal (agents 5.5.8 for JUnit 5 and JUnit 6 (⚠), 5.6.8 for TestNG; configuration only, no server; `rp.enable=false`
  and no key in `reportportal.properties`, `RP_ENABLE=true` plus `RP_*` turn it on; not with Cucumber or Serenity).
  ExtentReports 5.1.2 (⚠ being sunset) and ChainTest 1.0.12 (⚠ no release since 2025-03-28, no JUnit 6 module, not with
  Log4j 2); both write a local HTML report and are not offered with Cucumber or Serenity. Failed tests keep a screenshot, the
  page source and the test log under `target/` (and in Allure when selected); with Playwright the trace and video are kept
  for failed attempts only (`playwright.trace` and `playwright.video`: `off`, `on` or `retain-on-failure`). HTTP
  request/response attachments exist only for REST Assured.
- **Utilities** (step 17, multi-select, optional; eight groups with headings). Defaults: Lombok, Commons Lang3, Awaitility.
  - A, code generation: Lombok 1.18.48 (default), MapStruct 1.6.3 (⚠ Java 25 is not documented) and Manifold 2026.1.16. They
    are wired through `annotationProcessorPaths` (javac 23+ no longer runs processors from the classpath), with an example
    test each.
  - B, core helpers: Commons Lang3 3.22.0 (default), Commons IO 2.22.0, Commons Text 1.15.0, Guava 33.8.0-jre.
  - C, waiting and retries: Awaitility 4.4.0 (default). Retries, one mechanism per project: JUnit Pioneer 2.3.0
    (`@RetryingTest`, JUnit 5 only), a TestNG `RetryAnalyzer` (opt-in per test) or Surefire `rerunFailingTestsCount` 2
    (global; ⚠ with Cucumber or Serenity, where re-running scenarios is not verified). Every failed attempt keeps its own
    evidence files.
  - D, classpath scanning: Reflections 0.10.2 (⚠ last release in 2021) and ClassGraph (5.0.2 on Java 17 and 21, 6.0.2 on Java 25).
  - E, documents and HTML: PDFBox 3.0.8 and jsoup 1.24.1 (Apache POI comes with the data option for Excel).
  - F, cloud storage SDKs: AWS SDK v2, Azure SDK, Google Cloud (one cloud SDK per project) and MinIO 9.0.4.
  - G, security and tokens: Bouncy Castle 1.87 and Nimbus JOSE + JWT 10.11.
  - H, mail, validation, mocks, SSH: Angus Mail 2.0.5, GreenMail 2.1.16 (⚠ with JUnit 6; not with Angus Mail),
    Hibernate Validator 9.2.0.Final, Mockito 5.25.0 (⚠ with JUnit 6; `-javaagent` wired into Surefire) and JSch (mwiede) 2.28.9.

  Most utilities are a dependency plus a short usage snippet in the generated README ("Utilities" section; the snippets use
  placeholders and read hosts and secrets from the environment). The snippets are compiled only for the four wired options
  (Lombok, MapStruct, Manifold, Mockito). Java 25 combinations run only in CI.
- **Test management** (step 18, single choice, optional; none by default). Qase (reporter 4.1.67 for JUnit 5/6 and TestNG;
  off unless `QASE_MODE=testops`, settings only from `QASE_*` environment variables; not with Cucumber or Serenity), Xray
  (JUnit extensions 1.1.0 with JUnit 6, 0.12.0 with JUnit 5; the report is imported through the Xray Cloud
  REST API), Zephyr Scale Cloud (Surefire XML through the REST API), TestRail (the Python `trcli` 1.16.0) and Allure
  TestOps (`allurectl watch`; needs Allure Report 2). The last three add nothing to the build. `@QaseId` / `@XrayTest`
  example tests, a README section with the upload command and, with GitHub Actions, an upload that runs only when its
  secret is set and never for a pull request. In the other CI systems Qase and ReportPortal are switched off for pull requests too
  (CircleCI and TeamCity: for every push). ⚠ The uploads were not run against live services. Azure DevOps Test Plans
  (only with Azure Pipelines): the pipeline always publishes the JUnit results (`PublishTestResults@2`) for
  association with test cases, and the runtime parameter `testPlan` runs a plan's automated tests with
  `AzureTestPlan@0`. Zephyr Essential is not offered.
- **Non-functional testing** (step 19, multi-select, optional; nothing is preselected). Accessibility with axe-core
  4.14.1 (Deque) for Selenium / Selenide or Playwright: `AccessibilityChecker` and a text report in `target/a11y/` (and
  Allure); a smoke check that the login page has no critical or serious violation, a WCAG 2.2 AA scan of every demo page
  in `-Pa11y`. Visual comparison with a generated `VisualComparator` (JDK `ImageIO`, per-channel tolerance, diff image):
  a smoke self-check, baselines in `src/test/visual-baselines/` compared in `-Pvisual` (a missing baseline is written and
  fails once; `-Dvisual.update=true` rewrites them). Load testing with Gatling 3.16.1 (Java DSL simulation of the demo
  SUT with assertions, `./mvnw verify -Pperf`, `-Dperf.seconds` sets the duration; HTML report in `target/gatling/`).
  Security: ZAP 2.17.1 (Docker image driven by `zap-clientapi` 1.17.0 through Testcontainers: spider, passive scan, no
  High alert) and OWASP Dependency-Check 13.0.0 (`aggregate`, fails on CVSS 7 or more, NVD key from `NVD_API_KEY`), both
  in `-Psecurity`. Resilience: Toxiproxy 2.13.0 through Testcontainers (latency and outage of the demo SUT, `-Pdocker`).
  Gatling, ZAP and Toxiproxy live in `nonfunctional-tests` (multi-module). The default and smoke runs skip the tags
  `a11y`, `visual` and `security`; every CI gets a nightly `nonfunctional` job that runs the chosen profiles.
  Applitools Eyes and Percy (paid), JMeter DSL and `jmeter-maven-plugin` are not offered. ⚠ ZAP and Toxiproxy ran only
  on Linux CI with Docker; Dependency-Check was not run against the NVD feed.
- **Patterns & architecture** (step 20, multi-select, optional). Architecture decision records (default): one MADR
  4.0.0 record per step with a choice in `docs/adr/`, written from the catalog texts (the chosen option, the alternatives
  and when each one fits), dated by the catalog verification date, never the clock. Page Factory (`@FindBy` fields in the Selenium page
  objects; Selenium only, not with Serenity; ⚠ legacy in the Selenium documentation), Object Mother (`UserMother` personas
  on `TestDataFactory`, with a smoke test) and `AGENTS.md` for coding agents (default; plus a `CLAUDE.md` that imports it
  with `@AGENTS.md`), built from the selection: commands, module layout, packages, conventions, no versions, under 8 KiB.
  Screenplay (Serenity BDD with Selenium only): the login scenario's steps become an actor with a `LogIn` task and a
  `TheStatusMessage` question (`serenity-screenplay`, `serenity-screenplay-webdriver`). Loadable Component (Selenium
  only, not with Serenity): `LoginPageLoadable` knows how to open itself and check that it is loaded, with a smoke test (not with Cucumber). Every project with examples also
  gets the default patterns, listed read-only on the step and in the README: Page Object with a Base Page and a Page
  Component (`LoginForm`), Fluent pages, a test-data Builder (`UserBuilder`), factories, ThreadLocal drivers, Strategy for several
  engines, Service Object, a steps Facade (`LoginSteps`, classic tests), Template Method base tests, a Singleton
  configuration and listeners as Decorators.
  Nothing else is added to the build.
- **Version control** (step 21, single choice, required; GitHub by default). GitHub, GitLab, Bitbucket Cloud or Azure
  DevOps Repos: the host's pull / merge request template and a commented `CODEOWNERS` placeholder where the host reads one,
  plus a README section. GitHub Actions and Dependabot need GitHub.
- **CI/CD** (step 22, multi-select). GitHub Actions and Jenkins (a declarative `Jenkinsfile` for a Linux agent: suite and
  environment parameters, a nightly regression run, JUnit, artifacts and Allure). ⚠ The `Jenkinsfile` was not run on a
  Jenkins server. GitLab CI (`.gitlab-ci.yml`, needs GitLab), Azure Pipelines (`azure-pipelines.yml`; Azure Repos, GitHub
  or Bitbucket), Bitbucket Pipelines (needs Bitbucket), TeamCity (Kotlin DSL `.teamcity/settings.kts`) and CircleCI
  (`.circleci/config.yml`; GitHub, Bitbucket or GitLab): smoke on pull requests, a nightly regression, a manual run with
  suite and environment, Maven cache, test reports and artifacts; tests, code checks and Sonar run as parallel jobs.
  ⚠ None of these pipelines was run on its service: the YAML files were checked against the official JSON schemas and
  `settings.kts` was compiled with the TeamCity DSL Maven plugin. With two or more browsers (step "Browsers") every CI
  runs the tests once per browser in its native matrix (GitHub `strategy.matrix`, GitLab `parallel:matrix`, Azure
  `strategy.matrix`, CircleCI matrix jobs, Bitbucket parallel steps, the TeamCity matrix feature, a Jenkins `matrix`);
  each cell sets `BROWSER_NAME`. ⚠ Edge in the `cimg` images (GitLab, Bitbucket, CircleCI) was not tried.
- **Code quality** (step 23, multi-select, optional; Spotless by default). Spotless (unused imports, whitespace, final
  newline, LF), Checkstyle (14.5.0; 12.3.1 on Java 17), PMD 7.30.0 and SpotBugs run in `./mvnw verify -DskipTests` with
  rulesets generated into `config/`; Dependabot or Renovate keep dependencies up to date. With a check, the GitHub Actions
  workflow gets a `quality` job and the `Jenkinsfile` a `Quality` stage. Build plugins only add a version property.
  SonarQube Server / SonarQube Cloud (`sonar-maven-plugin` 5.9.0.7382, no executions): every chosen CI gets a Sonar job
  that runs `verify sonar:sonar -DskipTests` only when `SONAR_TOKEN` is set and never on the nightly run.
  Secret scanning (group "Secret scanning", off by default): Gitleaks 8.30.1 (MIT) adds `.gitleaks.toml` (default rules,
  allowlist for build output only; `.env.example` stays scanned), a POSIX `sh` pre-commit hook in `.githooks/` that
  `init-git` switches on (`core.hooksPath`; without gitleaks installed it only warns) and a `secrets` job in every chosen
  CI that downloads the pinned gitleaks release, checks its SHA-256 and scans the full git history on pull requests and
  pushes (not on the nightly run).
- **Infrastructure** (step 24, multi-select, optional; Docker is preselected in a fresh wizard). Containers: Docker or
  Podman get a `Dockerfile` whose image runs the smoke tests (the Playwright image or the Selenium standalone image of the
  default browser with the Temurin JDK copied in, otherwise `eclipse-temurin`; tags pinned; the Selenium images of Edge are amd64 only),
  `.dockerignore` and a `docker-compose.yml` with the `tests` service and, behind compose profiles, the services the
  selection needs (Selenium Grid, Playwright server, Keycloak, Vault, Kafka, RabbitMQ, SonarQube). Remote browsers:
  Selenium Grid 4.54.0 (Selenium, Selenide) or the Playwright 1.66.0 server, switched on by `browser.remote.url`
  (`BROWSER_REMOTE_URL`; empty = local browsers). Cloud browser farms for Selenium / Selenide: BrowserStack, Sauce Labs or
  TestMu AI (`browser.cloud`, credentials from environment variables). Auth: a generated OIDC `AuthClient` (discovery,
  client credentials or password grant, token cache) with Keycloak 26.8.2 (recommended; realm file, compose service,
  Docker check), Entra ID, Okta, Auth0 or generic OIDC presets. Secrets: a `SecretStore` for HashiCorp Vault 2.2.2 (KV v2
  over the JDK HTTP client) or AWS Secrets Manager (SDK 2.59.16). Smoke tests use in-process stubs; Keycloak, Vault, the
  grid and the Playwright server are checked in Docker (`-Pdocker`). Not offered yet: MockServer, Moon, Azure Playwright
  Workspaces, Playwright on cloud farms, Azure Key Vault, ReportPortal in compose, cloud device farms beyond plan 3g.
- **Tutorial** (step 25, single choice, optional; none by default). "Tutorial in English" or "Tutorial in Ukrainian"
  adds `TUTORIAL.md`, a guided tour of exactly this project: how to run the tests, where the configuration, page objects,
  API clients, tests and reports live, what each chosen tool does and which files it added (CI files included), and
  exercises with collapsed solutions (your first test; a page object and UI test for the first web engine; an API
  test with REST Assured; a first scenario with Cucumber or Serenity). The README points to it; nothing else in the
  project changes, so an unfinished exercise cannot break the build. The harness writes the solutions into the project
  and runs them (`expect.tutorial`).
- **Cloud profile.** Checks against paid or personal accounts (browser farms, SaaS identity providers, AWS) are tagged
  `cloud`, run only with `-Pcloud` and are skipped without credentials; CI never runs them.
- **Docker profile.** Container tests are tagged `docker`, run only with `-Pdocker` and are skipped when Docker is not
  available; smoke and default runs never start containers.

### Privacy

The app runs entirely in your browser; nothing you enter leaves it; no trackers. It has no analytics,
loads no external fonts or scripts, and sends no requests to other servers. Downloads are created in the
browser. An automated end-to-end check verifies that every request goes to the site that serves the app.

### Checks

```sh
npm test            # unit tests
npm run typecheck
npm run app:e2e     # end-to-end, accessibility (axe, WCAG 2.2 AA) and privacy checks in a browser
```

`npm run app:e2e` uses Playwright. On a machine without Playwright's browsers, run it against an
installed browser channel instead, for example Microsoft Edge: set `PW_CHANNEL=msedge`
(PowerShell: `$env:PW_CHANNEL='msedge'; npm run app:e2e`).

### Harness

The harness generates a project for every `harness/combos/*.json` and runs its smoke suite with the Maven
Wrapper, or with the Gradle Wrapper for the `gradle-*` combos; the combos of the other languages (`ts-*`, `py-*`,
`cs-*`) run with their own tools (`npm run harness`, or `npm run harness -- <combo>`). A smoke run that executes no tests fails. A combo can
carry an `expect` block that the harness removes before generating:

```json
"expect": { "smokeTestsMin": 11, "smokeTestsMax": 11, "fullRunExceedsSmoke": true }
```

`fullRunExceedsSmoke` adds a run without the `smoke` profile, which must pass and execute more tests than the smoke
run. Web combos include `selenide-junit6-single`, `bdd-cucumber-selenide-testng-single`, `multi-web-junit6-multi`,
`bdd-cucumber-multiweb-testng-single`, `wdm-selenium-junit6-single` and `bdd-serenity-junit6-selenium-single`.

API combos include `api-only-multi`, `api-clients-junit6-multi`,
`api-jackson3-junit5-single`, `api-gson-testng-single`, `api-extras-junit5-single`, `api-extras-selenium-junit5-multi`,
`api-clients-selenium-gson-junit6-single`, `karate-junit6-single`,
`playwright-api-junit6-multi`, `bdd-cucumber-okhttp-junit6-single`, `bdd-cucumber-junit6-playwright-api-multi` and
`bdd-cucumber-testng-api-single`.

Database combos include `db-jdbc-junit6-single`, `db-jdbc-testng-multi`, `db-access-junit5-multi`,
`db-hibernate-junit6-single`, `db-liquibase-jdbi-testng-single`, `db-testcontainers-junit6-single`,
`db-api-testcontainers-junit5-multi` and `bdd-cucumber-db-junit6-single`.

Utilities combos include `utilities-processors-junit6-single`, `utilities-processors-extent-junit6-single`,
`utilities-lombok-testng-java17-multi`, `java25-utilities-processors-single`, `utilities-helpers-junit5-single`,
`utilities-helpers-spring-testng-multi`, `utilities-test-tools-junit6-single`, `utilities-mockito-allure-testng-multi`,
`utilities-mail-junit5-single`, `utilities-scanning-junit6-single`, `java25-utilities-scanning-single`,
`utilities-aws-minio-junit6-single`, `utilities-azure-testng-multi`, `utilities-gcp-junit5-single`,
`utilities-gcp-selenium-wdm-junit5-single`, `utilities-security-junit6-multi`, `utilities-all-junit6-single` and
`utilities-all-testng-multi`.

Test management and patterns combos include `tms-qase-junit6-single`, `tms-qase-testng-multi`, `tms-xray-junit6-single`,
`tms-xray-junit5-multi`, `tms-allure-testops-junit5-single`, `patterns-page-factory-junit6-single`,
`patterns-object-mother-testng-multi`, `patterns-screenplay-serenity-junit6-single` and
`patterns-screenplay-serenity-quality-java17-single`.

Code quality combos set `"verify": true` in `expect`: a further run `verify -DskipTests -Denv=dev` must pass, so every
chosen check (Spotless, Checkstyle, PMD, SpotBugs) runs on the generated code. They include `quality-all-java17-single`,
`quality-cucumber-jenkins-gitlab-multi`, `quality-java25-testng-multi`, `quality-serenity-azure-java25-single`,
`defaults-multi` and the CI combos `ci-gitlab-sonar-cucumber-multi`, `ci-azure-test-plans-serenity-java25-single` and
`ci-teamcity-circleci-playwright-multi`; `ci-bitbucket-pipelines-java17-single` covers Bitbucket Pipelines with Sonar on
Java 17.

Test data combos include `data-generators-junit6-single`, `data-instancio-junit5-single`, `data-instancio-testng-multi`,
`data-sources-junit6-multi`, `data-jackson3-httpclient-junit6-multi`, `data-yaml-jackson3-testng-single` and
`api-karate-data-json-junit6-single`.

Configuration and DI combos include `config-typesafe-junit6-single`, `config-typesafe-serenity-junit6-single`,
`config-smallrye-testng-multi`, `config-owner-junit5-single`, `di-spring-junit6-multi`, `di-spring-testng-single`,
`di-guice-junit5-single`, `di-guice-selenium-junit6-multi`, `bdd-cucumber-spring-junit6-single` and
`bdd-cucumber-guice-testng-multi`. `db-spring-jdbc-rest-assured-junit6-single` pins the `commons-logging` convergence
of Spring JDBC with REST Assured.

Assertions, logging, reports and retries combos include `assertions-truth-junit6-single`,
`assertions-truth-assertj-testng-multi`, `logging-log4j2-junit6-single`, `logging-log4j2-testng-multi`,
`logging-log4j2-cucumber-junit5-single`, `logging-log4j2-excel-junit6-single`, `playwright-testng-single`,
`allure3-junit6-single`, `reportportal-junit6-single`, `reportportal-testng-single`, `reportportal-log4j2-junit5-multi`,
`extent-junit5-java17-single`, `extent-junit6-single`, `extent-testng-multi`, `chaintest-junit5-single`,
`chaintest-testng-multi`, `retry-pioneer-playwright-junit5-single`, `retry-testng-playwright-single`,
`retry-surefire-playwright-junit6-multi`, `retry-surefire-testng-single` and `retry-surefire-cucumber-junit6-single`.

Domain preset combos `preset-<id>` (one per preset, for example `preset-medical`, `preset-finance`, `preset-telecom`)
equal the preset applied to the default selection with the combo's Java version and structure (a CLI test checks this);
the four presets of plan 3m also have a Gradle combo with a tutorial (`gradle-preset-government-tutorial-uk-java25-multi`,
`gradle-preset-media-tutorial-en-java17-single`, `gradle-preset-gaming-tutorial-uk-java21-multi`,
`gradle-preset-travel-tutorial-en-java21-single`). `industry-testng-single`, `industry-junit5-multi` and
`gradle-industry-testng-single` cover HAPI FHIR, Prowide Core and the streaming manifests (HLS, DASH).
`"docker": true` marks a combo with Testcontainers tests (tagged `docker`). The smoke run and the run without profile
must not run them; with `HARNESS_DOCKER=1` (a Docker daemon is needed; CI sets it on Linux only) the harness also runs
`test -Pdocker -Denv=dev`, which must execute at least one test. Without the variable it prints
`docker run skipped (HARNESS_DOCKER not set)`. Locally without Docker, `-Pdocker` reports the container tests as skipped.

`"cloud": true` marks a combo with tests tagged `cloud`: the smoke run and the run without profile must not run any
`*CloudTest`, and `test -Pcloud -Denv=dev` must report at least one and execute none (no credentials, all skipped).
`"container": true` marks a combo with Docker or Podman files: with `HARNESS_DOCKER=1` the harness runs
`docker compose config -q`, builds the image and runs it (the smoke tests inside the container), then removes the image;
without the variable it prints `container check skipped (HARNESS_DOCKER not set)`.

Secret scanning: with `HARNESS_GITLEAKS` set to a gitleaks binary (named `gitleaks` or `gitleaks.exe`; CI downloads the
catalog's version and checks it against the release checksums), the harness runs `gitleaks dir` on every generated
project before Maven and fails the combo on a finding; without it, it prints `Secret scan skipped` once (not a SKIP).
`"gitHook": true` marks a combo with the Gitleaks option: the harness runs the generated `init-git.ps1` (Windows) or
`init-git.sh`, which must create the first commit with `core.hooksPath` set to `.githooks` and the hook recorded as
executable; with `HARNESS_GITLEAKS` the hook must then stop a commit of a fake AWS key. The combos are
`secrets-gitleaks-spotless-java17-single`, `secrets-gitleaks-testng-java25-multi` and
`secrets-gitleaks-api-bitbucket-azure-single` (together all seven CI systems).
For example: `$env:HARNESS_GITLEAKS='C:\tools\gitleaks\gitleaks.exe'; npm run harness`.

TypeScript combos (`harness/combos/ts-*.json`, `"language": "typescript"`) run on the Node.js major of their build
option: `node` on `PATH` when it matches, else the directory in `HARNESS_NODE_<major>` (CI sets `HARNESS_NODE_22` and
`HARNESS_NODE_26`), else the version `fnm` has installed (`fnm install 22`, `fnm install 26`); without it the combo
SKIPs. The harness generates the project, installs it with its package manager (pnpm and Yarn through a Corepack the
harness installs once per run), downloads Firefox/WebKit when the combo chose them, runs `typecheck` (and `lint` /
`format:check` / `knip` when the project has them), then `test:smoke` and the full run, counting the tests from the runner's
JSON report (Playwright, Vitest or Jest, chosen from the project's `test` script; for Vitest and Jest the executed
tests are the passed and failed ones), and a last `test` with the project's own reporters. Their `expect` keys are `smokeTestsMin` / `smokeTestsMax`,
`fullTestsMin` / `fullTestsMax` and `fullRunExceedsSmoke`, plus `docker`, `gitHook` (as for Java) and `husky`: a combo
with the Husky + lint-staged option, whose init-git must set `core.hooksPath` to `.husky/_`, and whose hook must format
an unformatted JSON file in a commit (with Prettier or Biome). The browser is `PW_CHANNEL` (default `msedge` on Windows,
`chrome` elsewhere; CI sets Chrome on ubuntu and Edge on windows); the WebDriver engines get `BROWSER` (default
`edge` when `PW_CHANNEL` is `msedge`, else `chrome`), and Stagehand uses `STAGEHAND_BROWSER_PATH` when it is set (a
Chromium without a policy that blocks extensions). Each combo gets its own demo port from 4311. For
example, every TypeScript combo on Windows:

```powershell
$env:PW_CHANNEL='msedge'; $env:HARNESS_OUT_DIR='C:\fbh'
npm run harness -- (Get-ChildItem harness/combos/ts-*.json).BaseName
```

Python combos (`harness/combos/py-*.json`, `"language": "python"`) need uv: the binary in `HARNESS_UV`, else `uv` on
`PATH`, and it must be the catalog's uv version (a mismatch FAILs). The Python comes from uv only
(`UV_PYTHON_DOWNLOADS=never`, `UV_MANAGED_PYTHON=1`; install them once with `uv python install 3.12 3.13 3.14 3.15`;
`UV_PYTHON_INSTALL_DIR` and `UV_CACHE_DIR` are kept), never from `PATH`; without uv or the combo's Python the combo
SKIPs. The harness generates the project, checks `.python-version`, runs `uv sync`, then every tool in the project's
`.venv` (`uv run --no-sync python -P -m …`): `ruff check .` and `ruff format --check .` with ruff, `mypy` with mypy,
`pytest -m smoke` and `pytest`, counting the tests from their JUnit XML, and checks that `reports/report.html`
(pytest-html) and `allure-results` (allure-pytest) were written. `expect` keys are the TypeScript ones. The browser is
`PW_CHANNEL`, and `PLAYWRIGHT_BROWSERS_PATH` points to an empty directory, so no downloaded browser can stand in;
with Firefox or WebKit chosen the harness downloads those into it (`python -m playwright install firefox webkit`).
With Poetry or pip chosen (plan 9b) the package manager is the catalog's pin: Poetry is never installed, uv runs it
(`uv tool run --python <uv-managed Python> --from poetry==x.y.z poetry`: `poetry env use <uv-managed Python>`, `poetry sync`); pip gets
`<uv-managed Python> -m venv .venv`, the pinned pip, then `pip install --group dev`. In a multi-module project every
folder with a `pyproject.toml` is a module, pip installs them with the `--no-deps -e` list of the README's Quick start (which must
name every module), and every module's package must import from its own folder (`modules: N in place`). `expect.docker` is required exactly
when the project declares the `docker` marker: no tagged test may appear in the smoke or full report, and with
`HARNESS_DOCKER=1` a third run, `pytest -m docker`, must run at least one test.
For example, every Python combo on Windows:

```powershell
$env:PW_CHANNEL='msedge'; $env:HARNESS_OUT_DIR='C:\fbh'; $env:HARNESS_UV='C:\tools\uv\uv.exe'
npm run harness -- (Get-ChildItem harness/combos/py-*.json).BaseName
```

Local workaround for Windows only: if a long combo name makes the module path exceed 260 characters (Surefire
cannot fork), set `HARNESS_OUT_DIR` to a short directory, for example
`$env:HARNESS_OUT_DIR='C:\h'; npm run harness`.

Only one harness run works at a time on a machine. Before the first combo the harness creates the lock file
`<os temp dir>/aqa-framework-builder-harness.lock`, which every clone shares. A second run waits, checking every 30 s
and printing which run holds the lock, until the first run ends. A lock is stale, and the next run takes it over, when
its process is gone, when it was created before the last boot, or when it is older than `HARNESS_LOCK_MAX_HOURS`
(default 12). `HARNESS_LOCK=<path>` moves the lock file, and `HARNESS_LOCK=off` turns the lock off.

Every combo has a time limit, `HARNESS_COMBO_TIMEOUT_MINUTES` (default 30, 20 in CI; `0` or `off` turns it off). The
longest combo in CI took about 5 minutes on Windows and under 4 minutes on Ubuntu (the `main` run of
2026-12-20).
When a combo is still running at the limit, the harness kills the process tree of the command it runs (a hung browser
teardown, for example), marks the combo FAIL with "timeout" and goes on with the next combo. It still removes the
container and image of a Docker smoke run that the limit stopped, and waits for that removal before the next combo. A
short synchronous check (a tool version probe, a `git` call or a test collection) cannot be stopped this way, so each
has a limit of its own: after 5 minutes it is killed, with any process it started, and the combo FAILs. A combo that
ran out of time starts no further check. The check's command line and its output so far go to the combo log.
The harness exits at the latest 30 s after its summary, even if a process it started survived the kill.

Every command of a combo has a limit too, `HARNESS_COMMAND_TIMEOUT_MINUTES` (default: half of the combo limit, so 10 in
CI; `0` or `off` turns it off). At the limit the harness writes the command's processes, a thread dump of every JVM among
them and the stacks of its Python and Node.js processes to `<combo>.threads.log`, kills them and marks the combo FAIL. It stops only what it started: the process tree
of the command, the Gradle daemons of its own registry (`.gradle-daemons` in the output folder) and, on Linux, processes
that outlived their parent. On Windows such an orphan, other than a Gradle daemon, keeps running: the file only lists
the processes started since the combo began whose parent has ended or that are browsers, drivers or runtimes (their command
lines only on CI, because on a workstation they may be yours).

The combo log has a line with the time at the start and at the end of every command, so it shows which command hung. The
stacks come from two small hooks (`harness/hang-hooks/`), loaded through `PYTHONPATH` and `NODE_OPTIONS`: they write
once, up to 20 s before the limit, and change nothing in the generated project. Python shows every thread, also one that
waits for a lock, a socket or a process, but nothing while a native call holds the interpreter lock. Node.js shows its
active handles, but nothing while a synchronous call blocks it or one of its workers. The hooks add a `sitecustomize`
module, which hides another one of that name, and a `--require`, which `node --permission` rejects, and on
Linux Python 3.12 and newer warn about `os.fork()`, because the hook is a second thread.
With both time limits off no hook is loaded. No memory is dumped, and passwords, tokens and keys in command lines and stacks
are masked.

A combo that FAILs runs once more (`HARNESS_RETRIES=0` turns this off; at most 5 combos per run). If it passes then, its
result is `FLAKY`: not a pass, though the run stays green. The summary shows it with the reason of the failure, GitHub
also as a warning, and the log of the first attempt stays in `<combo>.attempt-1.log`. A combo that fails twice FAILs. One
that a time limit stopped is never retried: a green retry would hide why it hung.
`results.json` in the output folder has the result, note and duration of every attempt and the totals; CI uploads it for
every shard that has combos as `harness-results-<os>-<shard>`.

`HARNESS_SHARD=k/n` (1 <= k <= n) runs only shard k of n: the harness sorts the combo list (the names given, without
duplicates, or every combo), gives combo i to shard (i mod n) + 1 and prints `shard k/n: X of Y combos`. A shard left
with no combo (more shards than combos) prints `Nothing to run` and exits 0, but with `HARNESS_REQUIRE_ALL=1` (as in
CI) it fails with exit code 1, because there it means a wrong matrix. An empty combo list always fails with exit code 1.
A full CI run (every push to `main`, a manual run) has three shards (`1/3` to `3/3`) on both ubuntu-26.04 and
windows-2025, as the jobs `harness (ubuntu-26.04, 1/3)` to `harness (windows-2025, 3/3)`; a pull request runs the
combos the job `plan` selects (`harness/plan-combos.mjs`, passed in `HARNESS_COMBOS`) in one to three shards, or none.
Each job has a 240-minute limit, well below the 360-minute limit of GitHub-hosted runners.
The harness step stops 15 minutes before that, so a hung job still fails and uploads its logs.
An invalid `HARNESS_COMBO_TIMEOUT_MINUTES`, `HARNESS_COMMAND_TIMEOUT_MINUTES`, `HARNESS_RETRIES` or `HARNESS_SHARD` stops
the harness before it runs anything, with a one-line error and exit code 2 (a failed combo gives exit code 1).

`npm run harness:upgrade` (`harness/upgrade-check.mjs`, CI workflow `upgrade.yml`) checks `fb upgrade` below: it
generates projects with older commits of this repository (Maven single- and multi-module, Gradle, npm, uv and Poetry), edits them as a user
would (a new test class, a changed property, a README paragraph, a deleted example test), upgrades them with the current
code and runs their smoke suite; two more cases per language add an option (`--add datafaker` in Java) and provoke a conflict. It needs the
git history (`fetch-depth: 0` in CI) and accepts case names (`maven-single`, `maven-multi`, `gradle`, `add-option`,
`conflict`; `ts-single`, `ts-multi`, `ts-add-option`, `ts-conflict`; `py-single`, `py-multi`, `py-add-option`,
`py-conflict`).

### Upgrading a generated project

`fb upgrade <dir>` moves a project generated earlier (a folder with `framework-builder.json`) to the current catalog
and templates, and can change its selection at the same time, without losing your own changes:

```sh
node packages/cli/src/main.ts upgrade ../my-tests --dry-run          # what would change: report only, nothing written
node packages/cli/src/main.ts upgrade ../my-tests                    # new library versions and template fixes
node packages/cli/src/main.ts upgrade ../my-tests --add datafaker --remove allure
node packages/cli/src/main.ts upgrade ../my-tests --selection new-selection.json
```

It compares three versions of every file: the original generation (BASE), the new generation (current catalog and
templates, new selection) and the file on disk.

- Files you did not change are updated, and generated files the new selection no longer produces are deleted (only if
  you never changed them).
- Files changed both by you and by the generator are merged line by line; overlapping changes get
  `<<<<<<< yours` / `=======` / `>>>>>>> generated` markers. A binary file gets the new version next to it as
  `<file>.fb-new`.
- Files you added and generated files you deleted stay as they are. Line endings (CRLF or LF) and the executable bit
  of `mvnw`/`gradlew` are kept.
- `framework-builder.json` gets the new selection and catalog version. It is written last.
- If the upgrade is interrupted or fails half-way (exit code 1), `.fb-upgrade.json` stays in the project and records
  what was done. It can hold the text of your files and the absolute paths of your options, so do not commit it. Fix
  the cause and run the same command again (with `--force` in a git work tree, which now has uncommitted changes): it
  goes on from there and deletes the file at the end. A command that asks for another result, a `--base-ref` that is
  neither the one of the interrupted run nor its original generation, or a journal that does not match the files the
  upgrade writes is refused until then; to give up instead, restore the project and delete `.fb-upgrade.json`. If the
  journal names a commit that `fb upgrade` would not find itself, pass it as `--base-ref`: the generator of that commit
  is run. A file you change after the interruption is not merged again: it stays as it is and the new version goes to
  `<file>.fb-new`. A file that the interrupted run added, or a `.fb-new` file it wrote, is written again if you delete
  it before the upgrade is finished: deleted files stay deleted only after a finished upgrade. After a change of the
  builder itself (generator, catalog or templates) the upgrade goes on only with the version that was interrupted.
- If only the deletion of `.fb-upgrade.json` failed, the file is marked as finished. The same command then deletes it,
  keeps `UPGRADE.md` and exits with 3 while one of the files has a marker line or a `.fb-new` file that differs from it,
  else 0; a different `--base-ref` is refused. Any other command runs as usual, lists what that upgrade left unresolved
  and deletes the file at the end; if it is refused, the file stays. If the upgrade was killed just before it set the
  mark, this holds only while you have not touched its results; after that the same command runs once more and writes a
  new `UPGRADE.md`, and if `framework-builder.json` had not changed, the upgrade counts as interrupted until then.
- While it runs, the upgrade writes `<file>.fb-upgrade-<random id>.tmp` next to a file and then renames it. After an
  interruption the next run removes only the files with the id in `.fb-upgrade.json`. The one fixed name is
  `.fb-upgrade.json.fb-upgrade-tmp`: it is reserved for `fb upgrade`, and every run replaces it. If another temporary
  name is taken, or a file to change or delete is read-only, the upgrade stops before the first change.
- Unresolved files stay reported with exit code 3, and `fb upgrade` leaves them alone: a file that differs from the new
  generation while its `.fb-new` file exists, and a file that still has a `<<<<<<< yours` or `>>>>>>> generated` line.
  A `.fb-new` file is the generator's and is written again by every run, so edit your own file, not the `.fb-new` file.
  Delete the `.fb-new` file when you are done with it, also when you keep your own version. A `.fb-new` file that is no
  longer needed is only listed for you to delete. A file that has such a marker line on purpose is reported too, until
  you change the line. Exception: a file with markers that is no longer generated is reported only by the run that
  dropped it (and by the next one while `.fb-upgrade.json` is still there).
- `UPGRADE.md` lists every file by status, the option changes and the catalog changelog since your version.
- Python: `fb upgrade` never runs or edits `uv.lock` / `poetry.lock`. When a `pyproject.toml` changes, `UPGRADE.md`
  names the command that refreshes the lockfile (`uv lock` or `poetry lock`, then `uv sync` / `poetry install`): run
  it and commit the lockfile with the upgrade. After a package-manager change, delete the old lockfile. pip has none.
- C#: the packages of `Directory.Packages.props` and the `.csproj` files are merged one by one, so a package of your own next
  to an updated one is no conflict. `fb upgrade` never edits a `packages.lock.json`; `UPGRADE.md` names your lock files and
  the command that refreshes them (`dotnet restore --force-evaluate`).
- Python projects generated before the Python catalog reached main (catalogVersion below 2026.12.8, from the
  `plan/python-main` branch) have no generating commit on main's first-parent history, so the upgrade falls back to
  two-way mode; pass `--base-ref <commit>` with the `plan/python-main` commit that generated the project to get the
  three-way merge.

The original generation is rebuilt from this repository: with the current generator when the project's
`catalogVersion` is the current one, otherwise from the git commit that has that `catalogVersion` (the CLI must run
from a clone with history; `--base-ref <commit>` names the commit). It is used only if it reproduces your
`framework-builder.json`. Without it, the upgrade is two-way: different files are kept and the new version is written
as `<file>.fb-new`, and nothing is deleted.

Commit your project first: `fb upgrade` refuses a git work tree with uncommitted changes (`--force` overrides), so
`git diff` shows the upgrade. Exit codes: 0 done, 3 done but conflicts or `.fb-new` files (also from an earlier
upgrade) need you, 2 invalid selection, 1 error. `--preset <id>` adds a domain preset's options. The web app cannot
upgrade a project yet.

### Catalog freshness

`fb freshness` checks every catalog artifact with an explicit version against Maven Central, and every versioned
Gradle plugin (`gradlePlugins`) as its plugin marker on the Gradle Plugin Portal, and writes a
report (Markdown by default; `--json <file>` and `--markdown <file>` write files):

```sh
node packages/cli/src/main.ts freshness                     # dry run: report only
node packages/cli/src/main.ts freshness --apply             # also edit catalog/java
node packages/cli/src/main.ts freshness --min-age-days 3 --today 2026-12-06
```

It proposes the newest release on the catalog's version line (same major; same major.minor when two
catalog variants share a major, or the line in `versionLine`). It skips pre-releases and holds back releases
younger than `--min-age-days` (G11). Options that use one artifact move together, and so does a Gradle plugin with
`followsVariant` with its variant. Newer major lines,
`managedOnly` pins, `versionHold` entries and the generator's `PLUGIN_VERSIONS` are reported only.
`--apply` changes only the version scalars, the `verifiedAt` of the changed options and `catalogVersion`. It
validates the catalog before writing and lists prose that still names an old version as review notes.

`.github/workflows/catalog-freshness.yml` runs it every Monday (and by hand) with `--apply`. When the catalog
changes, it runs typecheck, unit tests and the harness on Linux, in up to three shards (every combo after a Java bump,
otherwise the combos of the languages that changed), then opens or updates one pull request from `bot/catalog-freshness`.
A failed check makes the pull request a draft. The checks, bumps and gates run in read-only jobs without stored
credentials; the first uploads the catalog changes as a patch and seals the patch and the
reports with their hashes before the gates. Another job checks the hashes, and that the patch touches only
`.yaml`, `.json` and `.md` files under the four `catalog/<language>` folders, then opens the pull
request. It runs no repository script or package (plan 9i, security review RN3-1). The bot covers the "current
versions" part of the G9 check; compatibility and "most used today" are still checked by a person in that
pull request. For the bot to open pull requests, enable "Allow GitHub Actions to create and approve pull
requests" in the repository settings.

**npm (plan 7i2).** With `--catalog catalog/typescript` it checks the npm `packages` and the `packageManager` of
every option against the npm registry (`packageManager` `yarn@…` as the package `@yarnpkg/cli-dist`). It proposes the
newest release on the line that is not deprecated and not above the `latest` dist-tag; a pinned pre-release moves
only to a later stage of the same release (`1.0.0-rc.6` → `rc.7` or `1.0.0`). A release whose `engines.node` drops a
Node.js major of the catalog's `build` options is reported under "Held", not applied. The weekly bot checks the
Java, TypeScript, Python and C# catalogs and opens one pull request; without a Java bump its harness gate runs only the
`ts-*`, `py-*` and `cs-*` combos of the catalogs that changed.

**NuGet (plan 10i).** With `--catalog catalog/csharp` it checks the packages of every option on nuget.org, without a key: no
pre-releases, no unlisted or deprecated versions, none that drops a .NET version of the catalog. A version whose licence is
not allowed is listed as "needs a replacement" and never applied.

### Catalog validation

`fb validate` (`npm run catalog:validate`) runs every catalog check a contributor needs: YAML and JSON syntax, the
file layout (a misplaced or misnamed file is reported, not silently skipped), the JSON Schemas and cross-references,
the template folders, the changelog files, the harness combos and that every selectable option is in one of them.
Problems are printed as `path:line:column: message`.

```sh
npm run catalog:validate
npm run catalog:validate -- --base old/catalog/java --format github --summary summary.md
```

`--base` compares with another catalog folder: an added option, or one whose versions changed, needs a `verifiedAt`
at most `--max-age-days` (default 30) old, and the summary lists the added, changed and removed entries.
`--format github` prints workflow-command annotations. `.github/workflows/catalog-pr.yml` runs it on pull requests
against the target branch's catalog. The JSON Schemas in `catalog/java/schema/` are mapped to the catalog files in
`.vscode/settings.json`, so VS Code with the Red Hat YAML extension validates while you edit.

### Catalog changelog

`catalog/java/changelog.yaml` records every catalog release (`catalogVersion`), newest first: date, source, an
en/uk summary and notes, and the changes computed from the catalog (steps, starters and domain presets added or
removed; options added, removed, deprecated or changed in their headline versions, status or step).
`catalog/java/CHANGELOG.md` is generated from it. Tests fail when the catalog changes, or `catalogVersion` is
bumped, without a matching entry, or when `CHANGELOG.md` is out of date. A change to an option's generated
output (its templates) does not show in the catalog data: record it with `--output-changed <option id>` (kept by
`--amend`), so `fb upgrade` lists the option under "Your options changed" in `UPGRADE.md`.

```sh
node packages/cli/src/main.ts changelog draft                 # what changed since the newest entry
node packages/cli/src/main.ts changelog add --source "plan N" \
  --summary-en "..." --summary-uk "..."                       # new entry for a bumped catalogVersion
node packages/cli/src/main.ts changelog add --amend ...       # recompute the newest entry instead
npm run catalog:changelog                                     # normalise changelog.yaml, regenerate CHANGELOG.md
node packages/cli/src/main.ts changelog render --check        # exit 1 when a file is out of date
node packages/cli/src/main.ts changelog diff --from old/catalog/java --to catalog/java   # compare two catalog folders
```

`fb freshness --apply` adds its own entry (one note per version bump). The web app shows the newest entry
under "What's new in catalog …" on the Project step, and importing an export or `framework-builder.json` made
with an older catalog says how many releases came since and which of its options changed or were removed.

### GitHub metrics

`fb metrics` reads the `githubRepo` of every option and asks the GitHub REST API for its stars, archived
flag, last push and latest release (two requests per repository). Set `GITHUB_TOKEN` or `GH_TOKEN`: any token
works (public data only), and without one GitHub allows only 60 requests per hour:

```sh
node packages/cli/src/main.ts metrics                        # dry run: summary only
node packages/cli/src/main.ts metrics --write                # write catalog/java/metrics.json
```

It reports renamed repositories (update `githubRepo`) and archived ones. If any request fails or the catalog
with the new metrics does not validate, nothing is written. The wizard shows the numbers with their `collectedAt` date.
With `--older-than-days <n>`, `--write` keeps a `metrics.json` younger than `n` days (and complete) without any
request; the weekly bot uses 28, so the snapshot is renewed about once a month in its pull request (the harness
does not run for a metrics-only change).

With `--catalog catalog/typescript` (plan 7i2) it also reads the repository of every npm package from its registry
manifest and the weekly downloads from `api.npmjs.org`, and writes `catalog/typescript/metrics.json` with
`packages` (weekly downloads and repository per package); the wizard's comparison shows them next to the stars.
A repository that only a package manifest names and GitHub does not know is left out (the package keeps
`repository: null`); any other failed request still writes nothing.

### Upstream status

`fb status` reports libraries that need a G9 review: GitHub repositories (`githubRepo`) that are archived,
disabled, missing or renamed, repositories without a push for `--inactive-days` (default 365; information only),
and Maven Central relocations of the catalog versions and of the newest release. It never changes the catalog and
exits 0 whatever it finds. Set `GITHUB_TOKEN` or `GH_TOKEN` as for `fb metrics`:

```sh
node packages/cli/src/main.ts status                         # print the Markdown report
node packages/cli/src/main.ts status --json status.json --markdown status.md
```

With `--catalog catalog/typescript` (plan 7i2) it reports deprecated package versions (and a deprecated `latest`),
packages or versions missing from the npm registry, and checks the GitHub repositories named by the packages'
manifests and the options' `sourceUrls` as well.

The weekly bot runs it after the freshness check and keeps one issue, "Catalog status: libraries to review":
created or updated while something is to review, closed when nothing is left.

### Approximate build time

The harness writes `<HARNESS_OUT_DIR>/timings.json` (the first smoke run of every passed combo). After a full
run, `node harness/build-times.mjs --date <YYYY-MM-DD>` turns it into `catalog/java/build-time.json`: min,
median and max seconds per complexity level, with the command, the host and the basis the wizard shows.
For TypeScript (plan 7i2) the harness also records the dependency install of every passed `ts-*` combo, and
`node harness/build-times.mjs --language typescript` writes `catalog/typescript/build-time.json`: install plus the
first smoke run, per level and per package manager (npm, pnpm, Yarn). For Python (plan 9i) the harness records the
dependency install of every passed `py-*` combo with the package manager `HARNESS_PYTHON_PACKAGE_MANAGER` names
(`uv`, `poetry` or `pip`), and `node harness/build-times.mjs --language python --timings <file> [--timings <file> …]`
(one timings file per harness run) writes `catalog/python/build-time.json`: uv measured on every combo, Poetry as uv
plus the median difference to uv (whole seconds) and pip as uv times the median ratio to uv, both over the combos
measured with uv and with them; the `estimates` block records each model and the wizard labels these times "Estimated
from uv measurements." It fails unless Poetry and pip each have such a pair (`--allow-unpaired` writes the file anyway;
the wizard then shows the uv time for them). For C# (plan 10i) the harness records the restore, the build and the
first smoke run of every passed `cs-*` combo, and `node harness/build-times.mjs --language csharp --timings <file>` writes
`catalog/csharp/build-time.json`: their sum per level. Run every (combo, package manager) once as a warm-up before the measured
run.

### Publishing to GitHub Pages

The `pages` job of the `ci` workflow publishes the app to GitHub Pages after every push to `main`, once the typecheck,
the unit tests and the E2E run of that commit have passed; it does not wait for the harness. It publishes the build the
E2E run tested, and only while the commit is still the newest one of `main`. To publish again, run `ci` by hand on `main`.
One-time step for the repository owner: **Settings → Pages → Source: GitHub Actions**. Until then the job fails; the
other jobs are not affected.

## License

AQA Framework Builder is licensed under the [Apache License 2.0](LICENSE); see also [NOTICE](NOTICE).

Generated projects are yours. As an additional permission, the output of the builder, including the template content
copied into a generated project, may be used, modified and distributed for any purpose without restriction and without
attribution. Third-party files that a generated project contains keep their own licences: the options that add such a
file say so in the generated project (for example axe-core under the Mozilla Public License 2.0).
