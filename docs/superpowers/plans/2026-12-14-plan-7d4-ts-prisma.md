# Plan 7d4: TypeScript parity, stage 6d — Prisma ORM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript `db` step gets Prisma ORM, the last popular ORM it lacked: a `schema.prisma` per database, a
typed client written by `prisma generate` and SQL migrations applied by `prisma migrate deploy`. It works with the SQL
databases already chosen except Oracle; with examples it gets a users model, its migration and the users checks of
plans 7d–7d3. Java output stays byte-identical; existing TypeScript selections change only by the catalog stamp.

**Architecture:** one new catalog field, `pinDependencies` on a package of an option version: it pins a transitive
dependency of that package to the catalog's version of the same name (npm `overrides`, pnpm `pnpm.overrides`, Yarn
`resolutions`). Visible option `prisma` (`requiresAnyOf` PostgreSQL, MySQL, MariaDB, SQL Server, SQLite; `warnWith
oracle`) with hidden driver-adapter options added by `autoInclude` + `ifSelected` (`prisma-postgresql`, `prisma-mysql`
for MySQL and MariaDB, `prisma-mssql`, `prisma-sqlite` with `better-sqlite3`). The client of each provider is generated
into `db/prisma/generated/<provider>` (not committed) by `generate.mjs`, which the `postinstall` and `db:generate`
scripts run. The spec reuses `usersSuite.ts` and `sqlContainers.ts`. Decisions R-T115 … R-T121 in `docs/decisions.md`.

**Tech Stack:** as plan 7d3; prisma and @prisma/client 7.10.1 with @prisma/adapter-pg, @prisma/adapter-mariadb,
@prisma/adapter-mssql and @prisma/adapter-better-sqlite3 7.10.1.

## Global Constraints

- Branch `plan/7d4-prisma`, on top of `plan/ts-parity` (PR #38); its own PR after #38 is merged into main.
- Java byte-identity for all Java combos.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog and generator

- [x] `pinDependencies` in the engine schema, the catalog validation and `package-json.ts` (npm, pnpm, Yarn), with
      generator tests.
- [x] Option `prisma` (en/uk texts, license, sources, `verifiedAt`), exact versions, `allowedScripts` `prisma` and
      `@prisma/engines`, scripts `db:generate` and `postinstall`; hidden adapter options; `prisma-sqlite` pins
      `better-sqlite3` (the adapter's `^12.6.0` has no Node.js 26 binary).

### Task 2: templates

- [x] `db-prisma`: `prismaProvider`, `openPrisma`, `migratePrisma` (`src/db/prisma/prisma.ts`), `prismaCliUrl`
      (`cliUrl.ts`: MariaDB as MySQL, SQLite `file:` path, SQL Server connection string trusting the certificate when
      `encrypt=false`), `generate.mjs`, a config, schema and migrations folder per provider, users store.
- [x] Shared edits: `usersSuite.ts` with `has.prisma`, ESLint `globalIgnores` and `.gitignore` for `generated/`, core
      README bullet; the README of `db/prisma` (commands through the project's package manager).
- [x] Spec `tests/db/prisma.spec.ts`: providers and CLI URLs in smoke, the users suite on a SQLite file and, with
      Testcontainers, on every selected database Prisma supports.
- [x] `catalogVersion` 2026.12.10 with a changelog entry.

### Task 3: harness and verification

- [x] Generated projects: npm single (PostgreSQL, MySQL, SQLite), Yarn 4 `multi` (MariaDB, SQL Server, Oracle,
      SQLite), pnpm without examples (PostgreSQL): install with postinstall, typecheck, lint, `format:check`, Prisma
      tests including containers; SQLite migration matches the schema.
- [x] Combos: Prisma added to `ts-db-orms-single`, `ts-yarn-db-orms-multi` and `ts-db-no-examples-single`.
- [x] Generator tests, typecheck, `catalog:validate`, Java identity, the changed `ts-*` combos with
      `HARNESS_REQUIRE_ALL=1` and `HARNESS_DOCKER=1`; app build and e2e.
- [x] Expert subagent review; findings fixed.
