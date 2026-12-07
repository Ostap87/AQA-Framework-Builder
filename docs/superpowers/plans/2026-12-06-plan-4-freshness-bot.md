# Plan 4: Catalog Freshness Bot (C2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Implement Plan 4 of the roadmap in `2026-12-03-plan-1-foundation-generator.md` ("catalog freshness bot (C2) — weekly G9 check → PR, gated by harness") and `docs/improvements.md` C2:
- a **freshness check** (`fb freshness`) that reads the catalog, asks Maven Central for newer releases of every catalog artifact, applies the G11 rules (no pre-releases, hold back releases one or two days old, stay within the version line the catalog chose) and writes a deterministic report (JSON + Markdown);
- an **apply mode** (`--apply`) that edits only the version scalars of the option YAML files (comments and formatting kept), updates `verifiedAt` of the touched options and bumps `catalogVersion`;
- a **weekly workflow** (`.github/workflows/catalog-freshness.yml`) that runs the check with `--apply`, runs the unit tests and the full harness on the result and opens (or updates) one pull request with the report and the gate results.

It complements C1 (plan 3f: verified-on date and the 90-day "Check freshness" badge): C1 tells the user how old a fact is, C2 keeps the version facts fresh, and the report lists the options C1 would flag.

**Architecture:**
- **CLI command, pure helpers.** The code lives in `packages/cli/src/freshness/` and is reached through `fb freshness`. `packages/engine` and `packages/generator` stay pure and do not change, except one optional catalog field (R-P8). Version parsing, grouping, candidate choice, report rendering and the YAML edits are pure functions; all network access goes through a `MavenClient` interface (`versions(groupId, artifactId)`, `releasedAt(groupId, artifactId, version)`), so unit tests inject fixtures and never touch the network.
- **Version units.** A catalog version is stored in one of three places: an artifact's own `version`, a variant's `version` that its implicit artifacts inherit, or a variant's display-only `version` (all artifacts `bomManaged`, e.g. `testcontainers-mariadb` mirrors `testcontainers-bom`). The check builds edit **targets** (one YAML scalar each) and joins them with a union-find into **groups** that must keep one version: same coordinate and same version anywhere in the catalog, the implicit artifacts of one variant, and a display version with the group that owns its version (an artifact of the same variant with that version, or the group of a coordinate with the `groupId` of one of the variant's `bomManaged` artifacts). A group bumps as a whole, so `validateCatalog` (one version per coordinate) and `pom.ts` (throws on two versions of one artifact) keep passing.
- **Report first.** The JSON report is the source of truth (sorted, no timestamps other than the run date passed in); the Markdown report is rendered from it and is the pull request body.

**Tech Stack:** TypeScript (Node.js type stripping), `yaml` (already a CLI dependency), Vitest, GitHub Actions.

**Spec:**
- `docs/decisions.md` G9, G11, the "Відкладені відомі обмеження" sections; `docs/improvements.md` C1, C2.
- `docs/catalog-verification.md` (how the manual G9 checks were made: `repo1.maven.org` only, the `search.maven.org` index is stale).
- Roadmap: `docs/superpowers/plans/2026-12-03-plan-1-foundation-generator.md` (Plan 4), `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md` (3f2 no longer carries C2).

## Facts (checked 2026-12-06)

| Topic | Fact | Used for |
|---|---|---|
| Maven Central metadata | `https://repo1.maven.org/maven2/<group path>/<artifactId>/maven-metadata.xml` lists every version (`<versioning><versions>`), including pre-releases (e.g. REST Assured `7.0.0-RC1`). | Version lists |
| Release date | `HEAD …/<artifactId>/<version>/<artifactId>-<version>.pom` answers with `Last-Modified` (e.g. REST Assured 6.3.0: 23 Oct 2026). Every Maven artifact, a BOM included, has a POM. | G11 holdback |
| Catalog shape | 151 coordinates outside `bomManaged`; 27 variants without artifacts (`n/a`, JDK, npm Allure 3, Jenkins, derived versions such as `testng-retry`); qualifiers `-jre`, `.Final`, `.RELEASE`, `.jre11`; the same major twice for one coordinate (`h2` 2.4/2.5, `log4j` 2.25/2.26, Jackson 3.1/3.3, Groovy 5.0/5.1, Cucumber 8.0/8.1). | Grouping and line rules |
| Deliberate alignment | Serenity 5.4.2 pins `cucumber-bom` 8.0.4 (the Cucumber line it is built on); `cucumber-picocontainer` mirrors it. | R-P8 |
| Pins | `managedOnly` pins are convergence fixes ("the highest version any option requests", "the version Selenium brings"). | R-P7 |
| Generator constants | `PLUGIN_VERSIONS` in `packages/generator/src/pom.ts` (compiler, surefire, enforcer, resources, allure-maven, Allure Report 2 commandline, Allure Report 3 npm). | R-P12 |
| `peter-evans/create-pull-request` | v8.1.3 (2026-11-10), commit `3ffccacd46053766916f087ce41d627c0b8cf2d1`; inputs `branch`, `base`, `add-paths`, `body-path`, `draft` (`always-true`), `delete-branch`. | Workflow |
| GITHUB_TOKEN pull requests | A pull request opened with `GITHUB_TOKEN` does not trigger other workflows (`ci.yml`); the repository setting "Allow GitHub Actions to create and approve pull requests" must be on. | R-P11 |

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process`, DOM **or clock** (`Date.now()`, `new Date()` without an argument). The purity test keeps passing. The freshness code is in `packages/cli`, which may use the network and the clock, but only in `main.ts` / the HTTP client; the core functions take `today` and a `MavenClient`.
- The catalog is data. No option id appears in the bot's logic (Serenity's hold is a catalog field, not a code exception).
- No network in unit tests: every test injects a fake `MavenClient` or a fake `fetch`.
- **Generated projects:** unchanged by this plan (no template, generator or version change; the new catalog field is not read by the generator).
- `catalogVersion` stays `2026.12.10` in this plan (R-P8, R-P13).
- **Local host** (GitHub Actions is unavailable, so the local run replaces CI): `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'`, `$env:JAVA_HOME_17_X64='C:\Dev\jdks\jdk17'`, `$env:JAVA_HOME_25_X64='C:\Dev\jdks\jdk25'`, `$env:JAVA_HOME_21_X64=$env:JAVA_HOME`, `$env:HARNESS_REQUIRE_ALL='1'` — every combo runs, none SKIPs. E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the repo-local identity (never change git config); every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1 (scope):** Plan 4 = C2 for **versions on Maven Central**. Not in scope: repository status (archived / deprecated projects, the second half of C2's text) and GitHub metrics (A3 tier 2), both need a GitHub API token budget and a stored history → plan **4b**; versions outside Maven Central (Allure 3 on npm, Jenkins LTS, the Maven Wrapper and the JDK versions) are listed under "Not checked". The roadmap entry 3f2 drops C2. Cost if wrong: one more plan.
- **R-P2 (where):** a CLI command `fb freshness [--apply] [--catalog <dir>] [--today YYYY-MM-DD] [--min-age-days 3] [--json <file>] [--markdown <file>]` in `packages/cli`, not a loose script: it reuses the catalog loader and `validateCatalog`, is type-checked and unit-tested with the rest. Cost if wrong: moving one folder.
- **R-P3 (sources):** versions from `repo1.maven.org` `maven-metadata.xml`; the release date of a version is the `Last-Modified` header of its POM (`HEAD`), as a UTC date. `search.maven.org` is not used (its index lags, see `catalog-verification.md`). Requests run with a concurrency of 8 and two retries on network errors and 5xx; a failing coordinate becomes an `error` row of the report, never a crash. Cost if wrong: one client file.
- **R-P4 (groups):** a group (see Architecture) is the unit of a bump; a candidate version must exist for **every** coordinate of the group. Cost if wrong: a group that is too wide only holds a bump back (reported); too narrow would fail `validateCatalog`, which `--apply` runs before writing.
- **R-P5 (which version):** the candidate is the highest version that (a) is greater than the group's version; (b) has the same qualifier (`-jre`, `.Final`, `.RELEASE`, `.jre11` or none), which also drops every pre-release (`-RC1`, `.Beta2`, `-M3`, `-alpha`, `-SNAPSHOT` …); an extra marker check rejects pre-release words in any form; (c) stays on the group's **line**: the same major; the same major.minor when the major is 0 or when one of the group's coordinates has another catalog version with the same major (two variants of one major, e.g. Log4j 2.25 and 2.26); one line for single-number versions (dates such as `20260814`); (d) is lower than every higher catalog version of the same coordinates (a variant never overtakes another); (e) is at least **3 days** old on the run date for every coordinate (G11: releases 0–2 days old are held back), otherwise the next lower candidate is tried and the skipped ones are reported as held back. Cost if wrong: one function and its tests.
- **R-P6 (new lines):** a release on a newer line (at the depth of R-P5 (c) or R-P14, so a newer minor line counts when two variants share a major) than any catalog version of a coordinate is reported as "new line available" and never applied; only the coordinate's highest catalog version reports it: adding a `newer` variant or moving `current` is a G9/G11 ruling with templates, constraints and harness combos. Cost if wrong: a reviewer reads one more report section.
- **R-P7 (pins):** a group whose targets are all pins (`managedOnly`) is reported ("pin — re-check by hand") but not applied: a pin's value comes from a dependency tree ("the version Selenium brings"), not from "latest". A pin in a group with a direct use (Guava 33.8.0-jre, Lombok 1.18.48) follows the library. Cost if wrong: pins stay a manual G9 item.
- **R-P8 (holds):** a new optional catalog field `versionHold` (a reason string) on an artifact or a variant keeps its group out of `--apply` and puts the reason into the report. Serenity's `cucumber-bom` 8.0.4 gets one ("the Cucumber line Serenity 5.4.2 is built on"). The field is bot metadata: the generator ignores it and generated projects do not change, so `catalogVersion` is not bumped for it. Cost if wrong: one schema property.
- **R-P9 (apply):** edits are text replacements at the YAML source ranges of the version scalars (`yaml` `parseDocument` ranges; the quoting style is kept), so comments, folded text and key order stay byte-identical; each touched option's `verifiedAt` becomes the run date; `catalogVersion`'s last number goes up by one (it is a counter); the edited catalog must pass `validateCatalog` before any file is written. Mentions of an old version in `summary`, `details`, comments or `sourceUrls` are listed as **review notes** and not rewritten (prose needs a human). Cost if wrong: a reviewer fixes text in the bot's pull request.
- **R-P10 (`verifiedAt`):** only options whose version changed get a new `verifiedAt`; a run that finds nothing new does not refresh dates, because the bot checks releases, not compatibility or "most used" (G9/G11), so C1's badge keeps meaning "a human has not looked for 90 days". The report lists the options C1 flags (older than 90 days on the run date). Cost if wrong: one line.
- **R-P11 (workflow):** `.github/workflows/catalog-freshness.yml`, weekly (`cron: '0 4 * * 1'`, Monday 04:00 UTC) and `workflow_dispatch`; top-level `permissions: {}`, the job gets `contents: write` and `pull-requests: write`, only `GITHUB_TOKEN`. When `--apply` changed files it runs `typecheck`, `npm test` and the full harness (`HARNESS_REQUIRE_ALL=1`, `HARNESS_DOCKER=1`, Linux) as **gates** (they continue on error), then `peter-evans/create-pull-request` pinned to the v8.1.3 commit opens or updates one pull request from branch `bot/catalog-freshness` with the report and the gate results as its body. A failed gate makes the pull request a **draft** (unit tests name catalog versions, so a bump often needs a test edit by a human); nothing is merged automatically. The gates run inside this workflow because a `GITHUB_TOKEN` pull request does not trigger `ci.yml`. The report is uploaded as an artifact and written to the job summary on every run. Cost if wrong: one workflow file.
- **R-P12 (generator constants):** `PLUGIN_VERSIONS` is checked and reported ("generator constant — edit `pom.ts`") but never edited: it is code. A test fails when a new key is added without a Maven coordinate (or an explicit "not on Maven Central" entry). Cost if wrong: the map in the bot.
- **R-P14 (version lines, taken during execution):** the first real dry run proposed Jackson 2.23.0 for 2.21.9, but the catalog keeps Jackson 2 on the **2.21 LTS line** on purpose (`jackson2` details). A new optional field `versionLine` (a numeric prefix such as `"2.21"`) on an artifact or a variant narrows the line of R-P5 (c) to its numbers; newer lines are reported (R-P6). A version that is not on its own `versionLine` is an `error` row. Jackson 2 gets `versionLine: "2.21"` on `jackson2`, `jackson2-yaml`, every `jackson-bom` import and the `jackson-annotations` pin. Bot metadata like `versionHold`: the generator ignores it. Cost if wrong: one schema property; without it every weekly pull request would propose leaving the LTS line.
- **R-P13 (this plan's catalog):** the real run against Maven Central is a **dry run**; no bump is applied in this plan (a bump needs the full harness and a G9 review). The report goes into the pull request comment. Cost if wrong: the first weekly run applies the same bumps.

## Review Focus

- No network in unit tests; the HTTP client is tested with a fake `fetch`.
- Grouping: a coordinate shared by several options, an implicit variant version, display-only versions and pins bump together or not at all; `validateCatalog` passes after `--apply` on the real catalog with synthetic newer versions.
- Candidate rules: qualifiers, pre-releases, lines, no overtaking, the 3-day holdback with fallback.
- YAML edits: only the version scalars, `verifiedAt` and `catalogVersion` change; comments, quotes and folded text stay byte-identical.
- Workflow: minimal permissions, pinned third-party action, no secrets, no PR without changes, draft on a failed gate.

## Tasks

### Task 1: Version rules and the Maven client

**Files:** `packages/cli/src/freshness/{version,maven}.ts`, `packages/cli/test/freshness-version.test.ts`, `packages/cli/test/freshness-maven.test.ts`.

**Interfaces:**
```ts
export interface ParsedVersion { numbers: number[]; qualifier: string }
export function parseVersion(v: string): ParsedVersion;
export function compareVersions(a: string, b: string): number;
export function isPreRelease(v: string): boolean;
export function lineOf(v: string, depth: 0 | 1 | 2): string;
export interface MavenClient { versions(g: string, a: string): Promise<string[]>; releasedAt(g: string, a: string, v: string): Promise<string | undefined> }
export function httpMavenClient(options?: { fetch?: typeof fetch; baseUrl?: string; concurrency?: number; retries?: number }): MavenClient;
```

- [x] Tests: ordering (`1.10.0 > 1.9.0`, `6.6.59.Final`, `33.8.0-jre`, `4.10.5.0`), qualifiers, pre-release markers (`-RC1`, `.CR2`, `-M3`, `.Beta1`, `-alpha-2`, `-SNAPSHOT`, `-preview`, `-ea`), lines; client: metadata parsing, `Last-Modified` → UTC date, 404 → error, retry on 503, URL building, caching.

### Task 2: Groups, candidates and holds

**Files:** `packages/cli/src/freshness/{targets,check}.ts`, `packages/engine/src/types.ts`, `catalog/java/schema/option.schema.json`, `catalog/java/options/approach/serenity.yaml`, `packages/cli/test/freshness-check.test.ts`.

**Interfaces:**
```ts
export interface CatalogFile { path: string; text: string; option: Option }
export function collectTargets(files: CatalogFile[]): Target[];
export function groupTargets(targets: Target[]): Group[];
export function checkFreshness(files: CatalogFile[], client: MavenClient, options: { today: string; minAgeDays: number; generatorPins?: GeneratorPin[] }): Promise<FreshnessReport>;
```

- [x] Tests (synthetic catalog files + fake client): shared coordinate across options bumps together; implicit artifacts of a variant need the version for every coordinate; display-only versions follow their group; pin-only groups are `pin`; `versionHold` → `held`; qualifier and pre-release filtering; line depth from sibling variants; no overtaking; holdback with fallback to the next lower release; new line reported; metadata error → `error` row; stale options listed; generator constants; deterministic order.
- [x] `versionHold` in schema and types; Serenity's `cucumber-bom` hold; real catalog still validates.
- [x] `versionLine` (R-P14) in schema and types; Jackson 2 on 2.21; test: an LTS line keeps its patch and reports the newer line, a version off its line is an error.

### Task 3: Apply, report and command

**Files:** `packages/cli/src/freshness/{apply,report,command}.ts`, `packages/cli/src/main.ts`, `packages/cli/test/freshness-apply.test.ts`, `packages/cli/test/freshness-command.test.ts`.

- [x] `applyEdits(text, edits)` by source range (quotes kept), `verifiedAt`, `catalogVersion` counter; validation before writing.
- [x] Markdown and JSON reports; review notes for prose / `sourceUrls` mentions.
- [x] `fb freshness`: usage errors (64), dry run prints Markdown, `--json` / `--markdown` files, `--apply` writes only changed files.
- [x] Tests: a YAML file with comments, folded text and quotes changes only in the version scalars and `verifiedAt`; the real catalog copy with a fake client that offers a newer patch of a shared coordinate validates after `--apply`; command dry run leaves files untouched.

### Task 4: Workflow

**Files:** `.github/workflows/catalog-freshness.yml`.

- [x] Weekly + manual; minimal permissions; gates; pinned `create-pull-request`; draft on a failed gate; report artifact and job summary.
- [x] Parse the file with `yaml`; `actionlint` through `go run` if it is available.

### Task 5: Real dry run, verification and docs

- [x] `fb freshness --json … --markdown …` against Maven Central (read only); keep the report outside the repository and quote it in the pull request comment.
- [x] `npm test`, `npm run typecheck`, `npm run app:e2e` (catalog schema changed). Harness: not needed — no template, generator or version change; the only catalog change is a field the generator does not read (stated in the PR).
- [x] `docs/decisions.md`: plan 4 rulings, C2 status, "Відкладені відомі обмеження (план 4)"; `docs/improvements.md` C2; roadmap (Plan 1 Plan 4 entry, 3a 3f2 entry); README (the bot and the command); `docs/catalog-verification.md` (how the bot relates to manual G9).

## Execution notes

- Real catalog grouping (2026-12-06): 277 version targets in 156 groups; 27 variant versions with nothing to check (no artifacts) and 1 display version without a source (`java-httpclient` "JDK").
- First real dry run (Maven Central, 2026-12-06, `--min-age-days 3`, about 6 s) proposed 6 bumps, 4 of them Jackson 2.21.9 → 2.23.0 (non-LTS). That led to R-P14 (`versionLine`). The second run: **3 bumps** (OkHttp 4.12.0 → 4.12.1, `netty-bom` 4.2.19.Final → 4.2.21.Final in `azure-sdk`, `groovy-bom` 5.1.3 → 5.1.4 in REST Assured `newer`), 4 pins to re-check (`httpcore5`/`httpcore5-h2` 5.4.4 → 5.5, `kotlin-stdlib`/`-jdk8` 2.3.21 → 2.5.0), 6 held back by G11 (`libraries-bom` 26.95.0, GreenMail 2.1.17, ClassGraph 5.0.3 / 6.0.3, Allure 3.2.0, AWS SDK 2.60.0), 6 new lines (Jackson 2.23, OkHttp 5.5.1, Groovy 6.0.1), 0 errors, generator constants up to date. Not applied (R-P13).
- `--apply` on a copy of the real catalog (outside the repository) changed only the three version scalars, `verifiedAt` of `okhttp`, `rest-assured` and `azure-sdk`, and `catalogVersion` 2026.12.10 → 2026.12.11, and passed `validateCatalog`.
- Generated output: every one of the 105 `harness/combos` selections generates byte-identical files with the base catalog (`plan/3f-wizard-features`) and this branch's catalog (6732 files, 0 differences), so the harness was not run.
- `actionlint` 1.7.12 (release binary, run outside the repository) reports nothing for `catalog-freshness.yml`; `go` is not installed, so `go run` was not used. The workflow has **not run on GitHub** (Actions is blocked by billing).
