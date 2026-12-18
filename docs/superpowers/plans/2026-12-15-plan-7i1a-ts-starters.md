# Plan 7i1a: TypeScript parity — starters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript catalog gets starters — one-click preset selections on the first wizard step — for every Java
starter that has a TypeScript analog. Java output stays byte-identical; existing TypeScript selections change only by
the catalog stamp.

**Architecture:** data only. The engine (`fs-catalog.ts`), `fb validate`, the app's catalog bundle and
`StartersPanel` already load `catalog/<language>/starters/*.json`, and the TypeScript starter schema is the Java one.

| Order | Starter | Structure | Choices (all: Node.js 24, npm, Playwright Test, GitHub) |
|---|---|---|---|
| 0 | `web-api` | multi | catalog defaults: Playwright web and request, dotenv, ADR + AGENTS.md, GitHub Actions |
| 1 | `api-only` | multi | Playwright request, zod, pino, Allure, ADR, GitHub Actions |
| 2 | `minimal` | single | ADR only |
| 3 | `api-db` | multi | Playwright request, ajv, PostgreSQL + Testcontainers, pino, ADR |
| 4 | `hardware-qat` | multi | all six hardware options, pino, Allure, ADR, GitHub Actions |
| 5 | `protocols` | multi | Playwright request, graphql-request, SOAP, gRPC, protobufjs, WebSocket, Kafka, pino, Allure, ADR, GitHub Actions |

Not carried over: `bdd-cucumber`, `mobile-api`, `legacy-testng` (no analog in the approved parity list).
Deferred: `web-nonfunctional` and `web-infrastructure` wait for the TypeScript steps of plans 7f2 and 7h. Domain
presets are plan 7i1b.

**Records:** decisions R-T193 … R-T195 in `docs/decisions.md`.

## Tasks

- [x] **Task 1 — test first.** `typescript-catalog.test.ts`: every TypeScript starter lists all 21 steps, its
  `structure` and `choices` equal its harness combo, `validateSelection` passes, the Ukrainian texts are Cyrillic.
- [x] **Task 2 — catalog.** Six `catalog/typescript/starters/*.json`, `catalogVersion` 2026.12.21, changelog entry
  (source "plan 7i1a").
- [x] **Task 3 — harness.** Combos `ts-starter-<id>-<structure>` with exact expects (`smoke` / `full`,
  `fullRunExceedsSmoke`, `docker` for `api-db` and `protocols`).
- [x] **Task 4 — app and CLI tests.** `validate.test.ts` (TypeScript starters count), `language.spec.ts` (six starter
  buttons; Hardware QAT sets every step, keeps TypeScript, ZIP equals the CLI output).
- [x] **Task 5 — verification.** vitest, typecheck, app e2e, `catalog:validate` (also with `--base`), identity check
  of every combo, harness of the six new combos with Docker and `HARNESS_GITLEAKS`.
- [x] **Task 6 — review** by a code-review subagent; fixes; records in `docs/decisions.md`.
