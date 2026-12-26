# Contributing to AQA-Framework-Builder

Українською: [CONTRIBUTING.uk.md](CONTRIBUTING.uk.md).

Thank you for helping! Most contributions add a tool to the catalog or update one. The catalog is data: every tool
the wizard offers is one YAML file under `catalog/<language>/` (`catalog/java/`, `catalog/typescript/`,
`catalog/python/` or `catalog/csharp/`), and the engine, the generator and the web app read it without knowing any tool by name. This guide
shows how to change that data safely; the pull-request check (`fb validate`) tells you, file and line, what is still
missing.

## Ways to contribute

- **Report an outdated version or a wrong fact**: open an issue with the "Outdated version" form.
- **Ask for a new tool**: open an issue with the "New tool" form.
- **Add or update a tool yourself**: follow [Adding or updating a tool](#adding-or-updating-a-tool) and open a pull
  request.
- **Change the engine, the generator, the templates or the web app**: read the spec
  (`docs/superpowers/specs/2026-12-03-framework-builder-design.md`) and the Global Constraints of the newest plan in
  `docs/superpowers/plans/`; open an issue first for anything large.

## Before you start

- Node.js 24 and `npm ci` in the repository root. That is all the unit tests, the validation and the web app need.
- For the harness (it generates projects and runs their smoke tests with Maven): JDK 21 (combos on Java 17 or 25
  look for `JAVA_HOME_17_X64` / `JAVA_HOME_25_X64`) and Chrome or Edge for the web combos. Maven itself comes with
  every generated project (Maven Wrapper).

## Editor setup

The JSON Schemas in `catalog/java/schema/` describe every catalog file. They are the same files the tests and the
pull-request check use, so the editor shows exactly the errors CI would report, plus a description of every field on
hover and completion of the allowed values.

- **VS Code**: install the recommended extension "YAML" by Red Hat (`redhat.vscode-yaml`); the committed
  `.vscode/settings.json` maps every catalog file to its schema.
- **IntelliJ IDEA**: *Settings → Languages & Frameworks → Schemas and DTDs → JSON Schema Mappings*, add one mapping
  per schema with the same file patterns as `.vscode/settings.json` (for example `option.schema.json` for
  `catalog/java/options/*/*.yaml`).

## Adding or updating a tool

### 1. Create the option file

An option lives in `catalog/java/options/<step>/<id>.yaml`. The folder is the wizard step (`catalog/java/steps/` lists
them), the file name is the option id: lower-case kebab case, for example `rest-assured`. Never rename a published
id: saved selections and share links refer to it. Copy a similar option of the same step and change it; the
[example option](#example-option) shows the minimum.

### 2. Fill in the fields

Required: `id`, `step`, `name`, `summary`, `details`, `status`, `pricing`, `license`, `depth`, `module`, `versions`,
`verifiedAt`, `sourceUrls`. The schema describes every field; the important ones:

| Field | What to write |
|---|---|
| `status` | `active`; `deprecated` with a `deprecatedNote`; `hidden` only for helper options other options include |
| `depth` | `full` (working classes and examples that pass the smoke run), `wired` (dependency, configuration, a helper and a README section) or `dependency` (only the dependency) |
| `module` | the Maven module of a multi-module project that receives it (`core`, `ui`, `api`, `db`, …, `root`) |
| `default` | only when it should be pre-selected; never for a paid or restrictive tool |
| `group` | a group declared by the step, when the step has groups |
| `envFiles` | `true` only when the option writes a `.env.<environment>` file for every environment next to `.env.example` (Python: python-dotenv); the environment name `example` is then rejected |
| `docsUrl`, `githubRepo` | official documentation; `owner/name` of the GitHub repository (then run `npm run fb -- metrics --write`) |
| `criteria` | values of the step's comparison criteria, when the step declares them |

### 3. Write the texts in English and Ukrainian

Every text (`summary`, `details`, notes, constraint reasons) has `en` and `uk`, both non-empty. `summary` says what
the tool is and what the generated project gets; `details` follows "Why chosen: … When not: …" and mentions the
pricing. If you do not write Ukrainian, give your best attempt (a machine translation is fine), say so in the pull
request, and a reviewer will correct it. Mark anything you could not check as NOT VERIFIED instead of guessing.

A new step also needs `learn` (en and uk): one or two sentences that explain the step to someone who has never used
such a tool. The wizard shows it in learning mode, and the generated `TUTORIAL.md` uses it to explain the chosen stack.
Options need no tutorial text of their own, because their `summary` is reused.

If the generator uses a tool even when nothing in an optional single-select step is chosen (Maven, npm, uv), describe
that tool in the step's `implicitDefault`: `title`, `summary` (what the project gets), `license.spdx` and `docsUrl`.
The wizard shows it as the first card, checked instead of "None". It is not an option and never gets into a selection,
so no visible option of the step may have `default: true`. The generator does not read the field: extend
`packages/generator/test/generate-implicit-default.test.ts`, which checks the text against the generated project.

### 4. Versions, verifiedAt and sources

- `versions`: exactly one variant labelled `current`; `previous` and `newer` are optional alternatives. Each variant
  lists the Maven `artifacts` (`groupId`, `artifactId`, `version`, `scope`; `bomManaged` when an imported BOM sets the
  version; `managedOnly` only pins the version of a transitive library; a pin or a BOM import can depend on other options
  through `ifSelected` and `unlessSelected`, R-J670).
- Take versions from Maven Central's `maven-metadata.xml` of each artifact, the newest stable release (no alpha, beta,
  RC or milestone), and check that it works with the other catalog versions it meets.
- `sourceUrls`: the https URLs you read the versions and facts from (normally those `maven-metadata.xml` files).
- `verifiedAt`: the date you checked them (`YYYY-MM-DD`, quoted). The pull-request check requires a date at most 30
  days old on a new option and whenever `versions` change.

**TypeScript options (plan 7a).** An option of `catalog/typescript/` has `artifacts: []` and lists its npm packages
in `packages` (`name`, the exact `version` from the npm registry, `dev: true` for a `devDependencies` entry); a
built-in feature (Playwright's `expect`, its `request` client) has none. One package name has one version across the
whole catalog: two options pinning it differently fail validation (`packageVersionConflict`), except the alternatives
of one single-choice step such as `node-22` / `node-24`. npm scripts an option adds to the generated `package.json`
are data too: `scripts` maps a script name to its command (`lint: eslint .`), and a script name belongs to one option
only. `sourceUrls` names the npm registry page of every package at least.

**TypeScript templates and the multi-module layout (plan 7b2).** Templates are written for the single-module layout
(`src/pages/LoginPage.ts`, `tests/web/login.spec.ts`); in a multi-module project the generator puts each file into
its workspace (`packages/generator/src/typescript/layout.ts`). So a template never writes a project path or an import
of another project file by hand: `{{importOf "src/config/env.ts"}}` gives the import specifier (a relative path within
a module, `@<artifactId>/framework-core/config/env.ts` from another module), `{{pathOf "src/pages/"}}` the path for
prose and comments, and `{{upToRoot}}` the `'..'` segments from the file's folder to the project root. A test module
imports only the framework modules it depends on; the generator throws otherwise.

**Peers, install scripts and paths in scripts (plan 7c).** A package whose declared peer range excludes the version
the project pins lists that peer in `acceptPeers` (`acceptPeers: [typescript]`; the peer must be a package of the
project): npm gets `overrides` in `package.json`, pnpm `overrides` `'<package>><peer>:peer'` in `pnpm-workspace.yaml`
(written for a single pnpm project too), and Yarn, which has no such setting, only warns, so the option adds a
`warnWith` constraint for `yarn`. A package whose own dependency range would install a version that breaks (an older
native module) lists that dependency in `pinDependencies` (plan 7d4; it must be a package of the project): npm and pnpm
get `overrides`, Yarn `resolutions` `'<package>/<dependency>'`, all with the project's version. A vulnerable package that arrives only through another package goes into the variant's `transitivePins` (R-T793: `name`, `version`, `dependencyOf`) and is written to the same places with its own version. A package the project loads by its name rather than through an import (a reporter in a string list, a database driver a library requires) sets `loadedByName: true` (plan 7f1d2), so Knip does not report it as unused. A dependency whose install script must never run goes into the variant's
`blockedScripts` (npm `allowScripts`, pnpm `allowBuilds`, both `false`). A script that names a project file writes it
as `{{path:src/api/openapi/users.yaml}}`, the single-module path, which the generator replaces with the placed path
(`catalog:validate` rejects any other `{{…}}`).
A runtime library the framework code imports (an API client) is a dependency; a tool, a test runner or `@types/*` is
`dev: true`.

**Protocols (plan 7c2).** A protocol option belongs to the step `protocols` and the module `protocols`
(`framework-protocols` and `protocols-tests` in a multi-module project); `playwright-websocket` needs `page`, so it
belongs to the module `ui`. Its client goes to `src/protocols/<area>/` (`graphql`, `grpc`, `soap`, …, not the option
id), its spec to `tests/protocols/`. The stub servers are examples only: they listen on `127.0.0.1` port 0 inside the test
process, never on a fixed port or in Docker. A template folder that several options share (the HTTP stub helper
`protocols-http`) is listed in each option's `templates` (`templates: [protocols-http, soap]`) and rendered once. Files
without `.hbs` (`.proto`, `.wsdl`, `.avsc`) are copied as they are, and the code finds them with
`import.meta.dirname`, never with a path from the project root. An import of several names from another project file
is written `{{fitImport "a, b" "src/protocols/soap/soapClient.ts"}}`, so it is printed as Prettier prints it once the
multi-module specifier grows past 120 characters.

**Message brokers and Docker tests (plan 7c3).** Tests that need a container (Kafka, RabbitMQ through
Testcontainers) are tagged `@docker`, and the variant lists `taggedRuns: [docker]`: `test` and `test:smoke` then get
`--grep-invert @docker`, and the generator adds `test:docker` (`--grep @docker --workers=1`; one worker, because the
Testcontainers file lock races between worker processes on Windows). An option must not define `test:<tag>` itself.
Each `@docker` describe uses `test.describe.configure({ mode: 'default' })`, so its tests share one container, and skips
itself in `beforeAll` when `dockerAvailable()` (`src/docker/dockerRuntime.ts`, template folder `docker-tests`) is
false; smoke tests of such an option need no broker. A dependency whose install script must run (a prebuilt native
binding) goes into `allowedScripts` (npm `allowScripts` and pnpm `allowBuilds` `true`, Yarn `dependenciesMeta`
`built: true`); a package cannot be both allowed and blocked. A TypeScript combo with such tests sets
`"expect": { "docker": true }`: the harness then checks that the smoke and full runs hold no `@docker` test and, with
`HARNESS_DOCKER=1`, runs `test:docker` and requires at least one executed test.

**Cloud tests and containers (plan 7h).** Tests of paid or external services (cloud browsers, hosted identity
providers, AWS) are tagged `@cloud` through `taggedRuns: [cloud]`, as `@docker`: the generator adds `test:cloud`, the
other scripts leave them out, and each skips itself without its credentials (never a credential in a template: an
empty variable in `.env.example.hbs`). A TypeScript combo with such tests sets `"expect": { "cloud": true }`: the
harness checks that the smoke and full runs hold no `@cloud` test, then runs `test:cloud`, which must pass, list at
least one `@cloud` test (none without examples) and execute none. A combo whose project has a `Dockerfile` sets
`"expect": { "container": true }`: with `HARNESS_DOCKER=1` the harness runs `docker compose config -q`, builds the
image, runs the smoke tests inside it and removes the image.

**Databases and companion options (plan 7d).** An option whose packages depend on what else is chosen (Testcontainers
needs a module per chosen database) stays one visible option: it `requiresAnyOf` the options it serves and
`autoInclude`s a hidden option (`status: hidden`, no template, just the package) per database with `ifSelected`, as the
Java catalog does. A database option gets its setting only with its client (`DB_URL`, `MONGODB_URI`, `REDIS_URL` in
`env.ts.hbs` and `.env.example.hbs`), and its clients are generated even without examples, so a combo with
`"includeExamples": false` and `"expect": { "docker": true }` requires `test:docker` to execute exactly 0 tests.

**Query builders and migrations (plan 7d2).** A library that needs another driver than the `sql` layer (Knex and
Kysely have no client for `node:sqlite` and drive SQL Server through tedious) `autoInclude`s that driver as a hidden
option with `ifSelected` on the database; two hidden options with the same package and version deduplicate (mysql2).
Every SQL users spec goes through `openSqlUsers(url)` and `usersSuite` (`tests/db/usersSuite.ts`), and the container
starters live in one file (`tests/db/sqlContainers.ts`), so a new library reuses both: it adds a `UsersStore` for its
own client and loops over `SQL_CONTAINERS`. A migration tool that creates the users table must leave `createUsersTable`
out (`{{#unless has.<id>}}`) and pass `migrations: true`, which checks that applying the migrations again changes
nothing. Keep the README of a migration folder out of the tool's file pattern.

**ORMs (plan 7d3).** An ORM reuses the same `usersSuite` and `SQL_CONTAINERS`; when it does not support a database it
`warnWith`s it and its spec skips that container (Drizzle has no Oracle). The suite's duplicate check matches the
driver's message, so a library that wraps driver errors must rethrow the driver error (Drizzle's
`DrizzleQueryError.cause`). Files that a tool writes in its own format (drizzle-kit's migrations) are generated as
they are and listed in `.prettierignore`. Code must run without a build step under Node type stripping and the
Playwright runner: no decorators (TypeORM entities use `EntitySchema`), and a CLI command in a README goes through
`{{@root.pm.exec}}` with `pathOf` paths.

**Test data (plan 7e1).** Options that share one generated file (`src/data/testData.ts` of the four data-file
options) share one template folder (`data-files`), and the file shows a part per option with `{{#if has.<id>}}`; an
import is conditional too, so a project gets no unused import. Data per environment goes to `{{env}}` in a path
(`testdata/{{env}}/users.json.hbs` writes `testdata/dev/`, `testdata/stage/`, …) and stays at the project root in a
multi-module project. A binary file the examples need (an Excel workbook) is written by the test itself, not shipped
as a template. A package version younger than three days fails the install under Yarn 4 and pnpm 12 in the
generated project: take the newest version at least three days old.

**Configuration and logging (plan 7e2).** Shared templates switch on the step flag (`has.logging`), not on one
option, when two options of a step offer the same API (pino and winston). An option that only changes a shared file
(`envalid` in `src/config/env.ts`) needs no template folder; two options that write the same file (`node-config` and
`convict` with `config/{{env}}.json`) share one folder and exclude each other with `conflictsWith`. A setting is read
from the environment variable first, so a config file never stops CI from overriding a value.

**Reports and test management (plan 7e3).** A reporter that talks to a server (ReportPortal, Qase) is added to
`playwright.config.ts` only when its switch is on (`RP_ENABLE=true`, `QASE_MODE` not `off`), so the generated tests
run green without the service. Secrets (API keys, tokens) are read from the environment only, never from a
config file, and the GitHub Actions workflow turns an integration on only when its secret exists. An integration that
needs another option declares it with `requiresAnyOf` (Allure TestOps needs allure-playwright).

An integration that only imports a report (Xray, Zephyr Scale, TestRail; plan 7e4) adds no package: it reads the
JUnit report of Playwright, whose test case properties carry the annotations of a test, and its CI step runs after the
tests with `if: always()`, only when its secret exists (a job-level `HAS_*` flag, because `secrets` cannot be used in
the `if` of a step).

**npm: the freshness bot, metrics and build time (plan 7i2).** The weekly workflow "Catalog freshness"
(`.github/workflows/catalog-freshness.yml`) checks the TypeScript catalog against the npm registry too and puts both
catalogs' bumps into one pull request: a newer release of the same line that is not deprecated and not above the
`latest` dist-tag; a pinned pre-release (Drizzle `1.0.0-rc.6`) moves only to a later stage of the same release or to
the stable one. A release whose `engines.node` drops one of the catalog's Node.js majors is reported, not applied.
Versions the bot does not rewrite (a variant without packages that only shows a version, a version in a description
or a template) are listed under "Review notes" of its report: update them in the bot's pull request. Run it locally
with `npm run fb -- freshness --catalog catalog/typescript` (add `--apply` to write the bumps). After new TypeScript
options are merged, refresh their metrics with `npm run fb -- metrics --write --catalog catalog/typescript` (GitHub
token from `GITHUB_TOKEN` or `GH_TOKEN` only) and the build-time estimate with `npm run harness -- <ts-* combos>`
followed by `node harness/build-times.mjs --language typescript --timings <harness output>/timings.json`; commit
`catalog/typescript/metrics.json` and `catalog/typescript/build-time.json`.

**PyPI: the freshness bot and metrics (plan 9i).** "Catalog freshness" checks `catalog/python` on PyPI too (the
registry follows `language` in catalog.json): PEP 440 order, final releases of 2 to 4 numbers only, no yanked
releases, G11 on the first upload, and no release whose `Requires-Python` drops a Python minor of the `build` options.
After a Python bump it runs the py-* combos (every combo after a Java bump); when Java did not change, it generates the
combos of the languages that did not change before and after the bump and requires identical trees. The setup-uv
`version:` in ci.yml and the freshness workflow follows the uv of `catalog/python/options/build`; the setup-uv pin (by
commit) and setup-python, and the Python minors on endoflife.date, are report-only: edit
`packages/generator/src/python/package-manager.ts` and the workflows by hand. Run it locally with
`npm run fb -- freshness --catalog catalog/python`.

**nuget.org: the freshness bot, the licence gate and metrics (plan 10i).** The bot checks `catalog/csharp` on nuget.org,
without a key: no pre-releases, no unlisted or deprecated versions, G11 on the publish date, the version line of the catalog
kept, and no release that drops a target framework of the `build` options. A new version whose licence the rules of
`packages/cli/src/nuget-licence.ts` do not allow is never applied; the report and the status issue list it as "needs a
replacement" (R-C23). The bot's gate reads the package and the direct dependencies the rules name; the whole graph is
audited by the harness. "Catalog PR check" runs `harness/nuget-catalog-audit.mjs`: every new or re-versioned package gets
an empty project, and the licences of everything `dotnet restore` resolves are checked. The setup-dotnet pins, the
Microsoft container images and the .NET versions on endoflife.date are report-only. nuget.org gives total downloads only,
no weekly number, so the wizard shows them as totals and no C# step has `popularity: true` (R-C407). Run it locally with
`npm run fb -- freshness --catalog catalog/csharp` and `npm run fb -- metrics --write --catalog catalog/csharp`.

**The bot's jobs (plan 9i, security review RN3-1).** The job `freshness` of the workflow fetches, bumps and runs
the gates with `contents: read` and a checkout without stored credentials. Before any gate runs the bumped packages,
it uploads the catalog changes as the artifact `catalog-freshness-patch` (`git diff --binary`, kept for 7 days) and the
reports, and reports the SHA-256 of each as a job output. It saves no cache by configuration: Gradle and uv are
restore-only, Maven and npm are not cached (code a gate runs can still write the Actions cache on purpose; that is a
tracked follow-up). After a version bump the job `harness` (`contents: read`, the same rules for credentials and
caches) checks the patch's hash, applies it and runs the combos in up to three shards (`harness/freshness-shards.mjs`);
a failed shard turns the run red and the pull request into a draft. "Re-run failed jobs" also repeats `publish`, which
overwrites commits you made on `bot/catalog-freshness`. The job `publish` (`contents: write`, `pull-requests: write`, a checkout without stored credentials;
create-pull-request gets the job token) runs only when the catalogs changed. It checks both hashes and that the
artifacts hold only the expected files. It also checks that the patch only creates, changes or deletes regular
`.yaml`, `.json` and `.md` files under `catalog/java`, `catalog/typescript`, `catalog/python` and `catalog/csharp`, with no path segment
starting with a dot, and that it is at most 5 MiB, failing otherwise. It then applies the patch and opens or updates
the pull request. The job `status-issue` (`issues: write`) checks the reports' hash and updates the status issue from
them. Neither runs a repository script or installs a package. The hashes bind these jobs to what `freshness` had
before its gates; the security boundary is the allowlist plus your review of the pull request. A new catalog file of
another type fails `publish`: widen the allowlist in the workflow first. Change a step that runs repository code only
in `freshness` or `harness`, and pass its results to the other jobs through job outputs used in `env`, never interpolated into a
script.

**Python: the build-time estimate (plan 9i).** Run the `py-*` combos with `HARNESS_PYTHON_PACKAGE_MANAGER=uv`, and a
sample of them with `poetry` and with `pip` (a warm-up run per combo and package manager first, then the measured run;
keep each run's `timings.json`), then `node harness/build-times.mjs --language python --timings <file> [--timings
<file> …]` and commit `catalog/python/build-time.json`. Over the combos timed with uv and with them, Poetry is uv plus
the median difference (whole seconds) and pip is uv times the median ratio (`PYTHON_MODELS` in
`harness/python-build-time.mjs`, recorded in the file's `estimates`); the command fails unless each has such a pair.

**C#: the build-time estimate (plan 10i).** Run `cs-*` combos of every complexity level; the harness records the restore,
the build and the first smoke run. Then `node harness/build-times.mjs --language csharp --timings <file> [--timings
<file> …]` and commit `catalog/csharp/build-time.json`. A combo timed more than once counts as its median.

**Python options (plan 9a).** An option of `catalog/python/` has `artifacts: []` and lists its PyPI packages in
`packages` (`name` normalized as PEP 503 — lowercase, `-` — the exact `version` from PyPI, `dev: true` for the `dev`
dependency group, else `[project] dependencies`); the generated `pyproject.toml` pins them with `==`, sorted by name.
`sourceUrls` names the `https://pypi.org/project/<name>/` page of every package at least. The Python version is the
`build` option's variant `version` (`"3.12"`, …) and every `build` variant has `packageManager: "uv@x.y.z"`.
`acceptPeers`, `blockedScripts`, `allowedScripts` and `scripts` are not used, and `pinDependencies` and `loadedByName` are
rejected (only the TypeScript generator uses them); `taggedRuns` names the pytest markers
(`docker`, `ai`, `a11y`, …) whose tests the default runs leave out (plans 9c–9g). A tool with no files of its own (ruff,
mypy, pytest-html, allure-pytest) has `templates: []` and acts only through `{{#if has.<id>}}` blocks in
`templates/python/core/pyproject.toml.hbs`. Framework code goes into `src/{{pkg}}/`. A new or bumped package may need
an entry in the `DISTRIBUTIONS` map of `packages/generator/src/python/pyproject.ts` (its import names and the
distributions it requires, read from its `RECORD` file and `uv tree`), which keeps the framework package and the
project name clear of every installed distribution; it is maintained by hand.

**Python plan 9b.** An option of the `buildtool` step has `packageManager: "poetry@x.y.z"` or `"pip@x.y[.z]"` (a
two-part PEP 440 version is allowed for them) instead of uv. Its commands, CI lines and texts come from the table in
`packages/generator/src/python/package-manager.ts`, multi-module texts from its `multi` entries, browsers from
`browsers.ts` and the module layout from `layout.ts`; templates do not branch on a tool's name. A catalog text shown
in README or TUTORIAL (a step's learn text, an option's summary) is written for uv; the `catalogPhrases` of that table
rewrite its uv phrases for Poetry and pip, so a new uv phrase needs an entry there (a generator test fails otherwise).
The harness checks a multi-module project's modules from their `pyproject.toml` files and that each one is installed in
place (`modules: N in place`); the multi combos are `py-uv-web-api-multi`, `py-poetry-gitlab-renames-multi` and
`py-pip-jenkins-teamcity-multi`.

**Python plan 9b fixes.** Python templates: conditions that decide which imports a generated file has are computed once
in packages/generator/src/python/generate-py.ts (for example py.conftestImports for the root conftest.py), and the
template only reads the flags. Cover such a flag with a test over every combination of the options it depends on that
checks both the layout (I001) and that each imported name is used and each used name is imported (F401/F821). Python
harness combos: a new example test changes the expected counts (smokeTestsMin/Max, fullTestsMin/Max) of every Python
combo with examples; update them, and the smoke summary quoted in the tutorials, in the same commit. Third-party GitHub
Actions without a major-version tag (astral-sh/setup-uv) are pinned by commit SHA with a `# vX.Y.Z` comment, in the
generated workflow as in this repository's CI. Update the SHA by hand when the version changes; resolve it with `gh api
repos/<owner>/<repo>/git/ref/tags/<tag>` and dereference an annotated tag.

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

**Python plan 9d.** The `db` step (order 8) puts its code in `src/<pkg>/db` and `tests/db`, which multi splits into the
`<project>-db` and `<project>-db-tests` modules. Every PyPI package of a db option has `dev: true`; the hidden
`testcontainers-<db>` companions add the matching extra (`testcontainers[postgres]` and so on), and `extras` is allowed
only in the Python catalog. The Testcontainers option declares `taggedRuns: [docker]`, its tests call `require_docker()`
of the shared helper, and a combo that selects it sets `"expect": { "docker": true }`. With `HARNESS_DOCKER=1` the
harness also runs `pytest -m docker` (at least one test when examples are on) and checks that no docker test leaks into
the smoke or full run; the Oracle and SQL Server images are about 1 GB each. The seven `py-db-*` combos cover uv, pip
and Poetry, single and multi, with and without Testcontainers, and pytest-xdist; `generate-python-db.test.ts` renders
every database with Testcontainers on and off.

**Python plan 9e.** Every PyPI package of a Python option has `dev: true`, and a module's `pyproject.toml` lists only
its sibling modules. Generated code must pass ruff and mypy strict: for an untyped package, add a `[[tool.mypy.overrides]]`
(or `untyped_calls_exclude`) entry in `pyproject.toml.hbs`, gated on the option. Make a list whose length grows with the
package name multi-line with a trailing comma, so ruff keeps that form. Catalog prose names no tool versions: a CI tool
that is not a project dependency (trcli, allurectl, Allure 3) keeps its version in the option's `versions`, and its checksum
or Node.js minimum in `packages/generator/src/python/tools.ts` (an unknown version fails generation). The 9e combos are
`py-9e-*`, one TMS each (the tms step is single-select).

**Python plan 9f.** The harness runs pyright, bandit, vulture and deptry when they are selected, from the same command
table the generator uses (`packages/generator/src/python/checks.ts`). It does not run the tagged runs (`a11y`, `visual`,
`perf`, `security`, `docker`): run them by hand with `pytest -m <tag>` (`HARNESS_DOCKER=1` adds the `docker` run). A
test that needs Docker takes `require_docker` from the shared `docker/docker_runtime.py` and declares the `docker` tag in
`taggedRuns`. Write `except (A, B):` without `as` through a named tuple: Ruff formats it differently for Python 3.14 and
later. The 9f combos are `py-hardware-single`, `py-utilities-single`, `py-poetry-hardware-utilities-multi`,
`py-nonfunctional-quality-single`, `py-poetry-patterns-gitlab-multi`, `py-pip-nonfunctional-bitbucket-multi` and
`py-poetry-deptry-visual-single`.

**Python plan 9g (L1).** In Python templates `has.web` means any web engine (Playwright, Selenium, SeleniumBase) and
`has.playwrightWeb` means Playwright only: Playwright pages, fixtures, traces and `playwright install` steps go under
`has.playwrightWeb`. The generator derives `py.browsers.webDriver` from the `selenium` package and
`py.browsers.playwrightWeb` from a web option that brings `playwright`; text that depends on them (the CI browser phrase,
the version of an option with variants) is rewritten by tables in `browsers.ts` and `generate-py.ts`, never by
option ids. The combos `py-selenium-single`, `py-seleniumbase-poetry-multi` (with pytest-xdist) and
`py-selenium-playwright-pip-multi` run locally with `BROWSER=edge` and `PW_CHANNEL=msedge`;
`generate-python-web-engines.test.ts` covers both engines.

**Python plan 9g (L2).** The AI engines follow the L1 convention: `has.web` is true for them, Playwright-only parts
stay on `has.playwrightWeb`, and their own parts go on `has.stagehand` / `has.browserUse` (templates `web-stagehand`,
`web-browser-use`; tests in `tests/web/stagehand/` and `tests/web/browser_use/`). Their LLM tests carry the `ai`
marker of `taggedRuns: [ai]`: the harness only collects them (`pytest -m ai --collect-only`), never runs them, and
CI templates do not run them. The Stagehand session is a synchronous facade over the async SDK on its own event-loop
thread (it works next to pytest-playwright); keep its `close()` idempotent and every `run()` under a timeout. The
combos `py-stagehand-single`, `py-browser-use-poetry-multi` and `py-stagehand-playwright-pip-single` run locally with
`PW_CHANNEL=msedge`, `BROWSER=edge` and, on machines with a managed Chrome/Edge, `STAGEHAND_BROWSER_PATH=<Chromium>`;
`generate-python-ai-engines.test.ts` covers both engines. New secret fields of `Settings` take
`field(repr=False, compare=False)`; `ai` tests get `flaky(reruns=0)` and `timeout(AI_TEST_TIMEOUT)` when those plugins are
chosen; the python-dotenv option must keep the version browser-use pins (a vitest checks it).

**Python plan 9h (M1).** Container commands come from the `py.pm.docker` table in `package-manager.ts` (install, run and
the directories pwuser must own), never from option ids. The Python harness has no `container` check (R-P296): after
changing `templates/python/infra-containers/**` or `infra-remote-playwright/**`, generate a project and run by hand
`docker compose run --rm tests` (smoke and the full run, with `PW_CHANNEL=msedge` in `.env.<env>`), `docker compose up -d
playwright` plus a host run with `PW_TEST_CONNECT_WS_ENDPOINT=ws://localhost:3000/`, then `docker compose --profile
playwright down --rmi local -v`; check uv, Poetry and pip. Secrets rule: anything that holds a cloud key returns
`ConnectOptions` (its `repr` shows only the endpoint without query and the option keys), and every function frame that
holds a key or `os.environ` sets `__tracebackhide__ = True`; browsers connect only through `infra.connect()` (also
used by the conftest `launch_browser` override); a new secret variable is added to `SECRET_VARIABLES` or to the
`redaction_hooks(...)` call of conftest, never as a second `pytest_runtest_makereport`; check with fake keys against
a closed port and `pytest --tb=long --showlocals --junitxml --html` on failing tests: zero hits. Imports in templates longer than 120 columns go through the `pyImport` helper. The combos
`py-infrastructure-single` and `py-pip-podman-clouds-multi` cover the step; `generate-python-infrastructure.test.ts`
covers the generator; cloud tests are never run with real keys in the harness or CI.

**Python plan 9h (M2).** The `auth` and `secrets` groups of the Python Infrastructure step use the template flags
`has.authClient` (any identity provider, through the hidden `auth-client` option), `has.keycloak`, `has.entraId`,
`has.okta`, `has.auth0`, `has.genericOidc`, `has.hashicorpVault` and `has.awsSecretsManager`; Python has no
`has.secretStore` (that flag is Java-only), so "any secret store" is `(or has.hashicorpVault has.awsSecretsManager)`.
`generate-py.ts` maps `auth/` and `secrets/` to the core module in multi projects (`py.infraDirs`, the README path
table). Generated code must keep secrets out of pytest output under the default options, `--tb=long`, `--full-trace`,
`--showlocals` and `--junitxml`: raise clean errors outside `except` blocks at the library boundary, use
`field(repr=False, compare=False)` for secret fields, wrap values that tests receive (tokens) in `SecretText`, and
assert tokens as booleans or numbers with a message. Every auth and secrets option also brings `infra-base`
(`infra/redact.py`, `SECRET_VARIABLES`), so the report hook masks their variables without a remote browser too; a
new secret variable joins `SECRET_VARIABLES` under a `# <group>` comment line (the comment keeps a one-name tuple on
its lines for `ruff format`). Generated code stays clean under Bandit and Vulture: a test value
gets a narrow `# nosec <id>  # <reason>` on its own line, an argument the signature requires gets
`del <name>  # <reason>`; no `skips` and no whitelist. Container ports of the docker run are published through
`publish_port` of `docker_runtime.py` (127.0.0.1 with a local engine; also the Playwright server). Smoke
tests use the in-process OIDC, Vault and Stubber fakes; `pytest -m docker` and `pytest -m cloud` never run in the
default run or CI. The combos `py-auth-keycloak-single`, `py-pip-auth-oidc-api-single` and
`py-secrets-vault-aws-poetry-multi` run locally with `HARNESS_DOCKER=1` and `PW_CHANNEL=msedge`;
`generate-python-infrastructure-auth.test.ts` covers the options.

**Python plan 9h (Selenium Grid).** `selenium-grid` lives in `templates/python/infra-selenium-grid` and reuses
`docker-tests` (`docker_runtime.py`: Docker detection, `publish_port` on 127.0.0.1 with a local engine). Keep
`GRID_IMAGE` (`config/selenium_grid.py.hbs`) and the `docker run` line of the README section "Selenium Grid" on the
same tag, its Grid version equal to the selenium pin of `selenium.yaml` and `seleniumbase.yaml` (a generated smoke test
fails otherwise) and the tag at least 3 UTC days old. Keep `demo_sut` stdlib-only: the docker test runs it with the
Grid image's python3. The Grid user and password never reach errors, repr, log lines or `pytest -l` locals. The combos
`py-selenium-grid-single` and `py-seleniumbase-grid-poetry-multi` run their Docker check with `HARNESS_DOCKER=1`.
`selenium-grid` also brings `infra-base`: the whole `BROWSER_REMOTE_URL` is in `SECRET_VARIABLES`, masked in the
reports. `py-playwright-server-vault-single` (a Playwright server without a cloud and Vault alone) keeps the
one-option code paths under ruff, Bandit and Vulture. Gate Playwright-only parts of the identity providers (the
storage state, the stub app page) on `has.playwrightWeb`, not `has.web`: `py-selenium-auth-keycloak-single` (Selenium
with Keycloak and Auth0) catches a Playwright import in a project without Playwright, and
`py-seleniumbase-auth-entra-single` (no API option) a parameter only an API option's code would keep from Vulture:
mark a parameter a callback must take but does not read with a leading underscore (`_method`). Write imports of the
generated packages with `{{pyImport …}}`, which wraps them in parentheses past 120 columns (artifactId up to 64
characters). With `allure-pytest` the redaction also registers `AllureRedaction` on `allure_commons.plugin_manager`
(`pytest_sessionstart = allure_redaction(SECRET_VARIABLES)`): it masks the result model before the file writer and
rewrites text attachments after it. Its hooks never raise into pytest or allure: a failure warns
(`RuntimeWarning`, the file name only) and a text attachment it cannot rewrite is deleted (fail closed);
`tests/infra/test_redact.py` runs pytest with `--alluredir` through `pytester` and breaks `os.replace` to check
both; `py-allure-rp-server-aws-keycloak-single` (Allure and ReportPortal with a
Playwright server, AWS and Keycloak, Bandit and Vulture) runs its smoke test that the allure-results hold no secret.

**Python plan 9h (axe-selenium).** `templates/python/nf-axe-selenium/vendor/axe-core/` holds `axe.min.js` and `LICENSE`
of the axe-core npm package (copied with line endings normalized to LF; axe.min.js has no CR, so it stays byte for
byte, and `generate-python-axe-selenium.test.ts` checks the SHA-256; the root `.editorconfig` and `.gitattributes`
leave `templates/**/vendor/**` untouched) and `README.md.hbs` (provenance). To update axe-core: take both files from the tarball of the new
`latest` version (at least 3 UTC days old), update `AXE_VERSION` and `AXE_SHA256` in `webdriver_a11y.py.hbs`, the
version, integrity and hash in `vendor/axe-core/README.md.hbs`, `version`, `sourceUrls` and `verifiedAt` in
`catalog/python/options/nonfunctional/axe-selenium.yaml` and the hashes in the test. `templates/python/core/.editorconfig`
and `.gitattributes` are now `.hbs` (a `vendor/**` block with axe-selenium only). The CI flags are `ciInstallsBrowsers`
(Playwright browsers, `axe-playwright`) and `ciWebDriverA11y` (`axe-selenium` with the a11y run: Chrome in the nf job of
GitLab, Bitbucket and CircleCI, `latest_logs/` artifacts with SeleniumBase). The harness runs `pytest -m a11y` of a
Python combo with `"expect.a11y": true` and fails when it executes no test. Combos: `py-selenium-axe-single`,
`py-seleniumbase-axe-poetry-multi`.

**C# plans 10a to 10c.** An option of `catalog/csharp/` has `artifacts: []` and lists its NuGet packages in `nuget: [{ id,
version }]` of its variant, with exact NuGet ids; `fb validate` rejects an id of the deny-list in
`packages/engine/src/nuget.ts` (for example FluentAssertions, Moq or the MSTest metapackage), and the generator rejects
a package of the .NET shared framework and two versions of one id. The generator (`packages/generator/src/csharp/`)
builds `global.json`, `Directory.Packages.props` (Central Package Management: one sorted `PackageVersion` per id, references
without versions), the `.csproj` and the `.slnx` in code; everything else comes from `templates/csharp/<folder>/`.
Generated code must build with `-warnaserror` and pass `dotnet format --verify-no-changes`: the harness runs both on every
`cs-*` combo, then the NuGet licence audit (`harness/nuget-licence-audit.mjs`: SPDX expressions of the allow-list, a
licence file only with the SHA-256 of a known text in `LICENCE_FILES`, a licence URL only when `LICENCE_URLS` lists it
for that package version and, when the package ships the text, with its SHA-256, native binaries only as `NATIVE_FILES`
lists them), a smoke run (`Category=Smoke`, with MSTest `TestCategory=Smoke`) and a full run, counted from the JUnit
XML. A new package with a licence file needs its hash there, after reading the text. Plan 10b adds the `multi`
structure (one licence audit per test project, Allure results summed over them), xUnit.net v3, MSTest, Selenium, .NET 11
(combos `cs-dotnet11-*`, `cs-selenium-mstest-single` need the .NET 11 SDK) and the other CI and VCS hosts; plan 10c the
API clients, the protocols and Polly (with `multi` the framework library holds their clients, helpers, schemas and
`.proto` files, the test projects their tests; their examples take attributes from `runner-attrs.ts` and work with
every runner).
The licence lists named above live in `packages/cli/src/nuget-licence.ts` (plan 10i), shared by the harness and the bot.
Starters and presets (plan 10i) select free options without a restrictive licence only. A preset of a new domain gets
the texts of the other languages and a `cs-preset-<id>-single` combo; `csharp-starters.test.ts`, `csharp-presets.test.ts`,
`preset-wording.test.ts` and `preset-promises.test.ts` check them. Run the combos locally
with a .NET 10 and 11 SDK (`dotnet` on PATH or `HARNESS_DOTNET`) and an installed browser (`PW_CHANNEL=msedge`; never
`playwright install`); the Firefox and WebKit runs need CI or `HARNESS_PLAYWRIGHT_INSTALL=1`.
`generate-csharp.test.ts`, `csharp-combo.test.ts` and `nuget-licence-audit.test.ts` cover the generator and the harness
helpers.

### 5. Licence and pricing

- `license.spdx`: the SPDX expression of the artifacts the generated project uses (`Apache-2.0`, `MIT`, …;
  `LicenseRef-Proprietary-Service` for a SaaS). Set `restrictive: true` for licences that restrict use or
  redistribution (BUSL, FSL, …).
  The C# catalog applies one rule to every option (R-C118): a commercial hosted service (a SaaS, a cloud) is
  `LicenseRef-Proprietary-Service`; a server or tool the team runs itself carries its own licence (Keycloak `Apache-2.0`,
  HashiCorp Vault `BUSL-1.1` with `restrictive: true`); with no vendor (generic OpenID Connect) it is `NOASSERTION`. A
  `note` names the licences of the NuGet packages and container images of the generated project wherever they differ
  from `spdx`.
- `pricing.model`: `free`, `freemium` or `paid`, with a `note` for limits and plans. Paid and restrictive tools are
  never defaults and never part of a domain preset.

### 6. Constraints and automatic options

- `constraints`: `requiresAnyOf` (needs one of `options`) and `conflictsWith` (cannot be combined with `options`) need
  a `fixStep`, the step the wizard opens to fix the selection; `warnWith` only warns. Every rule has an en/uk
  `reason`.
- `autoInclude`: options added automatically (often `hidden` helpers), optionally only `ifSelected` or
  `unlessSelected` another option.
- The id references are checked: an unknown option or step is an error.

### 7. Templates

`templates` lists folders of `templates/java/` that the generator renders for the option: Handlebars files
(`.hbs`) whose paths can use `{{packagePath}}`. Start from the folder of a similar option. A `full` option needs
examples that pass the smoke run; generated projects must compile on every supported Java version and runner the
option allows. A `dependency` option usually has no templates.

**Gradle (plans 6a, 6b).** One option serves both build tools: the generator renders the same `artifacts` (coordinates
and scopes) as a Maven POM or as Gradle `build.gradle.kts` files with the version catalog `gradle/libs.versions.toml`.
Maven plugins come from `pom/<root|library|tests>/<plugins|profiles|dependencies|smoke|surefire>.xml[.hbs]`
fragments; for Gradle, a variant lists its plugins in `gradlePlugins` (`id`, plus `version` from the Gradle Plugin
Portal unless it is a core plugin such as `checkstyle` or `pmd`), and the template folder may add Kotlin snippets in
`gradle-build/<root|library|tests>/<build|dependencies|test|smoke|project|classpath>.kts[.hbs]` (`project`: code of
the root project after its plugins; `classpath`: `buildscript` dependencies of the root build; both root only). A
plugin is applied to every jar module by default; `applyTo: root` applies it to the root project only (an analysis of
the whole build, such as Sonar) and `applyTo: tests` to the test modules that get the option's tests. A plugin
released together with the library (Serenity) sets `followsVariant: true`: its version must equal the variant
version, and the freshness bot, which checks plugin versions on the Gradle Plugin Portal, bumps both together. Write
the commands in templates as Maven Wrapper commands inside `{{#cmd}}…{{/cmd}}`: a Gradle project gets them translated
(`./mvnw test -Psmoke` → `./gradlew test -Psmoke`); put Maven-only prose in `{{#if has.gradle}}…{{else}}…{{/if}}`. An
option that does not work with Gradle declares `conflictsWith: [gradle]` with `fixStep: buildtool`, and the wizard
disables it while Gradle is selected (no option needs that today). Check a Gradle build with a `gradle-*` harness combo.

**Texts for Gradle (plan 6c).** Catalog texts are rendered as written (no `{{#cmd}}` translation), so a text that
names a Maven plugin, `mvnw`, `pom.xml`, Surefire or a Maven profile gets a Gradle version in `textsWith.gradle`: the
texts shown instead while Gradle is selected — in the wizard and in the README, ADRs and `TUTORIAL.md` of a Gradle
project. An option may override `name`, `summary`, `details`, `docsUrl`, `licenseNote`, `pricingNote` and `version`
(the version shown for every variant: `n/a` or one token); a constraint item `reason`; a step `learn` and `groups`
(titles by group id). Omitted fields keep the option's own text. Write a Gradle version number as the token
`{gradlePlugin:<plugin id>}`, which shows that plugin's `version` from the variant's `gradlePlugins`, so the freshness
bot keeps the text current; validation fails when a token does not resolve in every variant. Describe what the Gradle
build really does: plugin ids, tasks, `./gradlew` commands and `-P<name>` project properties instead of Maven
profiles. Maven projects never see these texts. A unit test (`packages/generator/test/generate-texts.test.ts`) fails
when a text shown for a Gradle selection still uses a Maven-only term; a fact that is true for both builds (an
upstream POM, Maven Central) goes into its allow-list.

```yaml
textsWith:
  gradle:
    summary:
      en: Adds the SonarScanner for Gradle to the build ...
      uk: Додає SonarScanner for Gradle до збірки ...
    version: '{gradlePlugin:org.sonarqube}'
```

**TypeScript test runners (plan 7g).** A TypeScript spec template must work with every runner the option allows:
Playwright Test, Vitest and Jest. Import `test` and `expect` from the project's `src/fixtures.ts` when
`(or has.pino has.testAdapter)` is true, and from `@playwright/test` otherwise; with Vitest or Jest that file is an
adapter (the hidden option `test-adapter`) with the part of Playwright Test's API the examples use:
`test(title, { tag: '@smoke' }, body)`, `test.describe`, `test.beforeAll` / `test.afterAll`,
`test.skip(condition, reason)`, `test.setTimeout` and `expect` (with `expect.poll`). Use nothing else from Playwright
Test (no `page` or `request` fixtures, `test.step`, `test.use` or `test.extend`); an option that needs them declares
`requiresAnyOf: [playwright-test]` with `fixStep: runner`, so the wizard disables it with Vitest and Jest. Tag tests
in the options object, never in the title: Vitest gets a native tag, Jest gets the tag appended to the title and
filters with `-t`. A new runner option describes how it runs in `testRunner` (`command`, `tagFilter`, `serial`,
`passWithNoTests`, `configFile`); the generator builds the npm scripts from it, and `nodeTestRunner` in
`harness/node-combo.mjs` must know its JSON report. Put Playwright-only lines of shared templates (CI, ESLint, `.env`)
in `{{#if has.playwrightTest}}…{{/if}}`. Check the template with a Vitest or Jest harness combo.

### 8. A harness combo

Every selectable option must be selected by at least one combo in `harness/combos/` (the pull-request check enforces
it). Add the option to a combo that fits, or copy a combo, change `project.artifactId` and `project.basePackage`, and
choose the options. Run it and set `expect` to the observed number of smoke tests:

```sh
npm run harness -- <combo-name>
```

### 9. Catalog version and changelog

Every catalog data change is a catalog release. Bump `catalogVersion` in `catalog/java/catalog.json`
(`2026.12.21` → `2026.12.22`), then record the change:

```sh
npm run fb -- changelog draft
npm run fb -- changelog add --source "PR: add my-tool" --summary-en "Adds My Tool." --summary-uk "Додає My Tool."
```

`add` writes the entry into `catalog/java/changelog.yaml` and regenerates `catalog/java/CHANGELOG.md`; commit both. If
the target branch got a new catalog release meanwhile, merge it, keep its entries, bump `catalogVersion` past it and
run `changelog add` again.

### 10. Validate

```sh
npm run catalog:validate
```

It checks the YAML and JSON syntax, the file layout (a misplaced or misnamed file is reported instead of being
silently ignored), the schemas and cross-references, the template folders, the changelog, the harness combos and the
combo coverage, and prints `path:line:column: message` for every problem. Fix them until it prints `Catalog OK`.

## Example option

A minimal `dependency` option, `catalog/java/options/utilities/my-tool.yaml`:

```yaml
id: my-tool
step: utilities
name: My Tool
summary:
  en: Adds My Tool 1.2.3 as a test dependency.
  uk: Додає My Tool 1.2.3 як тестову залежність.
details:
  en: "Why chosen: small and maintained. When not: you already use a library that does the same. Free (Apache-2.0)."
  uk: "Чому обирають: невелика бібліотека, що підтримується. Коли не підходить: ви вже маєте бібліотеку з тією ж метою. Безкоштовна (Apache-2.0)."
status: active
pricing:
  model: free
license:
  spdx: Apache-2.0
depth: dependency
module: core
versions:
  - label: current
    version: 1.2.3
    artifacts:
      - groupId: org.example
        artifactId: my-tool
        version: 1.2.3
        scope: test
verifiedAt: "2026-12-12"
sourceUrls:
  - https://repo1.maven.org/maven2/org/example/my-tool/maven-metadata.xml
docsUrl: https://example.org/my-tool/docs
```

## Writing a domain preset

A domain preset (`catalog/<language>/presets/<id>.yaml`, e.g. `finance`) pre-selects options for an industry. Besides
`id`, `order`, the en/uk `title`, `summary` and `notes` (they become the README's Domain notes) and `harnessCombo` (one
combo per preset, e.g. `py-preset-finance-single`), it lists `recommends`: options with an en/uk `reason` (the badge
text), applied in the listed order.

- A recommendation is pre-selected only if the option is visible, its pricing model is not paid (`free` and
  `freemium` both qualify), it is not under a restrictive licence, it is enabled by the current choices, its
  single-select step has no choice yet and adding it does not make the selection less valid; otherwise it stays a
  recommendation (badge only). Nothing the user chose is removed or replaced.
- `preselect: false`: recommended, never pre-selected.
- `unlessSelected: [ids]`: recommended but not pre-selected when one of these options is already selected, because it
  fills the same role (Python: `playwright-request` unless `requests` or `httpx`). Options added earlier by the same
  preset count as selected, so put the preferred option first.
- This differs from an option's `autoInclude` with `unlessSelected`: `autoInclude` is re-evaluated on every resolve and
  adds its companion automatically, while a preset checks `unlessSelected` once, when it is applied (the wizard applies
  it again after a starter), and the user can still pick the option.

## Adding a language

Java, TypeScript (plan 7a), Python (plan 9a) and C# (plan 10a) are the four languages today; the next one follows the same steps.
Nothing in the engine knows an option id, so a language is mostly data plus one generator module.

### Catalog metadata

`catalog/<language>/catalog.json` has `catalogVersion`, `language` (the folder name) and three optional fields:
`title` (en/uk, the name in the wizard's language picker), `order` (its position in the picker, smaller first) and
`structures` (the project structures the language supports, `single` and/or `multi`; absent means both; the first
listed is the wizard's default, while a catalog without the field defaults to multi-module for web plus API). A
selection with a structure the catalog does not list is rejected (`UNSUPPORTED_STRUCTURE`). A new catalog starts its own
calendar version (TypeScript started at `2026.12.1`) and its own `changelog.yaml` / `CHANGELOG.md`
(`npm run fb -- changelog add --catalog catalog/<language> …`).

### Steps for a new language

1. **Folders.** `catalog/<language>/` (`catalog.json`, `changelog.yaml`, `CHANGELOG.md`, `schema/`, `steps/`,
   `options/`) and `templates/<language>/` (`core/` plus one folder per option). Every catalog needs the steps `build`
   (the runtime, for example Node.js) and `runner`.
2. **Schemas.** Copy `catalog/java/schema/*.json` byte for byte; a schema change goes into every copy. Add a test like
   `packages/cli/test/typescript-catalog.test.ts`, which checks that the copies are identical and that the catalog
   validates.
3. **Engine and CLI.** Add the id to `Language` and `LANGUAGES` in `packages/engine/src/types.ts`; the CLI takes
   `--language <id>` and the default folders `catalog/<id>` and `templates/<id>` from it.
4. **Generator module.** `packages/generator/src/<language>/` with a `generate…` function called from the language
   switch in `packages/generator/src/generate.ts`. It must stay pure (no `fs`, `path`, `process`) and derive the
   template flags generically (`has.<id>`), without option ids in code.
5. **Harness runner.** Combos `harness/combos/<prefix>-*.json` with `"language": "<id>"`; `harness/run-harness.mjs`
   picks the runner by the combo's language (`runNodeCombo` for TypeScript, `runPythonCombo` for Python, `runCsharpCombo` for C#). Every
   selectable option must be in some combo of its language.
6. **App bundle.** The build turns every `catalog/*` folder into one JSON file, which the wizard loads when that language
   is chosen (`packages/app/vite/catalogs.ts`), and bundles every `templates/*` folder
   (`packages/app/src/data/template-bundle.ts`); check the language picker, a ZIP download
   (`npm run app:e2e`) and the ZIP parity test, which compares the browser ZIP with the CLI ZIP for every combo.
7. **Docs and checks.** `npm test`, `npm run typecheck`, `npm run catalog:validate` (every catalog), the new combos
   through the harness, and the byte-identity proof of the other languages: generate every Java and TypeScript combo
   before and after with `node harness/generate-all.mjs <dir>` and compare with
   `node harness/compare-trees.mjs <before> <after>`.

## Running the checks

```sh
npm run catalog:validate                 # the pull-request check
npm test                                 # unit tests (they also validate the catalog and the changelog)
npm run typecheck
npm run harness -- <combo-name>          # generate and build one combo; without a name, all of them
npm run harness:upgrade                  # fb upgrade of projects made by older commits (needs the git history)
npm run app:e2e                          # the web app in a browser
```

`npm run app:e2e` uses Playwright; without its browsers, use an installed one: `PW_CHANNEL=msedge` (PowerShell:
`$env:PW_CHANNEL='msedge'; npm run app:e2e`). See the README for the harness options.

`npm run harness:upgrade` also runs the Python cases `py-single`, `py-multi`, `py-add-option` and `py-conflict`
(plan 9i; three of them start from main's cb73d89): they need uv (`HARNESS_UV` or `PATH`) and a uv-managed Python 3.14, check
that `uv.lock` / `poetry.lock` stay byte-identical and that the `- Lockfile:` note of `UPGRADE.md` names the refresh
command, then lock, install and run `pytest -m smoke`. A new `from` commit of a case must be a first-parent commit of
main.

The C# cases `cs-single`, `cs-multi`, `cs-add-option` and `cs-conflict` (plan 10i) need a .NET 10 SDK. They check that
`fb upgrade` merges `Directory.Packages.props` and the `.csproj` files package by package, keeps the team's own package and
never edits a `packages.lock.json`, only names `dotnet restore --force-evaluate`.

## Commits and pull requests

- One tool, or one coherent change, per pull request; use the pull-request template's checklist.
- Commit messages in English, imperative mood, with a short subject (for example "Add My Tool to utilities").
- Name the sources you checked, and anything you could not verify, in the pull-request description.
- Do not change generated output that your change is not about: other combos must generate the same files.
- No secrets, tokens or personal data anywhere, including the combos and the examples.

## What the pull-request check reports

The workflow "Catalog PR check" (`.github/workflows/catalog-pr.yml`) runs `fb validate` on every pull request that
touches the catalog, the harness combos, the engine or the CLI. It compares the catalog with the target branch, so
it also checks the `verifiedAt` of new and re-versioned options. Every problem appears as an annotation on the
file and line in the "Files changed" tab, and the job summary lists the problems and the added, changed and removed
options, steps, starters and presets. The regular CI (`ci.yml`) runs the unit tests, the web app tests and the
harness on Linux and Windows. On `main` and in a manual run that is the full harness (three shards on each,
`HARNESS_SHARD`; plan 10a). For a pull request the job `plan` (`harness/plan-combos.mjs`) picks the combos: all of
them when the change touches the harness, the workflows, the engine, the CLI, a file the harness reads directly (a
`package.json`, the lockfile, a few catalog files), a path it does not know, or when the pull request does not target
`main`; none for documentation, the wizard and package tests; otherwise the combos that are new, whose JSON changed or
whose generated project differs from the base commit, and all of them once that is more than half. The job `ci-ok` sums
up the run. A combo marked `FLAKY` failed first and passed on its retry: the run stays green, but look at the warning
and at the artifact `harness-results-<os>-<shard>` before you merge. To run everything on a branch, start
the workflow by hand: `gh workflow run ci.yml --ref <branch>`.
