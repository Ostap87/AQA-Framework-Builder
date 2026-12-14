# Plan 7e1: TypeScript parity, stage 7 — test data files and Fishery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript `data` step gets the analogs of the Java data options: test data files in JSON, YAML, CSV and
Excel per environment (`testdata/<env>/`), with a data-driven example that runs one test per user, and Fishery factories
(the TypeScript counterpart of EasyRandom and Instancio) that build on Faker's `newUser()` when Faker is chosen. Java
output stays byte-identical. Existing TypeScript selections change only by the catalog stamp.

**Architecture:** five options in the `data` step with the Java ids: `data-json` (no package), `data-yaml` (yaml),
`data-csv` (csv-parse), `data-excel` (read-excel-file, with fflate for `writeWorkbook`) and `fishery`. The four file
options share the template folder `data-files`: `src/data/testData.ts` holds the reader of each chosen format,
`src/data/workbook.ts` comes only with Excel, the files `testdata/{{env}}/users.*` are written per environment, and the
spec `tests/data/users-data.spec.ts` comes with the examples. `fishery` writes `src/data/factories.ts` and its spec.
`env.runId` of `src/config/env.ts` exists with Faker or Fishery. In a multi-module project the code goes to the core
module and `testdata/` stays at the root. Decisions R-T122 … R-T127 in `docs/decisions.md`. Research in
`docs/research/2026-12-14-plan-7e1-ts-data-files.md`.

**Tech Stack:** as plan 7d4; yaml 2.9.1, csv-parse 7.0.3, read-excel-file 9.3.26, fflate 0.8.4, fishery 2.4.0.

## Global Constraints

- Branch `plan/7e1-data-config`, on top of `plan/7d4-prisma`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`, except the combos that get
  the new options.
- Package versions at least three days old (G11): Yarn 4 and pnpm 12 in the generated project quarantine younger ones.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog

- [x] Options `data-json`, `data-yaml`, `data-csv`, `data-excel`, `fishery` (en/uk texts, license, sources,
      `verifiedAt`), runtime dependencies; the `data` step's `learn` text names factories and data files.
- [x] `catalogVersion` 2026.12.11 with a changelog entry.

### Task 2: templates

- [x] `data-files`: `testData.ts` (`DataUser`, `TEST_DATA_DIR`, `testDataPath`, `usersFromJson`, `usersFromYaml`,
      `usersFromCsv`, `usersFromExcel`; imports only what the chosen formats need), `workbook.ts` (`writeWorkbook` with
      fflate), `testdata/{{env}}/users.json|yaml|csv`, spec with one smoke test per user and format, an Excel round trip
      and a missing-file test.
- [x] `fishery`: `userFactory` (on `newUser()` with Faker, on the sequence without), `orderFactory` with an association,
      a transient parameter and an `afterBuild` hook; the spec.
- [x] Shared edits: `env.runId` with Faker or Fishery; README bullets and the list of added files.

### Task 3: tests, harness and verification

- [x] Generator tests (`test data files and Fishery (plan 7e1)`): dependencies, files per option, per environment,
      without examples, imports per format, Fishery with and without Faker, multi-module placement, README.
- [x] Generated projects: npm single, Yarn 4 `multi` on Node.js 22, pnpm single with Excel only, single without
      examples: install, typecheck, lint, `format:check`, `test`, `test:smoke`.
- [x] Combos: new `ts-data-files-single` and `ts-yarn-data-files-multi`; the new options added to `ts-no-examples-single`.
- [x] Typecheck, all unit tests, `catalog:validate`, Java identity, the new and changed `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`; app build and e2e.
- [x] Expert subagent review; findings fixed.
