# Plan 3k: Infrastructure Step (spec step 18) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add the optional step **Infrastructure** of the spec (step 18). The generated project gets:
- container files to run the tests in Docker or Podman: `Dockerfile` (JDK + the browsers the UI engine needs),
  `.dockerignore`, `docker-compose.yml` with the `tests` service and, behind compose profiles, the services the selection
  needs (Selenium Grid, Playwright server, Keycloak, Vault, Kafka, RabbitMQ, SonarQube);
- remote browsers: Selenium Grid 4 (Selenium, Selenide) and the Playwright server in Docker, switched on by
  `browser.remote.url` (local browsers when it is empty, so the smoke run never needs a grid);
- cloud browser farms for Selenium / Selenide: BrowserStack Automate, Sauce Labs, TestMu AI (ex-LambdaTest), switched on
  by `browser.cloud`, credentials from environment variables only;
- an `AuthClient` (OIDC discovery or token URL, client credentials or password grant, token cache) with provider
  presets: Keycloak ⭐ (realm file + compose service + Docker check), Microsoft Entra ID, Okta, Auth0, generic OIDC;
- a `SecretStore` for HashiCorp Vault (KV v2 over the JDK HTTP client) or AWS Secrets Manager (AWS SDK v2);
- a new test tag `cloud` (skipped by default and in smoke, run by `-Pcloud` with credentials), as `docker` for Docker.

**Architecture:**
- **Catalog data:** step `infrastructure` (order 23, the last step: it reads the choices of all the others), five
  option groups (`containers`, `remote-browsers`, `cloud-browsers`, `auth`, `secrets`) and read-only step defaults
  (local browsers, local Appium, WireMock) for what every project already has. Modules: containers `root`, remote and
  cloud browsers `ui`, auth and secrets `core`.
- **Engine:** no change (no new module kind).
- **Generator:** aliases and derived flags by step/group membership (`has.containers`, `has.remoteSelenium`,
  `has.browserCloud`, `has.authClient`, `has.secretStore`, `has.cloudTests`), `cloud` appended last to
  `excludedGroups`, a new context value `primaryTests` (true only for the first tests module), so shared infrastructure
  tests are written once in multi-module projects; the new Docker checks join `has.dockerTests`.
- **Templates:** `infra-containers`, `infra-remote-selenium`, `infra-remote-playwright`, `infra-auth`, `infra-keycloak`,
  `infra-json`, `infra-vault`, `infra-aws-secrets`, `infra-cloud-tests` (the `cloud` profile and README); edits to the
  three browser factories, the configuration files, `.env.example`, the README.

**Tech Stack:** TypeScript (engine, generator), Handlebars templates, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-10-plan-3k-infrastructure.md` (versions, images, licences, pricing, deferrals).
- Spec: `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (step 18, §7, §8); decisions: `docs/decisions.md`
  ("Крок 18").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 3i and 3j.

## Versions (verified 2026-12-10)

| Option | Artifacts / images | License |
|---|---|---|
| `docker` ⭐ | images `eclipse-temurin:{17.0.21.1_2,21.0.13.1_2,25.0.5.1_2}-jdk-noble`, `mcr.microsoft.com/playwright:v1.65.2-noble`, `selenium/standalone-chrome:158.0-chromedriver-158.0-grid-4.54.0-20261124` | Apache-2.0 (Docker Engine) |
| `podman` | same images | Apache-2.0 |
| `selenium-grid` | `org.testcontainers:testcontainers` 2.0.5 (test); images `selenium/hub:4.54.0-20261124`, `selenium/node-{chrome,firefox,edge}` (grid 4.54.0-20261124) | Apache-2.0 |
| `playwright-server` | `org.testcontainers:testcontainers` 2.0.5 (test); image `mcr.microsoft.com/playwright:v1.65.2-noble` (`run-server`) | Apache-2.0 |
| `browserstack-web`, `sauce-labs-web`, `testmu-ai-web` | none (W3C vendor capabilities) | proprietary services |
| `keycloak` | `org.testcontainers:testcontainers` 2.0.5 (test); image `quay.io/keycloak/keycloak:26.8.2` | Apache-2.0 |
| `entra-id`, `okta`, `auth0`, `generic-oidc` | none (generated `AuthClient`, JDK `HttpClient`) | proprietary services / generated code |
| `hashicorp-vault` | `org.testcontainers:testcontainers` 2.0.5 (test); image `hashicorp/vault:2.2.2` | BUSL-1.1 (Vault), generated client |
| `aws-secrets-manager` | `software.amazon.awssdk:bom` + `secretsmanager` **2.59.16** (the `aws-sdk` utility line) | Apache-2.0 |

Pins (`managedOnly`): slf4j-api 2.0.20 (Testcontainers); httpclient5 5.6.5, httpcore5 / httpcore5-h2 5.4.4,
slf4j-api 2.0.20 (AWS SDK, as the `aws-sdk` utility).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … What is generated … When not …") in
  `en` and `uk`, `verifiedAt: "2026-12-10"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.18 → **2026.12.19** (once).
- Old selections generate the same files apart from the catalog version stamp (checked by regenerating all old harness
  combos and diffing against `plan/3j-non-functional`); harness smoke counts of existing combos stay the same.
- Every harness combo passes `mvnw test -Psmoke -Denv=dev` without Docker, credentials or network services.
- No secret in a generated file: credentials only from environment variables; the Keycloak realm and the Vault dev
  token are documented local fixtures, never valid anywhere else.

## Rulings

- **R-P1 — scope.** 3k ships Docker ⭐ and Podman, Selenium Grid 4 and the Playwright server, BrowserStack, Sauce Labs
  and TestMu AI for Selenium / Selenide, Keycloak ⭐, Entra ID, Okta, Auth0 and generic OIDC, HashiCorp Vault and AWS
  Secrets Manager. Deferred / not offered (research §4): **MockServer** (the "no-dependencies" jar ships unshaded
  SLF4J, Commons and other classes plus a security provider onto the test classpath; the plain artifacts break
  dependency convergence; WireMock already covers HTTP stubs in-process), **Moon** (Kubernetes only, paid beyond 4
  browsers), **Azure Playwright Workspaces** (no documented Java client), **Playwright on cloud farms**, **Azure Key
  Vault** (large Azure identity / Netty / Reactor tree, no local stub), **ReportPortal in compose** (the official
  compose is the supported way), **TestMu AI mobile, AWS Device Farm, Firebase Test Lab** (18.3: local Appium and the
  BrowserStack / Sauce Labs presets of plan 3g stay as they are).
- **R-P2 — step placement.** The wizard step `infrastructure` is the last one (order 23): its compose file reads the
  choices of the web, browsers, protocols and quality steps.
- **R-P3 — defaults.** Docker ⭐ is preselected in a fresh wizard (spec: Docker by default). Keycloak is the
  recommended provider of the auth group but is **not** preselected: a token client is only useful when the system under
  test has OIDC, so a default project gets no auth code. Local browsers, local Appium and WireMock are listed as read-only
  step defaults (they are not options).
- **R-P4 — remote switch.** `browser.remote.url` (env `BROWSER_REMOTE_URL`) empty = local browsers (every smoke run);
  set = Selenium `RemoteWebDriver` / Selenide `Configuration.remote` / Playwright `BrowserType.connect` with the same
  browser options. `browser.cloud` (env `BROWSER_CLOUD`) = `none` or the chosen farm; a farm adds its W3C vendor block
  (`bstack:options`, `sauce:options`, `LT:Options`) with the credentials from environment variables, and its documented
  hub URL is used when `browser.remote.url` is empty. Serenity BDD manages its own remote driver (`serenity.conf`), so
  the grid and the farms conflict with Serenity.
- **R-P5 — own token client.** `AuthClient` is generated code on the JDK `HttpClient` (OIDC discovery, client
  credentials or password grant, HTTP Basic client authentication, scope / audience, cached token refreshed 30 s
  before expiry) with a small JSON reader. No OAuth library (Nimbus OIDC SDK is 11.x and brings its own JSON and
  crypto trees for one POST). Providers differ only in configuration defaults, README texts and their check: Keycloak
  has a realm file, a compose service and a Docker check; the SaaS providers and generic OIDC have a `cloud` check.
- **R-P6 — secret stores.** `SecretStore.get(path, key)`; Vault through the KV v2 HTTP API (no client library), AWS
  through the SDK v2 (`secretsmanager` on the BOM of the `aws-sdk` utility; the two must stay on one line). The smoke
  tests read a secret from an in-process stub of each API; the Vault Docker check and the AWS `cloud` check use real
  services. The token / keys come only from the standard environment variables (`VAULT_TOKEN`, the AWS default chain).
- **R-P7 — new tag `cloud`.** Checks against paid or personal accounts are tagged `cloud`, appended last to
  `excludedGroups`, run by `mvnw test -Pcloud -Denv=<env>` and skipped (assumption / `SkipException`) without
  credentials. CI never runs them.
- **R-P8 — written once.** Infrastructure tests that do not belong to one domain (auth, secrets, remote browser
  resolution) are written only into the first tests module (`primaryTests`); UI-specific ones into the UI tests module.
- **R-P9 — container image.** The `Dockerfile` builds an image that runs the smoke tests as its default command:
  Playwright projects use the Playwright image (browsers preinstalled) with the Temurin JDK copied in; Selenium /
  Selenide projects use `selenium/standalone-chrome` (Chrome and chromedriver) with the JDK copied in; others use
  `eclipse-temurin`. All image tags are pinned; amd64 only for the Selenium images (README).
- **R-P10 — Podman.** Same `Dockerfile` (Containerfile-compatible) and compose file; the README uses `podman build` /
  `podman compose` and documents the rootless socket for Testcontainers. CI checks the files with Docker only.
- **R-P11 — services in compose (added during implementation).** Kafka (`apache/kafka:4.4.0`), RabbitMQ
  (`rabbitmq:4.4.1-management-alpine`) and SonarQube (`sonarqube:26.12.0.136340-community`) join the compose file
  behind profiles when the protocols and code-quality steps select them (spec 18.6). This reverses the "docker-compose
  with brokers" deferral of plan 3i (R-P1 of plan 3i).
- **R-P12 — jackson-annotations pin (found by the harness).** docker-java (Testcontainers 2.0.5) brings
  jackson-annotations 2.20, nearer than 2.21 of jackson-bom in a tests module (`NoClassDefFoundError: JsonSerializeAs`):
  Selenium Grid, the Playwright server, Keycloak and Vault pin `jackson-annotations` 2.21 (`managedOnly`).
- **R-P13 — starter.** "Web with containers and infrastructure" (`web-infrastructure`, order 10): Selenium, JUnit 6,
  REST Assured, Allure, Docker, Selenium Grid, Keycloak, Vault; equal to the harness combo
  `infra-web-grid-keycloak-vault-junit6-single`.

## Tasks

- [x] **Task 1 — research and plan docs** (this file, the research doc).
- [x] **Task 2 — generator tests first** (`packages/generator/test/generate-infrastructure.test.ts`): compose and
  Dockerfile parse, pinned images, services per selection, `cloud` tag, `primaryTests`, realm copy, secrets never in
  files, old output unchanged.
- [x] **Task 3 — catalog**: step, 14 options, `catalogVersion`.
- [x] **Task 4 — generator flags and context** (`generate.ts`, `render.ts`).
- [x] **Task 5 — templates**: containers, remote / cloud browsers, auth, secrets, configuration, README.
- [x] **Task 6 — engine / CLI / app tests**, wizard E2E for the new step.
- [x] **Task 7 — harness combos** (every option, JDK 17 and 25, single and multi-module, BDD / no examples, the
  container check on CI).
- [x] **Task 8 — docs**: roadmap, decisions (uk), catalog verification, README.
- [x] **Task 9 — verification**: unit, typecheck, app E2E, full harness, PR, CI.

## Review focus

- Old selections unchanged; Docker preselected only in a fresh wizard.
- No secret or real credential in any generated file; credentials only from environment variables.
- Smoke never needs Docker, a grid, a farm or an identity provider.
- The compose file is valid for every selection (`docker compose config` on CI) and the image runs the smoke tests.

## Execution notes

- New harness combos (all PASS on real JDKs): `infra-web-grid-keycloak-vault-junit6-single` (starter),
  `infra-selenium-testmu-entra-vault-junit5-java25-single`, `infra-playwright-server-auth0-junit5-java25-multi`,
  `infra-selenide-browserstack-okta-aws-testng-java17-multi`, `infra-cucumber-sauce-oidc-aws-junit6-single`,
  `infra-no-examples-grid-keycloak-testng-multi`.
- Fixes found by the harness: `NoClassDefFoundError: JsonSerializeAs` (R-P12); the AuthClient, Vault and AWS smoke
  stubs kept state between tests on TestNG (one instance per class); the cloud browser test was renamed to
  `BrowserFarmCloudTest` so that the `cloud` check counts it.
- Re-generating the 135 older combos against `plan/3j-non-functional` found a trailing blank line in
  `<env>.properties` (fixed; a generator test checks it); otherwise only the catalog version mark changed.
- Review found the Ukrainian title and summary of the starter saved as question marks (restored; the real-catalog
  test rejects `??`) and a `docker` key on the no-examples combo, which has no Docker test (removed).
- The CI Docker run (Ubuntu) found that the Selenium test image failed its smoke run (`Chrome instance exited`):
  Selenium Manager started the bare `/opt/google/chrome/chrome` instead of the image's launcher, which adds
  `--no-sandbox`; the `Dockerfile` now sets `SE_BROWSER_PATH` (`/usr/bin/google-chrome`, Edge
  `/usr/bin/microsoft-edge`). The harness Maven logs were not uploaded by CI (hidden `harness/.out`); the upload step
  now sets `include-hidden-files`.
- Full local harness (started on `242874e`, real JDKs 17/21/25, `HARNESS_REQUIRE_ALL=1`, no Docker): 140 PASS,
  1 FAIL (`browsers-playwright-firefox-webkit-multi`, a Playwright 10 s timeout under load); its rerun PASS — 141 PASS,
  0 SKIP, 0 FAIL. The later commits change only the starter text, docs, CI, the no-examples combo's `docker` key and
  the Selenium `Dockerfile`, none of which the local run (without Docker) exercises. CI on `9b14ac4`: harness ubuntu
  (with Docker; four `container` combos built and ran their smoke tests inside) and windows 141 PASS each.
  `npm test` 1670 tests (one CLI test timed out at 5 s under load and passes alone; CI unit green), typecheck clean,
  `app:e2e` 60/60.
- NOT VERIFIED: Docker and Podman locally (no Docker; Podman never run); `docker compose --profile … up` of the grid,
  Playwright server, Keycloak, Vault, Kafka, RabbitMQ and SonarQube services (only `docker compose config` and the
  Testcontainers `*ContainerTest`s on CI); the cloud farms, Entra ID, Okta, Auth0, generic OIDC and AWS Secrets Manager
  against real accounts (the `cloud` tests are compiled, reported and skipped without credentials); the Firefox and
  Edge test images (CI builds only Chrome and Playwright images); ARM hosts (Selenium images are amd64 only).
