# Plan 6a: Gradle (Kotlin DSL) build tool Implementation Plan

> **RESUME NOTE (work in progress, remove at the end).** Branch `plan/6a-gradle` (base `plan/5d-learning-mode` `33a44f1`).
> Done: catalog step `buildtool` (order 2, others +1), option `gradle`, `gradlePlugins` field (schema + types).
> Next: deferred options `conflictsWith gradle`; catalog version + changelog; generator (`gradle.ts`, `gradle-build/`
> fragments, `_maven`/`_gradle` templates, wrapper jar as `.base64`); templates (README, CI, tutorial, ConfigLoader);
> harness Gradle runner + combos; Maven byte-identity diff (`C:\Dev\gen6a-before` holds the baseline); docs; PR.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** the Gradle item of `docs/improvements.md`: a build-tool choice, so that the generator can emit a Gradle
(Kotlin DSL) project instead of the Maven one. Maven stays the default, and Maven output stays byte-identical for every
existing combo (apart from the `catalogVersion` string).

**Architecture:**
- **Catalog:**
  - a new optional step `buildtool` (order 2; later steps move by one) with one option `gradle`; no choice = Maven,
    shown as the step's read-only default;
  - a new optional version-variant field `gradlePlugins: [{id, version?}]`: the Gradle plugins an option applies;
  - options that 6a does not build with Gradle get `conflictsWith: [gradle]` (the wizard disables them, with the
    reason and `fixStep: buildtool`);
  - `catalogVersion` 2026.12.22 → 2026.12.23 with a changelog entry.
- **Generator:**
  - `has.gradle`; `gradle.ts` builds `settings.gradle.kts`, the `build.gradle.kts` of every jar module and
    `gradle/libs.versions.toml` from the same resolved model as `pom.ts` (artifacts, scopes, BOMs, pins, processors,
    agents);
  - template folders hold Gradle fragments next to the POM ones: `gradle-build/<root|library|tests>/<plugins|dependencies|test|smoke>.kts[.hbs]`;
    with Gradle selected a folder with `pom/` fragments and no `gradle-build/` fragment is an error;
  - template files under `_maven/` / `_gradle/` are emitted only for that build tool, without the prefix (the
    wrappers);
  - `*.base64` templates are decoded to binary files (the Gradle wrapper jar), so the browser bundle stays text;
  - the `cmd` helper and the `wrapper` variable keep README, CI, tutorial and Javadoc commands in one template.
- **Harness:** Gradle combos run `gradlew test` with the same `-P`/`-D` arguments as Maven.
- **App:** nothing build-tool-specific: the step, its default and the disabled options come from catalog data.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars, Gradle 9.9.4 Kotlin DSL, Vitest, Playwright e2e,
Maven/Gradle harness.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-6a-gradle.md` (versions, sources, the Maven → Gradle mapping).
- Improvements list: `docs/improvements.md` (Gradle). Decisions: `docs/decisions.md` ("План 6a").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; no option id in engine, CLI or app logic.
- Maven projects stay byte-identical to plan 5d apart from the `catalogVersion` string, proven by generating all
  existing combos before and after and diffing the trees.
- Every new catalog and UI text has `en` and `uk`, checked for `???`.
- The browser ZIP equals the CLI ZIP, including the binary wrapper jar.

## Rulings

See the "Rulings" section of the research doc; they are copied to `docs/decisions.md` ("План 6a").

## Tasks

- [x] Task 1: research (Gradle and plugin versions, wrapper, Maven → Gradle mapping).
- [ ] Task 2: catalog (step, option, `gradlePlugins`, deferred options, catalog version, changelog, metrics).
- [ ] Task 3: generator (`gradle.ts`, fragments, `_maven`/`_gradle`, `.base64`, `cmd` helper) with unit tests.
- [ ] Task 4: templates (wrapper, Gradle fragments, README, CI, tutorial, AGENTS.md, ConfigLoader, `.gitignore`).
- [ ] Task 5: harness (Gradle runner, combos) and CI workflow caching.
- [ ] Task 6: app e2e (build-tool step, disabled options).
- [ ] Task 7: verification (Maven byte-identity, ZIP parity, full harness, `npm test`, typecheck, e2e).
- [ ] Task 8: docs and PR.
