# Plan 7c: TypeScript parity, stage 3 — API clients, contract tests and OpenAPI types Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the API step of the TypeScript catalog gets the analogs of the Java API options: Node's built-in `fetch`,
Supertest, PactumJS, Pact JS (consumer contract tests) and OpenAPI types (openapi-typescript + openapi-fetch). Each
option adds a client under `src/api/<id>/` and, with examples, a spec under `tests/api/` against the demo service.
Java output stays byte-identical; existing TypeScript selections change only by the catalog stamp.

**Architecture:** the catalog stays data. Two new generic fields: `packages[].acceptPeers` (peer dependencies of a
package whose range excludes the version the project pins: npm `overrides` in `package.json`, pnpm `overrides`
`<pkg>><peer>:peer` in `pnpm-workspace.yaml`) and the variant's `blockedScripts` (dependencies whose install scripts
never run: npm `allowScripts`, pnpm `allowBuilds`). Package scripts may name a placed path with `{{path:<single-layout
path>}}`. A runtime client the framework imports is a dependency; a tool, a runner or `@types/*` is a dev
dependency. `pnpm-workspace.yaml` is also written for a single pnpm project when it has settings. Research:
`docs/research/2026-12-14-plan-7c-ts-api.md`; decisions R-T55 … in `docs/decisions.md`.

**Tech Stack:** as plan 7b; Supertest 7.3.2, PactumJS 3.9.1, Pact JS 17.1.4, openapi-typescript 7.13.0,
openapi-fetch 0.17.0.

## Global Constraints

- Branch `plan/ts-parity` (PR #38), stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with
  the user's permission.
- Java byte-identity for all Java combos (the shared schema gains two optional fields that no Java option uses).
- TDD for the engine, the generator, the harness and the app; expert subagent review.

## Tasks

### Task 1: catalog fields and package.json

- [x] Types and both schema copies: `NpmPackage.acceptPeers`, `VersionVariant.blockedScripts`.
- [x] `package-json.ts`: npm `overrides` (`$<peer>`; the peer must be a package of the project) and `allowScripts`;
      pnpm settings (`overrides`, `allowBuilds`) in `pnpm-workspace.yaml` for single and multi; `{{path:…}}` in
      scripts.
- [x] `pacts` reserved as a module name.

### Task 2: options and templates

- [x] Options `fetch`, `supertest`, `pactum`, `pact`, `openapi` (step `api`, en/uk texts, sources).
- [x] Templates: a client per option under `src/api/<id>/`, an example spec per option under `tests/api/`
      (faker, zod, ajv and pino variants as the Axios example), the OpenAPI spec of the demo service and its
      pre-generated `schema.d.ts`; `pacts/` in `.gitignore`; the generated types skipped by ESLint and Prettier.
- [x] README: a section per selected client; scripts `api:types`, `api:types:check`.
- [x] `catalogVersion` 2026.12.4 with a changelog entry.

### Task 3: harness and verification

- [x] The harness also runs `api:types:check` when a project defines it.
- [x] Combos `ts-node22-api-clients-single` (fetch, Supertest, PactumJS, Pact, OpenAPI with npm and Node.js 22),
      `ts-pnpm-api-contracts-multi` (PactumJS, Pact and OpenAPI with pnpm workspaces and Node.js 26) and
      `ts-yarn-api-fetch-supertest-openapi-single` (Yarn).
- [x] Java byte-identity and TypeScript comparison (`harness/generate-all.mjs` + `harness/compare-trees.mjs`).
- [x] Full `npm test`, typecheck, `catalog:validate`, app build and e2e, all `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`.
- [x] Expert subagent review; findings fixed.

## Next stages (not in this plan)

7c2: protocols (GraphQL, gRPC, messaging with Testcontainers, WebSocket, SOAP). Then 7d … from the approved parity
list.
