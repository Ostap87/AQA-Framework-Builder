# Plan 7i2: TypeScript parity — catalog tooling for npm (freshness, status, metrics, build time, upgrade)

> **Resume note (remove at the end):** branch `plan/7i2-ts-npm-tooling` (clone `C:\Dev\AQA-X7i2`). Done: Tasks
> 1–6 (build-time.json waits for the harness run of every `ts-*` combo), docs. Next: review, verification, PR.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript catalog (and any later catalog with npm packages) gets the maintenance tools the Java catalog
has: `fb freshness` against the npm registry, `fb status` for deprecated and missing npm packages and the GitHub
repositories behind them, `fb metrics` with npm weekly downloads, a build-time estimate measured by the harness per
package manager, `fb upgrade` checks of TypeScript projects, and the weekly CI bot for both catalogs. Java behaviour
and Java output stay byte-identical.

**Architecture:** the registry is chosen by the option data, never by an option id or a folder name: a variant's
`artifacts` (groupId) go to Maven Central as before, its `packages` (and `packageManager`) go to the npm registry.
Every npm-only part of a report (fields, Markdown sections) appears only when the catalog has npm packages, so the
Java reports do not change. Research: `docs/research/2026-12-14-plan-7i2-ts-npm-tooling.md`; decisions R-T600 … in
`docs/decisions.md`.

**Tech Stack:** Node.js 24 type stripping, Vitest, no new dependency (an own semver subset for npm versions and
`engines` ranges).

## Global Constraints

- Branch `plan/7i2-ts-npm-tooling` from `origin/plan/ts-parity`, draft PR into `plan/ts-parity`; merge (never rebase)
  the fresh `origin/plan/ts-parity` before the PR.
- Java: existing freshness, status, metrics, build-time and upgrade tests unchanged in meaning; the 220 Java combos
  generate byte-identical trees; `fb freshness` without `--catalog` gives the same JSON as on the base branch.
- No network in unit tests: fakes for the npm registry, the downloads API and GitHub.
- The GitHub token only from the environment.

## Tasks

### Task 1: npm registry client and freshness

- [x] `freshness/semver.ts`: npm version order (SemVer 2.0 precedence), pre-release test, `engines` range check.
- [x] `freshness/npm.ts`: `NpmClient` (abbreviated metadata: versions, deprecated, engines, dist-tags; full metadata:
      `time`), manifest of one version (deprecated, repository), weekly downloads; scoped names as `@scope%2Fname`;
      retries with backoff on 5xx, network errors and 429 (`Retry-After`); a cache per URL.
- [x] `targets.ts`: `packages` and `packageManager` become `package` targets (registry npm); the variant version links
      to every package of the variant with the same version (one group, bumped together).
- [x] `check.ts`: npm evaluation — same line rules as Maven, newest stable version not above `dist-tags.latest`,
      deprecated versions skipped, a pre-release pin moves to a later pre-release of the same version or a stable
      release, never down; `engines.node` of a candidate checked against the Node.js majors of the `build` step;
      packages of one group that diverge are reported.
- [x] `report.ts`, `command.ts`, `apply.ts`: the registry field, npm wording, `packageManager` prefix, template
      mentions of a bumped version (Playwright) as review notes; generator constants only for a catalog with Maven
      artifacts.
- [x] Tests: `freshness-npm.test.ts` (+ `npm-fake.ts`), Java tests unchanged.

### Task 2: status for npm

- [x] `status/check.ts`: deprecated version, deprecated `latest`, package or version not found; GitHub repositories
      from the npm `repository` field and from `sourceUrls` of options with packages.
- [x] Report sections only with npm packages; `status-npm.test.ts`.

### Task 3: metrics for npm

- [x] Metrics schema (both catalogs, byte-identical): optional `packages` (weekly downloads, repository).
- [x] `fb metrics` collects downloads and repositories of every npm package; validation allows repositories that a
      package names; `metrics-npm.test.ts`; `catalog/typescript/metrics.json` from a real run.

### Task 4: build time per package manager

- [x] Build-time schema: optional `packageManagers`; engine `buildTimeFor(…, packageManager)`; harness records install
      and smoke seconds of TypeScript combos; `harness/build-times.mjs --language typescript`.
- [ ] `catalog/typescript/build-time.json` from the harness run of every `ts-*` combo.

### Task 5: wizard

- [x] Compare table: stars of the option's repository or of its main package's repository, and weekly downloads;
      complexity panel: build time of the selected package manager; e2e test for the TypeScript wizard.

### Task 6: upgrade check and CI

- [x] `harness/upgrade-check.mjs`: TypeScript cases (older catalog → current, Node.js instead of a JDK).
- [x] `.github/workflows/catalog-freshness.yml`: freshness, metrics and status for `catalog/typescript`, one pull
      request; harness only on `ts-*` when only TypeScript versions changed. `upgrade.yml`: Node.js 22 for the cases.

### Task 7: documentation, review, verification

- [x] Decisions R-T600+, "Обмеження плану 7i2", CONTRIBUTING (en/uk), catalog changelog.
- [ ] Manual runs (freshness dry run and `--apply` in a temporary worktree + harness, status, metrics, upgrade, Java
      freshness JSON identical to the base); Java identity of 220 combos; all checks; expert review.
