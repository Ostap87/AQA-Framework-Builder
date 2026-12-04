# Plan 2 — Wizard UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static React web app (`packages/app`) that walks a user through the Java catalog step by step, explains every option, blocks Build until the selection is valid, and downloads the same ZIP the CLI produces — plus the four generator/engine items Plan 1 deferred.

**Architecture:** The app bundles `catalog/java/**` and `templates/java/**` as raw strings at build time (Vite `import.meta.glob`), parses them in the browser, and calls the unchanged pure `@fb/engine` (`evaluate`, `validateSelection`, `resolve`, `buildModuleTree`) and `@fb/generator` (`generate`, `toZip`). All app logic that is not rendering lives in pure, unit-tested modules (`src/model/*`); components only render state and dispatch actions. No backend, no network calls after page load.

**Tech Stack:** Vite 8, React 19, TypeScript 7, Vitest 5 (+ jsdom, Testing Library), lz-string, Playwright Test + @axe-core/playwright, plain CSS (no UI kit). Versions verified on npm 2026-12-04: react/react-dom 19.3.1, vite 8.4.1, @vitejs/plugin-react 6.3.1 (peer vite ^8), lz-string 1.5.0 (ships own types — do NOT add @types/lz-string), @playwright/test 1.65.2, @axe-core/playwright 4.14.1, @testing-library/react 16.3.3 (+ peer @testing-library/dom ^10), @testing-library/user-event 14.6.14, jsdom 31.0.1, @types/react 19.3.3, @types/react-dom 19.3.0. Re-check with `npm view <pkg> version` before installing; use caret ranges.

**Spec:** `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (§2, §5.3, §5.5, §5.7, §6, §9 rows A4, D1, D2). Plan 1: `docs/superpowers/plans/2026-12-03-plan-1-foundation-generator.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure (no `fs`, `path`, `process`, DOM) — existing purity test must keep passing.
- The app never sends user data anywhere: no analytics, no fonts/CDNs, no fetch to another origin (D2). All assets are bundled.
- UI text in English and Ukrainian with a visible switcher; catalog `I18n` fields shown in the active language; generated project stays English.
- Option cards show `name`, badges and `summary` only; `details` is behind an expandable disclosure (anti-goal: "water" in cards).
- Badges: ⭐ default (`default: true`), 💲 paid, 🆓💲 freemium, ⚠ deprecated (+ `deprecatedNote`), ⚖ restrictive license (+ note). Each badge has a text alternative (`aria-label`/visually hidden text) in the active language.
- A disabled option shows every reason, a "Go to step <title>" control for each `fixStep`, and its `alternatives` by name. Hidden options are not rendered.
- Build is disabled while `validateSelection` returns any issue; each issue is listed with a link to its step.
- Progress persists in `localStorage` under key `fb.state.v1`; JSON import/export; share link with lz-string-compressed state in the URL hash `#cfg=`.
- WCAG 2.2 AA: zero axe violations for tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on every wizard screen; full keyboard operation; visible focus; `prefers-reduced-motion` respected.
- The ZIP downloaded from the UI for a given selection is byte-identical to `node packages/cli/src/main.ts generate --selection <same> --zip` (deterministic zip, same generator version).
- GitHub Pages base path: `/AQA-Framework-Builder/` (repository name). The deploy workflow runs only on push to `main`; enabling Pages in repo settings is the owner's manual step (document it, do not automate).
- Node engines unchanged: `^22.18.0 || >=24.3.0`.
- Local E2E on this Windows host uses the installed Microsoft Edge (`channel: 'msedge'`) when `PW_CHANNEL=msedge` is set; CI uses Playwright's bundled Chromium. Never run `npx playwright install` locally (downloads browsers onto the owner's machine).

## Review Focus

1. A selection saved by an older build (localStorage, share link, imported file) referencing an option or step the catalog no longer has → the app must load, drop unknown ids, and show what was dropped — never a white screen. (Task 4 test `loads stale state and reports dropped ids`.)
2. A corrupted/foreign share hash or JSON file (not lz-string, not JSON, wrong shape) → readable error message, current state untouched. (Task 4 tests.)
3. Switching runner after reports were chosen changes the Allure variant → summary must show the new artifact, never a stale one. (Task 6 component test + Task 7 E2E.)
4. Project name in Ukrainian (`Мій фреймворк`) → artifactId/package auto-derive via the engine's transliteration until the user edits those fields by hand; after a manual edit the field stops following the name. (Task 6 test.)
5. Pages base path: the built app loaded from `/AQA-Framework-Builder/` must find its JS/CSS (no absolute `/assets/` URLs). (Task 7 E2E runs against `vite preview` with the same base.)

---

### Task 1: Engine — PROJECT_INVALID in validateSelection, single generator version

**Files:**
- Modify: `packages/engine/src/evaluate.ts`, `packages/engine/src/resolve.ts` (if it re-implements checks), `packages/cli/src/main.ts`
- Create: `packages/generator/src/version.ts`; modify `packages/generator/src/index.ts`, `packages/generator/package.json` (version `0.1.0`)
- Test: `packages/engine/test/evaluate.test.ts`, `packages/generator/test/version.test.ts`, `packages/cli/test/cli.test.ts`

**Interfaces:**
- Produces: `SelectionIssue.code` gains `'PROJECT_INVALID'`; `SelectionIssue` gains optional `field?: keyof ProjectInfo`. For a project issue: `stepId: 'project'`, `field`, `reasons: [message]` (the `I18n` from `validateProject`). `validateSelection` appends one issue per `validateProject` error (after the choice issues). `resolve` therefore throws `ResolveError` for an invalid project.
- Produces: `export const GENERATOR_VERSION: string` in `@fb/generator` equal to `packages/generator/package.json` `version` (`0.1.0`).

- [ ] Write failing tests: `validateSelection` with `project.groupId = 'Com.Bad'` returns an issue `{ code: 'PROJECT_INVALID', stepId: 'project', field: 'groupId' }`; `resolve` with that selection throws `ResolveError` whose `issues` contain it; `GENERATOR_VERSION` equals the package.json version (test reads the JSON via `import ... with { type: 'json' }` or `fs` in the test only).
- [ ] Implement. CLI: drop its separate `validateProject` loop; `formatIssue` prints `[PROJECT_INVALID] project.<field>: <en reason>`; CLI uses `GENERATOR_VERSION` instead of reading its own package.json. Keep exit code `EXIT_INVALID_SELECTION` for project errors (existing CLI test must still pass, update its expected text).
- [ ] `npm test` and `npm run typecheck` green. Commit `feat(engine): report invalid project data as selection issues` and `feat(generator): single GENERATOR_VERSION source`.

### Task 2: Generator — prefixed module artifactIds, includeExamples

**Files:**
- Modify: `packages/generator/src/pom.ts`, `packages/generator/src/generate.ts` (README module table if it prints artifactIds), templates listed below
- Create: `harness/combos/no-examples-single.json`
- Test: `packages/generator/test/pom.test.ts`, `packages/generator/test/generate-core.test.ts`, `packages/generator/test/generate-web-api.test.ts`

**Interfaces:**
- Consumes: `ProjectInfo.includeExamples` (exists, currently ignored).
- Produces: in multi-module projects every non-root module's `<artifactId>` is `<project.artifactId>-<module.name>`; module directories and `<module>` entries keep `module.name`. Reactor dependencies and `<parent>` references use the prefixed artifactId. Reason: two generated projects with the default `com.example` groupId would otherwise overwrite each other's `framework-core` in `~/.m2` after `mvn install`.
- Produces: `includeExamples: false` omits the example layer and keeps the framework layer.
  - Omitted: `LoginSmokeTest`, `LoginPage` (both engines), `UserSmokeTest`, `UserService`, `models/User`, `ApiStubs`, `DemoSut`, `src/main/resources/demo-sut/**`, and any WireMock/demo-SUT wiring that only examples use.
  - Kept: config, `ConfigLoader`, `BaseTest`, `FrameworkSmokeTest`, `ConfigPrecedenceTest`, `PlaywrightFactory`/`DriverFactory`, `BasePage`, `ApiClient`, screenshot hooks, logging, reports, CI, README.
  - Mechanism: wrap omitted `.hbs` files in `{{#if project.includeExamples}}…{{/if}}` (blank render ⇒ file skipped, existing rule). Non-`.hbs` files that must become conditional get the `.hbs` suffix. If kept code references an omitted class (e.g. `BaseTest` starting `DemoSut`), guard that code with the same condition. Dependencies used only by examples (e.g. WireMock) are left in the POM. That is harmless and keeps the change small. Record it as a ruling.
  - README: the "how to add a test" section must not point to example files that do not exist.

- [ ] Failing tests:
  - multi-module default selection → `framework-core/pom.xml` has `<artifactId>{artifactId}-framework-core</artifactId>`, and `ui-tests/pom.xml` depends on `{artifactId}-framework-ui`;
  - `includeExamples: false` (single and multi) → none of the omitted paths are in the tree and all kept paths are present;
  - `includeExamples: true` → tree unchanged versus before this task (snapshot of the path list from the current behavior).
- [ ] Implement.
- [ ] Add `harness/combos/no-examples-single.json`: java-17, testng, selenium, rest-assured, assertj, slf4j-logback, allure, github-actions, single, `includeExamples: false`.
- [ ] Run the harness locally for `defaults-multi` and `no-examples-single`. This host needs `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`; the harness picks the current JDK 21 for release 17. Both must PASS.
- [ ] Commit `feat(generator): prefix module artifactIds with the project artifactId` and `feat(generator): honor includeExamples`.

### Task 3: App scaffold and browser catalog/template bundle

**Files:**
- Create: `packages/app/{package.json,index.html,vite.config.ts,tsconfig.json}`, `packages/app/src/{main.tsx,App.tsx}`, `packages/app/src/data/{catalog-bundle.ts,template-bundle.ts}`
- Modify: root `tsconfig.json` (include app), `vitest.config.ts` (app project, `environment: 'jsdom'` for `*.test.tsx`), root `package.json` scripts `app:dev`, `app:build`, `app:preview`, `.gitignore` (`packages/app/dist/`)
- Test: `packages/app/test/bundle-parity.test.ts`, `packages/app/test/zip-parity.test.ts`

**Interfaces:**
- Produces: `catalogFromFiles(files: Record<string, string>): Catalog` (pure; same assembly rules as `loadCatalogFromDir`: `catalog.json` meta, `steps/*.yaml`, `options/**/*.yaml`, same ordering) and `export const bundledCatalog: Catalog` in `catalog-bundle.ts`.
- Produces: `export const bundledTemplates: TemplateSource` in `template-source` form over the glob of `templates/java/**` (keys relative to `templates/java/`, `?raw`, eager).
- Produces: `buildZip(selection: Selection): Promise<Uint8Array>` in `packages/app/src/model/build.ts` = `toZip(generate(resolve(bundledCatalog, selection), bundledTemplates, { generatorVersion: GENERATOR_VERSION }), selection.project.artifactId)`.

- [ ] Failing tests:
  - `bundle-parity`: `bundledCatalog` deep-equals `loadCatalogFromDir('catalog/java')` from `@fb/cli`. For every path, `bundledTemplates.list('')`/`read` equals the fs source.
  - `zip-parity`: for each `harness/combos/*.json`, `buildZip(selection)` bytes equal the bytes of `toZip(generate(...fs sources...))`.
- [ ] Implement.
  - `vite.config.ts`: `base` from `process.env.FB_BASE ?? '/'`; `server.fs.allow` includes the repo root; React plugin.
  - Glob patterns are relative to the config file, e.g. `import.meta.glob('../../../catalog/java/**/*.{yaml,json}', { query: '?raw', import: 'default', eager: true })`.
  - Handlebars must resolve to its browser build. Check that `npm run app:build` succeeds with no `fs`/`path` externalization warnings for app code. If Handlebars' default entry pulls Node modules, alias `handlebars` to `handlebars/dist/cjs/handlebars.js` in the app's Vite config only, and record a ruling.
  - `App.tsx` for now renders the catalog step titles (smoke).
- [ ] `npm run app:build` succeeds and `npm test` is green. Commit `feat(app): scaffold Vite React app with bundled catalog and templates`.

### Task 4: App model — state, persistence, import/export, share link, i18n

**Files:**
- Create: `packages/app/src/model/{state.ts,persist.ts,transfer.ts,share.ts,sanitize.ts}`, `packages/app/src/i18n/{ui.ts,useT.ts}`
- Test: `packages/app/test/model/*.test.ts`, `packages/app/test/i18n.test.ts`

**Interfaces:**
- Produces:
  - `AppState = { selection: Selection; lang: Lang; stepIndex: number; touched: { artifactId: boolean; basePackage: boolean } }`. `stepIndex` covers every catalog step plus a final step `'project'` (index `steps.length`).
  - `initialState(catalog): AppState`. Its selection is `defaultSelection(catalog, DEFAULT_PROJECT)`, with `DEFAULT_PROJECT = { name: 'My Test Framework', artifactId: 'my-test-framework', groupId: 'com.example', basePackage: derivePackage('com.example','my-test-framework'), version: '0.1.0-SNAPSHOT', description: 'Test automation framework', environments: ['dev','stage'], includeExamples: true }`. `structure: 'multi'` only if `defaultSelection` would pick both web and api, else `'single'`.
  - `reducer(state, action)` with actions:
    - `toggleOption{stepId, optionId}`: single-select replaces the choice; selecting the current choice of a non-required single step clears it; multi toggles.
    - `goToStep{index}`.
    - `setProjectField{field, value}`: editing `name` re-derives `artifactId` and `basePackage` (via `deriveArtifactId`/`derivePackage`) unless `touched` for that field; editing `artifactId`/`basePackage` sets `touched`.
    - `setStructure`, `renameModule{from,to}`, `setLang`, `replaceSelection{selection}`.
  - `sanitize(catalog, selection): { selection: Selection; dropped: string[] }` drops unknown steps/options (dropped entries formatted `step/option`).
  - `persist.ts`: `save(state)`, `load(catalog): AppState | null` (key `fb.state.v1`; invalid JSON ⇒ `null`).
  - `transfer.ts`: `exportJson(selection, catalogVersion): string` = `JSON.stringify({ format: 'aqa-framework-builder/selection', formatVersion: 1, catalogVersion, selection }, null, 2)`, and `importJson(text, catalog): { ok: true; selection; dropped } | { ok: false; error: I18n }`. Import accepts that envelope or a bare `Selection` (the harness combo format).
  - `share.ts`: `toShareHash(selection): string` (`'#cfg=' + compressToEncodedURIComponent(JSON.stringify(selection))`) and `fromShareHash(hash, catalog)` (same result type as `importJson`).
  - `ui.ts`: `UI: Record<Lang, Record<UiKey, string>>`, with `uk` and `en` having identical key sets. `useT()` returns `t(key, vars?)` with `{var}` interpolation.

- [ ] Failing tests (one per behavior):
  - single replace / non-required deselect / multi toggle;
  - name→artifactId auto-derive for `Мій фреймворк` (expect the engine's transliteration result, computed by calling `deriveArtifactId` in the test, not hard-coded) and that it stops after a manual edit;
  - `loads stale state and reports dropped ids`;
  - `importJson` of an envelope, a bare combo file, invalid JSON, and an object without `choices` (error, not throw);
  - share round-trip; `fromShareHash('#cfg=@@@')` returns an error;
  - UI key sets equal for `en` and `uk`.
- [ ] Implement.
- [ ] Commit `feat(app): state model, persistence, import/export and share link`.

### Task 5: Wizard screens — step navigation and option cards

**Files:**
- Create: `packages/app/src/components/{Layout.tsx,StepNav.tsx,StepView.tsx,OptionCard.tsx,Badges.tsx,LangSwitch.tsx}`, `packages/app/src/styles.css`
- Modify: `packages/app/src/App.tsx`
- Test: `packages/app/test/components/*.test.tsx` with a fixture catalog `packages/app/test/fixtures/catalog.ts`. The fixture has a conflict and a requiresAnyOf constraint so that one option is disabled, plus one deprecated, one paid, one freemium, one restrictive and one hidden option. The real catalog has no option that can be disabled today.

**Interfaces:**
- Consumes: `AppState`/`reducer`/`useT` (Task 4), `evaluate`, `validateSelection` from `@fb/engine`.
- `App` takes optional `catalog` prop (default `bundledCatalog`) so tests inject the fixture.

UI decisions:
- Header: app title, language switch, Export / Import / Copy link buttons. These are wired in Task 6; render them disabled-free placeholders only if trivial, otherwise add them in Task 6.
- Left: `<nav aria-label>` ordered list of steps with a status for each: complete, required-and-empty, or has-issue. The status is shown by icon plus text, never colour alone. The current step has `aria-current="step"`.
- Centre: step title (`<h2>`, receives focus on step change), a selection hint ("Choose one" / "Choose any"), then the cards.
- Single-select steps use a `radiogroup` of radio inputs; multi-select steps use checkboxes. A non-required single step offers a "None" choice. The whole card is the label.
- Card content: name, badges, summary, and a `<details>` disclosure "Why choose it" with `details` and `docsUrl`. External links get `rel="noopener noreferrer"` and only point to catalog URLs.
- Disabled card: the input is `disabled`. A visible reason list shows, for each reason, a "Go to step X" button dispatching `goToStep` and alternatives by option name.
- Back / Next buttons. Next on the last catalog step goes to the Project step.
- CSS: CSS custom properties, light/dark via `prefers-color-scheme`, contrast ≥ 4.5:1 for text, focus ring ≥ 2px, no animations unless `prefers-reduced-motion: no-preference`.

- [ ] Failing component tests (fixture catalog):
  - the disabled card shows its reason, and "Go to step" moves to `fixStep` with its heading focused;
  - the hidden option is absent;
  - badges have accessible names;
  - radio vs checkbox per step `select`;
  - "None" clears a non-required single step;
  - switching to `uk` shows the `uk` summary;
  - nav shows the required-empty status after clearing a required step.
- [ ] Implement.
- [ ] Commit `feat(app): wizard navigation and option cards`.

### Task 6: Project step — fields, structure, modules, summary, preview, Build, transfer

**Files:**
- Create: `packages/app/src/components/{ProjectStep.tsx,ProjectFields.tsx,ModuleEditor.tsx,Summary.tsx,FileTreePreview.tsx,IssueList.tsx,TransferBar.tsx}`, `packages/app/src/model/download.ts`
- Test: `packages/app/test/components/project-step.test.tsx`

**Interfaces:**
- Consumes:
  - `validateProject` and `validateSelection` (issues incl. `PROJECT_INVALID`);
  - `resolve`, `buildModuleTree`, `validateModuleName`;
  - `generate` (preview);
  - `buildZip` (Task 3);
  - `exportJson`/`importJson`/`toShareHash` (Task 4).
- Produces: `downloadBytes(bytes: Uint8Array, fileName: string, mime: string): void` (Blob + temporary `<a download>`; revokes the URL).

UI decisions:
- Fields:
  - name, artifactId, groupId, basePackage, version, description;
  - environments as a comma-separated input, normalised to a trimmed non-empty list;
  - an "Include example tests" checkbox.
  - Each field is a labelled input with `aria-describedby` errors shown inline from `validateProject` in the active language.
- Structure: a Single/Multi radio. When both a web and an api option are selected, show a 💡 hint recommending Multi (text, not only emoji).
- Module editor (multi only): the tree from `buildModuleTree` (via `resolve(...).modules` when the selection is valid). Each module gets a rename input validated by `validateModuleName` and dispatching `renameModule`.
  - Ruling for this plan: rename only. Moving modules and adding nesting levels (spec §5.7) need engine and generator placement changes and move to a later plan.
  - Show ⚠ if the depth is more than 3, which cannot happen yet. Skip it unless trivial.
- Summary table:
  - columns: option, version, how added (chosen / auto-added);
  - Maven coordinates per artifact;
  - only rendered when `resolve` succeeds.
- File tree preview: a collapsible tree of `generate(...)` paths. Compute it with `useDeferredValue`/memo so typing stays responsive.
- IssueList: every `validateSelection` issue, in the active language, with a link to its step (or to the field for `PROJECT_INVALID`).
- Build button: disabled while issues exist (`aria-disabled` plus an explanation). On click it calls `buildZip` and downloads `<artifactId>.zip`.
- TransferBar (header): Export JSON (`<artifactId>-selection.json`), Import JSON (file input), and Copy link (writes `location.origin + location.pathname + toShareHash(...)` to the clipboard, with a status message in a polite live region).
- On load, `#cfg=` takes precedence over localStorage. The hash is then removed with `history.replaceState`. Dropped ids from either source are shown in a dismissible notice.

- [ ] Failing tests:
  - invalid groupId shows an inline error, adds an IssueList entry and disables Build;
  - a valid default state enables Build, and clicking it calls `downloadBytes` with `<artifactId>.zip` (mock `download.ts`);
  - switching the runner `junit6` → `testng` changes the Allure artifact shown in the Summary (fixture or real catalog, whichever has the variant gating; the real catalog does);
  - a rename to `bad/name` shows the module-name error;
  - the 💡 multi hint appears with web+api;
  - importing a bad file shows an error and keeps state.
- [ ] Implement.
- [ ] Commit `feat(app): project step with summary, preview, module rename, build and transfer`.

### Task 7: E2E, accessibility, privacy, CI and Pages

**Files:**
- Create: `packages/app/playwright.config.ts`, `packages/app/e2e/{wizard.spec.ts,a11y.spec.ts,privacy.spec.ts}`, `.github/workflows/pages.yml`
- Modify: `.github/workflows/ci.yml` (new `app` job), `README.md` (app usage, privacy statement D2, Pages setup note), root `package.json` (`app:e2e`)

**Interfaces / decisions:**
- Playwright config:
  - `webServer`: `npm run app:build && npm run app:preview -- --port 4173 --strictPort`, with env `FB_BASE=/AQA-Framework-Builder/`;
  - `baseURL`: `http://localhost:4173/AQA-Framework-Builder/`;
  - project `chromium` with `channel: process.env.PW_CHANNEL` when set.
- `wizard.spec.ts`:
  - default flow → Project step → Build. The download's bytes equal those of the CLI zip for the same selection: export the selection via the UI Export button, run `node packages/cli/src/main.ts generate --selection <exported selection> --zip` in the test, compare bytes;
  - clearing a required step disables Build and lists the issue, and the issue link navigates there;
  - switching runner to TestNG updates the Allure line in the Summary;
  - the uk switch translates the nav;
  - Copy link → open it in a new page → same selection; reload restores state from localStorage;
  - keyboard only: Tab to a radio, Space selects, Next via Enter.
- `a11y.spec.ts`: AxeBuilder with tags `['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']` on every step (en) and the Project step (uk). Expect `violations` to equal `[]`.
- `privacy.spec.ts`: record every request during a full flow. All must have the preview origin.
- CI `app` job (ubuntu, Node 24): `npm ci`, `npx playwright install --with-deps chromium`, `npm run app:e2e`; upload `playwright-report` on failure.
- `pages.yml`:
  - on push to `main` plus `workflow_dispatch`;
  - permissions `pages: write`, `id-token: write`, `contents: read`;
  - build with `FB_BASE=/AQA-Framework-Builder/`, then configure-pages, upload-pages-artifact (path `packages/app/dist`) and deploy-pages.
  - Use the current major of each `actions/*` action, verified on its GitHub releases page at implementation time; record the versions in the report.
- README: how to run the app (`npm run app:dev`); privacy statement ("the app runs entirely in your browser; nothing you enter leaves it; no trackers"); the one-time owner step "Settings → Pages → Source: GitHub Actions".

- [ ] Write specs. Run locally with `$env:PW_CHANNEL='msedge'; npm run app:e2e`. All pass.
- [ ] Commit `test(app): end-to-end, accessibility and privacy checks`, then `ci: app job and GitHub Pages deploy`.

## Self-review

- **Spec coverage:**
  - §5.5 cards/badges/disabled/go-to-step: T5.
  - Project step fields, summary, deps with versions, tree preview, Build: T6.
  - localStorage, import/export: T4 + T6.
  - §5.7 rename: T6; move/new level deferred (ruling).
  - A4: T4/T6. D1: T5 + T7. D2: T7. en/uk: T4/T5.
  - §6 E2E UI: T7.
  - Pages: T7.
  - Plan-1 deferrals: T1/T2.
- **Not in this plan** (Plan 3+): 💡 presets, A1 ADRs, A2 starters, A3 comparison, A5 complexity, C1 freshness badge, version-preference picker (G11 previous/newer), module move/nesting.
- **Type consistency:** `SelectionIssue.field`, `GENERATOR_VERSION`, `bundledCatalog`, `bundledTemplates`, `buildZip`, `AppState`, `reducer`, `sanitize`, `importJson`, `toShareHash`/`fromShareHash`, `downloadBytes` are each defined once and consumed by name later.
