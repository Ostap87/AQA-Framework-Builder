# Plan 3f: Wizard Features (ADRs, Starters, Comparison, Complexity, Freshness) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the roadmap entry 3f ("wizard features: ADR generation, starters, comparison, complexity score, catalog freshness") from `docs/improvements.md` and spec §9:
- **A1 — ADRs in the generated project:** one Architecture Decision Record per wizard step with an explicit choice, in `docs/adr/`, built from catalog data only;
- **A2 — starters:** preset selections ("Web UI + API", "API only", "BDD", "Minimal", "Legacy TestNG + Selenium", "API + database") applied in one click;
- **A3 — comparison of options (tier 1):** a per-step table of the catalog facts of every visible option;
- **A5 — complexity score:** a Lean / Moderate / Heavy rating of the selection with its counts and "too many tools in one step" warnings;
- **C1 — catalog freshness:** "verified on" per option, a ⚠ "stale" badge when the check is older than 90 days, and the catalog version with its verification range on the Project step.

Generation stays deterministic: no generated file ever depends on the clock, and the browser ZIP stays byte-identical to the CLI ZIP.

**Architecture:**
- **ADRs are a catalog option.** A new option `adr` (step `patterns`, `default: true`, module `root`, templates `[adr]`, no artifacts) switches the records on, like `agents-md`. The template folder holds `docs/adr/README.md.hbs` (index) and `docs/adr/{{adr}}.md.hbs`; `{{adr}}` is a new path token (like `{{env}}`) that renders the file once per record. The generator builds the records (`AdrRecord[]`) from `ResolvedProject.catalog` (new field: the catalog the project was resolved against, so the generator sees step titles and the alternatives of each step).
- **Pure engine helpers.** `complexity(resolved)` and `staleness(verifiedAt, today)` live in `packages/engine` (no clock inside: the caller passes the date). Starters are parsed and cross-checked by `validateCatalog`.
- **Starters are catalog data.** `catalog/java/starters/*.json` (`{ id, order, title, summary, harnessCombo, structure, choices }`, JSON Schema `starter.schema.json`). Both catalog loaders (CLI `loadCatalogFromDir`, app `catalogFromFiles`) read them into the optional `Catalog.starters`. Each starter names the harness combo it equals; a test asserts the equality, so every starter is a selection the harness builds and runs.
- **Overload limits are step data.** `Step.overloadAt` (optional integer ≥ 2): the complexity panel warns when that many standalone options (no `requiresAnyOf` into the same step) are chosen in the step.
- **App:** a "Start from a starter" panel on the first step; a "Compare options" disclosure on every step; the verified date and stale badge in each card; a "Complexity" and "Catalog" section on the Project step. The browser date reaches components through a `today` prop of `App` (default: the browser clock), so tests inject a fixed date.

**Tech Stack:** TypeScript (engine, generator, app), React, Handlebars templates, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md` §9.
- `docs/improvements.md` A1, A2, A3, A5, C1.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md` (entry 3f).
- Facts and proposals: `docs/research/2026-12-06-plan-3f-wizard-features.md` (re-checked against catalog 2026.12.9 in this plan).

## Facts (checked 2026-12-06)

| Topic | Fact | Used for |
|---|---|---|
| MADR | MADR 4.0.0 (2024-09-17) template sections: front matter (`status`, `date`, `decision-makers`…), Context and Problem Statement, Considered Options, Decision Outcome (+ Consequences), Pros and Cons of the Options, More Information. All sections except title, context, options and outcome are optional. | ADR file layout |
| Catalog details | Every active option's `details.en` starts with `Why chosen:`; all but `easy-random` contain `When not:`. | Splitting the "why" / "when not" text of an ADR |
| Combos | `defaults-multi`, `api-only-multi`, `bdd-cucumber-junit6-playwright-api-multi`, `minimal-junit6-single`, `testng-selenium-java17-single`, `db-api-testcontainers-junit5-multi` exist and pass the 3e harness run. | Starter backing |
| `verifiedAt` | Options carry `verifiedAt` dates from 2026-12-03 to 2026-12-06. | Freshness range, ADR dates |

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process`, DOM **or clock** (`Date.now()`, `new Date()` without an argument). The purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` / `here.<optionId>`; the ADR records are derived from step membership, never from id lists.
- The new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-06"`, `sourceUrls`, `license.spdx`, `pricing` and `docsUrl`.
- **Defaults:** `adr` gets `default: true`; `harness/combos/defaults-multi.json` gains it so it keeps matching `defaultSelection()`.
- **Generated projects:** English only, no secrets, no clock. ADR dates come from `verifiedAt`.
- **Quality bar:** every harness combo passes; the browser ZIP stays byte-identical to the CLI ZIP; every starter equals its harness combo.
- `catalogVersion` becomes `2026.12.10`, once, in Task 1.
- **Local host** (GitHub Actions is unavailable, so the local run replaces CI): `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'`, `$env:JAVA_HOME_17_X64='C:\Dev\jdks\jdk17'`, `$env:JAVA_HOME_25_X64='C:\Dev\jdks\jdk25'`, `$env:JAVA_HOME_21_X64=$env:JAVA_HOME`, `$env:HARNESS_REQUIRE_ALL='1'` — every combo runs, none SKIPs. E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the repo-local identity (never change git config); every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1 (scope):** 3f = A1, A2, A3 tier 1 (catalog facts only), A5 and C1. Deferred to plan **3f2**: A3 tier 2 (GitHub stars, release cadence, downloads: needs a scheduled bot and stored metrics, i.e. C2) and tier 3 (sourced per-step criteria such as "auto-wait", "parallel support": a new sourced data field on every option); a Mobile+API starter (needs a mobile step, Plan 4+); "approximate build time" in the complexity panel (cannot be measured in the browser; a number without a source would break G11). Cost if wrong: one more plan; nothing here has to be undone.
- **R-P2 (ADR switch):** ADRs come from a catalog option `adr` in `patterns`, `default: true`, so the user can switch them off and saved selections behave as with `agents-md`: a selection saved before 3f without `patterns` gets no ADRs (patterns is not a required step). Cost if wrong: making the step required later is one line plus one combo.
- **R-P3 (ADR content):** one record per step with at least one **explicitly chosen** option (auto-included options are listed under the record of the option that added them, never as a record), numbered `0001…` in step order, file `docs/adr/NNNN-<step id>.md`, MADR 4.0.0 minimal sections, English only. `status: accepted`; `date` = the latest `verifiedAt` of the chosen options (deterministic, never the clock); `decision-makers: AQA Framework Builder <generatorVersion>`. Context: a fixed sentence built from the step title. Considered options: every non-hidden option of the step (of the same groups as the chosen options when the step has groups). Decision outcome: the "Why chosen" part of each chosen option's details; the "When not" part becomes a "Bad, because" consequence of the chosen option and of each alternative. A details text without "When not:" gives no such line. Cost if wrong: the records are plain Markdown in the user's repository; a better text is a template change.
- **R-P4 (`{{adr}}` path token):** the generator renders a file whose name contains `{{adr}}` once per record (context `adr` = the record) like `{{env}}`, and the index `docs/adr/README.md` from `adrs`. Cost if wrong: a generator-internal mechanism, no catalog impact.
- **R-P5 (`ResolvedProject.catalog`):** the resolved project carries the catalog it was resolved against (the generator needs step titles and alternatives). Cost if wrong: a field to drop later; the stamp (`framework-builder.json`) is unchanged.
- **R-P6 (starter format and backing):** a starter is `{ id, order, title{en,uk}, summary{en,uk}, harnessCombo, structure, choices }` in `catalog/java/starters/<id>.json`, with no `project` (the user's project fields are kept). `validateCatalog` checks the schema, unknown ids and option/step membership; a test asserts that `structure` and `choices` equal the named harness combo exactly and that the starter validates with zero issues. Six starters, each backed by an existing combo, so no new harness combos are needed: `web-api` (defaults-multi), `api-only` (api-only-multi), `bdd-cucumber` (bdd-cucumber-junit6-playwright-api-multi), `minimal` (minimal-junit6-single), `legacy-testng` (testng-selenium-java17-single), `api-db` (db-api-testcontainers-junit5-multi). Applying a starter replaces structure, choices and module renames and keeps the project fields; the notice offers "Restore previous choices". Cost if wrong: a starter is one JSON file.
- **R-P7 (comparison):** an inline disclosure ("Compare options", `aria-expanded`) per step, not a modal `<dialog>`: it works with the step's keyboard flow and in jsdom. One row per visible option; columns: summary, license (+ restrictive), pricing, status, current version (+ Java gating of other variants), direct artifacts, constraints (requires / conflicts), verified on, docs. Tier 1 only (R-P1). Cost if wrong: a component rewrite, no data change.
- **R-P8 (complexity):** `complexity(resolved)` counts chosen options, auto-included options, direct dependencies (artifacts that are not `managedOnly`, `plugin` or `bomManaged`… counted once per coordinate), build plugins, modules and the deprecated / restrictive-license / paid-or-freemium options. Score = options (chosen + auto) + direct dependencies; level Lean ≤ 20 < Moderate ≤ 40 < Heavy (calibrated on the harness combos in Task 1: minimal ≈ lean, defaults ≈ moderate, the widest combos heavy). Overload warnings come from `Step.overloadAt`: web 3, api 3, assertions 2, reports 3. Cost if wrong: thresholds are two constants and four step fields.
- **R-P9 (freshness):** `staleness(verifiedAt, today)` → `{ ageDays, stale }`, stale when older than **90 days** (one quarter: the G11 re-verification cadence). The wizard compares against the browser's date (an `App` prop for tests); the stale badge is informational and never blocks generation. Generated files never use the clock. Cost if wrong: one constant.
- **R-P10 (catalog version):** one bump to `2026.12.10` (new option, step fields, starters).

## Review Focus

- No generated file depends on the clock; two generations of one selection are identical; the browser ZIP equals the CLI ZIP.
- ADR records: one per explicit step choice, sequential numbers, stable order, the auto-included options under their owner.
- Every starter equals its combo and validates with zero issues; applying a starter keeps the project fields.
- The engine stays pure (no `Date.now()`), and no option id appears in engine logic.
- Accessibility of the new UI: the compare disclosure, the starters buttons, the stale badge (`role="img"` with a full name).

## Tasks

### Task 1: Catalog and engine

**Files:** `catalog/java/catalog.json`, `catalog/java/options/patterns/adr.yaml`, `catalog/java/steps/{web,api,assertions,reports}.yaml`, `catalog/java/schema/{step,starter}.schema.json`, `catalog/java/starters/*.json`, `packages/engine/src/{types,resolve,catalog-validate,complexity,staleness,index}.ts`, `packages/cli/src/fs-catalog.ts`, `packages/app/src/data/catalog-bundle.ts`.

- [x] `Step.overloadAt?`, `Catalog.starters?`, `Starter` type, `CatalogSchemas.starter?`; schemas.
- [x] `ResolvedProject.catalog`.
- [x] `complexity(resolved)`, `staleness(verifiedAt, today)`.
- [x] `validateCatalog`: starter schema, unknown option / step, option outside its step.
- [x] Loaders read `starters/*.json` (sorted by path) into `catalog.starters`.
- [x] `adr` option; `defaults-multi` combo gains `adr`.
- [x] Tests: complexity on synthetic and real resolutions; staleness boundaries; starter validation (bad id, wrong step); every starter equals its combo and validates.

### Task 2: ADR generation

**Files:** `packages/generator/src/{generate,render,adr}.ts`, `templates/java/adr/docs/adr/{README.md.hbs,{{adr}}.md.hbs}`, `templates/java/core/README.md.hbs`, `templates/java/agents-md/AGENTS.md.hbs`.

- [x] `adrRecords(resolved)`; `{{adr}}` token; context `adrs`, `adr`.
- [x] README "Architecture decision records" subsection; one AGENTS.md line.
- [x] Tests: records for the defaults (numbers, file names, date = max verifiedAt, considered options, auto options listed under the owner), no `docs/adr` without `adr`, determinism, AGENTS.md size limit.

### Task 3: App

**Files:** `packages/app/src/{App.tsx,components/{StartersPanel,CompareTable,ComplexityPanel,OptionCard,Badges,StepView,ProjectStep}.tsx,i18n/ui.ts,styles.css,model/state.ts}`.

- [x] Starters panel on the first step; notice with restore.
- [x] Compare disclosure per step.
- [x] Verified date and stale badge (`today` injected); catalog version + verified range on the Project step.
- [x] Complexity panel on the Project step.
- [x] Component tests; i18n keys en/uk.

### Task 4: E2E and accessibility

**Files:** `packages/app/e2e/{wizard,a11y}.spec.ts`.

- [x] Starter applies and keeps the project name; compare table opens; complexity shown; stale badge with `page.clock`; axe on the step with the compare table open and on the Project step.

### Task 5: Harness and verification

- [x] `defaults-multi` (with `adr`) passes; the full harness (require-all) passes.
- [x] `npm test`, `npm run typecheck`, `npm run app:e2e`.

### Task 6: Docs

- [x] `docs/decisions.md`: 3f rulings, statuses of A1/A2/A3/A5/C1, "Відкладені відомі обмеження (план 3f)".
- [x] Roadmap entry 3f done; README; `docs/improvements.md` statuses.

## Execution notes

- Tasks 1 and 2 were committed together: with `adr` on by default, the generator tests fail until the ADR templates exist.
- ADR bullets read "Good:" / "Bad:" (MADR 4.0.0 style); the considered options are every visible option of the step,
  incompatible ones included (a known limit in `docs/decisions.md`).
- ADRs quote the catalog's `details`, so they can name example classes even with `includeExamples: false`; the tests that
  check for absent examples exclude `docs/adr/`.
- The extra renders made generation slower; `render.ts` now caches compiled templates.
- R-P8: the moderate limit is 45, not 40 (`defaults-multi` scores 40); add-ons (an option requiring another option of the
  same step) do not count toward overload. `bomManaged` artifacts count as dependencies (only `managedOnly` pins and
  `plugin` artifacts are excluded). Measured: `minimal-junit6-single` 7, the other combos 13-47, `defaults-multi` 40,
  `utilities-all-*` 76-79.
- An optional step a starter does not name stays empty, so five starters lost the ADRs; they and their combos
  (`api-only-multi`, `bdd-cucumber-junit6-playwright-api-multi`, `db-api-testcontainers-junit5-multi`,
  `minimal-junit6-single`, `testng-selenium-java17-single`) gained `patterns: [adr]`.
- "Restore previous choices" restores the whole previous state, the step index included. The starter match treats an empty
  step as different from an absent one.
- Step 1 now has two `h2` headings (the step and the starters), so the e2e step heading is `main h2[tabindex="-1"]`.
