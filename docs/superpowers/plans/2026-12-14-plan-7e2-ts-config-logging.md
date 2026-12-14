# Plan 7e2: TypeScript parity, stage 7 — configuration layers and winston Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript `config` and `logging` steps get the analogs of the Java options: a validated environment
(envalid), configuration files per environment (node-config or convict, the analogs of Typesafe Config, Owner and
SmallRye Config) and a second logger, winston (next to pino, as Log4j 2 next to Logback). Java output stays
byte-identical. Existing TypeScript selections change only by the catalog stamp.

**Architecture:** four options. `envalid` (step `config`, no template folder) adds a `cleanEnv` check to
`src/config/env.ts`. `node-config` and `convict` (step `config`, exclude each other) share the template folder
`config-file` with `config/{{env}}.json`, and `env.ts` reads that file after the environment variable. `winston` (step
`logging`, template folder `winston`) writes `src/logging/logger.ts` with the Logger API of pino; the shared templates
switch on `has.logging` instead of `has.pino`. Decisions R-T128 … R-T133 in `docs/decisions.md`. Research in
`docs/research/2026-12-14-plan-7e2-ts-config-logging.md`.

**Tech Stack:** as plan 7e1; winston 3.19.0, envalid 9.0.0, config 5.0.1, convict 6.2.5 with @types/convict 6.1.6.

## Global Constraints

- Branch `plan/7e2-config-logging`, on top of `plan/7e1-data-config`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`, except the combos that get
  the new options.
- Package versions at least three days old (G11).
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog

- [x] Options `winston`, `envalid`, `node-config`, `convict` (en/uk texts, license, sources, `verifiedAt`), runtime and
      dev dependencies, the conflict of node-config and convict; the `config` step's `learn` text names config files
      and schema checks.
- [x] `catalogVersion` 2026.12.12 with a changelog entry.

### Task 2: templates

- [x] `winston`: `src/logging/logger.ts` (JSON to the console and synchronously to `test-results/logs/<pid>.log`,
      `LOG_LEVEL` checked, `logger`, `componentLogger`, `child`).
- [x] `config-file`: `config/{{env}}.json` with `baseUrl`, `apiBaseUrl` and, with the examples, `demoSut`.
- [x] `core/src/config/env.ts`: envalid block, node-config block, convict schema block, `read()` with the file layer;
      imports only what the chosen options use.
- [x] Shared edits: `has.pino` → `has.logging` in `ApiClient`, `BasePage` and the fixtures; `.env.<env>` and
      `.env.example` with a file layer; README lookup order and paragraphs.

### Task 3: tests, harness and verification

- [x] Generator tests (`winston and the configuration layers (plan 7e2)`): dependencies, conflict, files and hooks,
      convict schema keys, envalid imports and levels, multi-module placement; winston in the per-option file table.
- [x] Generated projects: npm single (winston, node-config, envalid), npm single without examples (pino, convict,
      envalid), Yarn 4 `multi` on Node.js 22 (winston, convict, envalid): install, typecheck, lint, `format:check`,
      `test`, `test:smoke`; the lookup order and the validation errors probed by hand.
- [x] Combos: new `ts-winston-node-config-single` and `ts-yarn-convict-winston-multi`; convict and envalid added to
      `ts-no-examples-single`.
- [x] Typecheck, all unit tests, `catalog:validate`, Java identity, the new and changed `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`; app build and e2e.
- [x] Expert subagent review; findings fixed.
