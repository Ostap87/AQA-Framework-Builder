# Plan 6b: Gradle support for the remaining options Implementation Plan

> **Resume note (remove at the end):** branch `plan/6b-gradle-rest` (stacked on `plan/6a-gradle`, PR #30). Done:
> generator scoping/sections, all nine options, freshness plugin targets, catalog 2026.12.24, research doc. Next:
> harness of the new combos, Maven byte-identity, docs (decisions R-G14+, improvements, roadmap, README,
> CONTRIBUTING en/uk), full harness, PR.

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
- [ ] Task 6: harness combos (20 new, Gatling back in `gradle-nf-web-junit6-single`).
- [ ] Task 7: verification (Maven byte-identity, Gradle 6a diff, ZIP parity, full harness, `npm test`, typecheck, e2e).
- [ ] Task 8: docs (decisions, improvements, roadmap, README, CONTRIBUTING en/uk) and PR.
