# Plan 5c: Contributing Guide, Catalog Schemas and PR Validation (improvement C3) Implementation Plan

> **Resume note (remove at the end):** branch `plan/5c-contributing` stacked on `plan/5b-catalog-changelog` (#26).
> Tasks are ticked as they are done; the PR is opened after Task 9.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Improvement C3 of `docs/improvements.md` — an outside contributor can add or update a catalog tool safely:
a guide (`CONTRIBUTING.md`), JSON Schemas the editor uses while the YAML is edited, and a pull-request check that
points at the file and line of every problem.

**Architecture:**
- **Schemas (single source):** the existing `catalog/java/schema/*.schema.json` stay the only shape definition; the
  engine compiles them (`validateCatalog`) and the editors read the same files (`.vscode/settings.json`). They gain
  English `description`s, id/URL patterns the catalog already follows, and `catalog.schema.json` for `catalog.json`.
- **Engine (pure):** `CatalogIssue` gains `entity` (`option` | `step` | `starter` | `preset` | `catalog` | `metrics` |
  `build-time` | `changelog`), `entityId` and `pointer` (JSON pointer into that entity); messages are unchanged.
- **CLI:** `fb validate` — parses every catalog file with positions, checks the layout (unknown or misplaced files, id
  = file name, option folder = step), runs `validateCatalog`, the changelog files check, combo resolution and option
  coverage by harness combos, and with `--base <dir>` the freshness of added or re-versioned options; prints text or
  GitHub annotations (`--format github`) and writes a Markdown summary (`--summary <file>`). `npm run catalog:validate`.
- **GitHub:** workflow `catalog-pr.yml` (pull requests touching the catalog, the combos or the engine/CLI) runs
  `fb validate --format github --base <base catalog>`; `.github/pull_request_template.md`; issue forms "New tool"
  and "Outdated version".
- **Docs:** `CONTRIBUTING.md` (English) and `CONTRIBUTING.uk.md` (Ukrainian), README link.

**Tech Stack:** TypeScript (engine, CLI), `yaml` (`parseDocument`, `LineCounter`), ajv, Vitest.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-5c-contributing.md` (existing schemas and validator, editor integration,
  annotations, templates, guide content).
- Improvements list: `docs/improvements.md` (C3); spec §9 "Catalog maintenance"; decisions: `docs/decisions.md`
  ("План 5c").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 5a, 5b.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data: no option id in engine, generator, CLI or app logic.
- Generated projects are byte-identical to plan 5b (no template or generator change; the new combos are new
  projects), proven by generating every existing harness combo before and after and diffing the trees.
- Existing workflows (`ci.yml`, `catalog-freshness.yml`) are not changed; new actions are pinned like the existing ones.
- Every new catalog and UI text has `en` and `uk`.

## Rulings

- **R-K1 — schemas stay the single source.** No second validator (zod/TS types) is introduced: the engine compiles the
  JSON Schema files the editors use, so they cannot disagree. The schemas gain `description`s (editor hover) and the
  patterns the TS rules or the catalog already follow: option and step ids kebab case, `sourceUrls` https,
  `docsUrl` http(s), `catalog.json` (`catalogVersion` `YYYY.MM.N`, `language`) by a new `catalog.schema.json` that
  `validateCatalog` checks when given. A test asserts every property of the hand-edited schemas has a description
  (the generated-file schemas get a top-level one) and that the editor
  mapping covers every schema and every catalog file.
- **R-K2 — issue locations, same messages.** `CatalogIssue` gains `entity`, `entityId` and `pointer`; existing
  `message`, `optionId` and `stepId` are unchanged (the CLI, the app and the tests read them). Rules without a natural
  field point at the entity (pointer `""`).
- **R-K3 — editor mapping, no modelines.** `.vscode/settings.json` (`yaml.schemas`, `json.schemas`) and
  `.vscode/extensions.json` (recommends `redhat.vscode-yaml`) are committed (`.gitignore` exceptions); the ~250 data
  files get no modeline, so the bytes the changelog tooling and the freshness bot rewrite do not change. IntelliJ:
  the mapping is described in the guide.
- **R-K4 — `fb validate`.** One command for contributors and CI. Checks: parse errors (file, line, column); layout
  (only the known files; `options/<step>/<id>.yaml`, `steps/<id>.yaml`, `presets/<id>.yaml`, `starters/<id>.json`,
  `schema/*.schema.json`; id = file name; option `step` = folder) — the loaders silently skip unknown files, so a
  misnamed new option would otherwise vanish; `validateCatalog`; `CHANGELOG.md` up to date; every harness combo
  resolves without errors; every non-hidden option is selected by at least one combo. Exit 0 / 1, usage 64.
- **R-K5 — combo coverage.** Hidden options are exempt (they are auto-included and have no own choice). The four
  uncovered options get new combos: `db-mssql-oracle-flyway-junit6-single` (also generates `flyway-oracle` and
  `flyway-sqlserver`), `tms-testrail-junit6-single`, `tms-zephyr-scale-testng-multi`. `testcontainers-mssql` and
  `testcontainers-oracle` stay unbuilt by the harness (multi-GB images in the CI docker run) — known limit.
- **R-K6 — base diff.** With `--base <dir>` (the target branch's catalog): an added option, or one whose `versions`
  changed, must have `verifiedAt` at most `--max-age-days` (default 30) before today and not in the future; the summary
  lists added, changed and removed options, steps, starters and presets. Text-only edits do not require a new
  `verifiedAt`.
- **R-K7 — PR workflow.** `.github/workflows/catalog-pr.yml`: `pull_request` with paths `catalog/**`,
  `harness/combos/**`, `packages/engine/**`, `packages/cli/**`, the workflow itself; `permissions: contents: read`;
  checkout with full history, the base catalog extracted with `git archive`, `npm ci`, then
  `npm run catalog:validate -- --format github --base … --summary "$GITHUB_STEP_SUMMARY"`. No secrets, so forks work.
  `ci.yml` keeps running `npm test` (which already validates the catalog) — the new job adds the annotations, the
  layout, coverage and freshness checks and the summary.
- **R-K8 — templates.** `.github/pull_request_template.md` (checklist mirroring the guide), issue forms
  `new-tool.yml`, `outdated-version.yml` and `config.yml` (blank issues allowed). Labels referenced by the forms are
  only applied when they exist, so no repository setting is changed.
- **R-K9 — guide languages.** `CONTRIBUTING.md` (English, canonical) and `CONTRIBUTING.uk.md` (Ukrainian), linked to
  each other and from the README; a test keeps their section structure equal and validates the guide's example option
  against the option schema.
- **R-K10 — catalogVersion stays 2026.12.21.** Schema descriptions and patterns, editor settings and combos are not
  catalog content (no option, step, starter or preset changes); the changelog replay stays green.

## Tasks

### Task 1: Research and plan
- [x] Research doc; plan doc.

### Task 2: Engine — issue locations and catalog schema
- [x] Test first (`packages/engine/test/catalog-validate.test.ts`): schema errors carry entity, id and pointer;
  cross-reference issues carry entity, id and the pointer of the field; `catalog.json` shape checked when its schema
  is given.
- [x] Implement in `catalog-validate.ts`; `CatalogSchemas.catalog?`; CLI `loadSchemas` reads `catalog.schema.json`.

### Task 3: Schemas — descriptions and patterns
- [x] Test (`packages/cli/test/schemas.test.ts`): every schema has a `description`, and so has every property of the
  hand-edited ones (catalog, option, step, starter, preset); patterns reject bad ids and http source URLs.
- [x] Edit the schema files; the real catalog stays valid.

### Task 4: CLI `fb validate`
- [ ] Tests (`packages/cli/test/validate.test.ts`) on fixture catalogs: parse error with line; schema error with line of
  the field and of an unknown property; misplaced and unknown files; id ≠ file name; combos and coverage; base diff and
  summary; GitHub format escaping; the real catalog passes.
- [ ] Implement `packages/cli/src/validate/` and register the command; npm script `catalog:validate`.

### Task 5: Harness combos for the uncovered options
- [ ] Add the three combos; run them in the harness; set their `expect` counts.

### Task 6: Editor mapping
- [ ] `.vscode/settings.json`, `.vscode/extensions.json`, `.gitignore` exceptions; test that the mapping covers
  every catalog file exactly once and every schema.

### Task 7: Contributor guide and templates
- [ ] `CONTRIBUTING.md`, `CONTRIBUTING.uk.md`, PR template, issue forms; tests (structure parity, example option valid).

### Task 8: PR workflow
- [ ] `catalog-pr.yml`; tests in `packages/app/test/workflows.test.ts`.

### Task 9: Verification and docs
- [ ] Byte-identical generation of every existing combo (before/after diff); harness subset plus the new combos;
  `npm test`, `npm run typecheck`, `npm run app:e2e` (msedge).
- [ ] Roadmap, improvements (C3 done), decisions (rulings, known limits), README.
