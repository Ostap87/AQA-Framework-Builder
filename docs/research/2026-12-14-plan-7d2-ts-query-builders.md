# Research for plan 7d2: query builders and migrations for the TypeScript `db` step

Probe run on 2026-12-14 (Windows 11, Node.js 24.24.0, Docker 29.10.1; spot checks on Node.js 22.24.0 and 26.15.0):
every library implemented the same users API (migrate, insert `DEMO_USER`, find, find nothing, migrate again as a
no-op, reject a duplicate username) against the table of plan 7d, on every database it claims, with native type
stripping (`node file.ts`), under `tsc --noEmit` with the generated strict profile and under the Playwright runner.
ORMs (Drizzle, TypeORM, Prisma) were probed too; they are plans 7d3 and 7d4.

## Packages

| Package | Version | License | Weekly downloads | engines.node | Install scripts | Notes |
|---|---|---|---|---|---|---|
| knex | 3.3.0 | MIT | 7.5 M | >=16 | none | Drivers are optional peers; 3.3 added the `mariadb` client |
| kysely | 0.29.9 | MIT | 33.1 M | >=22 | none | No dependencies; `Migrator` moved to `kysely/migration` |
| umzug | 3.8.3 | MIT | 3.4 M | >=12 | none | Storage is pluggable; no locking |
| node-pg-migrate | 9.0.1 | MIT | 1.6 M | >=20.11 | none | Peer pg; `.ts` migrations through jiti; advisory lock |
| tedious | 20.4.4 | MIT | 9.6 M | >=22 | none | SQL Server driver of Knex and Kysely (mssql 12 bundles tedious 19) |
| tarn | 3.1.2 | MIT | (Knex dependency) | – | none | Pool of the Kysely `MssqlDialect` |
| better-sqlite3 | 13.2.0 | MIT | 18.5 M | >=22 | **none in 13.x** (prebuilt binaries); 12.x has `install` | SQLite driver of Knex |
| kysely-oracledb | 3.1.2 | MIT | 2.4 k | – | none | Peers kysely ~0.28 and oracledb ^6: conflicts with kysely 0.29 and oracledb 26 |

## Support matrix (final run)

| | SQLite | PostgreSQL 17 | MySQL 8.4 | MariaDB 11.4 | SQL Server 2022 | Oracle 23 Free |
|---|---|---|---|---|---|---|
| Knex | PASS (better-sqlite3) | PASS | PASS | PASS (mariadb) | PASS (tedious) | PASS |
| Kysely | PASS | PASS | PASS | PASS (mysql2) | PASS (tedious + tarn) | **FAIL** (kysely-oracledb) |
| Umzug + the `sql` adapters | PASS (node:sqlite) | PASS | PASS | PASS (mariadb) | PASS (mssql) | PASS |
| node-pg-migrate + pg | n/a | PASS | n/a | n/a | n/a | n/a |

## Unique-violation errors (duplicate `username`)

| | SQLite | PostgreSQL | MySQL / MariaDB | SQL Server | Oracle |
|---|---|---|---|---|---|
| `sql` adapters (Umzug, node-pg-migrate) | "UNIQUE constraint failed: users.username" | 23505 "duplicate key value violates unique constraint" | 1062 "Duplicate entry" | 2627 "Violation of UNIQUE KEY constraint" | ORA-00001 |
| Knex | `SQLITE_CONSTRAINT_UNIQUE` (same text) | 23505 | 1062 | **2601** "Cannot insert duplicate key row … unique index" | ORA-00001 |
| Kysely | same text | 23505 | 1062 | 2627 | — |

Knex's `table.unique()` on SQL Server creates a unique index (2601), not a constraint; `unique(cols, { useConstraint:
true })` creates the constraint, so every library gives the same error per database and the suite keeps one
`duplicateError` per database (checked in the harness: 45 container tests in `ts-pnpm-db-query-builders-multi`).

## Quirks the templates handle

- **Knex:** the `mariadb` client loads `mariadb/callback`; the `mssql` client drives tedious directly and takes
  `userName` (typed `Knex.MsSqlConnectionConfig`, `database` required); `oracledb` takes `user` and `connectString`;
  migrations load `.ts` files with `loadExtensions: ['.ts']`; bookkeeping in `knex_migrations` and `knex_migrations_lock`.
- **Kysely:** `MysqlDialect` serves MariaDB through mysql2; `MssqlDialect` needs `tarn` and `tedious` passed in;
  `FileMigrationProvider` loads `.js/.ts/.mjs/.mts` (not `.d.ts`), so the folder README is ignored; the import of a
  migration file needs `pathToFileURL` on Windows; a dialect whose driver was never initialised does not connect on
  `destroy()`, so compiling a query needs no database; bookkeeping in `kysely_migration` and `kysely_migration_lock`.
- **Umzug:** a custom `SqlStorage` on the generated `SqlDatabase` (table `umzug_migrations`), so it runs on all six
  databases with the `sql` tag; it does not lock, so it runs once, not in every worker.
- **node-pg-migrate:** reads every file of the folder except those matching `^ignorePattern$`, hence
  `'\\..*|.*\\.md'` to keep the README out; bookkeeping in `pgmigrations`.

## Not taken

- **Kysely on Oracle:** `kysely-oracledb` is broken with Kysely 0.29 (peer conflicts, its migrator throws "Not
  implemented"); Kysely `requiresAnyOf` the other SQL databases and warns with Oracle.
- **Kysely on `node:sqlite`:** works through a hand-written wrapper but needs Node.js 22.16+; Kysely's own
  `SqliteDialect` targets the better-sqlite3 API, which Knex needs anyway.
- **sqlite3 (node-sqlite3):** install script (prebuild-install or node-gyp).
