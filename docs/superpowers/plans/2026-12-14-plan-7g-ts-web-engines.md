# Plan 7g: TypeScript parity — Vitest and Jest runners, WebdriverIO, selenium-webdriver and Stagehand

> **Resume note (remove at the end).** Branch `plan/7g-ts-web-engines` in `C:\Dev\AQA-X7g`, from `origin/plan/ts-parity`
> `80ac979`. Done: research (`docs/research/2026-12-14-plan-7g-ts-web-engines.md`), this plan. Next: Task 1.
> Decisions R-T300 … (range R-T300 – R-T399).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a TypeScript project chooses its runner (Playwright Test, Vitest, Jest) and its web engines (Playwright,
WebdriverIO, selenium-webdriver, Stagehand) separately, as the Java catalog chooses JUnit/TestNG and
Selenium/Selenide/Playwright. API, protocol and database projects run under any runner; Playwright-only options require
Playwright Test. The 34 existing `ts-*` combos and the 220 Java combos keep their output, except the catalog stamp.

**Architecture:**

- New variant field `testRunner` (schema, engine types, validation): `command`, `tagFilter` (`grep` | `tags` |
  `title`), `serial`, `passWithNoTests`, `configFile`. The generator builds `test`, `test:smoke` and `test:<tag>` from it
  instead of the hard-coded `playwright test` (Playwright Test declares the same values, so its scripts do not change);
  `tsconfig.json` includes the runner's `configFile`.
- Hidden option `test-adapter` (auto-included by `vitest` and `jest`): flag `has.testAdapter`. Each runner's template
  folder generates `src/fixtures.ts`, a Playwright-Test-shaped `test`/`expect` over Vitest or Jest; spec templates import
  `test`/`expect` from it when `(or has.pino has.testAdapter)`, otherwise from `@playwright/test` as before. The core
  `fixtures.ts`, `playwright.config.ts` and the Playwright-only README parts render only without the adapter.
- Vitest: native tags (`--tagsFilter`). Jest: tags in the title, one `-t` expression; TypeScript through Node's
  `stripTypeScriptTypes` (`jest.strip-types.mjs`), ESM through `--experimental-vm-modules`.
- The demo app: Playwright's `webServer` for Playwright Test; a global setup (`src/support/demoSut.ts`) for Vitest and
  Jest.
- WebdriverIO and selenium-webdriver run standalone in the runner (session per spec file in `beforeAll`); `BROWSER`
  (`chrome` | `edge` | `firefox`, default `chrome`) picks the browser. Stagehand drives a local Chromium-based browser
  (`STAGEHAND_BROWSER_PATH`); its AI tests are tagged `@ai` (`taggedRuns: [ai]`, script `test:ai`), never in `test`.
- Harness: the JSON report and the reporter arguments follow the runner of the `test` script (Playwright, Vitest,
  Jest); a Jest-format report counts passed + failed tests.

**Tech Stack:** vitest 5.1.2; jest 30.5.2 + @jest/globals 30.5.2; webdriverio 10.2.0; selenium-webdriver 4.55.0 +
@types/selenium-webdriver 4.35.7; @browserbasehq/stagehand 4.5.0.

## Global Constraints

- Base `plan/ts-parity`; draft PR into it. Decisions R-T300 … R-T399, in their own block at the end of the TypeScript
  section of `docs/decisions.md`.
- No option ids in `packages/*` logic; Java output byte-identical; existing `ts-*` output identical except
  `catalogVersion`.
- Excluded: Cypress, Puppeteer, BDD, mobile, Appium.
- Templates: no `npx` (use `{{@root.pm.exec}}`), no `enum`/`namespace`/parameter properties/decorators.
- Exact npm versions checked on the day; UTF-8 without BOM, LF; documentation lines up to 120 characters.

## Review Focus

1. A Vitest or Jest project contains no `@playwright/test` import and no `playwright install` step (any CI system).
2. Tag filters: `test` never executes `@docker`/`@ai` tests; `test:smoke` executes only `@smoke`; a project without
   examples passes every script with no tests.
3. pnpm and Yarn: the scripts run through `{{@root.pm.exec}}`/`pm.run`; blocked install scripts are listed.
4. Multi-module projects: specs import the adapter through `importOf`, the config files are at the root.
5. Constraints: every Playwright-only option explains in en/uk why it needs Playwright Test.

## Tasks

### Task 1: `testRunner` data and generated scripts

**Files:** `catalog/{java,typescript}/schema/option.schema.json`, `packages/engine/src/types.ts`,
`packages/engine/src/catalog-validate.ts`, `packages/generator/src/typescript/package-json.ts`,
`packages/generator/src/typescript/layout.ts`, `catalog/typescript/options/runner/playwright-test.yaml`,
test `packages/generator/test/generate-typescript-runners-engines.test.ts`.

- [ ] Failing tests: Playwright Test scripts unchanged; a fake runner with `tagFilter: tags` gives
  `vitest run --tagsFilter smoke --tagsFilter "!docker"`; `title` gives `-t "^(?!.*@docker).*@smoke"`; tsconfig
  includes `configFile`; validation: a project resolves exactly one `testRunner`.
- [ ] Implement; `npm test`, typecheck; ts-* identity check.

### Task 2: harness reports of Vitest and Jest

**Files:** `harness/node-combo.mjs`, `harness/run-harness.mjs`, `packages/cli/test/node-combo.test.ts`.

- [ ] Failing tests: `nodeRunnerOf(packageJson)` (from the `test` script); `jestExecutedTests`, `jestTaggedExecuted`.
- [ ] Implement; Java and Playwright paths unchanged.

### Task 3: Vitest and Jest options, adapter, demo app setup

**Files:** `catalog/typescript/options/runner/{vitest,jest,test-adapter}.yaml`, `templates/typescript/runner-vitest/**`,
`templates/typescript/runner-jest/**`, `templates/typescript/test-adapter/**`, core templates (guarded),
spec templates (import line), `core/README.md.hbs`.

- [ ] Generator tests: scripts per runner, no `@playwright/test` in Vitest/Jest projects, `pm.exec` for pnpm/Yarn,
  multi layout, no examples.
- [ ] Constraints `requiresAnyOf: [playwright-test]` on playwright-web, playwright-request, playwright-websocket,
  allure-playwright, monocart-reporter, tutorial-en/uk (fixStep runner).
- [ ] CI templates: `playwright install` only with Playwright Test; ESLint Playwright rules only with Playwright Test.

### Task 4: WebdriverIO, selenium-webdriver, Stagehand

**Files:** `catalog/typescript/options/web/{webdriverio,selenium-webdriver,stagehand}.yaml`,
`templates/typescript/web-{webdriverio,selenium-webdriver,stagehand}/**`, `core/src/config/env.ts.hbs`,
`.env.example.hbs`, README.

- [ ] Page objects on the demo pages (home, login), a smoke test and full tests per engine; Stagehand `@ai` tests.
- [ ] Constraints: the WebDriver engines and Stagehand conflict with the Browsers step options (they choose their
  browser themselves).

### Task 5: combos, wizard, documentation, verification

- [ ] Combos: `ts-vitest-api-single`, `ts-jest-db-multi`, `ts-wdio-vitest-single`,
  `ts-selenium-playwright-test-single`, `ts-stagehand-single`, `ts-runners-no-examples-single`.
- [ ] App e2e: choosing Vitest explains why the Playwright options are unavailable.
- [ ] catalogVersion, changelog, decisions, CONTRIBUTING, review, full checks, draft PR.
