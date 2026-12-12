# Plan 6a: Gradle (Kotlin DSL) build tool Implementation Plan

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
- [x] Task 2: catalog (step, option, `gradlePlugins`, deferred options, catalog version, changelog, metrics).
- [x] Task 3: generator (`gradle.ts`, fragments, `_maven`/`_gradle`, `.base64`, `cmd` helper) with unit tests.
- [x] Task 4: templates (wrapper, Gradle fragments, README, CI, tutorial, AGENTS.md, ConfigLoader, `.gitignore`).
- [x] Task 5: harness (Gradle runner, combos) and CI workflow caching.
- [x] Task 6: app e2e (build-tool step, disabled options).
- [x] Task 7: verification (Maven byte-identity, ZIP parity, full harness, `npm test`, typecheck, e2e).
- [x] Task 8: docs and PR.

## Verification

- Maven byte-identity: the 165 existing combos generated at `33a44f1` and on this branch: 12469 project files and 165
  selection files, 0 added, 0 removed, no difference apart from `catalogVersion` 2026.12.22 ? 2026.12.23.
- Full harness (Windows, JDK 17/21/25, `HARNESS_REQUIRE_ALL=1`, gitleaks): 191 PASS, 0 FAIL, 0 SKIP, no retries;
  the 192nd combo (`gradle-infra-docker-playwright-server-keycloak-junit6-multi`) run on its own: PASS (the Docker
  image build runs only on the ubuntu CI job).
- `npm test`: 88 files, 2033 tests; `npm run typecheck` clean; `npm run catalog:validate` OK (195 options,
  25 steps, 192 combos); app e2e (msedge) 67/67, including the Gradle ZIP byte-identical to the CLI ZIP.
