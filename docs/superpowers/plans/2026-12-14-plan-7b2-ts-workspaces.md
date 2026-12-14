# Plan 7b2: TypeScript parity, stage 2 — multi-module projects (workspaces) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the `multi` structure for TypeScript. The engine's module tree (the same as Java: `framework/framework-core`,
`framework-ui`, `framework-api`, `tests/ui-tests`, `api-tests`, `e2e-tests`, with renames and the collapse of one-child
groups) becomes npm, pnpm or Yarn workspaces, one package `@<artifactId>/<module>` per module. Java output stays
byte-identical; a single-module TypeScript project generates the same files as plan 7b apart from `catalogVersion` and
one comment.

**Architecture:** templates stay written for the single layout. `packages/generator/src/typescript/layout.ts`
(`tsLayoutOf`) places each path into its module and computes import specifiers (relative within a module, the package
export `@<artifactId>/framework-core/config/env.ts` across modules; an import of a module the importer does not depend
on throws). Handlebars helpers `pathOf`, `importOf`, `upToRoot` and `fitList` expose it to the templates. The npm
packages, `playwright.config.ts`, `tsconfig.json`, ESLint and the scripts stay at the root; each module's
`package.json` names only the modules it imports (`workspace:*` for pnpm and Yarn, the project version for npm).
Decisions R-T46 … R-T53 in `docs/decisions.md`.

**Tech Stack:** as plan 7b.

## Global Constraints

- Branch `plan/ts-parity` (PR #38), stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with
  the user's permission.
- No engine change: the module tree, renames and validation are the Java ones.
- Java byte-identity for all Java combos; single TypeScript combos unchanged apart from documented differences.
- TDD for the layout, the helpers, the generator and the app; expert subagent review.

## Tasks

### Task 1: layout

- [x] `layout.ts`: workspaces from the module tree (dependency closure in tree order), `place`, `specifier`,
      `upToRoot`, `e2e`, `browserTestDirs`, `testGlobs`, `tsconfigInclude`; single layout is the identity.
- [x] Tests in `packages/generator/test/generate-typescript-multi.test.ts` (placement, renames, promoted single test
      module, specifiers, errors).

### Task 2: generator and templates

- [x] Helpers `pathOf`, `importOf`, `upToRoot`, `fitList` in `render.ts`.
- [x] `generate-ts.ts` places every rendered file; `workspaceFiles` writes module `package.json` files and, for pnpm,
      `pnpm-workspace.yaml`; root `workspaces` for npm and Yarn; `pm.workspaceProtocol`.
- [x] Templates: imports via `importOf`, `.env` lookup via `upToRoot`, `tsconfig.json` and `logger.ts` become
      templates, `fitList` in tsconfig and ESLint, `playwright.config.ts` multi branch (`testDir: '.'`, browser
      modules matched on the full path), the end-to-end example `tests/e2e/new-user.spec.ts`.
- [x] README and TUTORIAL (en/uk): the module tree, the workspace file, the import example, placed paths.

### Task 3: catalog and wizard

- [x] `structures: ["single", "multi"]`; `catalogVersion` 2026.12.3 with a changelog entry.
- [x] Wizard default structure: the catalog's first structure, otherwise the Java rule (web plus API → multi).
- [x] App, CLI and generator tests.

### Task 4: harness and verification

- [x] Combos `ts-defaults-node24-multi`, `ts-pnpm-full-multi`, `ts-yarn-web-multi`, `ts-npm-api-renames-multi`.
- [x] Java byte-identity and single TypeScript comparison (`harness/generate-all.mjs` + `harness/compare-trees.mjs`).
- [x] TUTORIAL exercise solutions compiled and run in two multi projects.
- [x] Full `npm test`, typecheck, `catalog:validate`, app build and e2e, all 18 `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`.
- [x] Expert subagent review; findings fixed.

## Next stages (not in this plan)

7c … 7i from the approved parity list: further runners and libraries with TypeScript analogs, Testcontainers, presets
and starters, the npm freshness bot, build-time estimate for TypeScript.
