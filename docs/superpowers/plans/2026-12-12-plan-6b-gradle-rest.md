# Plan 6b: Gradle support for the remaining options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** build with Gradle every option plan 6a deferred (R-G2): Serenity BDD, Gatling, OWASP Dependency-Check,
gRPC, Protobuf, Avro, SonarQube, the re-run of failed tests and Xray; decide on the Allure Gradle plugin; let the
freshness bot check Gradle plugin versions. Maven output stays byte-identical for every existing combo (apart from the
`catalogVersion` string).

**Architecture:**
- **Catalog:**
  - the nine options lose `conflictsWith: [gradle]` and get `gradlePlugins` (research doc, "Versions");
  - `gradlePlugins` items get two optional fields: `applyTo: modules | root | tests` (which build files apply the
    plugin; default `modules`, the 6a behaviour) and `followsVariant: true` (the plugin is released with the library
    and must keep the variant version; validation checks it);
  - `catalogVersion` 2026.12.23 → 2026.12.24 with a changelog entry; Gradle source URLs on the nine options.
- **Generator:**
  - plugins are scoped by `applyTo`; two new fragment sections: `project` (root-level blocks after the plugins) and
    `classpath` (`buildscript` dependencies of the root build, for build-time tools such as the Avro compiler);
  - Gradle fragments for the nine options next to their `pom/` fragments; README, CI and Javadoc commands stay in
    `{{#cmd}}` blocks; text that differs more gets `{{#if has.gradle}}`;
  - the command translation knows `sonar:sonar` → `sonar` and `serenity:aggregate` → `aggregate`.
- **Freshness bot:** every versioned `gradlePlugins` entry is a target, looked up as the plugin marker
  `<id>:<id>.gradle.plugin` on the Gradle Plugin Portal (`https://plugins.gradle.org/m2`); `followsVariant` plugins
  move together with their variant.
- **Harness:** 20 new `gradle-*` combos mirror the Maven combos of the nine options; Gatling returns to
  `gradle-nf-web-junit6-single`.

**Tech Stack:** TypeScript (engine, generator, CLI), Handlebars, Gradle 9.9.4 Kotlin DSL, Vitest, Playwright e2e,
Maven/Gradle harness.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-6b-gradle-rest.md` (versions, sources, mapping, findings).
- Decisions: `docs/decisions.md` ("План 6b", R-G14…). Previous plan: `docs/superpowers/plans/2026-12-12-plan-6a-gradle.md`.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; no option id in engine, generator, CLI or app logic.
- Maven projects stay byte-identical to plan 6a apart from the `catalogVersion` string; the 27 Gradle combos of 6a
  change only where a 6b option is in them or a shared text gained a Gradle variant.
- Every new catalog text has `en` and `uk`, checked for `???`.
- The browser ZIP equals the CLI ZIP.

## Tasks

- [x] Task 1: research (plugin versions on the Plugin Portal, Gradle 9.9.4 / JDK 17–25 runs, mapping).
- [x] Task 2: generator (`applyTo`, `project`/`classpath` sections, command tokens) with unit tests.
- [x] Task 3: catalog (conflicts removed, `gradlePlugins`, `followsVariant`, sources, catalog version, changelog).
- [x] Task 4: templates (Gradle fragments, README, CI, Xray REST import, Javadoc commands).
- [x] Task 5: freshness bot (Plugin Portal targets, `followsVariant` groups) with unit tests.
- [x] Task 6: harness combos (20 new, Gatling back in `gradle-nf-web-junit6-single`).
- [x] Task 7: verification (Maven byte-identity, Gradle 6a diff, ZIP parity, full harness, `npm test`, typecheck, e2e).
- [x] Task 8: docs (decisions, improvements, roadmap, README, CONTRIBUTING en/uk) and PR.

## Verification

- Maven: 165 combos generated before (`196d985`) and after; 12469 files, 0 added, 0 removed, 648 changed only by the
  `catalogVersion` string (2026.12.23 → 2026.12.24).
- Gradle 6a combos: only intended changes (ADR `0002-buildtool.md` of five combos lists the 6b plugins; Gatling back in
  `gradle-nf-web-junit6-single`).
- Full harness (Windows, JDK 17/21/25, `HARNESS_REQUIRE_ALL=1`, gitleaks): 212 PASS, 0 FAIL, 0 SKIP, no retries. CI
  (ubuntu with Docker, windows): green.
- `npm test`: 88 files, 2079 tests; `npm run typecheck`: clean; `npm run catalog:validate`: OK (195 options, 25 steps,
  212 combos); app e2e (msedge): 67/67, the Gradle ZIP with Gatling equals the CLI ZIP byte for byte.
- Serenity multi-module with Gradle: one manual `test aggregate` run (72 tests, a report per test module).
- Freshness dry run: 0 errors; every Gradle plugin resolved on the Plugin Portal.
- NOT VERIFIED: SonarQube server analysis, a full NVD download, the Xray REST import, how CI tools show
  `flakyFailure` from Gradle reports (`docs/decisions.md`, "Відкладені відомі обмеження (план 6b)").
