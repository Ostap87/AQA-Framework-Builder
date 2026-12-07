# Plan 4b: Repository Status and Scheduled GitHub Metrics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Finish C2 (`docs/improvements.md`: "checks new versions **and the status of repositories**") and the deferral of plan 3f2 R-P2 ("the schedule and turning archived repositories into review items: plan 4b"):
- a **status check** (`fb status`) that asks GitHub about every option's `githubRepo` (archived, disabled, not found, renamed, inactive) and Maven Central about every catalog artifact version (relocated, relocated in a newer release, POM missing) and writes a deterministic report (JSON + Markdown). It **reports only**: no option is removed, disabled or edited;
- a **scheduled refresh** of `catalog/java/metrics.json`: the weekly `catalog-freshness.yml` runs `fb metrics --write --older-than-days 28`, so the snapshot is renewed about once a month and travels in the same bot pull request;
- one **status issue** kept by the weekly workflow: opened or updated while the check finds something to review, closed when it finds nothing.

**Architecture:** the code lives in `packages/cli/src/status/` (pure check and rendering, network only through the injected `GithubClient` and Maven clients) and reuses `collectTargets` of the freshness bot (plan 4) and the GitHub client of `fb metrics` (plan 3f2). `packages/engine`, `packages/generator`, the templates and the catalog data do not change, so generated projects are byte-identical and `catalogVersion` stays `2026.12.13`.

**Tech Stack:** TypeScript (Node.js type stripping), Vitest, GitHub Actions, `gh` CLI (preinstalled on GitHub-hosted runners).

**Spec:** `docs/improvements.md` C2; `docs/decisions.md` plan 4 (R-P1: status and metrics → 4b) and plan 3f2 (R-P2: metrics are authoring-time data in a format 4b refreshes); `docs/superpowers/plans/2026-12-06-plan-4-freshness-bot.md`; `docs/superpowers/plans/2026-12-07-plan-3f2-comparison-starters-buildtime.md`.

## Facts (checked 2026-12-07)

| Topic | Fact | Source | Used for |
|---|---|---|---|
| Archived repository | Archiving makes a repository read-only and "indicate[s] that it's no longer actively maintained". | https://docs.github.com/en/repositories/archiving-a-github-repository/archiving-repositories | R-P2 |
| Repository fields | `GET /repos/{owner}/{repo}` returns `archived`, `disabled`, `full_name`, `pushed_at`; it answers 404 for a missing repository and follows renames (`full_name` is the new name). Checked with `gh api repos/junit-team/junit-framework`. | https://docs.github.com/en/rest/repos/repos#get-a-repository | R-P2 |
| No "deprecated" flag on GitHub | The repository object has no deprecation field; "deprecated" exists only as free text (description, README, topics). | same page (field list); NOT VERIFIED that no other endpoint offers one | R-P3 |
| Rate limits | Unauthenticated: 60 requests per hour; personal token: 5,000 per hour; `GITHUB_TOKEN` in Actions: 1,000 per hour per repository; at most 100 concurrent requests. | https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api | R-P6 |
| Maven relocation | A moved artifact publishes a POM with `<distributionManagement><relocation>` naming only the changed `groupId` / `artifactId` / `version` and an optional `<message>`; Maven redirects users and warns. | https://maven.apache.org/guides/mini/guide-relocation.html | R-P4 |
| Real relocation | `io.qameta.allure:allure-junit5:2.35.6` POM relocates to `allure-jupiter` with "allure-junit5 has been renamed to allure-jupiter." (the catalog already uses `allure-jupiter`). | https://repo1.maven.org/maven2/io/qameta/allure/allure-junit5/2.35.6/allure-junit5-2.35.6.pom | Tests, R-P4 |
| No deprecation in Maven metadata | The POM model has `relocation` but no deprecation element; `maven-metadata.xml` has none either. | https://maven.apache.org/ref/current/maven-model/maven.html#class_relocation | R-P3 |

## Global Constraints

- `packages/engine` and `packages/generator` stay pure and unchanged; no template or catalog data change (generated projects byte-identical, so the harness is not re-run; the proof is an empty `git diff` for `catalog/`, `templates/`, `packages/engine/`, `packages/generator/`).
- No network in unit tests: fakes for `GithubClient`, `MavenClient` and `PomClient`, a fake `fetch` for the HTTP clients.
- The catalog is data: no option id or repository name in the check's logic.
- Local host: as in plan 4 (`$env:PW_CHANNEL='msedge'` for E2E, never `npx playwright install`).
- Commits: repo-local identity; trailers `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1 (scope):** 4b = upstream status (GitHub repository, Maven relocation) as a **report**, the scheduled metrics refresh and the status issue. Not in scope: automatic removal or `deprecated: true` edits of options (a G9 ruling with templates, alternatives and harness combos), status of versions outside Maven Central (npm Allure 3, Jenkins, JDK) and non-GitHub hosts (GitLab, Bitbucket, vendor sites). Cost if wrong: one more report section later.
- **R-P2 (GitHub status):** per distinct `githubRepo`: `archived` and `disabled` (repository fields), **not found** (404), **renamed** (`full_name` differs: update `githubRepo`) and **inactive** (last push at least 365 days before the run date; information only, a mature library can be finished). Every finding lists the options that name the repository. Cost if wrong: a threshold constant (`--inactive-days`).
- **R-P3 (no "deprecated" heuristics):** neither GitHub nor Maven has a deprecation field (Facts); words such as "deprecated" in descriptions or topics are not read, because a heuristic would flag libraries that only deprecate an API. Archived + relocated are the machine-readable signals; the rest stays the G9 review. Cost if wrong: a text heuristic later.
- **R-P4 (Maven relocation):** for every catalog artifact with an explicit or inherited version (not `bomManaged`; the version comes from the BOM, whose own POM is checked) the check reads the POM of the catalog version (`GET`) and reports a `<relocation>` with its target (missing parts filled from the original) and `<message>`; a 404 is "POM not found". For each coordinate it also reads `maven-metadata.xml` and the POM of the newest release that is not a pre-release when that release is newer than the coordinate's highest catalog version, and reports a relocation there as "relocated in a newer release" (the artifact moved for future versions; the freshness bot would otherwise keep proposing versions of the old coordinate). Cost if wrong: two report sections.
- **R-P5 (report only, exit 0):** `fb status [--catalog] [--today] [--inactive-days 365] [--json] [--markdown]` never edits the catalog and exits 0 with findings; request failures become `error` rows. The JSON report counts `actionable` findings: archived, disabled, not found, renamed, relocated, relocated in a newer release, POM not found (not inactive, not errors). Cost if wrong: one flag.
- **R-P6 (token):** `fb status` and `fb metrics` read `GITHUB_TOKEN` or `GH_TOKEN` (60 requests per hour unauthenticated). The weekly workflow passes `GITHUB_TOKEN`: about 100 requests for the status and about 200 for a metrics refresh, under its 1,000 per hour. Cost if wrong: none.
- **R-P7 (metrics schedule):** new `fb metrics --older-than-days <n>`: with `--write`, when the existing `metrics.json` was collected fewer than `n` days before the run date, nothing is requested or written. The weekly workflow uses `28`, so the snapshot is renewed about every four weeks instead of opening a pull request for star drift every week. The refresh does not bump `catalogVersion` (the wizard shows `collectedAt`; generated projects do not read metrics). A failing refresh (a missing repository, a rate limit) does not stop the freshness bumps; the pull request body names it. Cost if wrong: one number in the workflow.
- **R-P8 (gates):** the bot's pull request now changes option files (version bumps) and/or `metrics.json`. Typecheck and unit tests run for any change; the harness and the browser libraries run only when a file other than `metrics.json` changed (metrics never reach generated projects). A skipped harness counts as passed in the body. The pull request title becomes "chore(catalog): weekly freshness check". Cost if wrong: one condition.
- **R-P9 (status issue):** the workflow keeps one issue titled "Catalog status: libraries to review" (`issues: write`, `gh` with `GITHUB_TOKEN`, found by exact title among open issues): created or updated with the Markdown report when `actionable > 0`, closed with a comment when it is 0; nothing happens when the check failed. Findings never block the freshness pull request. Cost if wrong: one workflow step.
- **R-P10 (this plan's catalog):** the real run is a dry run (status report, metrics dry run); nothing in `catalog/` is written. Cost if wrong: the first monthly refresh writes the same metrics.

## Review Focus

- No network in unit tests; GitHub 404 is a "not found" finding (not a crash) in `fb status` and still a failure in `fb metrics`.
- Relocation parsing: partial relocation (only `groupId`), comments, a POM without `distributionManagement`, `<relocation/>`.
- Determinism: findings sorted, options sorted, no clock in the check.
- Workflow: least privilege (`issues: write` added only for the issue), no PR for an unchanged catalog, harness skipped for a metrics-only change, no new third-party action.

## Tasks

### Task 1: Clients (POM, relocation, GitHub not found)

**Files:** `packages/cli/src/freshness/maven.ts`, `packages/cli/src/metrics/github.ts`, `packages/cli/test/freshness-maven.test.ts`, `packages/cli/test/metrics-command.test.ts`.

- [x] Test: `parseRelocation` returns `undefined` without `<relocation>`, the given parts with a partial one, `{}` for `<relocation/>`, ignores comments.
- [x] Test: `httpMavenClient().pom()` GETs `<artifact>/<v>/<a>-<v>.pom`, returns the text, `undefined` on 404, throws on 403.
- [x] Test: `httpGithubClient().repository()` maps `disabled`; a 404 throws `GithubNotFoundError`.
- [x] Implement `PomClient`, `parseRelocation`, `relocationTarget`, `GithubNotFoundError`, `disabled`.

### Task 2: Status check and report

**Files:** `packages/cli/src/status/{check,report}.ts`, `packages/cli/test/status-check.test.ts`.

- [x] Test (fixture catalog files + fakes): archived, disabled, not found, renamed, inactive (365 days, boundary), error rows; options per repository sorted.
- [x] Test: relocated catalog version (allure-junit5 style), relocated newest release (only when newer than the highest catalog version), not relocated twice, POM 404, metadata error; `bomManaged` artifacts skipped; inherited variant versions checked.
- [x] Test: `actionable` count; Markdown sections and "None." for empty ones.
- [x] Implement `checkStatus(files, clients, { today, inactiveDays })` and `renderStatusMarkdown`.

### Task 3: Commands

**Files:** `packages/cli/src/status/command.ts`, `packages/cli/src/metrics/command.ts`, `packages/cli/src/main.ts`, `packages/cli/test/status-command.test.ts`, `packages/cli/test/metrics-command.test.ts`.

- [x] Test: `fb status` on the real catalog with fakes prints the Markdown report or the summary, writes JSON and Markdown, exits 0 with findings; bad `--inactive-days` / `--today` exit 64.
- [x] Test: `fb metrics --write --older-than-days 28` skips a fresh snapshot without any request, refreshes an old one and a fresh one that misses a `githubRepo`; it needs `--write` and a whole number.
- [x] Implement; add `fb status` to the usage text.

### Task 4: Workflow

**Files:** `.github/workflows/catalog-freshness.yml`.

- [x] Metrics refresh (`--older-than-days 28`, continue on error), status check, versions-vs-metrics change detection, gates, PR body (metrics and status lines), status issue step, summary and artifact with both reports. `actionlint` clean.

### Task 5: Real dry run, verification and docs

- [x] `fb status` and `fb metrics` (dry run) against live GitHub and Maven Central with a personal token; summary in the pull request comment.
- [x] Byte-identity proof (empty diff for catalog, templates, engine, generator); `npm test`, `npm run typecheck`, `npm run app:e2e`.
- [x] `docs/decisions.md` (Ukrainian rulings), roadmap (4b done; next 3e3, 3g), `docs/improvements.md` C2, README.

## Self-review

- Spec coverage: C2 "status of repositories" → Tasks 1–2 (GitHub) and R-P4 (Maven); 3f2 R-P2 "schedule" → R-P7 and Task 4; "archived repositories as review items" → R-P9.
- Placeholders: none; every threshold is a named default with a flag.
- Type consistency: `GithubClient` keeps its two methods (fakes of `fb metrics` stay valid; `disabled` is optional); `PomClient` is separate from `MavenClient`, so the freshness fakes are untouched.

## Execution notes

- Commits: plan; clients (POM relocation, GitHub not found and `disabled`); status check and report; `fb status` and `fb metrics --older-than-days`; workflow; docs.
- **Ruling (during execution):** `--older-than-days` also refreshes a young `metrics.json` that has no entry for some `githubRepo` (a new option), because such a file fails catalog validation. Cost if wrong: none.
- **Ruling (during execution):** `fb status` runs in the workflow even when `fb freshness` failed (`!cancelled()`), so the issue stays current; the issue step needs the status step to have succeeded.
- Workflow: `actionlint` 1.7.12 (release binary, without shellcheck: not installed) reports nothing; every `run` script passes `bash -n`; the `gh issue list --jq '.[] | select(.title == env.TITLE) | .number'` filter was run locally against the repository. The workflow itself was not run (R-P10; the scheduled bot must not run from this branch).
- Real dry run (2026-12-07, personal token, live GitHub and Maven Central): status: 96 repositories, 0 archived, 0 disabled, 0 not found, 0 renamed, 4 inactive (anshooarora/chaintest, last push 2025-03-28, 619 days; picocontainer/picocontainer, 2021-09-03, 1921; ronmamo/reflections, 2024-06-17, 903; uchagani/stagehand, 2022-06-20, 1631), 0 errors; 196 versions of 154 artifacts, 0 relocated, 0 relocated in a newer release, 0 POM not found, 0 errors; 0 to review; 13.7 s. `fb metrics` (dry run): 96 repositories, nothing written; `fb metrics --write --older-than-days 28`: kept `metrics.json` collected 2026-12-07 (0 days), no request.
- Live positive controls (the catalog has no finding of these kinds): the POM of `io.qameta.allure:allure-junit5:2.35.6` parses to `io.qameta.allure:allure-jupiter:2.35.6` with "allure-junit5 has been renamed to allure-jupiter."; a POM of a missing version is `undefined`; `junit-team/junit5` answers as `junit-team/junit-framework` (renamed); a missing repository throws `GithubNotFoundError`; `gh api repos/atom/atom` answers `archived: true`.
- Byte identity: `git diff origin/plan/3f2-comparison-starters-buildtime -- catalog templates packages/engine packages/generator` is empty, so the harness was not re-run.
- `npm test`: 1526 tests in 70 files; `npm run typecheck`: no errors; `npm run app:e2e` (msedge): 44/44.
