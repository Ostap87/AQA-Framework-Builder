# Plan 6c: Gradle texts of the catalog Implementation Plan

> **Resume note (remove at the end):** branch `plan/6c-gradle-texts` in `C:\Dev\AQA-6c` (from `plan/3m-more-domains`).
> "Before" projects of all 220 combos: `C:\Dev\gen-6c\before`. Harness only after `C:\Dev\harness-3m-full.log` ends.
> Check the task boxes below for the state.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** a Gradle project (and the wizard while Gradle is selected) describes the Gradle build in every catalog text
it shows: plugin ids, Gradle plugin versions, Gradle commands, no Maven-only terms. Resolves deferral R-G26 of plan 6b
for the nine options and the same wording in every other option and step. Maven output stays byte-identical for every
combo (apart from the `catalogVersion` string).

**Architecture:**
- **Catalog schema:** an optional `textsWith` map on options, constraint items and steps, keyed by an option id: the
  texts shown instead of the own ones while that option is selected. Option: `name`, `summary`, `details`, `docsUrl`,
  `licenseNote`, `pricingNote`, `version`; constraint item: `reason`; step: `learn`, `groups` (titles by group id).
  A `{gradlePlugin:<id>}` token in a text or in `version` is the version of that Gradle plugin of the variant.
- **Engine:** `applyTexts(catalog, selected)` returns a display copy of the catalog with the overrides of the selected
  keys applied and the tokens resolved; `displayProject(resolved)` maps a resolved project onto it. Validation: keys
  are options of one single-select step, tokens resolve in every variant, `version` is `n/a` or one token, group ids
  exist.
- **Generator:** README, ADRs, TUTORIAL.md, caveats and domain notes read the display view; build files, sources and
  version properties read the resolved project as before.
- **App:** cards, Compare table, step headings, Summary, issue list and domain panel read the display catalog;
  evaluation, validation and the ZIP read the catalog. The structure and module hints no longer say "Maven module".
- **Catalog data:** `textsWith.gradle` for every option and step the research inventory lists, en + uk.

**Tech Stack:** TypeScript (engine, generator, app), JSON Schema, YAML catalog, Vitest, Playwright e2e, harness.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-6c-gradle-texts.md` (where texts render, inventory, design options).
- Decisions: `docs/decisions.md` ("План 6c", R-G27…). Previous plan: `docs/superpowers/plans/2026-12-12-plan-6b-gradle-rest.md`.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; no option id in engine, generator, CLI or app logic.
- Maven projects stay byte-identical apart from the `catalogVersion` string; Gradle projects change only in text files
  (README.md, docs/adr/*.md, TUTORIAL.md, framework-builder.json), never in build files or sources.
- Every new catalog text has `en` and `uk`, saved as UTF-8 and checked for `??`.
- The browser ZIP equals the CLI ZIP.

## Tasks

- [x] Task 1: research note (rendering places, inventory, design options).
- [x] Task 2: schema + types + validation of `textsWith` and the token, with unit tests.
- [x] Task 3: engine `applyTexts` / `displayProject`, with unit tests.
- [x] Task 4: generator display view (README, ADR, TUTORIAL, caveats), with unit tests.
- [x] Task 5: app display catalog (cards, compare, summary, step view), build-tool-neutral hints, unit + e2e tests.
- [x] Task 6: guard test: no Maven-only term in any text a Gradle selection shows.
- [x] Task 7: catalog overrides (`textsWith.gradle`) en + uk; catalog version 2026.12.26 and changelog entry.
- [ ] Task 8: verification (before/after generation of all combos, `npm test`, typecheck, catalog validation, e2e,
  harness of the `gradle-*` combos).
- [ ] Task 9: docs (decisions, improvements, roadmap, CONTRIBUTING en/uk) and PR.

## Rulings

See `docs/decisions.md`, "План 6c" (R-G27…).

## Deferrals

See `docs/decisions.md`, "Відкладено в плані 6c".
