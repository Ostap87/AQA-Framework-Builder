# Plan 7f2: TypeScript parity — the nonfunctional step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript catalog gets the analog of the Java step `nonfunctional` (plan 3j): accessibility (axe),
screenshot comparison (Playwright `toHaveScreenshot`), load tests (k6, Gatling JS, Artillery), Lighthouse audits, the
ZAP baseline scan, the package manager's audit with OSV-Scanner in CI and Toxiproxy fault injection. Each tool runs from
its own package.json script and, with examples, gets a demo scenario against the demo application. The everyday `test`
and `test:smoke` stay fast and offline. Java output stays byte-identical; existing TypeScript selections change only by
the catalog stamp. axe for Selenium/WebdriverIO waits for plan 7g.

**Architecture:** step `nonfunctional` (order 14, after `reports`, before `quality`; `select: multi`). axe and the
screenshot comparison are tagged runs (`taggedRuns: [a11y]`, `[visual]` → `test:a11y`, `test:visual`, excluded from
`test`/`test:smoke`). The other tools are option `scripts`, with the new placeholder `{{pm:audit}}` for the package
manager's audit command. Docker tools (k6, ZAP) run pinned images through a shared helper
`tests/nonfunctional/support/tools.ts`; Lighthouse uses the installed browser through Playwright; Toxiproxy runs through
Testcontainers. Research: `docs/research/2026-12-14-plan-7f2-ts-nonfunctional.md`; decisions R-T500 … R-T517 and the
review in `docs/decisions.md`.

**Tech Stack:** as plan 7d3; @axe-core/playwright 4.14.1 with playwright-core 1.65.2, k6 2.4.0 (image grafana/k6,
@types/k6 2.4.1), @gatling.io/{core,http,cli} 3.16.102, artillery 2.0.34, lighthouse 13.8.0, ZAP 2.17.1 (image
zaproxy/zap-stable), OSV-Scanner 2.7.1, testcontainers and @testcontainers/toxiproxy 12.2.2 with toxiproxy-node-client
4.1.0 and Toxiproxy 2.13.0.

## Global Constraints

- Branch `plan/7f2-ts-nonfunctional` from `origin/plan/ts-parity`; draft PR into `plan/ts-parity`.
- No option ids in the logic of `packages/*`: behaviour comes from YAML fields and templates.
- Exact versions checked with `npm view` on the day of work; en and uk texts say the same; doc lines ≤ 120 characters.
- No Playwright browser downloads on the developer PC: `PW_CHANNEL=msedge`.
- Java byte-identity for all 220 Java combos; TDD for the generator; review by an independent subagent.

## Tasks

### Task 1: research and prototypes

- [x] Versions, licences and engines of every package and image; prototypes of each tool on this PC (Windows, Edge,
  Docker): axe 0 violations, Lighthouse through Playwright's CDP port, k6 in Docker with a TypeScript scenario,
  Gatling JS on Node 22/24/26 (`jdk.net.unixdomain.tmpdir` on Windows), Artillery HTTP and Playwright engine,
  Toxiproxy, ZAP baseline, npm audit, OSV-Scanner in Docker.

### Task 2: catalog

- [x] Step `nonfunctional` and nine options (`axe-playwright`, `playwright-visual`, `k6`, `gatling-js`, `artillery`,
  `lighthouse`, `zap`, `dependency-audit`, `toxiproxy`); steps `quality` … `learning` move to 15 … 18.
- [x] `catalogVersion` 2026.12.12 (7i2 took 2026.12.10, 7g 2026.12.11) with a changelog entry from `fb changelog add`
  (`--today 2026-12-14`); the missing `metrics.json` entries of the step's repositories and packages added.

### Task 3: generator and templates

- [x] `PackageManager.audit` and `{{pm:audit}}` (validated by `catalog-validate`); `stepScripts` lists every step;
  `tests/nonfunctional` → module `tests-nonfunctional` in multi.
- [x] Templates `templates/typescript/nf-*`; core `.gitignore`, `.prettierignore`, ESLint ignores; README section
  "Non-functional checks".
- [x] Seven CI templates: a nightly/manual non-functional job (GitHub Actions also a `visual` job in the Playwright
  image); GitLab CI, CircleCI and Bitbucket leave out `perf:k6` and `security:zap` (no Docker daemon in the job).

### Task 4: tests and harness

- [x] `packages/generator/test/generate-typescript-nonfunctional.test.ts`; catalog test (steps, packages, the
  Playwright pins); `generate-typescript.test.ts` script list.
- [x] Harness: `expect.taggedRuns` (each tagged run except docker, first with `--update-snapshots=all`),
  `expect.scripts` under `HARNESS_NONFUNCTIONAL=1`; unit tests in `packages/cli/test/node-combo.test.ts`.
- [x] Combos `ts-nf-a11y-visual-single`, `ts-nf-load-multi`, `ts-nf-security-single`, `ts-nf-no-examples-single`.
- [x] e2e test of the wizard in `packages/app/e2e/language.spec.ts`.

### Task 5: verification

- [x] Manual runs of every tool in the generated combos; the screenshot test on Windows (Edge) and in
  `mcr.microsoft.com/playwright:v1.65.2-noble` (Linux).
- [x] Identity: all combos of the base generated and compared with the branch (`harness/generate-all.mjs`,
  `harness/compare-trees.mjs`).
- [x] `npm test`, `npm run typecheck`, `npm run catalog:validate`, `npm run app:build`, `npm run app:e2e`.
- [x] Harness for every `ts-*` combo with `HARNESS_REQUIRE_ALL=1`, `HARNESS_DOCKER=1`, `HARNESS_NONFUNCTIONAL=1`.

### Task 6: review and docs

- [x] Independent subagent review; findings fixed with tests.
- [x] Decisions, limitations, research; merge of `origin/plan/ts-parity`; draft PR with the report.
