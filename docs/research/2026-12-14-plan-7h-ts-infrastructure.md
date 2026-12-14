# Research for plan 7h: the TypeScript `infrastructure` step

Probe run on 2026-12-14 (Windows 11, Node.js 24.24.0, Docker 29.10.1, Microsoft Edge as `PW_CHANNEL=msedge`) in a
scratch project outside the repository: each library or container below was used from a Playwright Test spec, with
native type stripping and under `tsc --noEmit` with the generated strict profile. Versions were read with
`npm view <pkg> version` on the same day. Selenium Grid is not part of this plan: it needs the Selenium runner of
plan 7g.

## Packages

| Package | Version | License | Weekly downloads | engines.node | Install scripts | Used by |
|---|---|---|---|---|---|---|
| @azure/playwright | 1.1.6 | MIT | 67 k | >=20 | none | azure-playwright (dev) |
| @azure/identity | 4.14.1 | MIT | – | >=22 | none | azure-playwright (dev) |
| browserstack-node-sdk | 1.81.8 | "SEE LICENSE IN LICENSE.md" (proprietary) | 369 k | – | none; 53 dependencies, 5.6 MB | browserstack-web (dev) |
| saucectl | 0.217.0 | Apache-2.0 | – | – | **`node install.js`** downloads a binary | not a dependency (installed globally) |
| @aws-sdk/client-secrets-manager | 3.1189.0 | Apache-2.0 | 24.9 M | >=20 | none | aws-secrets-manager |
| testcontainers | 12.2.2 | MIT | 12.6 M | >=22.22 | blocked as in plan 7c3 (cpu-features, protobufjs, ssh2) | playwright-server, keycloak, vault, aws |
| @testcontainers/vault | 12.2.2 | MIT | 5.7 k | – | none | hashicorp-vault (dev) |
| @testcontainers/localstack | 12.2.2 | MIT | 1.06 M | – | none | aws-secrets-manager (dev) |
| @playwright/test | 1.65.2 (project pin; `latest` 1.66.0) | Apache-2.0 | – | – | none | the Playwright image tag |

Not used, with the reason:

- **@testcontainers/keycloak** does not exist (`npm view` answers E404): Keycloak runs as a `GenericContainer`.
- **openid-client** 6.9.1 (29 M/week): discovery, client credentials and the password grant are three HTTP calls; a
  `fetch`-based `AuthClient` of about 120 lines keeps the dependency out and stays readable for learners.
- **node-vault** 0.13.0 (562 k/week; depends on axios, tv4, mustache, debug): the KV v2 API is two HTTP calls.
- **@azure/microsoft-playwright-testing**: deprecated in favour of @azure/playwright.

## Containers

| Image | Tag | Result |
|---|---|---|
| mcr.microsoft.com/playwright | v1.65.2-noble | PASS: `npx -y playwright@1.65.2 run-server --port 3000 --host 0.0.0.0` as `pwuser`; `chromium.connect` from the host with `exposeNetwork: '<loopback>'` opened a page of a 127.0.0.1 server of the host (11.5 s). The image has Node.js v26.14.0 at /usr/bin/node, npm and Yarn, no Corepack, no pnpm |
| node | 22.24.0 / 24.24.0 / 26.15.0-trixie-slim | tags exist; `/usr/local` copied into the Playwright image gives the project's Node.js (with Corepack on 22 and 24) |
| quay.io/keycloak/keycloak | 26.8.2 | PASS: `start-dev --import-realm` with the realm of the Java catalog; client credentials 200, password grant + userinfo 200 (1.9 s after the first pull; 20–60 s cold) |
| hashicorp/vault | 2.2.2 | PASS: KV v2 write and read through @testcontainers/vault (2.5 s) |
| localstack/localstack | 4.14.0 | PASS: `CreateSecret` + `GetSecretValue` through the AWS SDK (1.6 min with the pull) |
| localstack/localstack | 2026.11.3 | **FAIL**: exits with code 55, "License activation failed! … set the LOCALSTACK_AUTH_TOKEN". 4.14.0 (2026-02-26) is the last tag that runs without a token |

## Cloud services (documentation, no account)

- **BrowserStack**: the officially recommended integration is the Node SDK (`browserstack-node-sdk playwright test`
  with `browserstack.yml`: `framework`, `platforms`, `parallelsPerPlatform`, `browserstackLocal`, `projectName`,
  `buildName`, `testObservability`, `debug`, `networkLogs`, `consoleLogs`); credentials from `BROWSERSTACK_USERNAME` /
  `BROWSERSTACK_ACCESS_KEY`. The CDP endpoint is documented as legacy. Playwright 1.65 is in the supported list.
- **Sauce Labs**: `saucectl run` with `.sauce/config.yml` (`apiVersion: v1alpha`, `kind: playwright`, `sauce.region`,
  `playwright.version` = `package.json`, `rootDir`, `suites`). Supported Playwright versions listed up to 1.63.0; 1.65
  is not listed (recorded as a limitation). saucectl is installed globally (npm, Homebrew, curl or a binary).
- **TestMu AI** (LambdaTest renamed on 2026-01-12; the endpoint did not change):
  `wss://cdp.lambdatest.com/playwright?capabilities=<encoded JSON>` with `browserName`, `browserVersion` and
  `LT:Options` (`platform`, `build`, `name`, `user`, `accessKey`, `tunnel`, …); `LT_USERNAME`, `LT_ACCESS_KEY`.
- **Azure Playwright Workspaces**: `createAzurePlaywrightConfig(config, { os, exposeNetwork, connectTimeout,
  credential })` in a second config file, run with `--config=playwright.service.config.ts --workers=20` (50 at most);
  `PLAYWRIGHT_SERVICE_URL` = `wss://<region>.api.playwright.microsoft.com/playwrightworkspaces/<id>/browsers`.

## Findings that shaped the templates

- `createAzurePlaywrightConfig` without `PLAYWRIGHT_SERVICE_URL` prints "The value for the PLAYWRIGHT_SERVICE_URL
  variable is not set correctly" and ends the worker (the test fails in 0 ms). The generated config validates the
  variable first (`azureServiceUrl`) with a clear error. With a made-up workspace URL and a fake `TokenCredential` it
  works offline: `wsEndpoint` = `<url>?runId=…&os=linux&…&api-version=2025-09-01`, `exposeNetwork` kept. The call
  prints "Running tests using Playwright workspaces." and importing @azure/playwright takes 3–12 s on a busy machine.
- `PlaywrightWorkerOptions['connectOptions']` is the type `use.connectOptions` accepts; the `ConnectOptions` exported
  by `@playwright/test` is playwright-core's `browserType.connect` options without `wsEndpoint`, so the helpers use the
  former.
- The demo app's login page is `/login.html` with the button "Log in"; the remote-browser test opens it through the
  server container.
- npm 11 warns "install-scripts protobufjs" in the cloud project (transitive); its postinstall does not run.
- `npm install` of the probe warned about the deprecated glob@10.5.0 (a transitive dependency; also present before
  this plan).
