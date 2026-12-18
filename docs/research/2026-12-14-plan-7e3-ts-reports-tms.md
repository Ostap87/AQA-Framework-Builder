# Research for plan 7e3: ReportPortal and test management for TypeScript

Probe run on 2026-12-14 (Windows 11, Node.js 24 through fnm; npm 11 and Yarn 4 through Corepack): three generated
projects (npm single with ReportPortal, Qase, dotenv and envalid; npm single without examples with ReportPortal,
convict and envalid; Yarn 4 `multi` with allure-playwright, Allure TestOps and GitHub Actions) ran `typecheck`,
`lint`, `format:check`, `test` and `test:smoke`. Java has the report options Allure, ExtentReports and ReportPortal and
the TMS options Qase, Allure TestOps, Xray, Zephyr Scale, TestRail and Azure Test Plans. ExtentReports has no
maintained Playwright reporter (Monocart and the built-in HTML report cover it), so 7e3 adds ReportPortal, Qase and
Allure TestOps; Xray, Zephyr Scale, TestRail and Azure Test Plans follow in plan 7e4.

## Packages and tools (registry data of 2026-12-14)

| Package | Version | Published | License | Weekly downloads | Notes |
|---|---|---|---|---|---|
| @reportportal/agent-js-playwright | 5.5.0 | 2026-09-14 | Apache-2.0 | 525 K | 5.5.1 published today, younger than the three-day gate; brings `@reportportal/client-javascript` and axios-retry 4.5.0 (deprecated on npm) |
| playwright-qase-reporter | 2.10.0 | 2026-12-08 | Apache-2.0 | 303 K | 2.11.0 (2026-12-09) depends on `qase-javascript-commons ~2.13.0`, which is not published (latest 2.12.0), so it cannot be installed |
| allurectl | 2.24.3 | 2026-11-19 | proprietary client (free) | — | GitHub release binary, not an npm package; 2.24.4 published today, younger than the three-day gate |

## Alternatives not chosen

| Package | Version (date) | Weekly downloads | Why not |
|---|---|---|---|
| @zebrunner/javascript-agent-playwright | 2.0.1 (2026-10-13) | 2.3 K | Zebrunner has no Java option to match, few users |
| @testomatio/reporter | 2.30.0 (2026-12-10) | 84 K | Testomat.io has no Java option to match |
| @currents/playwright | 2.14.1 (2026-12-11) | 430 K | A paid dashboard for Playwright runs, not a test management system or a self-hosted report server |
| ExtentReports reporters for Playwright | — | — | No maintained package; Monocart and the built-in HTML report give a single-file report |

## Findings

- **ReportPortal is opt-in at run time.** The agent connects at start and fails the run without a server, so
  `src/reporting/reportPortal.ts` returns no reporter unless `RP_ENABLE=true`; with it, a missing `RP_ENDPOINT`,
  `RP_API_KEY` or `RP_PROJECT` stops the run with the names of the missing variables (checked by hand:
  `RP_ENABLE is true, but RP_ENDPOINT, RP_API_KEY are not set.`). The launch is named after the project (`RP_LAUNCH`)
  and carries `ENV` as an attribute. The non-secret settings go through `env.ts`, so envalid checks `RP_ENDPOINT` as a
  URL and convict and node-config can hold them in `config/<env>.json`; `RP_API_KEY` is read only from the
  environment.
- **ReportPortal analytics.** `@reportportal/client-javascript` sends the agent name and version and the Node.js
  version to Google Analytics when a launch starts; `REPORTPORTAL_CLIENT_JS_NO_ANALYTICS=true` switches it off. The
  generated `.env.example` and README name the variable; no launch starts while `RP_ENABLE` is unset.
- **Qase reads its own environment.** `playwright-qase-reporter` reads `QASE_MODE`, `QASE_TESTOPS_PROJECT`,
  `QASE_TESTOPS_API_TOKEN` and the rest itself, so `playwright.config.ts` passes `{}` and never sets `mode` (a value in
  the config would override the environment). In mode `off` the reporter still prints a line for every test, so the
  config adds it only when `QASE_MODE` is not `off`. The modes are `off`, `report` (a local report in
  `build/qase-report/`, which `.gitignore` lists because Prettier and Git would otherwise see it) and `testops`;
  envalid restricts `QASE_MODE` to these (checked: `QASE_MODE=nope` fails at start, `QASE_MODE=report` writes
  `build/qase-report/run.json`). `testops_multi` is left out: it needs `testops_multi.projects` from a
  `qase.config.json`, which no environment variable sets, and without it the reporter logs an error and sends nothing.
- **Linking a test to a case.** Qase takes the Playwright annotation `{ type: 'QaseID', description: '<id>' }`, so the
  example test does not import the reporter; a test without it creates a case from its title. Allure TestOps links by
  `@allure.id:<id>` in the title or by the full name.
- **Allure TestOps needs no package.** `allurectl watch -- <command>` runs the tests and uploads `allure-results/`
  while they run; it needs allure-playwright, hence the `requiresAnyOf` constraint. The GitHub Actions workflow
  downloads the 2.24.3 binary and wraps the run only when the `ALLURE_TOKEN` secret exists; other CIs get the command in
  the README.
- **No criteria on the TypeScript reports step.** The step declares none, and the catalog validator rejects option
  criteria the step does not declare, so `reportportal` has none either.
- **GitHub Actions.** `RP_ENABLE` becomes `true` and `QASE_MODE` becomes `testops` only when the matching secret
  exists, so a fork or a fresh repository runs green without a server.

## Test counts of the probe projects

| Project | Full run | Smoke |
|---|---|---|
| npm single: ReportPortal, Qase, dotenv, envalid | 11 | 8 |
| npm single without examples: ReportPortal, convict, envalid | 0 | 0 |
| Yarn `multi`: allure-playwright, Allure TestOps, GitHub Actions | 8 | 4 |
