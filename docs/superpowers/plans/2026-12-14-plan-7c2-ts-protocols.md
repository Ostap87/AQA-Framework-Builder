# Plan 7c2: TypeScript parity, stage 4 — protocols without Docker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a new `protocols` step of the TypeScript catalog gets the analogs of the Java protocol options that need no
broker: GraphQL (graphql-request), gRPC (@grpc/grpc-js), Protocol Buffers (protobufjs), Avro (avsc), WebSocket (ws),
WebSocket mocking in the browser (Playwright `routeWebSocket`), SOAP (soap), FHIR (fhir-kit-client) and HLS/DASH
manifests (m3u8-parser, mpd-parser). Each option adds a client under `src/protocols/<area>/` and, with examples, a spec
under `tests/protocols/` against an in-process stub. Java output stays byte-identical; existing TypeScript selections
change only by the catalog stamp.

**Architecture:** the catalog stays data. The step `protocols` (order 7, after `api`) with the groups graphql, rpc,
formats, soap, websocket and industry. Multi-module projects get a `framework-protocols` library module and a
`protocols-tests` module (kinds `protocols`, `tests-protocols`); `playwright-websocket` lives in the UI module and
requires a Playwright web option. The stubs are examples (`examples` on): they listen on `127.0.0.1` port 0 inside
the test process; the HTTP-based stubs share `src/protocols/httpStub.ts` from the template folder `protocols-http`,
listed by several options and rendered once. Data files (`.proto`, `.wsdl`, `.avsc`) are copied verbatim and found with
`import.meta.dirname`. A new render helper `fitImport` prints an import with several names as Prettier does (one line
up to 120 characters, otherwise one name per line). Research: `docs/research/2026-12-14-plan-7c2-ts-protocols.md`;
decisions R-T64 … in `docs/decisions.md`.

**Tech Stack:** as plan 7c; graphql-request 7.4.0 + graphql 16.15.0, @grpc/grpc-js 1.14.7 + @grpc/proto-loader 0.8.1,
protobufjs 8.8.1, avsc 5.7.9, ws 8.23.2, soap 1.14.2, fhir-kit-client 2.0.3 + @types/fhir 0.0.44, m3u8-parser 7.2.1 +
mpd-parser 1.4.1.

## Global Constraints

- Branch `plan/ts-parity` (PR #38), stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with
  the user's permission.
- Java byte-identity for all Java combos.
- No Docker in this stage: Kafka and RabbitMQ come with Testcontainers in plan 7c3; SWIFT has no TypeScript analog.
- TDD for the generator and the catalog tests; expert subagent review.

## Tasks

### Task 1: step and layout

- [x] Step `protocols` (order 7), the later steps renumbered.
- [x] `layout.ts`: module kinds `protocols` and `tests-protocols`, `src/protocols/` and `tests/protocols/` placed in
      them, `playwright-websocket` in the UI module.

### Task 2: options and templates

- [x] Nine options (en/uk texts, sources, `verifiedAt`); `blockedScripts: [protobufjs]` for gRPC (the postinstall
      of the protobufjs nested under @grpc/proto-loader).
- [x] A client per option under `src/protocols/<area>/` (pino logging when selected), a stub and a spec per option
      under `tests/protocols/` with examples; non-browser specs in the `no-browser` Playwright project.
- [x] `fitImport` render helper for the multi-name imports of a multi-module specifier.
- [x] README: the protocol modules and folders.
- [x] `catalogVersion` 2026.12.5 with a changelog entry.

### Task 3: harness and verification

- [x] Combos `ts-node22-protocols-npm-single` (all nine with npm and Node.js 22), `ts-pnpm-protocols-multi` (pnpm
      workspaces) and `ts-yarn-protocols-firefox-webkit-single` (Yarn; the WebSocket mock in Firefox and WebKit).
- [x] Java byte-identity and TypeScript comparison (`harness/generate-all.mjs` + `harness/compare-trees.mjs`).
- [x] Full `npm test`, typecheck, `catalog:validate`, app build and e2e, all `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1`.
- [x] Expert subagent review; findings fixed.

## Next stages (not in this plan)

7c3: Kafka and RabbitMQ with Testcontainers (Docker in the harness). Then 7d … from the approved parity list.
