# Plan 5b: Catalog Changelog (improvement C4) Implementation Plan

> **Resume note (remove at the end):** branch `plan/5b-catalog-changelog` (stacked on `plan/5a-secrets-protection`,
> PR #25). Tick the tasks below as they land; WIP is pushed after each task.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Improvement C4 of `docs/improvements.md` — versioned catalog releases with a changelog: what was added,
removed, deprecated or changed (tool versions) in each `catalogVersion`, and why.

**Architecture:**
- **Data:** `catalog/java/changelog.yaml` — one entry per `catalogVersion`, newest first: `catalogVersion`, `date`,
  `source`, `summary` (en, uk), optional `notes` (en, uk) and the computed `changes` (steps, starters, presets added /
  removed; options added / changed / removed). Schema `catalog/java/schema/changelog.schema.json`.
  `catalog/java/CHANGELOG.md` is generated from it (Keep a Changelog layout, English).
- **Engine (pure):** `changelog.ts` — `catalogSnapshot`, `diffSnapshots`, `replayChangelog`, `validateChangelog`
  (called by `validateCatalog` when the catalog has a changelog), `compareCatalogVersions`, `changelogSince`,
  `optionsChangedSince`, `groupChanges`. `Catalog.changelog` is optional; both loaders read `changelog.yaml`.
- **CLI:** `fb changelog draft | add | render [--check] | diff`; `npm run catalog:changelog` (= `render`).
  `fb freshness --apply` adds the bot's entry (version changes + its bumps as notes) and re-renders `CHANGELOG.md`.
- **App:** "What's new in catalog X" in the Catalog panel (latest entry, en/uk); importing a file made with an older
  catalog says how many catalog releases passed and which chosen options changed since.

**Tech Stack:** TypeScript (engine, CLI, React app), `yaml`, ajv JSON Schema, Vitest, Playwright E2E.

**Spec and facts:**
- Research: `docs/research/2026-12-11-plan-5b-catalog-changelog.md` (Keep a Changelog, Common Changelog, CalVer;
  options considered; history reconstruction).
- Improvements list: `docs/improvements.md` (C4); decisions: `docs/decisions.md` ("План 5b").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 3i–3l, 5a.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data: no option id in engine, generator or app logic.
- Generated projects are byte-identical to plan 5a (the changelog is not part of any generated file); proven by
  generating every harness combo before and after and diffing the trees.
- Every new catalog and UI text has `en` and `uk`.

## Rulings

- **R-C1 — structured data, generated Markdown.** `changelog.yaml` is the source; `CHANGELOG.md` is generated and a
  test fails when it is out of date. The `changes` block is computed by `fb changelog add` / `diff`; `summary` and
  `notes` are written by hand (or by the freshness bot).
- **R-C2 — tracked facts.** Steps, starters and presets (ids), options (id, step, status, headline versions = the
  distinct `version` values of the variants). Names and deprecation notes are recorded for reading but not compared.
  Artifact-level pins, texts, constraints, licences, pricing, criteria, metrics and templates are not tracked (summary
  or notes only).
- **R-C3 — the changelog is checked.** When a catalog has a changelog, `validateCatalog` requires: versions strictly
  descending (numeric per segment), ISO dates not increasing, the newest entry equal to `catalogVersion`, every entry
  consistent while replayed (an added id is new, a removed or changed one exists with the recorded `from`), and the
  replay of all entries equal to the current catalog. So changing tracked data without a new entry, or bumping
  `catalogVersion` without an entry, fails `npm test` and `fb freshness --apply`.
- **R-C4 — catalogVersion stays 2026.12.21.** The changelog is metadata about releases, not catalog content: no
  option, step, starter or preset changes; generated projects are unchanged.
- **R-C5 — history.** Entries 2026.12.0 … 2026.12.21 are reconstructed from git (the final state of each version
  diffed against the previous one) and dated by the earliest commit carrying the version; summaries from the plan docs.
- **R-C6 — freshness bot.** `--apply` prepends an entry (source "freshness bot", date = run date, computed changes,
  one note per applied bump) and regenerates `CHANGELOG.md`; dates may not go backwards, so a run dated before the newest entry fails validation (never the case for a real weekly run); the PR's `add-paths: catalog/java` already covers both.
- **R-C7 — app.** The Catalog panel shows the latest entry ("What's new in catalog X", a collapsed `<details>` with
  the summary, notes and the grouped changes). An imported file (export envelope or `framework-builder.json`) whose
  numeric `catalogVersion` is older than the app's says how many releases passed and lists its chosen options
  changed or removed since (removed ones are also in the "skipped" list). Bare selections and share links carry no
  catalog version: no such notice.
- **R-C8 — CLI diff of directories only.** `fb changelog diff --from <dir|none> --to <dir>` compares two catalog
  folders; git refs are exported with `git archive` by the caller (no git in the CLI).

## Review Focus

- The replay check (R-C3) must not make the freshness bot fail: the bot builds its entry before validation.
- Version ordering is numeric per segment (`2026.12.9` < `2026.12.10`).
- `changelog.yaml` is written canonically (the same serializer for `add`, `render` and the bot), so re-rendering is
  idempotent.

## Tasks

- [x] **Task 1: research + plan docs.**
- [x] **Task 2: engine `changelog.ts`** (types, snapshot, diff, replay, validate, since, group) with tests;
  `Catalog.changelog`; `validateCatalog` hook; `schema/changelog.schema.json`.
- [x] **Task 3: loaders** (`loadCatalogFromDir`, `catalogFromFiles`, `loadSchemas`) read `changelog.yaml` / schema.
- [x] **Task 4: CLI `fb changelog`** (draft, add, render/check, diff), YAML serializer, Markdown renderer, tests;
  npm script `catalog:changelog`.
- [x] **Task 5: history** — reconstruct entries 2026.12.0 … 2026.12.21, write `changelog.yaml`, generate
  `CHANGELOG.md`; real-catalog test (valid, Markdown up to date).
- [x] **Task 6: freshness bot** writes its entry; tests updated.
- [x] **Task 7: app** — "What's new" panel, import notice, i18n, unit + E2E tests.
- [ ] **Task 8: verification** — generated output byte-identical (all combos), harness subset, `npm test`,
  typecheck, E2E.
- [ ] **Task 9: docs** — roadmap, improvements (C4 done), decisions (rulings + known limits), README, catalog
  verification note; PR.
