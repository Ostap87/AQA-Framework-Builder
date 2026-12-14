# Plan 7a research: multi-language architecture and the TypeScript + Playwright Test stack

Date: 2026-12-12. Sources are first-party (npm registry metadata via `npm view`, nodejs.org release index, project
docs). No pre-releases. Plan: `docs/superpowers/plans/2026-12-12-plan-7a-typescript.md`.

## 1. Where the code is tied to Java today (measured on main 0bd43e5)

| Place | Coupling |
|---|---|
| `packages/engine/src/types.ts` | `Catalog.language: 'java'` (type only; `catalog.json` already has `"language": "java"` and the schema accepts `^[a-z]+$`). |
| `packages/engine/src/resolve.ts` | requires a `build` and a `runner` option; reads `javaVersion` (17/21/25) from the `build` option's version. |
| `packages/engine/src/project.ts` | `derivePackage` / validation of `groupId`, `basePackage` (Java identifiers). |
| `packages/generator/src/generate.ts` | the whole generator is Java: module placement, POM/Gradle fragments, `src/main`/`src/test`, wrappers, Java flag map. |
| `packages/cli/src/main.ts` | `catalog/java`, `templates/java` defaults in `generate`, `validate`, `freshness`, `metrics`, `status`, `changelog`. |
| `packages/app/src/data/*-bundle.ts` | Vite globs of `catalog/java/**` and `templates/java/**`. |
| `harness/run-harness.mjs` | JDK detection, Maven/Gradle wrapper, Surefire XML counting; `build-times.mjs` reads `catalog/java`. |
| `.github/workflows/*.yml` | `catalog-pr.yml` and `catalog-freshness.yml` hard-code `catalog/java`. |
| `framework-builder.json` | rendered from `templates/java/core/framework-builder.json.hbs`; the selection keeps `project, structure, choices, moduleRenames?, preset?`. |

What is already language-neutral: the option/step data model (constraints, `autoInclude`, groups, criteria,
presets, starters, changelog), `evaluate`/`validateSelection`, `autoInclude`, version variants, the Handlebars
renderer, `TemplateSource`, the ZIP writer, the wizard's step/option UI.

## 2. Multi-language architecture (the contract T4 / Python builds on)

1. **One catalog and one template tree per language:** `catalog/<language>/` and `templates/<language>/`; the folder
   name equals `catalog.json` `language`. `Language` is a string union in `@fb/engine` (`'java' | 'typescript'`, later
   `'python'`). `catalog.json` gains optional `title` (I18n, shown in the language picker), `order` and
   `structures` (the project structures the language supports; absent = `single` and `multi`).
2. **The selection names its language:** `Selection.language?: Language`; absent means `java`, so every existing
   selection file, share link, starter, harness combo and `framework-builder.json` stays valid and unchanged. The
   generator writes the key into `framework-builder.json` only for a non-Java language (Java output stays
   byte-identical).
3. **Engine stays generic:** `resolve` still requires a `build` and a `runner` step in every language (the `build` step
   holds the runtime: JDK for Java, Node.js for TypeScript, Python for T4). `ResolvedProject` gains `language` and
   `runtimeVersion` (major of the `build` option); `javaVersion` keeps its meaning for Java.
   `validateSelection` rejects a structure the catalog does not list.
4. **Packages are data:** a version variant may list `packages: [{ name, version, dev? }]` (npm today; PyPI for T4
   with the same shape). `artifacts` stays required and is `[]` for non-Java options (no change to Java data or to the
   Maven-centred checks). Validation: same package name with two versions across selected options is an error (the
   npm analogue of the Maven version/scope mismatch guard).
5. **Generator dispatch:** `generate()` keeps its signature and calls the language generator by `resolved.language`:
   the existing Java code path is untouched; `generateTypeScript()` lives in `packages/generator/src/typescript/`.
   Shared pieces: `renderTemplate` (+ helpers), `TemplateSource`, ZIP, the version stamp. Each language generator owns
   its manifest builder (`pom.ts`/`gradle.ts` for Java, `package-json.ts` for TypeScript).
6. **Template flags without option ids in code:** the TypeScript generator derives `has.<id>` and a camelCase alias
   (`allure-playwright` → `has.allurePlaywright`) for every resolved option, plus `has.<stepId>` for every step with a
   resolved option; nothing else. (The Java flag map stays as is.)
7. **CLI and app pick the catalog by language:** CLI `generate` reads `selection.language` (or `--language`) and
   defaults to `catalog/<language>` + `templates/<language>`; `validate` validates every `catalog/*` folder when no
   `--catalog` is given. The app bundles every catalog and template tree (Vite globs over `catalog/*/` and
   `templates/*/`) and shows a language picker before the first step; switching language starts a fresh selection
   of that catalog (with confirmation if the user changed anything).
8. **Harness:** a combo with `"language": "typescript"` runs through `runNodeCombo`: generate → `npm install` →
   `npx playwright test --grep @smoke` (and a full run) → count tests from Playwright's JSON report. Java combos run as
   before.

## 3. TypeScript stack (versions verified 2026-12-12)

Rule as in every plan (G11): the most used current line; releases one or two days old are held back.

| Package | Latest | Chosen | Licence | Notes |
|---|---|---|---|---|
| Node.js LTS | 22.24.0 (Jod), 24.24.0 (Krypton), 26.15.0 (Lithium) | **22, 24** (24 default) | MIT | nodejs.org/dist/index.json, 2026-12-07. 26 became LTS in Oct 2026: deferred to a later plan (R-T15). |
| `@playwright/test` | 1.66.0 (2026-12-10) | **1.65.2** (2026-12-01) | Apache-2.0 | 1.66.0 is two days old (held back). `engines.node >=20`. |
| `typescript` | 7.0.2 (2026-07-08) | **6.0.3** (2026-04-16) | Apache-2.0 | `typescript-eslint` 8.75.0 peer is `typescript >=4.8.4 <6.1.0`, so TS 7 (native port) is not linted yet. |
| `@types/node` | 22.20.8 / 24.19.5 | matches the Node major | MIT | |
| `eslint` | 10.17.0 (2026-12-11) | **10.16.0** (2026-11-27) | MIT | 10.17.0 is one day old (held back). |
| `@eslint/js` | 10.0.1 | 10.0.1 | MIT | peer `eslint ^10`. |
| `typescript-eslint` | 8.75.0 (2026-12-07) | 8.75.0 | MIT | |
| `eslint-plugin-playwright` | 2.12.2 | 2.12.2 | MIT | peer `eslint >=8.40`. |
| `prettier` | 3.10.2 (2026-12-03) | 3.10.2 | MIT | |
| `allure-playwright` | 3.16.0 (2026-12-04) | 3.16.0 | Apache-2.0 | peer `@playwright/test >=1.62`. Report generation needs the Allure CLI (`allure` 3.34.1, npm) — run on demand, not in smoke. |
| `monocart-reporter` | 2.15.1 | 2.15.1 | MIT | single-file HTML report, no Java. |
| `axios` | 1.22.0 | 1.22.0 | MIT | optional API client next to Playwright `request`. |
| `zod` | 4.6.7 | 4.6.7 | MIT | response schema validation. |
| `ajv` | 8.20.0 | 8.20.0 | MIT | JSON Schema validation. |
| `@faker-js/faker` | 10.6.0 | 10.6.0 | MIT | test data. |
| `dotenv` | 18.0.10 | 18.0.10 | BSD-2-Clause | `.env` per environment. |
| `pino` | 10.4.0 | 10.4.0 | MIT | structured logging. |


## 4. Options considered and rejected for the minimum product

- **Package manager:** npm only (ships with Node; `package-lock.json` is created on the first `npm install`).
  pnpm/yarn: later. A lockfile cannot be templated (integrity hashes per resolution), so the project ships exact
  versions in `package.json` and the README asks to commit the lockfile; CI runs `npm ci` when a lockfile exists,
  `npm install` otherwise.
- **Runners:** Playwright Test only (one runner covers web + API + reporters). Jest/Vitest + Playwright library, and
  Cypress, WebdriverIO: later plans (they need their own example sets).
- **Multi-package (npm workspaces):** `structures: [single]` for TypeScript in 7a.
- **Logging:** pino chosen over winston (winston 3.19.0's last release is a year old, pino is active).

## 5. Offline demo SUT (B1)

Same idea as Java: static HTML pages (`demo-sut/index.html`, `login.html`) and JSON stub endpoints, served by a
~60-line `demo-sut/server.mjs` on `node:http` (no dependency) that Playwright starts through `webServer`. Web and API
smoke tests run against it with no network after `npm install`.

## 6. Browsers

The generated `playwright.config.ts` uses `channel: process.env.PW_CHANNEL` when set (an installed Edge/Chrome),
otherwise Playwright's own Chromium (`npx playwright install chromium`, documented in the README). The harness sets
`PW_CHANNEL=msedge` on Windows and `chrome` on the ubuntu runner, so nothing is downloaded.
