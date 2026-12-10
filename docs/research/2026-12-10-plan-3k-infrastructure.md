# Plan 3k research — infrastructure (spec step 18)

Date: 2026-12-10. Method: Maven Central `maven-metadata.xml` fetched live on 2026-12-10
(`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`), artifact POMs, the jar listing of
`mockserver-netty-no-dependencies-9.4.1.jar`, Docker Hub / quay.io / MCR tag lists, vendor documentation pages and
pricing pages, and generated spike projects built with the harness (Maven Enforcer `dependencyConvergence` on).
Anything not fetched or run this session is marked **NOT VERIFIED**.

## 0. Summary / recommendation

Step 18 of the spec is optional and multi-select. Every generated project must still pass
`mvnw test -Psmoke -Denv=dev` **without Docker, credentials or network services**, so every option is split into:

* code that is exercised in smoke against an in-process stub (JDK `HttpServer`): the OIDC token client, the secret
  stores, the remote/cloud browser capability builders;
* checks that need Docker (`docker` tag, skipped without Docker, run by `-Pdocker` and by the ubuntu CI harness):
  Keycloak, Vault, Selenium standalone and the Playwright server in containers;
* checks that need a paid or personal account (`cloud` tag, new, skipped without credentials, run by `-Pcloud`):
  a real BrowserStack / Sauce Labs / TestMu AI browser session, a real Entra ID / Okta / Auth0 / OIDC token, a real
  AWS Secrets Manager read;
* files for running the tests in containers: `Dockerfile`, `.dockerignore`, `docker-compose.yml` (Docker or Podman).

| Area | Option | Smoke without external services | Docker check | Cloud check |
|---|---|---|---|---|
| Containers | Docker ⭐ (default) | — (files only; CI builds the image and runs smoke in it) | image build + smoke in the container (CI harness) | — |
| Containers | Podman | same files, Podman commands in the README | same check with Docker (Podman not on the CI runners) | — |
| Remote browsers | Selenium Grid 4 (Selenium, Selenide) | capability/URL resolution | `selenium/standalone-chrome` opens the demo SUT | — |
| Remote browsers | Playwright server in Docker | endpoint resolution | `mcr.microsoft.com/playwright` `run-server`, `connect()` opens the demo SUT | — |
| Cloud browsers | BrowserStack Automate 💲, Sauce Labs 💲, TestMu AI (ex-LambdaTest) 💲 | vendor capabilities with dummy credentials, missing-credential error | — | a real session |
| Auth | Keycloak ⭐ (default), Entra ID, Okta 💲, Auth0, generic OIDC | `AuthClient` against an OIDC stub (discovery, client credentials, password grant, cache, expiry) | Keycloak with an imported realm (Keycloak only) | a real token (the four SaaS/generic providers) |
| Secrets | HashiCorp Vault | KV v2 read against a Vault API stub | Vault dev server | — |
| Secrets | AWS Secrets Manager 💲 | `GetSecretValue` through the AWS SDK against a stub endpoint | — | a real read |

Deferred or not offered (§4): MockServer, Moon, Azure Playwright Workspaces, Azure Key Vault, ReportPortal in compose,
Playwright on cloud browser farms, new mobile device clouds (TestMu AI mobile, AWS Device Farm, Firebase Test Lab).

## 1. Versions

### 1.1 Maven Central (2026-12-10)

| Artifact | Latest stable | Used | Note |
|---|---|---|---|
| `software.amazon.awssdk:bom`, `secretsmanager` | 2.60.3 | **2.59.16** | held at the BOM of the `aws-sdk` utility (one AWS SDK line per project; identical coordinates are written once) |
| `org.testcontainers:testcontainers` | 2.0.5 | **2.0.5** | declared with its own version as in ZAP / Toxiproxy (plan 3j) |
| `com.microsoft.playwright:playwright` | 1.65.2 | 1.65.2 (catalog) | the Docker image and `npx playwright@` must match it exactly |
| `org.seleniumhq.selenium:selenium-java` | 4.54.0 | 4.54.0 (catalog) | the grid image line must match |
| `com.nimbusds:oauth2-oidc-sdk` | 11.39.1 | not used | the token client is ~200 lines on the JDK `HttpClient`; no library needed (R-P5) |
| `io.github.jopenlibs:vault-java-driver` | 7.0.0 | not used | KV v2 is one GET; no library needed (R-P6) |
| `com.github.dasniko:testcontainers-keycloak` | 4.4.1 | not used | a `GenericContainer` with `--import-realm` is enough and keeps one Testcontainers line |
| `org.keycloak:keycloak-admin-client` | 26.0.13 | not used | the realm is imported from JSON |
| `org.mock-server:mockserver-netty-no-dependencies` | 9.4.1 (2026-12-01) | not used | see §4 |
| `com.azure:azure-security-keyvault-secrets` / `azure-identity` | 4.13.2 / 1.19.0 | not used | see §4 |

### 1.2 Container images (pinned tags, never `latest`)

| Image | Tag | Licence |
|---|---|---|
| `eclipse-temurin` | `17.0.21.1_2-jdk-noble`, `21.0.13.1_2-jdk-noble`, `25.0.5.1_2-jdk-noble` | GPL-2.0 with Classpath Exception |
| `mcr.microsoft.com/playwright` | `v1.65.2-noble` | Apache-2.0 |
| `selenium/standalone-chrome`, `selenium/node-chrome` | `158.0-chromedriver-158.0-grid-4.54.0-20261124` | Apache-2.0 (Chrome: proprietary freeware) |
| `selenium/node-firefox` | `161.0-geckodriver-0.37.1-grid-4.54.0-20261124` | Apache-2.0 / MPL-2.0 |
| `selenium/node-edge` | `158.0-edgedriver-158.0-grid-4.54.0-20261124` | Apache-2.0 (Edge: proprietary freeware) |
| `selenium/hub` | `4.54.0-20261124` | Apache-2.0 |
| `quay.io/keycloak/keycloak` | `26.8.2` | Apache-2.0 |
| `hashicorp/vault` | `2.2.2` | BUSL-1.1 (free for internal use and testing; OpenBao is the MPL-2.0 fork) |
| `sonarqube` | `26.12.0.136340-community` | LGPL-3.0 (Community Build) |
| `apache/kafka` | `4.4.0` | Apache-2.0 (as plan 3i) |
| `rabbitmq` | `4.4.1-management-alpine` | MPL-2.0 (as plan 3i) |

The Selenium images are amd64 only (`selenium/standalone-chromium` is the multi-arch alternative); the README says so.

## 2. Facts per area

### 2.1 Containers (18.1)

* The generated image runs the tests: base `eclipse-temurin:<java>-jdk-noble`; with Playwright the Playwright image
  (browsers and their OS libraries preinstalled, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`) with the Temurin JDK copied
  from the Temurin image; with Selenium / Selenide only, `selenium/standalone-chrome` with the JDK copied in, so the
  smoke UI tests find Chrome and chromedriver. Dependencies are resolved at build time
  (`./mvnw -B -q -DskipTests test-compile`), the default command is `test -Psmoke -Denv=<default env>`.
* Podman builds the same `Dockerfile` (`podman build`) and runs the same compose file (`podman compose`, which
  delegates to `docker-compose` or `podman-compose`). Testcontainers works with the Podman socket
  (`DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock`, `TESTCONTAINERS_RYUK_DISABLED=true` for rootless) —
  documented in the Testcontainers "supported Docker environments" page.
* Docker Engine is Apache-2.0; Docker Desktop is free for small businesses, personal use, education and open source,
  paid for larger companies. Podman is Apache-2.0.

### 2.2 Remote and cloud browsers (18.2)

* Selenium Grid 4: `RemoteWebDriver(new URL(url), options)`; Selenide `Configuration.remote`. The URL
  `http://localhost:4444` (Selenium 4 serves the WebDriver endpoint at the root; `/wd/hub` still works).
* Playwright: `BrowserType.connect(wsEndpoint)` against `npx -y playwright@<same version> run-server --port 3000
  --host 0.0.0.0` in the Playwright image (playwright.dev/java/docs/docker, "Remote connection"); the client and server
  versions must match exactly.
* BrowserStack Automate: hub `https://hub.browserstack.com/wd/hub`, vendor options `bstack:options` with
  `userName` / `accessKey`; env `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` (as plan 3g).
* Sauce Labs: hub `https://ondemand.us-west-1.saucelabs.com/wd/hub` (EU: `ondemand.eu-central-1`), vendor options
  `sauce:options` with `username` / `accessKey`; env `SAUCE_USERNAME`, `SAUCE_ACCESS_KEY`.
* TestMu AI (formerly LambdaTest; lambdatest.com redirects to testmuai.com, the docs still use the LambdaTest hosts):
  hub `https://hub.lambdatest.com/wd/hub`, vendor options `LT:Options` with `user` / `accessKey`
  ("Selenium 4 capabilities" page), env `LT_USERNAME`, `LT_ACCESS_KEY`.
* Pricing: BrowserStack and Sauce Labs paid with a free trial (free plans for open source); TestMu AI freemium
  ("Freemium plan … no trial time limit", testmuai.com/pricing).
* Azure Playwright Workspaces: the quickstart has pivots only for the Playwright Test runner (Node.js) and NUnit
  (.NET); Java is not documented (only a raw CDP/WebSocket connection) → not offered (§4).
* Moon (Aerokube): Kubernetes-only, paid beyond 4 parallel sessions → deferred (§4).

### 2.3 Mobile (18.3)

Plan 3g delivered local Appium (Android/iOS, UiAutomator2/XCUITest) and the BrowserStack / Sauce Labs capability
presets. TestMu AI mobile (`lt:options`, hub `mobile-hub.lambdatest.com`), AWS Device Farm (test packages uploaded
through the AWS API, no remote hub for Java client tests in the standard flow) and Firebase Test Lab (Android
instrumentation / Robo only, not Appium) are deferred (§4).

### 2.4 Mocks (18.4)

WireMock 3.13.2 is already generated in-process with every HTTP API client since plan 3c (the demo API stubs), so it
is not a new option. MockServer 9.4.1 is alive (released 2026-12-01, Java 17 baseline), but see §4.

### 2.5 Auth (18.5)

* One generated `AuthClient` (JDK `HttpClient` + a small JSON reader, no library): OIDC discovery
  (`<issuer>/.well-known/openid-configuration` → `token_endpoint`) or an explicit `auth.token.url`; grants
  `client_credentials` (client id and secret as HTTP Basic, RFC 6749 §2.3.1) and `password` (when a user name is set);
  optional `scope` and `audience` (Auth0 requires `audience` for API tokens); a token cache that refreshes 30 s before
  `expires_in`.
* Keycloak 26.8.2: `start-dev --import-realm` imports `/opt/keycloak/data/import/*.json`; the bootstrap admin is
  `KC_BOOTSTRAP_ADMIN_USERNAME` / `KC_BOOTSTRAP_ADMIN_PASSWORD`. Apache-2.0, free.
* Entra ID: issuer `https://login.microsoftonline.com/<tenant>/v2.0`; client credentials need scope
  `api://<app id>/.default`; the password grant (ROPC) is discouraged by Microsoft. Free tier included with Azure.
* Okta: custom authorization server issuer `https://<domain>/oauth2/default`; client credentials need a custom scope.
  Paid (free trial; Integrator Free Plan for developers).
* Auth0: issuer `https://<tenant>.auth0.com/`; `audience` parameter required. Free plan (no credit card), paid tiers.

### 2.6 Services in compose (18.6)

Selected options add compose services: Selenium hub + one node per chosen browser (Chrome, Firefox, Edge), the
Playwright server, Keycloak (realm from `infra/keycloak/`), Vault (dev mode), Kafka and RabbitMQ (plan 3i options),
SonarQube (the `sonar` option). Each service is behind a compose profile, so `docker compose run tests` starts only the
tests. ReportPortal is deferred (its official compose has ~10 services).

### 2.7 Secrets (18.7)

* HashiCorp Vault KV v2: `GET <addr>/v1/<mount>/data/<path>` with `X-Vault-Token` → `data.data.<key>`; dev server
  `vault server -dev` (`VAULT_DEV_ROOT_TOKEN_ID`). BUSL-1.1 (free self-managed; HCP Vault paid).
* AWS Secrets Manager: `SecretsManagerClient.getSecretValue` (JSON 1.1 protocol, `X-Amz-Target:
  secretsmanager.GetSecretValue`), `endpointOverride` lets the smoke test use a local stub. $0.40 per secret per month
  plus $0.05 per 10 000 API calls (aws.amazon.com/secrets-manager/pricing).

## 3. Convergence

* `aws-secrets-manager`: same BOM (2.59.16) and the same pins as the `aws-sdk` utility (httpclient5 5.6.5,
  httpcore5 / httpcore5-h2 5.4.4, slf4j-api 2.0.20) and the same conflicts (Azure SDK, Google Cloud, HiveMQ MQTT,
  Eclipse Milo — Netty 4.1 vs 4.2). Verified by the harness combos of §5.
* Testcontainers 2.0.5 (Keycloak, Vault, Selenium, Playwright docker checks) with the catalog-wide slf4j-api pin.

## 4. Deferred / not offered

| Item | Reason |
|---|---|
| MockServer | `mockserver-netty-no-dependencies` 9.4.1 is a 102 MB jar that still ships unshaded `org/slf4j` (55 classes), `org/apache`, `org/mozilla`, `net/jpountz` classes and a `java.security.Provider` service file onto the test classpath (jar listing checked); the non-shaded artifacts bring their own Netty / Jackson / Swagger tree against the convergence rule. WireMock already covers HTTP stubbing in-process. |
| Moon | Kubernetes only, paid beyond 4 parallel browsers; the Selenium Grid option uses the same WebDriver URL switch. |
| Azure Playwright Workspaces | no documented Java client (quickstart pivots: Playwright Test, NUnit). |
| Playwright on BrowserStack / Sauce / TestMu | vendor-specific CDP endpoints and SDK agents; not verifiable without accounts. |
| Azure Key Vault | `azure-identity` brings MSAL4J, Netty and Reactor trees with many convergence pins, and there is no local API stub to exercise it in smoke. |
| ReportPortal in compose | the official compose (≈10 services, OpenSearch, RabbitMQ, PostgreSQL) is the supported way; the reporting option links to it. |
| TestMu AI mobile, AWS Device Farm, Firebase Test Lab | see §2.3. |
