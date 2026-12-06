# Plan 1 — Foundation: Catalog, Engine, Generator, Harness — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Node CLI that takes a selection (JSON) from a small, real catalog slice and generates a Java/Maven test-automation project (single- or multi-module) whose `mvnw test -Psmoke -Denv=dev` passes out of the box — proven by an automated harness.

**Architecture:** Catalog = YAML data validated by JSON Schema. `packages/engine` (pure TS, no DOM/Node APIs) evaluates compatibility, picks versions, builds the Maven module tree and a `ResolvedProject`. `packages/generator` (pure TS) renders Handlebars templates + assembles POMs into a `FileTree` and ZIP. `packages/cli` (Node) wires file-system catalog/template loading to engine + generator. `harness/` generates reference combos and runs Maven on them.

**Tech Stack:** Node 24 (≥ 22 supported), npm workspaces, TypeScript 5 (strict, ESM), Vitest, Ajv (JSON Schema 2020-12), `yaml`, Handlebars, JSZip. Generated projects: Java 21 default, Maven 3.9.16 via Maven Wrapper 3.3.4.

**Spec:** `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (architecture, §5–§9) and `docs/decisions.md` (catalog rules G1–G14, steps). Version facts: `docs/verification/*.md`.

**Roadmap (separate plans, each ships working software):**
- **Plan 1 (this):** foundation vertical slice + harness.
- **Plan 2:** wizard UI (React): steps, cards & badges, disabled reasons, summary, module editor, Build ZIP, JSON import/export, share URL (A4), i18n en/uk, WCAG 2.2 AA (D1), E2E, GitHub Pages.
- **Plan 3:** catalog breadth for Release 1 (all R1 steps/options/templates: BDD, Selenide, DB, data, config/DI, utilities, patterns, Jenkins), ADRs (A1), starters (A2), comparison (A3), complexity (A5), freshness badge (C1).
- **Plan 4 (done 2026-12-06):** catalog freshness bot (C2) — weekly G9 check → PR, gated by harness (`docs/superpowers/plans/2026-12-06-plan-4-freshness-bot.md`). Repository status and GitHub metrics: plan 4b.

## Global Constraints

- Catalog/templates live under a language folder: `catalog/java/…`, `templates/java/…` (D3).
- Every option: `summary`/`details` in **en** and **uk**; `verifiedAt` (ISO date) and ≥ 1 `sourceUrls` entry.
- `packages/engine` and `packages/generator` must not import `fs`, `path`, `process`, or DOM APIs (they run in the browser in Plan 2). Enforced by a test.
- Versions live **only** in the root POM `<dependencyManagement>` / `<pluginManagement>`; child POMs declare dependencies without `<version>`.
- Generated project language: English (README, comments). No secrets in templates; `.env` is git-ignored, `.env.example` provided.
- Generated smoke tests need no external product and no Docker: UI tests hit an embedded demo SUT (JDK `HttpServer` serving `demo-sut/` pages), API tests hit a programmatic `WireMockServer` (B1). Tests needing infra are tagged and excluded from `smoke`.
- Generated `pom.xml` includes Maven Enforcer: `requireJavaVersion` (= chosen Java), `requireMavenVersion` `[3.9.0,)`, `dependencyConvergence`, `banDuplicatePomDependencyVersions` (B2).
- Generated `framework-builder.json` contains the selection + `generatorVersion` + `catalogVersion` (B3).
- Pinned versions for the slice (from G9; harness proves them): JUnit BOM **6.1.3**, TestNG **7.12.0**, Playwright **1.65.2**, Selenium **4.54.0**, REST Assured **6.3.0**, Jackson **2.21.9**, AssertJ **3.27.7**, SLF4J **2.0.20**, Logback **1.6.8**, Allure BOM **3.1.1** (`allure-jupiter` / `allure-testng` / `allure-rest-assured`), AspectJ weaver **1.9.27**, WireMock **3.13.2**, Lombok **1.18.48**, maven-compiler **3.16.0**, maven-surefire **3.6.1**, maven-enforcer **3.7.0**, maven-resources **3.5.0**, allure-maven **3.2.0**, Maven **3.9.16**, maven-wrapper **3.3.4**.
- Java variants in slice: **17, 21 (default), 25**. Runners: **JUnit 6 (default), TestNG**.

## Review Focus

1. **Project name input** with spaces, Cyrillic, leading digits or Java keywords (`class`, `int`) → derived `artifactId`/package must still be valid, or a clear validation error — never a broken project. *(Task 7 tests.)*
2. **Changing an earlier choice** (e.g. Java 25 → 17) after selecting options that require newer Java → blocking issue that names the option, the reason and the step to fix; generation refuses. *(Task 4 tests.)*
3. **ZIP opened on Linux/macOS**: `mvnw` must keep executable permission (0755); `mvnw.cmd` must keep CRLF. *(Task 11 tests.)*
4. **Multi-module with a single capability** (only API) → no one-child `framework`/`tests` group; module promoted a level (spec §5.7). *(Task 6 tests.)*
5. **User-renamed module** to `../x`, `a/b`, empty, duplicate, or reserved (`src`, `target`) → rejected with a message; never written outside the project root. *(Task 6 tests.)*

---

## File Structure

```
package.json                     workspaces: packages/*; scripts: test, typecheck, harness
tsconfig.base.json  vitest.workspace.ts  .nvmrc (24)  .editorconfig
catalog/java/
  catalog.json                   { "catalogVersion": "2026.12.0" }
  schema/option.schema.json      schema/step.schema.json
  steps/*.yaml                   build, runner, web, api, assertions, logging, reports, ci
  options/<step>/<id>.yaml       14 slice options (Task 3)
templates/java/
  core/  logging-logback/  runner-junit6/  runner-testng/  web-playwright/  web-selenium/
  api-rest-assured/  reports-allure/  ci-github-actions/
packages/engine/src/
  types.ts  catalog-validate.ts  evaluate.ts  versions.ts  resolve.ts  modules.ts  project.ts  index.ts
packages/generator/src/
  template-source.ts  render.ts  pom.ts  generate.ts  zip.ts  index.ts
packages/cli/src/
  fs-catalog.ts  fs-templates.ts  main.ts          (bin: fb)
harness/
  combos/*.json  run-harness.mjs
.github/workflows/ci.yml
```

---

### Task 1: Monorepo scaffold + engine types

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `vitest.workspace.ts`, `.nvmrc`, `.editorconfig`, `packages/engine/package.json`, `packages/engine/tsconfig.json`, `packages/engine/src/types.ts`, `packages/engine/src/index.ts`
- Test: `packages/engine/test/purity.test.ts`

**Interfaces:**
- Produces (`packages/engine/src/types.ts`):
  ```ts
  export type Lang = 'en' | 'uk';
  export type I18n = Record<Lang, string>;
  export type StepId = string;      // e.g. 'build','runner','web','api','assertions','logging','reports','ci'
  export type OptionId = string;    // e.g. 'java-21','junit6','playwright'
  export type ModuleKind = 'core' | 'ui' | 'api' | 'tests-ui' | 'tests-api' | 'root';
  export interface MavenArtifact { groupId: string; artifactId: string; version?: string; scope?: 'compile'|'test'|'runtime'|'provided'|'import'; type?: 'pom'|'jar' }
  export interface VersionVariant { label: 'current'|'previous'|'newer'; version: string; requiresAnyOf?: OptionId[]; artifacts: MavenArtifact[] }
  export interface Constraint { type: 'requiresAnyOf'|'conflictsWith'; options: OptionId[]; reason: I18n; fixStep: StepId; alternatives?: OptionId[] }
  export interface Option {
    id: OptionId; step: StepId; name: string; summary: I18n; details: I18n;
    status: 'active'|'deprecated'|'hidden'; deprecatedNote?: I18n;
    pricing: { model: 'free'|'freemium'|'paid'; note?: I18n };
    license: { spdx: string; restrictive?: boolean; note?: I18n };
    default?: boolean; depth: 'full'|'wired'|'dependency'; module: ModuleKind;
    constraints?: Constraint[]; autoInclude?: OptionId[];
    versions: VersionVariant[]; templates?: string[];   // template folder names under templates/java/
    verifiedAt: string; sourceUrls: string[]; docsUrl?: string;
  }
  export interface Step { id: StepId; order: number; title: I18n; select: 'single'|'multi'; required: boolean }
  export interface Catalog { catalogVersion: string; language: 'java'; steps: Step[]; options: Option[] }
  export interface ProjectInfo { name: string; artifactId: string; groupId: string; basePackage: string; version: string; description: string; environments: string[]; includeExamples: boolean }
  export interface Selection { project: ProjectInfo; structure: 'single'|'multi'; choices: Record<StepId, OptionId[]>; moduleRenames?: Record<string, string> }
  ```

- [ ] **Step 1: Scaffold workspace** — root `package.json` (`"type":"module"`, `"private":true`, `"engines":{"node":">=22"}`, workspaces `packages/*`, scripts `test: vitest run`, `typecheck: tsc -b packages/*`), strict ESM `tsconfig.base.json`, `.nvmrc` = `24`, `.editorconfig` (utf-8, lf, 2 spaces; `*.cmd` → crlf). Install `typescript`, `vitest` as root devDependencies.
- [ ] **Step 2: Write failing test** `purity.test.ts`: reads every `packages/engine/src/**/*.ts` and `packages/generator/src/**/*.ts` (if present) and asserts no import matches `/from ['"](node:)?(fs|path|process|os|child_process)['"]/` and no use of `window.`/`document.`.
- [ ] **Step 3: Run** `npm test` → FAIL (no `src` yet / no types file).
- [ ] **Step 4: Add** `types.ts` exactly as in Interfaces and `index.ts` re-exporting it.
- [ ] **Step 5: Run** `npm test` and `npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `chore: scaffold monorepo and engine types`.

### Task 2: Catalog JSON Schema + validator

**Files:**
- Create: `catalog/java/schema/option.schema.json`, `catalog/java/schema/step.schema.json`, `packages/engine/src/catalog-validate.ts`
- Test: `packages/engine/test/catalog-validate.test.ts`

**Interfaces:**
- Consumes: `Catalog`, `Option`, `Step` (Task 1).
- Produces: `validateCatalog(catalog: Catalog, schemas: { option: object; step: object }): CatalogIssue[]` where `CatalogIssue = { optionId?: string; stepId?: string; message: string }`. Empty array = valid.

- [ ] **Step 1: Write failing tests** (fixtures built inline):
  - valid minimal catalog → `[]`;
  - option missing `summary.uk` → issue mentioning `summary`;
  - `constraints[].options` / `alternatives` / `autoInclude` / `versions[].requiresAnyOf` referencing unknown id → issue naming the id;
  - option `step` not in `steps` → issue;
  - single-select step with 2 `default: true` options → issue;
  - required step with no `default` among non-hidden options → issue;
  - `sourceUrls` empty or `verifiedAt` not `YYYY-MM-DD` → issue;
  - option with no `versions` entry labelled `current` → issue.
- [ ] **Step 2: Run** `npx vitest run packages/engine/test/catalog-validate.test.ts` → FAIL.
- [ ] **Step 3: Implement** schemas (draft 2020-12, `additionalProperties:false`) and `validateCatalog` = Ajv schema check per option/step + the cross-reference rules above. Ajv instance is created inside the function (no global state).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): catalog schema and validator`.

### Task 3: Catalog slice content

**Files:**
- Create: `catalog/java/catalog.json`, `catalog/java/steps/{build,runner,web,api,assertions,logging,reports,ci}.yaml`, `catalog/java/options/**.yaml` (ids below), `packages/cli/src/fs-catalog.ts`, `packages/cli/package.json`, `packages/cli/tsconfig.json`
- Test: `packages/cli/test/real-catalog.test.ts`

**Interfaces:**
- Produces: `loadCatalogFromDir(dir: string): Promise<Catalog>` (reads `catalog.json`, `steps/*.yaml`, `options/**/*.yaml`, schemas) and `loadSchemas(dir): Promise<{option: object; step: object}>`.

Slice options (id → step, module, default, constraints, versions/artifacts, templates):

| id | step | module | default | constraints / autoInclude | current version → artifacts | templates |
|---|---|---|---|---|---|---|
| `java-21` | build | root | ✅ | — | `21` (no artifacts) | `core` |
| `java-25` | build | root | | — | `25` | `core` |
| `java-17` | build | root | | — | `17` | `core` |
| `junit6` | runner | root | ✅ | requiresAnyOf java-17/21/25 | `6.1.3` → `org.junit:junit-bom` (import, pom), `org.junit.jupiter:junit-jupiter` (test) | `runner-junit6` |
| `testng` | runner | root | | — | `7.12.0` → `org.testng:testng` (test) | `runner-testng` |
| `playwright` | web | ui | ✅ | — | `1.65.2` → `com.microsoft.playwright:playwright` | `web-playwright` |
| `selenium` | web | ui | | — | `4.54.0` → `org.seleniumhq.selenium:selenium-java` | `web-selenium` |
| `rest-assured` | api | api | ✅ | autoInclude `jackson2` | current `6.3.0` (`io.rest-assured:rest-assured`), newer `7.0.0`, previous `5.5.7` | `api-rest-assured` |
| `jackson2` | api | core | | status `active`, hidden from cards via `autoInclude` only | `2.21.9` → `com.fasterxml.jackson.core:jackson-databind` | — |
| `assertj` | assertions | core | ✅ | — | `3.27.7` → `org.assertj:assertj-core` | — |
| `slf4j-logback` | logging | core | ✅ | — | `1.6.8` → `org.slf4j:slf4j-api` 2.0.20 + `ch.qos.logback:logback-classic` 1.6.8 (two artifacts; `slf4j-api` uses per-artifact `version: 2.0.20`) | `logging-logback` |
| `allure` | reports | core | ✅ | autoInclude `aspectj` | `3.1.1` → `io.qameta.allure:allure-bom` (import); `allure-jupiter` when `junit6`, `allure-testng` when `testng` (two variants with `requiresAnyOf`) ; `allure-rest-assured` added by `api-rest-assured` template POM fragment | `reports-allure` |
| `aspectj` | reports | root | | — | `1.9.27` → `org.aspectj:aspectjweaver` (used as Surefire javaagent) | — |
| `github-actions` | ci | root | ✅ | — | `n/a` (no artifacts) | `ci-github-actions` |

Texts: `summary` ≤ 3 sentences, `details` = why chosen / better than / when not (from `decisions.md` tables), both `en` and `uk`. `verifiedAt: 2026-12-03`, `sourceUrls` from `docs/verification/*.md`.

- [ ] **Step 1: Write failing test** `real-catalog.test.ts`: `loadCatalogFromDir('catalog/java')` → `validateCatalog(...)` returns `[]`; option ids equal the 14 ids above; every step in `steps/` has ≥ 1 option.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** loader (uses `yaml` package) and write all YAML files.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(catalog): java slice with 14 verified options`.

### Task 4: Engine — evaluate & validateSelection

**Files:**
- Create: `packages/engine/src/evaluate.ts`
- Test: `packages/engine/test/evaluate.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type OptionState =
    | { state: 'enabled' }
    | { state: 'disabled'; reasons: { reason: I18n; fixStep: StepId; alternatives: OptionId[] }[] }
    | { state: 'hidden' };
  export function evaluate(catalog: Catalog, selection: Selection): Record<OptionId, OptionState>;
  export interface SelectionIssue { code: 'REQUIRED_STEP_EMPTY'|'SINGLE_SELECT_MULTIPLE'|'SELECTED_DISABLED'|'SELECTED_HIDDEN'|'UNKNOWN_OPTION'; stepId: StepId; optionId?: OptionId; reasons?: I18n[]; fixStep?: StepId }
  export function validateSelection(catalog: Catalog, selection: Selection): SelectionIssue[];
  export function defaultSelection(catalog: Catalog, project: ProjectInfo): Selection; // all `default:true` options, structure 'single'
  ```
  `requiresAnyOf` satisfied if any listed option is selected (in any step) or auto-included; `conflictsWith` violated if any listed option is selected. `status:'hidden'` → `hidden` regardless of constraints.

- [ ] **Step 1: Write failing tests** with an inline fixture catalog: option requiring `java-21|java-25` is `disabled` with `fixStep:'build'` when `java-17` selected and `enabled` with `java-21`; conflict produces `disabled` listing `alternatives`; hidden option → `hidden`; `validateSelection` returns `SELECTED_DISABLED` (Review Focus #2: select Java 25 + option requiring ≥21, then switch to `java-17` → issue with `optionId`, `fixStep:'build'`); `REQUIRED_STEP_EMPTY`; `SINGLE_SELECT_MULTIPLE`; `defaultSelection(realCatalog)` has no issues.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): compatibility evaluation and selection validation`.

### Task 5: Engine — version selection & resolve

**Files:**
- Create: `packages/engine/src/versions.ts`, `packages/engine/src/resolve.ts`
- Test: `packages/engine/test/resolve.test.ts`

**Interfaces:**
- Consumes: `evaluate`, `validateSelection` (Task 4); `buildModuleTree` (Task 6 — implement Task 6 first if executing out of order; Task 5 tests use `structure:'single'`).
- Produces:
  ```ts
  export function pickVariant(option: Option, selected: Set<OptionId>, preference?: 'current'|'previous'|'newer'): VersionVariant; // first variant with matching label whose requiresAnyOf is satisfied; fallback order current→previous→newer; throws if none
  export interface ResolvedOption { option: Option; variant: VersionVariant; auto: boolean }
  export interface ResolvedProject { project: ProjectInfo; structure: 'single'|'multi'; javaVersion: 17|21|25; runner: 'junit6'|'testng'; options: ResolvedOption[]; modules: ModuleNode; catalogVersion: string; selection: Selection }
  export function resolve(catalog: Catalog, selection: Selection, versionPrefs?: Record<OptionId, 'current'|'previous'|'newer'>): ResolvedProject; // throws ResolveError{issues: SelectionIssue[]} if validateSelection non-empty
  ```
- [ ] **Step 1: Write failing tests:** `allure` with `testng` resolves to the variant whose artifacts contain `allure-testng`; with `junit6` → `allure-jupiter`; `rest-assured` default → `6.3.0`, pref `newer` → `7.0.0`; `allure` auto-includes `aspectj` (`auto:true`); `rest-assured` auto-includes `jackson2`; invalid selection throws `ResolveError` carrying issues; `javaVersion` = 21 for defaults.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): version selection and project resolution`.

### Task 6: Engine — Maven module tree

**Files:**
- Create: `packages/engine/src/modules.ts`
- Test: `packages/engine/test/modules.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ModuleNode { name: string; dir: string; packaging: 'pom'|'jar'; kind: ModuleKind | 'group'; children: ModuleNode[]; dependsOn: string[]; optionIds: OptionId[] }
  export function buildModuleTree(artifactId: string, options: ResolvedOption[], structure: 'single'|'multi', renames?: Record<string,string>): ModuleNode;
  export function validateModuleName(name: string): string | null; // null = ok, else English message
  ```
  Single: root `jar` with all optionIds. Multi (spec §5.7): root `pom` → group `framework` (`pom`) → `framework-core`, `framework-ui` (if any `ui` option), `framework-api` (if any `api`); group `tests` (`pom`) → `ui-tests` (dependsOn `framework-ui`), `api-tests` (dependsOn `framework-api`), `e2e-tests` (dependsOn both, only if both exist). Every `framework-*` dependsOn `framework-core`. `root`-module options (java, runner, ci, aspectj) stay on root. A group with < 2 children is removed and its child promoted to the parent.
- [ ] **Step 1: Write failing tests:** defaults+multi → exact tree (names, packaging, dependsOn); API-only multi → `framework` group kept (core + api = 2 children), `tests` group dropped and `api-tests` promoted to root (Review Focus #4: assert no group with exactly one child anywhere); renames applied to `name` and `dir`; `validateModuleName` rejects `''`, `../x`, `a/b`, `a\\b`, `src`, `target`, `CON`, names > 64 chars, non `[a-z0-9-]`; duplicate names after rename → `buildModuleTree` throws (Review Focus #5); `framework-*` never dependsOn `*-tests`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): maven multi-module hierarchy`.

### Task 7: Engine — project info derivation & validation

**Files:**
- Create: `packages/engine/src/project.ts`
- Test: `packages/engine/test/project.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function deriveArtifactId(name: string): string;      // kebab-case, ascii [a-z0-9-], transliterate Ukrainian Cyrillic, collapse dashes, strip leading digits/dashes; '' if nothing left
  export function derivePackage(groupId: string, artifactId: string): string; // groupId + '.' + artifactId without dashes; any segment that is a Java keyword or starts with a digit gets '_' prefix
  export function validateProject(p: ProjectInfo): { field: keyof ProjectInfo; message: I18n }[];
  ```
  Rules: `groupId` `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`; `artifactId` `^[a-z][a-z0-9-]{1,63}$`; `basePackage` segments valid Java identifiers, not keywords; `version` SemVer with optional `-SNAPSHOT`; `environments` non-empty, unique, `^[a-z][a-z0-9-]*$`.
- [ ] **Step 1: Write failing tests** (Review Focus #1): `deriveArtifactId('Insurance Portal Tests')` = `insurance-portal-tests`; `('Тести Порталу')` = `testy-portalu`; `('2024 class!')` = `class`→ then `derivePackage('com.acme','class')` = `com.acme._class`; `validateProject` flags `groupId:'Com.Acme'`, `basePackage:'com.int.x'`, `version:'1.0'`, `environments:[]`; valid sample → `[]`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (own small transliteration table for Ukrainian, per KMU 2010 standard). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): project identity derivation and validation`.

### Task 8: Generator — rendering & POM assembly

**Files:**
- Create: `packages/generator/package.json`, `packages/generator/src/template-source.ts`, `render.ts`, `pom.ts`, `index.ts`
- Test: `packages/generator/test/pom.test.ts`, `packages/generator/test/render.test.ts`

**Interfaces:**
- Consumes: `ResolvedProject`, `ModuleNode` (Tasks 5–6).
- Produces:
  ```ts
  export interface TemplateSource { list(folder: string): string[]; read(path: string): string } // paths relative to templates/java
  export function renderTemplate(source: string, ctx: TemplateContext): string; // Handlebars, strict mode, noEscape (XML/Java escaping done in helpers `xml`, `java`)
  export interface TemplateContext { project: ProjectInfo; javaVersion: number; runner: string; has: Record<OptionId, boolean>; module: ModuleNode; root: ModuleNode; versions: Record<string,string>; packagePath: string }
  export function buildPom(resolved: ResolvedProject, module: ModuleNode, fragments: { plugins: string[]; profiles: string[]; dependencies: string[] }): string;
  ```
  Root POM: `<dependencyManagement>` with every artifact of every resolved option (BOMs as `scope import type pom`), `<pluginManagement>` with compiler (`release` = javaVersion), surefire (javaagent aspectjweaver if `aspectj`), enforcer (rules from Global Constraints), resources, allure-maven; `<profiles>` `smoke` (groups/tags `smoke`) and `regression`; `<modules>` for children. Child POMs: `<parent>`, `<dependencies>` without versions, inter-module deps from `dependsOn`.
- [ ] **Step 1: Write failing tests:** single-module defaults POM parses as XML (use a tiny XML parser dev-dep, e.g. `fast-xml-parser`) and contains `junit-bom` import, `maven.compiler.release=21`, enforcer `requireJavaVersion` `21`, profile `smoke`; multi-module child POMs contain **no** `<version>` inside `<dependencies>` (Global Constraint); `api-tests` POM depends on `framework-api`; root `<modules>` lists group dirs; Handlebars missing variable throws (strict).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(generator): template rendering and pom assembly`.

### Task 9: Templates — core, runners, logging, demo SUT

**Files:**
- Create under `templates/java/`:
  - `core/`: `README.md.hbs`, `.gitignore`, `.editorconfig`, `.env.example`, `framework-builder.json.hbs`, `mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties` (Maven 3.9.16, wrapper 3.3.4 `only-script`), `src/main/java/{{packagePath}}/core/config/{Config.java.hbs,ConfigLoader.java.hbs}`, `src/main/resources/config/{{env}}.properties.hbs` (one per environment), `src/test/java/{{packagePath}}/core/DemoSut.java.hbs` (JDK `com.sun.net.httpserver.HttpServer` on a free port serving `demo-sut/`), `src/test/resources/demo-sut/{index.html,login.html}`, `init-git.ps1`, `init-git.sh`
  - `logging-logback/`: `src/test/resources/logback-test.xml` (console + `target/logs/run.log`, MDC `testName`)
  - `runner-junit6/`: `BaseTest.java.hbs` (`@BeforeAll` starts `DemoSut`, MDC test name via extension), `junit-platform.properties` (parallel off by default), pom fragment `pom/plugins.xml.hbs`
  - `runner-testng/`: `BaseTest.java.hbs`, `testng-smoke.xml`, `testng-regression.xml`, pom fragment
- Modify: `packages/generator/src/generate.ts` (create)
- Test: `packages/generator/test/generate-core.test.ts`

**Interfaces:**
- Produces: `generate(resolved: ResolvedProject, templates: TemplateSource, meta: { generatorVersion: string }): FileTree` where `type FileTree = Map<string, { content: string | Uint8Array; mode?: number }>`. Path tokens `{{packagePath}}`, `{{env}}` expanded in file names; `.hbs` rendered and suffix stripped; other files copied verbatim. In multi-module, files of a template folder go to the module that owns the option (core → `framework-core`, runner/`BaseTest` → each `*-tests` module, root files → project root).
- `ConfigLoader.get(String key)`: precedence `-Dkey` → env var `KEY_WITH_UNDERSCORES` → `config/<env>.properties` where `env` = `-Denv` (default `dev`).

- [ ] **Step 1: Obtain wrapper scripts:** in an empty temp dir run `mvn -N org.apache.maven.plugins:maven-wrapper-plugin:3.3.4:wrapper -Dtype=only-script -Dmaven=3.9.16`; copy `mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties` into `templates/java/core/`. Expected: files exist; `mvnw.cmd` has CRLF.
- [ ] **Step 2: Write failing tests:** defaults → tree contains `README.md`, `mvnw` with `mode 0o755`, `.env.example`, `framework-builder.json` whose JSON has `generatorVersion`, `catalogVersion`, `selection`; `src/main/resources/config/dev.properties` and `stage.properties` for `environments:['dev','stage']`; testng selection → `testng-smoke.xml` and no `junit-platform.properties`; no generated file contains the strings `password=` with a non-empty value or `TODO`.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement** templates + `generate`. **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(templates): core, runners, logging, demo SUT`.

### Task 10: Templates — Playwright, Selenium, REST Assured, Allure, GitHub Actions

**Files:**
- Create under `templates/java/`:
  - `web-playwright/`: `core/PlaywrightFactory.java.hbs` (ThreadLocal `Playwright`/`Browser`/`BrowserContext`; headless from config `browser.headless`, default `true`), `pages/BasePage.java.hbs`, `pages/LoginPage.java.hbs` (POM + fluent), `tests/ui/LoginSmokeTest.java.hbs` (tag/group `smoke`, uses `PlaywrightAssertions`), own JUnit extension / TestNG listener for screenshot-on-failure → Allure attachment (no `@UsePlaywright`; G9 decision)
  - `web-selenium/`: `core/DriverFactory.java.hbs` (ThreadLocal `WebDriver`, Chrome headless, Selenium Manager), `pages/…`, `tests/ui/LoginSmokeTest.java.hbs`
  - `api-rest-assured/`: `api/ApiClient.java.hbs` (base `RequestSpecification`, `AllureRestAssured` filter when `allure`), `api/services/UserService.java.hbs`, `api/models/User.java.hbs` (record), `core/ApiStubs.java.hbs` (programmatic `WireMockServer`, dynamic port, stubs `GET /users/1`), `tests/api/UserSmokeTest.java.hbs`, pom fragment adding `org.wiremock:wiremock` 3.13.2 (test) and `allure-rest-assured`
  - `reports-allure/`: `src/test/resources/allure.properties`, pom fragment (`allure-maven` 3.2.0; Surefire `argLine` javaagent for AspectJ)
  - `ci-github-actions/`: `.github/workflows/tests.yml.hbs` — triggers `pull_request` (smoke), `schedule` nightly `0 2 * * *` (regression), `workflow_dispatch` with `env` input; `actions/setup-java` Temurin `{{javaVersion}}` with Maven cache; `./mvnw -B test -P{{suite}} -Denv=${{ inputs.env || 'dev' }}`; upload `target/allure-results` and logs as artifacts.
- Test: `packages/generator/test/generate-web-api.test.ts`

- [ ] **Step 1: Write failing tests:** playwright+rest-assured multi-module → `framework-ui/.../PlaywrightFactory.java`, `ui-tests/.../LoginSmokeTest.java`, `api-tests/.../UserSmokeTest.java`, `.github/workflows/tests.yml` exist; selenium selection has no Playwright files; workflow YAML parses (`yaml` package) and contains `java-version: '21'`; every generated `*.java` declares `package` equal to its directory path.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(templates): web, api, allure and github actions modules`.

### Task 11: ZIP + CLI

**Files:**
- Create: `packages/generator/src/zip.ts`, `packages/cli/src/fs-templates.ts`, `packages/cli/src/main.ts`
- Test: `packages/generator/test/zip.test.ts`, `packages/cli/test/cli.test.ts`

**Interfaces:**
- Produces: `toZip(tree: FileTree, rootDir: string): Promise<Uint8Array>` (JSZip; entries under `rootDir/`; `unixPermissions` from `mode`, default `0o644`; `platform: 'UNIX'`); `fsTemplateSource(dir: string): TemplateSource`; CLI `fb generate --selection <file.json> --out <dir> [--zip]` exit 0 on success, 2 on `ResolveError` printing each issue (`[code] step/option: reason.en (fix: step)`).
- [ ] **Step 1: Write failing tests:** (Review Focus #3) unzip → `rootDir/mvnw` permissions `0o755`; `mvnw.cmd` bytes contain `\r\n`; CLI with invalid selection exits 2 and prints `SELECTED_DISABLED`; CLI with defaults writes `pom.xml` to `--out`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: zip output and fb CLI`.

### Task 12: Harness + CI

**Files:**
- Create: `harness/combos/{defaults-multi,testng-selenium-java17-single,java25-junit6-playwright-single,api-only-multi}.json`, `harness/run-harness.mjs`, `.github/workflows/ci.yml`
- Modify: root `package.json` script `harness: node harness/run-harness.mjs`

**Interfaces:**
- Consumes: CLI (Task 11).
- `run-harness.mjs [comboName…]`: for each combo → `fb generate` into `harness/.out/<combo>` (git-ignored) → run `mvnw.cmd` (Windows) / `./mvnw` (else) `-B -q test -Psmoke -Denv=dev` → print table combo | result | seconds; exit 1 if any fails.
- `ci.yml`: job `unit` (ubuntu, Node 24: `npm ci`, `npm run typecheck`, `npm test`); job `harness` (matrix os `ubuntu-latest`, `windows-latest`; Java 17/21/25 via `actions/setup-java` matching combos; `npx playwright install --with-deps chromium` equivalent: `mvn exec` not needed — Playwright Java downloads browsers on first run; Chrome preinstalled on GH runners for Selenium).

- [ ] **Step 1: Write combos** (each a full `Selection`; `java25-…` uses `java-25`).
- [ ] **Step 2: Run** `npm run harness -- defaults-multi` → Expected: `defaults-multi | PASS` (first run downloads Maven, deps and Playwright browsers — needs internet).
- [ ] **Step 3: Run** `npm run harness` → Expected: all 4 combos PASS locally (Java 21 installed; for 17/25 combos the harness sets `JAVA_HOME` from `JAVA_HOME_17_X64`/`JAVA_HOME_25_X64` if present, otherwise prints `SKIP (JDK n not found)` — CI provides them).
- [ ] **Step 4: Fix** any template defects found (each fix gets a regression unit test in the generator suite).
- [ ] **Step 5: Commit** `test: harness proving generated projects pass smoke` and push; CI green on both OS.

---

## Self-Review Notes

- Spec coverage for Plan 1 scope: catalog-as-data + schema (§5.2) ✔ T2–3; engine compatibility/versions/autoInclude (§5.3) ✔ T4–5; multi-module (§5.7) ✔ T6; generator, POM fragments, wrapper, README, `.env.example`, stamp (§5.4, B3) ✔ T8–9, T11; demo SUT (B1) ✔ T9–10; Enforcer (B2) ✔ T8; harness (§6) ✔ T12; language folders (D3) ✔ global; purity for browser reuse ✔ T1. UI, ADR, starters, comparison, complexity, freshness, bot, Pages → Plans 2–4 (stated in Roadmap).
- Names consistent across tasks: `evaluate`, `validateSelection`, `defaultSelection`, `pickVariant`, `resolve`, `ResolveError`, `buildModuleTree`, `validateModuleName`, `deriveArtifactId`, `derivePackage`, `validateProject`, `renderTemplate`, `buildPom`, `generate`, `toZip`, `fsTemplateSource`, `loadCatalogFromDir`.
