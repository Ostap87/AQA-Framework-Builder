# Research for plan 7g: Vitest and Jest runners, WebdriverIO, selenium-webdriver and Stagehand

Probe run on 2026-12-14 (Windows 11, Node.js 24.24.0; spot checks on Node.js 22.24.0 and 26.15.0), in throwaway
folders outside the repository (`C:\Dev\tmp-7g-probe\{vitest,jest,wd,sh}`). Every probe ran the same shapes the
generated project uses: a `type: module` package, `.ts` specs imported with their `.ts` extension, `tsc --noEmit` with
the generated strict profile (`NodeNext`, `verbatimModuleSyntax`, `allowImportingTsExtensions`), and a small HTML page
with a username field, a "Log in" button and a `role="status"` message (the shape of the demo app's login page).

## Packages

| Package | Version | Published | License | Weekly downloads | engines.node | Types | Install scripts |
|---|---|---|---|---|---|---|---|
| vitest | 5.1.2 | 2026-11-25 | MIT | 207 M | ^22.12 \|\| ^24 \|\| >=26 | bundled | none (vite's optional `fsevents` on macOS) |
| jest | 30.5.2 | 2026-09-18 | MIT | 65 M | ^18.14 \|\| ^20 \|\| ^22 \|\| >=24 | `@jest/globals` | `@parcel/watcher` (`build-from-source`, prebuilt binaries are optional dependencies) |
| @jest/globals | 30.5.2 | 2026-09-18 | MIT | (Jest) | as jest | bundled | none |
| webdriverio | 10.2.0 | 2026-11-06 | MIT | 3.7 M | >=22.23.4 <23 \|\| >=24.22.1 <25 \|\| >=26.12.1 | bundled | `edgedriver`, `geckodriver` (postinstall driver download) |
| selenium-webdriver | 4.55.0 | 2026-12-10 | Apache-2.0 | 2.3 M | ^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1 | `@types/selenium-webdriver` 4.35.7 | none |
| @browserbasehq/stagehand | 4.5.0 | 2026-11-25 | MIT | 2.4 M | >=22.18.0 | bundled | none |
| ts-jest (not chosen) | 29.4.15 | | MIT | 36 M | >=20 | | none |
| @swc/jest (not chosen) | 0.2.39 | | MIT | 12 M | | | `@swc/core` native binary |

Versions are the newest stable releases on the probe day (`npm view <pkg> version`); pre-releases (vitest 5.2.0-beta,
stagehand 4.6.0-alpha) were not considered. selenium-webdriver 4.55.0 is four days old; it is the newest stable release
and the probes passed with it.

## Type stripping

None of the generated files needs `enum`, `namespace`, parameter properties or decorators, and none of the libraries
asks for them: their APIs are plain functions and classes (`remote()`, `new Builder()`, `localBrowser.launch()`,
`Stagehand.create()`). The specs and page objects of the probes ran unchanged under all three runners and under
`node file.ts`.

## Runners

### Vitest 5.1.2

- Runs `.ts` through Vite; no extra package. Node 22, 24 and 26: PASS.
- **Native tags** (`test(name, { tags: ['smoke'] }, fn)`, `describe(name, { tags }, fn)`, inherited by the tests of a
  describe), declared in `test.tags` of `vitest.config.ts` (`strictTags` is on by default: an undeclared tag is an
  error). `--tagsFilter smoke --tagsFilter "!docker"` ANDs the expressions (checked: 1 of 4 tests ran).
- Tests that a filter excludes are **reported as skipped** (`Tests 1 passed | 3 skipped`, `status: "skipped"` in the
  JSON report). They never run; Playwright's `--grep` leaves them out of the report instead. There is no Vitest option
  to drop them from the report, so the harness counts executed tests (passed + failed) and checks that no `@docker` test
  was *executed* in the smoke and full runs.
- `--reporter=default --reporter=json --outputFile.json=<path>` writes a Jest-compatible JSON report whose
  `assertionResults` carry `tags`. `--passWithNoTests` passes an empty run; a filter that matches nothing exits 0.
- `--maxWorkers=1` is the one-worker run of `test:docker`.

### Jest 30.5.2

- Jest does not compile TypeScript itself. Three ways were compared:
  - **ts-jest 29.4.15**: needs a `tsconfig` with an ESM module setting (the probe failed with `exports is not defined`
    on the default CommonJS output), prints deprecation warnings for `isolatedModules`, and adds a dependency on Babel.
  - **@swc/jest**: needs the native `@swc/core` binary (an install script to allow on pnpm and Yarn).
  - **A 6-line transformer on Node's own `stripTypeScriptTypes`** (`node:module`, Node 22.13+): no dependency, the
    same rules as the rest of the project (type stripping, line numbers kept because types become whitespace). Node 22,
    24 and 26: PASS. **Chosen.** Node 22 prints an `ExperimentalWarning` for `stripTypeScriptTypes`; Node 24 and 26 do
    not.
- The generated project is `type: module`, so Jest runs its native ESM mode: `node --experimental-vm-modules
  --disable-warning=ExperimentalWarning node_modules/jest/bin/jest.js` (`NODE_OPTIONS=…` would not work in cmd.exe;
  Yarn uses `nodeLinker: node-modules`, so the path exists for npm, pnpm and Yarn). `jest.config.ts` loads through
  Node's type stripping as well.
- Jest has no tags. The project keeps the tag in the title (`config is valid @smoke`, `containers @docker`), and the
  scripts filter with one `-t` regular expression: `-t "^(?!.*@docker).*@smoke"` (checked on all three Node majors: 1
  of 4 tests ran). Excluded tests are reported as `pending` (Jest's word for skipped), like Vitest.
- `--json --outputFile=<path>` writes the JSON report; `--runInBand` is the one-worker run.
- Default timeout 5 s per test and hook: the Testcontainers hooks pass 300 s explicitly.
- `@parcel/watcher` (a dependency of `jest-haste-map`'s watch mode) has an install script that builds from source; its
  prebuilt binaries come as optional dependencies, so the script is blocked (`blockedScripts`).

## Web engines

Both WebDriver engines were run standalone inside a runner (option (a) of the brief): a session opened in `beforeAll`,
closed in `afterAll`, with the runner's `test`/`expect`. Results with Microsoft Edge (headless):

| | Vitest | Jest | Playwright Test |
|---|---|---|---|
| WebdriverIO 10.2.0 (`remote()`) | PASS | PASS | (same code, not run separately) |
| selenium-webdriver 4.55.0 (`new Builder()`) | PASS | (same code) | PASS |

- Drivers: WebdriverIO downloads `msedgedriver`/`chromedriver` itself; selenium-webdriver runs Selenium Manager, which
  caches the driver under `~/.cache/selenium`. The postinstall downloads of `edgedriver` and `geckodriver` are not
  needed and are blocked.
- `@types/selenium-webdriver`: `new Options().addArguments(...)` returns the Chromium options type, which
  `setEdgeOptions` rejects; the generated code builds the options first and calls `addArguments` on the variable.
- Under Playwright Test, a test that does not ask for `page` starts no Playwright browser, so the WebDriver specs live
  in `tests/webdriverio/` and `tests/selenium/` and run once, in the `no-browser` project when the Browsers step adds
  projects (the Browsers step stays a Playwright-only choice: it `requiresAnyOf` `playwright-web`, as today).
- WebdriverIO's own runner (`@wdio/cli` + Mocha, option (b)) was not needed: (a) gives the same tags, scripts and
  reports as the rest of the project.

## Stagehand 4.5.0

- **A different library from the Java option `stagehand`** (page objects by uchagani, deprecated): this is
  Browserbase's SDK for AI browser automation (`act`, `extract`, `observe`).
- Version 4 drives a Chromium-based browser over CDP with its own `Page`/`Locator` API and does **not** depend on
  Playwright. `localBrowser.launch({ headless, executablePath })` starts a local browser; Browserbase is not needed.
- It loads a bundled **unpacked extension** into the browser. On this PC the installed Edge and Chrome are managed by
  group policy, which refuses it ("Loading of unpacked extensions is disabled by the administrator"). The Chromium that
  Playwright already had in its cache (`ms-playwright/chromium-1259`, not downloaded for this probe) has no such
  policy: launch, `goto`, `fill`, `click` and `textContent` all PASS. The generated project therefore reads the browser
  from `STAGEHAND_BROWSER_PATH` (optional; Stagehand finds an installed Chrome without it, as on CI runners).
- Without an LLM key, `Stagehand.create({ browser })` works and the deterministic page API works; `act()` fails with
  "An LLM was not configured during Stagehand initialization". The AI calls need `model: { modelName:
  'openai/…' | 'anthropic/…' | 'google/…', apiKey }`.
- Not checked: `act`/`extract`/`observe` with a real key (no key on this machine).

## Decisions taken from the probes

- Approach (a) for the WebDriver engines; a generated adapter module (`src/fixtures.ts`) gives Vitest and Jest the
  subset of Playwright Test's `test` API the templates use (`test(title, { tag }, fn)`, `test.describe`,
  `test.describe.configure`, `test.beforeAll`, `test.afterAll`, `test.skip(condition, reason)`, `test.setTimeout`), so
  the existing spec templates work unchanged in content; only their import line changes, and only for Vitest and Jest.
- Vitest uses native tags; Jest keeps the tag in the title.
- Jest compiles TypeScript with Node's `stripTypeScriptTypes`.
- Stagehand's examples use the deterministic page API in `test`/`test:smoke` and keep the AI calls in `@ai` tests,
  run only by `test:ai` with a key.
