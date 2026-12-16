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
