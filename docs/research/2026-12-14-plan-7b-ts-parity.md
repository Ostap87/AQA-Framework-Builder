# Plan 7b research: package managers, Node.js 26 and browsers for TypeScript projects

Date: 2026-12-14. Plan: `docs/superpowers/plans/2026-12-14-plan-7b-ts-parity.md`. Versions from the npm registry
(`npm view <package> version`) and the tools themselves on the day; no pre-releases. Scope: the user-approved parity
list (Java features with a real TypeScript analog; no Cypress, Puppeteer, BDD/Screenplay, mobile).

## 1. Java feature → TypeScript analog (this stage)

| Java | TypeScript (7b) | Notes |
|---|---|---|
| Build tool step: Maven or Gradle | Package manager step: npm (default, no option), pnpm, Yarn | Same role: dependency resolution, lockfile, scripts. |
| JDK 17 / 21 / 25 | Node.js 22 / 24 / 26 | Node 24 stays the default (Active LTS); 26 LTS since October 2026. |
| Browsers step (chrome, edge, firefox, webkit) | Same ids → Playwright projects | Playwright Test runs projects in one process; Java runs a matrix of system properties. |
| Wrapper committed (`mvnw`, `gradlew`) | `packageManager` field + Corepack | Corepack runs exactly the pinned pnpm/Yarn version. |
| `groupId`, `basePackage` | not used | Hidden for TypeScript (R-T41). |

## 2. Package managers

- **pnpm 12.29.0** (MIT): content-addressed store, strict `node_modules`, `pnpm-lock.yaml`. On a CI server
  (`CI` set) `pnpm install` defaults to `--frozen-lockfile` and fails without a lockfile, so the CI line chooses
  `--frozen-lockfile` / `--no-frozen-lockfile` by the lockfile's presence. Lockfile only:
  `pnpm install --lockfile-only`. Source: https://pnpm.io/cli/install, https://www.npmjs.com/package/pnpm.
- **Yarn 4.19.0** (BSD-2-Clause): `yarn.lock`; `enableImmutableInstalls` is true on CI, so `--immutable` /
  `--no-immutable` by lockfile presence; `yarn install --mode=update-lockfile` writes the lockfile without linking.
  The default Plug'n'Play linker needs editor and tool SDKs, so the project sets `nodeLinker: node-modules`. Source:
  https://yarnpkg.com/cli/install, https://yarnpkg.com/configuration/yarnrc#nodeLinker.
- **Corepack** (MIT, 0.37.0 on the day): reads `packageManager` from `package.json` and runs that exact version.
  Node.js 25 stopped bundling it (TSC decision), so the CI files that run as root and the README install it with
  `npm install --global corepack@latest && corepack enable`; Jenkins and TeamCity agents usually run as a user
  without root (the global install fails with EACCES), so there an administrator runs it once with `sudo` and the
  build only checks that `pnpm`/`yarn` is on the PATH. `@latest` rather than a pin because older Corepack
  releases fail on the registry's rotated signing keys. `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` avoids the interactive
  prompt. Source: https://github.com/nodejs/corepack, https://nodejs.org/en/blog (Node.js 25 release notes).
- **npm** stays the default without an option: it ships with Node.js, and every 7a selection keeps generating the
  same project.

## 3. Node.js 26

Node.js 26 entered LTS in October 2026; `@types/node` 26 matches it. Generated changes: `engines.node`, `.nvmrc`,
`@types/node`, CI `node-version`, README "Installing Node.js". The README lists fnm (`winget install Schniz.fnm`,
`brew install fnm`), nvm, nvm-windows, Volta and the nodejs.org installer, each with the chosen major. Source:
https://nodejs.org/en/about/previous-releases, https://github.com/Schniz/fnm.

## 4. Browsers

Playwright Test runs a test once per project (`projects: [{ name, use: { ...devices['Desktop Firefox'] } }]`), so a
browser choice becomes a project, not a CI matrix: one job, one JUnit and Allure report. Web tests (`tests/web`)
run in each browser project (`testDir: './tests/web'`); tests that never open a page run once in a `no-browser`
project, so API tests are not multiplied. Its `testIgnore` is a RegExp built from the full path of `tests/web`:
Playwright prefixes a glob with `**/` and matches it against the absolute file path, so `**/web/**` would also match
every test of a project inside a folder called `web`. Microsoft Edge is a channel of Chromium (`channel: 'msedge'`); it is preinstalled on
GitHub's Windows and Ubuntu runners, and `playwright install msedge` installs it system-wide (root/admin), which is
why Jenkins and TeamCity agents install it once by hand and only Playwright's own builds (Chromium, Firefox, WebKit)
are downloaded there. Linux needs the system libraries (`playwright install --with-deps` or `install-deps`). Source:
https://playwright.dev/docs/test-projects, https://playwright.dev/docs/browsers.

## 5. Harness

- Node per combo: like `JAVA_HOME_<N>_X64` for Java, the harness reads `HARNESS_NODE_<N>` (CI: one `setup-node` step
  per major, its directory recorded in `$GITHUB_ENV`; the last `setup-node` stays the default `node`). Locally fnm
  (`fnm exec --using=<N> node -p process.execPath`) finds installed versions without changing the shell.
- Corepack for the harness is installed into `<out>/.corepack` once per run and started with the combo's Node.js, so
  the harness never needs global installs or `corepack enable`.
- Measured locally (Windows, Edge): all 14 `ts-*` combos pass with `HARNESS_REQUIRE_ALL=1` on Node 22.24.0, 24.24.0
  and 26.15.0; four browsers give 10 smoke / 16 full tests, Firefox + WebKit 6 / 10.
