# Plan 7f1a: TypeScript parity, stage 9 — the Patterns step (ADRs, AGENTS.md, Object Mother) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the `patterns` step of Java: the patterns every project uses as read-only defaults, and the
options `adr`, `agents-md` and `object-mother`. Java output stays byte-identical. Existing TypeScript selections change
only by the catalog stamp.

**Architecture:** a new step `patterns` (order 15, after `tms`; `quality`, `vcs`, `ci` and `learning` move to 16 … 19).
`adr` reuses `adrRecords()` of the engine: the TypeScript generator now knows the `{{adr}}` path token and renders
`docs/adr/{{adr}}.md` once per record. `agents-md` writes `AGENTS.md` and `CLAUDE.md` (`@AGENTS.md`) at the root;
`object-mother` writes `src/data/userMother.ts` in the core module (and a spec with the examples). The README gets an
"Architecture and patterns" section, shown only when the step has a choice. Decisions R-T147 … R-T152 in
`docs/decisions.md`. Research in `docs/research/2026-12-15-plan-7f1a-ts-patterns.md`.

**Tech Stack:** as plan 7e4; no new package.

## Global Constraints

- Branch `plan/7f1a-patterns`, on top of `plan/7e4-tms`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog

- [x] Step `patterns` with six read-only defaults (Page Object, fixtures, Service Object, test isolation, one
      configuration module, reporters); `quality`, `vcs`, `ci`, `learning` renumbered.
- [x] Options `adr` (default), `agents-md` (default) and `object-mother`.
- [x] `catalogVersion` 2026.12.15 with a changelog entry.

### Task 2: generator and templates

- [x] `{{adr}}` path token and the `adrs` / `adr` context in the TypeScript generator.
- [x] `adr`: `docs/adr/README.md` and one record per step.
- [x] `agents-md`: `AGENTS.md` (commands, layout, conventions, prohibitions for the package manager and layout) and
      `CLAUDE.md`.
- [x] `patterns-object-mother`: `src/data/userMother.ts` (Fishery, Faker or plain) and, with the examples,
      `tests/data/userMother.spec.ts`; `env.runId` also for the Object Mother.
- [x] README: "Architecture and patterns" and the added options.

### Task 3: tests, harness and verification

- [x] Catalog test (step order, options without packages) and generator tests
      (`patterns, ADRs, AGENTS.md and Object Mother (plan 7f1a)`).
- [x] Combos `ts-patterns-single` and `ts-pnpm-patterns-multi`; generated projects: install, typecheck, lint,
      `format:check`, `test`, `test:smoke`.
- [x] Typecheck, all unit tests, `catalog:validate`, Java identity; app build and e2e.
- [ ] The new `ts-*` combos with `HARNESS_REQUIRE_ALL=1`.
- [x] Expert subagent review; findings fixed.
