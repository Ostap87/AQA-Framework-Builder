# Plan 7b: TypeScript parity, stage 1 — package managers, Node.js 26, browsers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the first stage of TypeScript parity with Java (the user-approved list: everything with a real TypeScript
analog except Cypress, Puppeteer and their libraries; BDD/Screenplay and mobile testing excluded). This stage adds a
package manager step (pnpm, Yarn), Node.js 26 LTS, a browsers step (Chromium, Microsoft Edge, Firefox, WebKit as
Playwright projects), an `init-git` that commits the lockfile, a wizard without Java-only project fields for
TypeScript, and a harness that runs each combo on its own Node.js and package manager. Java output stays
byte-identical; a TypeScript selection without the new options generates the same files as plan 7a, apart from
`catalogVersion` and the documented prose changes (README "Installing Node.js", package-manager-neutral texts).

**Architecture:** the package manager and the browsers are tables in the generator keyed by the tool or browser
(`packages/generator/src/typescript/package-manager.ts`, `browsers.ts`); the templates read `pm.*` / `browsers.*` and
never branch on a tool. The catalog stays data: the `buildtool` options carry a `packageManager` variant field
(`pnpm@12.29.0`), the `browsers` options are plain options with the Java ids. The engine learns which project fields a
language uses (`usesProjectField`). The harness reads the Node.js major from the combo's build option and the package
manager from the generated `package.json`. Rationale and sources: `docs/research/2026-12-14-plan-7b-ts-parity.md`;
decisions R-T32 … R-T45 in `docs/decisions.md`.

**Tech Stack:** as plan 7a, plus pnpm 12.29.0, Yarn 4.19.0 (node-modules linker), Corepack 0.37.0 (`@latest`),
Node.js 26 (`@types/node` 26), fnm 1.39.0 for local harness runs.

## Global Constraints

- Branch `plan/ts-parity`, stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with the
  user's permission.
- `packages/engine` and `packages/generator` stay pure; no option id in engine, generator, CLI or app logic (the
  generator's tables are keyed by tool and browser ids, as the Java generator's tables are).
- Java byte-identity for all Java combos (`harness/generate-all.mjs` + `harness/compare-trees.mjs` against the 7a
  branch).
- Every new option: `summary`/`details` in `en` and `uk`, `verifiedAt`, `sourceUrls`, `license`, `pricing`.
- TDD for generator, engine, app and harness helpers; every stage reviewed by an expert subagent.

## Tasks

### Task 1: package manager step

- [x] `package-manager.ts`: `packageManagerOf(resolved)` (npm without an option; two options naming one — error) and
      the command table; templates switched to `{{@root.pm.*}}` (README, TUTORIAL en/uk, seven CI files, PR
      templates, `.gitignore`, `.prettierignore`, `eslint.config.mjs`, `allurerc.mjs`).
- [x] Step `buildtool` (`order: 2`, optional, single) with options `pnpm`, `yarn`; `packageManager` in both option
      schemas; Yarn gets `.yarnrc.yml` (`nodeLinker: node-modules`).
- [x] CI install lines with Corepack setup and frozen/unfrozen install by lockfile presence (R-T33, R-T34).
- [x] Package-manager-neutral option summaries (`npm run` → "the package.json scripts").
- [x] Generator tests: npm byte-identity, pnpm and Yarn package.json, README, CI, init-git.

### Task 2: Node.js 26 and the lockfile

- [x] Option `node-26` (`@types/node` 26, `engines`, `.nvmrc`, CI `node-version`); Node 24 stays the default.
- [x] `init-git.sh` / `init-git.ps1` become templates and write the lockfile (`pm.lockOnly`) before the first commit.
- [x] README "Installing Node.js" (fnm, nvm, nvm-windows, Volta, the installer) with the chosen major.

### Task 3: browsers step

- [x] `browsers.ts` (projects, `install` / `download` lists, Edge, prose); step `browsers` (optional, multi) with
      `chrome`, `edge`, `firefox`, `webkit`.
- [x] `playwright.config.ts`: one project per browser with `testDir: './tests/web'`, a `no-browser` project for the
      rest (`testIgnore`: a RegExp of the full `tests/web` path); no choice keeps the 7a `chromium` project.
- [x] CI: root CIs `playwright install --with-deps <all, msedge last>`, Jenkins/TeamCity `playwright install <download>` and agent
      notes; README and TUTORIAL prose.
- [x] Generator tests (`describe('browsers (plan 7b)')`).

### Task 4: wizard

- [x] `JAVA_ONLY_FIELDS`, `usesProjectField`, `validateProject(p, language)`; `evaluate` passes the language.
- [x] `ProjectFields` / `ProjectStep` hide Group ID and Base package for TypeScript; a saved invalid groupId does not
      block Build. Tests in `project.test.ts` and `language.test.tsx`.

### Task 5: harness

- [x] Pure helpers in `harness/node-combo.mjs`: `nodeMajorOf`, `nodeHomeVar`, `harnessPackageManager`,
      `harnessBrowserDownloads` (tests in `packages/cli/test/node-combo.test.ts`).
- [x] `runNodeCombo`: Node.js per combo (PATH, `HARNESS_NODE_<N>`, fnm, else SKIP), Corepack in `<out>/.corepack`,
      install/run/exec by package manager, Firefox/WebKit downloads.
- [x] `ci.yml` and `catalog-freshness.yml`: setup-node 22 and 26 recorded as `HARNESS_NODE_22` / `HARNESS_NODE_26`,
      then 24 with the npm cache as the default.
- [x] Combos `ts-node26-pnpm-eslint-prettier-single`, `ts-yarn-gitlab-single`,
      `ts-browsers-all-github-actions-single`, `ts-browsers-firefox-webkit-jenkins-single`.

### Task 6: catalog version, docs, verification

- [x] `catalogVersion` TypeScript 2026.12.2 with a changelog entry (`npm run catalog:changelog`).
- [x] Root README, decisions R-T32 … R-T45, limitations of 7b, 7a limitations marked as resolved, improvements D3.
- [x] Full `npm test`, typecheck, `catalog:validate`, Java byte-identity, all 14 `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`, app e2e.
- [x] Expert subagent review; findings fixed.

## Next stages (not in this plan)

7b2 workspaces (`multi`: `2026-12-14-plan-7b2-ts-workspaces.md`), then 7c … 7i from the approved parity list: further runners and libraries with TypeScript
analogs, Testcontainers, presets and starters, the npm freshness bot, build-time estimate for TypeScript.
