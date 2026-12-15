# Plan 7f1c2: TypeScript parity, stage 12 — the Utilities step (cloud storage and mail) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the cloud storage and mail options of the Java `utilities` step. Java output stays
byte-identical, and existing TypeScript selections change only by the catalog stamp.

**Architecture:**

- **Groups and options.** Six options in two new groups of the `utilities` step:

  | Group | Options |
  |---|---|
  | `cloud` | `aws-sdk-s3`, `minio`, `azure-storage-blob`, `google-cloud-storage` |
  | `mail` | `nodemailer`, `mailpit` |

- **Services.** The `@docker` tests start each service through Testcontainers (a dev dependency) and skip themselves
  without Docker (`docker-tests` template, `dockerAvailable()`); the smoke examples work offline.
- **Templates.**
  - `util-aws-s3` (`src/utilities/s3.ts`), `util-mailpit` (`src/utilities/mailpit.ts`) and the shared
    `util-s3-server` (`src/utilities/s3TestServer.ts`, RustFS) write helpers.
  - `util-minio`, `util-azure-blob`, `util-gcs` and `util-nodemailer` write only specs, with the examples.
  - In `multi` everything goes to the core module.
- **Generator.** A template helper `listOf` joins the chosen names of a list ("a, b, and c").
- **Dependency pin.** `google-cloud-storage` pins `google-auth-library` for `@google-cloud/storage`
  (`pinDependencies`), so the project has one copy.
- **README.** Sections for the six options; the "Added by the chosen options" and Docker lines name them.
- **Records.** Decisions R-T169 … R-T176 in `docs/decisions.md`; the research is in
  `docs/research/2026-12-15-plan-7f1c2-ts-cloud-mail.md`.

**Tech Stack:** as plan 7f1c1, plus:

- `@aws-sdk/client-s3` 3.1189.0, `minio` 8.0.7, `@azure/storage-blob` 12.34.0, `@google-cloud/storage` 9.0.0 with
  `google-auth-library` 11.4.0, `nodemailer` 10.6.6;
- Testcontainers 12.2.2 with `@testcontainers/azurite` and `@testcontainers/gcloud`;
- images `rustfs/rustfs:1.0.7`, `mcr.microsoft.com/azure-storage/azurite:3.38.0`, `fsouza/fake-gcs-server:1.56.1` and
  `axllent/mailpit:v1.35.1`.

## Global Constraints

- Branch `plan/7f1c2-cloud-mail`, on top of `plan/7f1c-utilities`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`.
- Package versions at least three days old (G11).
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: prototype

- [x] A prototype project with the six options: smoke tests offline, `@docker` tests against the four services.

### Task 2: catalog

- [x] Groups `cloud` and `mail` in the `utilities` step.
- [x] The six options:
  - [x] a `warnWith node-22` for the five options with a container (Testcontainers 12 asks for Node.js 22.22);
  - [x] `pinDependencies: [google-auth-library]` for `@google-cloud/storage`.
- [x] `catalogVersion` 2026.12.18 with a changelog entry.

### Task 3: templates

- [x] Templates `util-aws-s3`, `util-s3-server`, `util-minio`, `util-azure-blob`, `util-gcs`, `util-nodemailer` and
      `util-mailpit`.
  - [x] Specs only with the examples; `@docker` tests skip themselves without Docker.
  - [x] The Mailpit SMTP test only with Nodemailer.
- [x] README: the sections, the Docker line and the "Added by the chosen options" list.

### Task 4: tests, harness and verification

- [x] Generator tests (`listOf`, `cloud storage and mail (plan 7f1c2)`).
- [x] Combos `ts-cloud-mail-npm-single`, `ts-pnpm-cloud-mail-multi` and `ts-yarn-cloud-mail-single`.
- [x] Generated projects: install, typecheck, lint, `format:check`, `test`, `test:smoke`, `test:docker`.
- [ ] Typecheck, all unit tests, `catalog:validate`, Java identity; app build and e2e.
- [ ] The new `ts-*` combos with `HARNESS_REQUIRE_ALL=1` and `HARNESS_DOCKER=1`.
- [ ] Expert subagent review; findings fixed.
