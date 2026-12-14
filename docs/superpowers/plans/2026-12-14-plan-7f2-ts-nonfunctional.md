# Plan 7f2: the nonfunctional step for TypeScript

> **Recovery note (remove at the end).** Work in progress on `plan/7f2-ts-nonfunctional` (clone `C:\Dev\AQA-X7f2`,
> base `80ac97926f34bf79287005b41f981ed78429be39` of `origin/plan/ts-parity`). WIP commits are local until the PR.
> Scratch: `C:\Dev\tmp-7f2-proto` (prototypes, logs), `C:\Dev\tmp-7f2-gatling-home` (Gatling bundle),
> `C:\Dev\tmp-7f2-gen` (generated combos; `bash /c/Dev/tmp-7f2-gen/gen.sh <combo…>` regenerates them),
> `C:\Dev\tmp-7f2-osv.log`, `C:\Dev\tmp-7f2-npmci.log`, `C:\Dev\tmp-7f2-pwpull.log`. Remove all of them at the end.

## Done

- Step `nonfunctional` (order 14, after reports; quality…learning moved to 15…18) and nine options in
  `catalog/typescript/options/nonfunctional/` (axe-playwright, playwright-visual, k6, gatling-js, artillery, lighthouse,
  zap, dependency-audit, toxiproxy); catalogVersion 2026.12.10 (7d3 took 2026.12.9) with a changelog entry (amend it when options change:
  `npm run fb -- changelog add --catalog catalog/typescript --amend …`).
- Generator: `PackageManager.audit` and the `{{pm:audit}}` script placeholder (validated in catalog-validate),
  `stepScripts` context, `tests/nonfunctional` → module `tests-nonfunctional` in multi.
- Templates `templates/typescript/nf-*`; core `.gitignore`, `.prettierignore`, ESLint ignores, README section
  "Non-functional checks" and the Docker prerequisite; GitHub Actions jobs `nonfunctional` (OSV-Scanner action, every
  tagged run except docker/visual and every nonfunctional script, `if: '!cancelled()'`, PW_CHANNEL=chrome) and
  `visual` (container `mcr.microsoft.com/playwright:v1.65.2-noble`).
- axe option also pins `playwright-core` 1.65.2 (otherwise npm installs 1.66.0 and the Page types differ).
- `packages/cli/test/typescript-catalog.test.ts`: TS_STEPS and WITHOUT_PACKAGES updated (passes).
- Combos `harness/combos/ts-nf-*.json` created; `expect` numbers are placeholders (0) until the runs.
- Combo ts-nf-a11y-visual-single on Edge: install, typecheck, lint, format:check; smoke 6, full 9, test:a11y 2,
  test:visual 2 (after a first run with --update-snapshots=all), lighthouse exit 0 — all pass.
- The six other CI templates have their nonfunctional job (Azure, Jenkins, TeamCity with Docker; GitLab, CircleCI,
  Bitbucket without perf:k6 and security:zap, OSV-Scanner as a job image). Generated YAML parses.

## State at 18:10 (2026-12-14, before a possible power cut)

- Generated combos checked by hand: Yarn/Node 26 security combo — install, typecheck, lint, smoke 8, full 14,
  test:docker 6, `yarn run audit` (no suggestions), `security:zap` exit 0. pnpm/Node 22 multi load combo — typecheck,
  lint, smoke 7, full 11; its install failed on `protobufjs` (now in artillery blockedScripts) and two files needed
  Prettier fixes (done); a rerun with perf:k6/gatling/artillery was in progress (`GATLING_HOME` →
  `C:\Dev\tmp-7f2-gatling-home`, logs `C:\Dev\tmp-7f2-gen\load-*.log`).
- Harness: `expect.taggedRuns` / `expect.scripts`, `HARNESS_NONFUNCTIONAL=1`, unit tests (14 pass); combo `expect`
  set for a11y-visual, security, no-examples; ts-nf-load-multi still has placeholders (smoke 7, full 11 measured).
- Generator test `generate-typescript-nonfunctional.test.ts` 8/8; e2e test added to `packages/app/e2e/language.spec.ts`
  (not run yet). `npm test` had 3 real failures (fixed) and timeouts under load: rerun when the PC is idle.
- Docs: decisions R-T500…R-T517 and limitations written; research written.
- Identity check started: worktree `C:\Dev\tmp-7f2-base` (base commit), outputs `C:\Dev\tmp-7f2-out-base` and
  `C:\Dev\tmp-7f2-out-branch`; then `node harness/compare-trees.mjs` per combo. Remove the worktree with
  `git worktree remove C:\Dev\tmp-7f2-base` at the end.

## State at 18:15

- ts-nf-load-multi (pnpm, Node 22): install, format:check, typecheck, perf:k6 (52 requests, 0 %), perf:gatling
  (assertions true), perf:artillery (HTTP 10 and browser 5 users, 0 failed) all exit 0.
- Visual test in `mcr.microsoft.com/playwright:v1.65.2-noble` (Linux): record 2 passed, rerun 2 passed, a11y 2.
- Logs of the manual runs: `C:\Dev\tmp-7f2-logs\` (remove at the end after quoting in the report).
- Repo typecheck clean. Expect blocks of all four combos set.
- Identity (18:2x): `harness/generate-all.mjs` base 254 combos vs branch 258; `compare-trees.mjs` per combo — all 254
  equal (220 Java byte for byte, 34 ts-* up to catalogVersion); 4 new ts-nf-* combos. Redo after any template change.
- Harness of the four ts-nf-* combos started (log `C:\Dev\tmp-7f2-logs\harness-nf.log`, out `C:\Dev\tmp-7f2-harness`).

## Live checks already done on this PC (prototype, 2026-12-14)

axe 0 violations (Edge); Lighthouse 13.8.0 via Playwright CDP port on Edge; k6 2.4.0 in Docker (TS scenario, 0% fail);
Gatling JS 3.16.102 on Node 22.24.0/24.24.0/26.15.0 (needs `jdk.net.unixdomain.tmpdir` on Windows); Artillery 2.0.34
HTTP and Playwright engine (msedge); Toxiproxy 2.13.0 3 tests; ZAP 2.17.1 baseline (FAIL 0, WARN 10, PASS 58);
npm audit; OSV-Scanner v2.7.1 in Docker (`scan source --lockfile=package-lock.json`, exit 1 on any vulnerability).

## Next

1. Finish running ts-nf-a11y-visual-single (smoke, full, test:a11y, test:visual twice, lighthouse) and the other three
   combos (pnpm multi Node 22, Yarn Node 26 with Docker, no examples); fix templates.
2. (done) The other six CI templates: one nonfunctional job (nightly/manual) like Java; OSV-Scanner through the image
   `ghcr.io/google/osv-scanner:v2.7.1` (entrypoint `/osv-scanner`); in container CIs (GitLab, CircleCI, Bitbucket)
   leave out perf:k6 and security:zap (no Docker daemon) with a comment; lighthouse/artillery install Chrome there.
3. Harness: tagged runs except docker run twice (first `--update-snapshots=all`), expect key `taggedRuns`;
   `HARNESS_NONFUNCTIONAL=1` runs the scripts of expect `scripts`; unit tests in `packages/cli/test/node-combo.test.ts`.
4. `packages/generator/test/generate-typescript-nonfunctional.test.ts`; e2e test in `packages/app/e2e/`.
5. Visual test in the Playwright Docker image (Linux); harness runs with HARNESS_DOCKER=1, HARNESS_REQUIRE_ALL=1,
   PW_CHANNEL=msedge; all ts-* combos; Java 220 byte-for-byte via a worktree on the base commit.
6. Docs: research, decisions R-T500+ and "Plan 7f2 limitations" (axe-selenium not done, GraalVM licence NOT VERIFIED,
   the accidental `npx gatling` (npm package gatling@2.0.0) run in the npx cache), YAML lines ≤ 120.
7. npm test, typecheck, catalog:validate, app:build, app:e2e; review by a subagent; merge origin/plan/ts-parity;
   push; draft PR; report; cleanup.
