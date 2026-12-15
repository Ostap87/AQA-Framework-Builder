# Plan 7f1c1: TypeScript parity, stage 11 — the Utilities step (offline libraries) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the `utilities` step of Java, wherever a library has an analog. Java output stays
byte-identical, and existing TypeScript selections change only by the catalog stamp.

**Architecture:**

- **The step.** A new step `utilities` (order 15, after `reports`; `tms` … `learning` move to 16 … 21).
- **Groups and options.** Eight options in five groups:

  | Group | Options |
  |---|---|
  | `helpers` | `lodash`, `dayjs` |
  | `documents` | `cheerio`, `pdfjs-dist` |
  | `security` | `jose` |
  | `ssh` | `ssh2` |
  | `mocks` | `msw`, `sinon` |

- **Built-in helpers.** Four read-only defaults name what needs no library: `expect.poll` / `toPass`, `retries`,
  `node:crypto` and `node:fs/promises`.
- **Templates.**
  - Each option has a template `util-<x>` with a spec in `tests/utilities/`, written only with the examples.
  - pdf.js and ssh2 also write helpers into `src/utilities/` (`pdfText`, `SshClient`, `SshTestServer`).
  - In `multi` everything goes to the core module.
- **README.** A "Utilities" section.
- **Records.** Decisions R-T161 … R-T168 in `docs/decisions.md`; the research is in
  `docs/research/2026-12-15-plan-7f1c1-ts-utilities.md`.
- **Next stage.** Cloud storage and mail through Docker emulators follow in stage 7f1c2.

**Tech Stack:** as plan 7f1b, plus:

- lodash 4.18.1, Day.js 1.11.23, cheerio 1.2.0, pdfjs-dist 6.5.438, jose 6.3.1 and ssh2 1.17.0;
- MSW 3.0.10 and Sinon 22.1.0;
- `@types/lodash`, `@types/ssh2`, `@types/sinon`.

## Global Constraints

- Branch `plan/7f1c-utilities`, on top of `plan/7f1b-hardware`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: prototype

- [x] A prototype project with the eight libraries and one spec each: 15 tests on Node.js 24 and 22, and 75 with
      `--repeat-each=5`.

### Task 2: catalog

- [x] Step `utilities` (order 15) with groups and read-only defaults; `tms` … `learning` renumbered.
- [x] The eight options:
  - [x] `ssh2` and `cpu-features` in `blockedScripts`;
  - [x] a `warnWith node-22` for `pdfjs-dist` (Node.js 22.13) and `msw` (22.12).
- [x] `catalogVersion` 2026.12.17 with a changelog entry.

### Task 3: templates

- [x] Templates `util-lodash`, `util-dayjs`, `util-cheerio`, `util-pdfjs`, `util-jose`, `util-ssh2`, `util-msw` and
      `util-sinon`.
  - [x] Specs only with the examples.
  - [x] Specs use the project's fixtures when a logger is chosen.
- [x] README: the "Utilities" section and the "Added by the chosen options" list.

### Task 4: tests, harness and verification

- [x] Catalog test (step order) and generator tests (`utilities (plan 7f1c1)`).
- [x] Combos `ts-utilities-single`, `ts-pnpm-utilities-multi` and `ts-yarn-utilities-single`.
- [x] Generated projects: install, typecheck, lint, `format:check`, `test`, `test:smoke`.
- [ ] Typecheck, all unit tests, `catalog:validate`, Java identity; app build and e2e.
- [ ] The new `ts-*` combos with `HARNESS_REQUIRE_ALL=1`.
- [ ] Expert subagent review; findings fixed.
