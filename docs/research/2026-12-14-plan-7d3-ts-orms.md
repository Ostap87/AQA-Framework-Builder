# Research for plan 7d3: ORMs for the TypeScript `db` step

Probe run on 2026-12-14 together with plan 7d2 (Windows 11, Node.js 24.24.0, Docker 29.10.1; spot checks on Node.js
22.24.0 and 26.15.0): Drizzle ORM and TypeORM implemented the same users API (migrate, insert `DEMO_USER`, find, find
nothing, migrate again as a no-op, reject a duplicate username) against the table of plan 7d, on every database they
claim, with native type stripping (`node file.ts`), under `tsc --noEmit` with the generated strict profile and under the
Playwright runner. Prisma was probed too; it is plan 7d4.

## Packages

| Package | Version | License | Weekly downloads | engines.node | Install scripts | Notes |
|---|---|---|---|---|---|---|
| drizzle-orm | **1.0.0-rc.6** (`rc`; `latest` is 0.45.4) | Apache-2.0 | 54.6 M | – | none | No dependencies; drivers are optional peers |
| drizzle-kit | **1.0.0-rc.6** (`latest` is 0.31.11) | MIT | 45.5 M | ^20.19 \|\| >=22.12 | none; no dependencies | Dev only; 0.31 depends on esbuild (3 versions with postinstall) |
| typeorm | 1.1.4 | MIT | 7.9 M | ^20.19 \|\| ^22.13 \|\| >=24.11 | none | Drivers are optional peers; reflect-metadata is a dependency, never imported |
| reflect-metadata | 0.2.2 | Apache-2.0 | 74.9 M | – | none | **Not needed** with `EntitySchema` |

The optional peers are satisfied by the drivers the project already has (pg 8.23.1, mysql2 3.26.6, mssql 12.8.4,
oracledb 26.1.0) and by better-sqlite3 13.2.0 of plan 7d2. Install footprint over the raw drivers: Drizzle rc about
+2 MB, TypeORM about +50 MB (with better-sqlite3).

## Support matrix (final run)

| | SQLite | PostgreSQL 17 | MySQL 8.4 | MariaDB 11.4 | SQL Server 2022 | Oracle 23 Free |
|---|---|---|---|---|---|---|
| Drizzle 1.0.0-rc.6 | PASS (`node-sqlite`, node:sqlite) | PASS (`node-postgres`) | PASS (`mysql2`) | PASS (`mysql2`) | PASS (`node-mssql`) | — (no dialect) |
| Drizzle 0.45.4 (stable) | better-sqlite3 / libsql only | pg | mysql2 | mysql2 | **—** | — |
| TypeORM 1.1.4 (`EntitySchema`) | PASS (`better-sqlite3`) | PASS (`postgres`) | PASS (`mysql`) | PASS (`mariadb` on mysql2) | PASS (`mssql`) | PASS (`oracle`) |

## Unique-violation errors (duplicate `username`)

| | SQLite | PostgreSQL | MySQL / MariaDB | SQL Server | Oracle |
|---|---|---|---|---|---|
| Drizzle | `DrizzleQueryError` "Failed query: …" on every database; the driver error is in `cause` | (wrapped) | (wrapped) | (wrapped) | — |
| TypeORM | `QueryFailedError` "SqliteError: UNIQUE constraint failed: users.username" | 23505 | 1062 | 2627 | ORA-00001 |

TypeORM's messages match the suite's `duplicateError` per database. Drizzle's do not, so the generated Drizzle users
store rethrows `cause` when it is an `Error`, and the shared suite stays unchanged.

## Decorators vs EntitySchema (TypeORM)

| Check | Result |
|---|---|
| Node.js type stripping (`node entity.ts`) | `SyntaxError: Invalid or unexpected token` at `@Entity`: type stripping does not transform decorators |
| `tsc` with TC39 decorators | TS1240: TypeORM's decorators are legacy-only |
| `tsc` with `experimentalDecorators` + `emitDecoratorMetadata` | passes, even with `erasableSyntaxOnly` |
| Playwright 1.65.2 runner | `id!: number` fields: Babel SyntaxError; with initializers: TypeError in `Reflect.getMetadata`, because the runner compiles TC39 decorators, which legacy decorators cannot consume |

Decorator entities cannot run in a generated project (Playwright runner, no build step); `EntitySchema` (plain objects)
works under type stripping, the Playwright runner and the strict profile, without reflect-metadata.

## Quirks the templates handle

- **Drizzle schemas are per dialect** (`pgTable`, `mysqlTable`, `mssqlTable`, `sqliteTable`), so a project gets one
  schema, one drizzle-kit config and one migrations folder per selected dialect; MySQL and MariaDB share the MySQL one.
- **Drizzle migrations (v1 layout):** `drizzle-kit generate` writes `<yyyyMMddHHmmss>_<name>/{migration.sql,
  snapshot.json}`; the runtime migrators of drizzle-orm read the folders of the dialect (sorted by name, hash of
  `migration.sql`) and throw if an old `meta/_journal.json` exists. drizzle-kit loads `.ts` configs and schemas itself;
  `schema` and `out` resolve against the working directory, so the configs use paths from the project root.
- **Drizzle bookkeeping:** `drizzle.__drizzle_migrations` (own schema) on PostgreSQL and SQL Server,
  `__drizzle_migrations` on MySQL and SQLite; the SQLite migrator is synchronous; no migrator locks.
- **Drizzle and MariaDB:** no `mariadb` driver; the `mysql2` driver works with a `mariadb:` URL turned into `mysql:`.
- **TypeORM `url` drops query parameters** (`encrypt`, `allowPublicKeyRetrieval`), so the URL is parsed; Oracle uses
  `connectString: host:port/service`; MariaDB uses mysql2 (`type: 'mariadb'`); SQLite uses better-sqlite3 (the
  `sqlite` type was removed in 1.x, there is no node:sqlite driver).
- **TypeORM migrations** are listed as classes in `migrations: [...]` (the glob loader imports paths, fragile with ESM
  on Windows); the bookkeeping table is `migrations` by default, so it is set to `typeorm_migrations`; the migration
  runner does not lock. `typeorm migration:create` writes a value import of `MigrationInterface` and `QueryRunner`,
  which `verbatimModuleSyntax` rejects, so the folder README asks for `import type`.
- **TypeORM typing:** a shared options object declared `as const` makes `entities` a readonly tuple that is not
  assignable to `MixedList`.
- **Unique constraint names:** TypeORM hashes them unless named; Drizzle names them `username_unique` (MySQL) and
  `users_username_key` (PostgreSQL, SQL Server).

## Not taken

- **Drizzle 0.45 / drizzle-kit 0.31 (stable):** no node-mssql and no node:sqlite driver, and esbuild install scripts.
  The release candidate is pinned exactly; revisit at 1.0.
- **Drizzle on Oracle:** no dialect; `warnWith oracle`.
- **TypeORM decorators and reflect-metadata:** see above.
- **TypeORM on MongoDB:** supported by TypeORM, not probed; out of scope.
- **Prisma:** plan 7d4 (heavy install, install scripts and an engine download, no Oracle).
