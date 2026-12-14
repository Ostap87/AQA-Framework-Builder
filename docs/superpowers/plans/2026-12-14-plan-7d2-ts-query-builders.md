# Plan 7d2: TypeScript parity, stage 6b — query builders (Knex, Kysely) and migrations (Umzug, node-pg-migrate) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript `db` step gets the analogs of the Java access libraries and migration tools: Knex (as
JdbcTemplate/Jdbi: a query builder with its own migrations) and Kysely (as jOOQ: queries the compiler checks), Umzug
(as Flyway: versioned `.ts` migrations on every SQL database) and node-pg-migrate (PostgreSQL only). Each works with the
SQL databases already chosen; with examples, each gets a users migration and the users checks of plan 7d. ORMs
(Drizzle, TypeORM, Prisma) follow in plans 7d3 and 7d4. Java output stays byte-identical; existing TypeScript
selections change only by the catalog stamp.

**Architecture:** no new catalog field. Visible options `knex`, `kysely`, `umzug`, `node-pg-migrate` (`requiresAnyOf`
the SQL databases); hidden driver options `tedious`, `tarn`, `better-sqlite3`, `mariadb-mysql2` added with
`autoInclude` + `ifSelected`. The users example of plan 7d is split: `UsersStore` and `openSqlUsers(url)` in
`usersSuite.ts`, the container starters in `sqlContainers.ts`, so the driver specs and the Knex and Kysely specs share
one suite. Research: `docs/research/2026-12-14-plan-7d2-ts-query-builders.md`; decisions R-T98 …
in `docs/decisions.md`.

**Tech Stack:** as plan 7d; knex 3.3.0, kysely 0.29.9, umzug 3.8.3, node-pg-migrate 9.0.1, tedious 20.4.4, tarn 3.1.2,
better-sqlite3 13.2.0 (+ @types/better-sqlite3 9.6.0), mysql2 3.26.6.

## Global Constraints

- Branch `plan/ts-parity` (PR #38), stacked on `plan/7a-typescript` (PR #34); merged into main only after #34, with
  the user's permission.
- Java byte-identity for all Java combos.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog

- [x] Options `knex`, `kysely`, `umzug`, `node-pg-migrate` (en/uk texts, licenses, sources, `verifiedAt`) and the hidden
      `tedious`, `tarn`, `better-sqlite3`, `mariadb-mysql2`.
- [x] Constraints: `requiresAnyOf` the SQL databases (Kysely without Oracle, node-pg-migrate only PostgreSQL), `warnWith
      oracle` for Kysely, Umzug and node-pg-migrate `conflictsWith` each other.

### Task 2: templates

- [x] `db-sql`: `sqlContainers.ts` (one starter per database), `usersSuite.ts` with `UsersStore` and `openSqlUsers`,
      `createUsersTable` left out with Umzug; the driver specs reuse both.
- [x] `db-knex` (`knexConfig`, `openKnex`, `migrateKnex`, migration folder), `db-kysely` (`kyselyDialect`,
      `openKysely`, `migrateKysely`), `db-umzug` (`migrate(database)`, `SqlStorage`), `db-node-pg-migrate`
      (`migratePostgres(url)`); example migrations, users repositories and specs.
- [x] README sections; `catalogVersion` 2026.12.8 with a changelog entry.

### Task 3: harness and verification

- [x] Combos: Knex + Umzug on PostgreSQL, Oracle and SQLite (npm); Knex + Kysely + node-pg-migrate on PostgreSQL,
      MySQL, MariaDB, SQL Server and SQLite (pnpm multi, Node 22, pino); the project without examples gets Knex, Kysely
      and Umzug.
- [x] Generator tests; Java byte-identity and TypeScript comparison; full `npm test`, typecheck, `catalog:validate`,
      the new and changed `ts-*` combos with `HARNESS_REQUIRE_ALL=1` and `HARNESS_DOCKER=1`.
- [x] Expert subagent review; findings fixed.
