# Plan 7c3: TypeScript parity, stage 5 — messaging with Testcontainers (Kafka, RabbitMQ) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the `protocols` step of the TypeScript catalog gets the two Java protocol options that need a broker: Kafka
(@confluentinc/kafka-javascript, the KafkaJS-compatible API of Confluent's client) and RabbitMQ (amqplib). Each adds a
client under `src/protocols/<area>/`; with examples, a spec under `tests/protocols/` whose smoke tests need no broker and
whose broker tests start the broker in Docker with Testcontainers. As in Java, the Docker tests form their own run: the
default run and the smoke run skip them, `test:docker` runs only them, and without Docker they are skipped. Java output
stays byte-identical; existing TypeScript selections change only by the catalog stamp.

**Architecture:** the catalog stays data. Two new generic fields of a version variant:

- `allowedScripts`: dependencies whose install scripts must run (a native binary): npm `allowScripts` `<name>: true`,
  pnpm `allowBuilds` `<name>: true` in `pnpm-workspace.yaml`, Yarn `dependenciesMeta` `<name>: { built: true }`.
- `taggedRuns`: tags whose tests run only in a run of their own: the generator adds `--grep-invert @<tag>` to `test`
  and `test:smoke` and a script `test:<tag>` (`playwright test --grep @<tag>`).

The Docker helper (`src/docker/dockerRuntime.ts`, template folder `docker-tests`) is shared by both options and placed
in the core module of a multi-module project. Node.js 22 below 22.22 cannot run Testcontainers 12: a `warnWith` caveat on
`node-22`. Research: `docs/research/2026-12-15-plan-7c3-ts-messaging.md`; decisions R-T75 … in `docs/decisions.md`.

**Tech Stack:** as plan 7c2; @confluentinc/kafka-javascript 1.11.1, amqplib 2.4.4, testcontainers 12.2.2 with
@testcontainers/kafka and @testcontainers/rabbitmq 12.2.2; images `confluentinc/cp-kafka:8.4.1` and
`rabbitmq:4.4.1-management-alpine`.

## Global Constraints

- Branch `plan/ts-parity` (PR #38), stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with
  the user's permission.
- Java byte-identity for all Java combos.
- TDD for the engine, the generator and the harness helpers; expert subagent review.

## Tasks

### Task 1: catalog fields

- [x] Types and both schema copies: `VersionVariant.allowedScripts`, `VersionVariant.taggedRuns` (no `smoke`).
- [x] Validation: a package both allowed and blocked is reported.
- [x] `package-json.ts`: the mapping of `allowedScripts` for npm, pnpm and Yarn; `taggedRuns` scripts; README pnpm
      settings summary.

### Task 2: options and templates

- [x] Options `kafka` and `rabbitmq` (group `messaging`, en/uk texts, sources, `verifiedAt`); `allowedScripts` for the
      Kafka client, `blockedScripts` [cpu-features, protobufjs, ssh2] for Testcontainers, `taggedRuns: [docker]`,
      `warnWith node-22`.
- [x] Clients, the Docker helper, specs (smoke without a broker, `@docker` tests with containers).
- [x] README: messaging modules, the Docker run; `catalogVersion` 2026.12.6 with a changelog entry.

### Task 3: harness and verification

- [x] `docker` expect key for TypeScript combos: the default runs execute no `@docker` test; with `HARNESS_DOCKER=1`,
      `test:docker` must execute at least one.
- [x] Combos for npm, pnpm (multi) and Yarn.
- [x] Java byte-identity and TypeScript comparison; full `npm test`, typecheck, `catalog:validate`, app build and e2e,
      all `ts-*` combos with `HARNESS_REQUIRE_ALL=1` and `HARNESS_DOCKER=1`.
- [x] Expert subagent review; findings fixed.
