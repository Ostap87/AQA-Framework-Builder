# Plan 3c: Database step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add wizard step 8, Database, with the full Release-1 catalog:
- five access libraries;
- nine drivers;
- the HikariCP pool;
- the test-database tools Testcontainers, Flyway and Liquibase.

Every relational example passes smoke without Docker or a database server.

**Architecture:**
- **Modules.** A new library module kind `db` (`framework-db`) and a new tests kind `tests-db` (`db-tests`), placed like `api`/`tests-api`.
- **Packages.** Each access library has its own package `db.<access>`, with a `UserRepository`-style class and its own smoke test. This is the per-client layout of plan 3b2.
- **Shared code.** A shared template folder `db-common` holds the code every access library uses:
  - `DbConfig`, which reads `db.url`, `db.user` and `db.password` from `Config`;
  - `DataSources`, which builds a Hikari pool;
  - `DemoDatabase`, which creates and seeds the `users` table when no migration tool is chosen;
  - the `db/schema.sql` resource.
- **Demo database.** The `dev` environment points at an in-memory H2 database, the database counterpart of the WireMock stubs. Other environments read the URL of the chosen driver from configuration or environment variables.
- **Testcontainers.** It adds `@docker`-tagged tests per container-capable driver. They are excluded from smoke, skip without Docker, and run in a dedicated `docker` Maven profile.
- **Testcontainers lifecycle.** The containers are started by hand in `@BeforeAll`/`@BeforeClass`, not through the `testcontainers-junit-jupiter` extension. This works the same for JUnit 5, JUnit 6 and TestNG; JUnit 6 support of the extension is unverified.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`:
  - DB depth is *full*: working classes and examples that pass smoke.
  - §5.7 lists `framework-db`.
  - §8 sets the rule for `@docker` tests.
- `docs/decisions.md`: step 8 and "Результати G9 → кроки 8–11".

## Versions (verified on Maven Central 2026-12-05; sources in `docs/research/2026-12-05-plan-3c-db-versions.md`, which is created in Task 1 from `.superpowers/research-3c-db-versions.md`; copy the URLs into `sourceUrls`)

| Option id | Variants | Artifacts / facts |
|---|---|---|
| `jdbc` | current `JDK` | No artifact; `java.sql` plus HikariCP. |
| `spring-jdbc` | current 7.1.0 | `org.springframework:spring-jdbc`; Java 17; no Spring Boot. 6.2.x is not offered: its OSS support ended in June 2026. |
| `jdbi` | current 3.55.0 | `org.jdbi:jdbi3-core`; Java 17. |
| `hibernate` | current 7.4.17.Final, previous 6.6.59.Final | `org.hibernate.orm:hibernate-core`. 7.4 is Apache-2.0 and 6.6 is LGPL-2.1, which is noted in `details`. Brings `jakarta.persistence-api`. 8.0 is CR only and is not offered; select on the `.Final` suffix. |
| `mybatis` | current 3.6.0 | `org.mybatis:mybatis`. |
| `hikaricp` | current 7.1.0, status `hidden` | `com.zaxxer:HikariCP`; auto-included by `jdbc`, `spring-jdbc`, `jdbi`, `mybatis`, `hibernate`. |
| `postgresql` | current 42.7.15 | `org.postgresql:postgresql`. |
| `mysql` | current 26.10.0, previous 9.7.0 | `com.mysql:mysql-connector-j`. License GPL-2.0 with the Universal FOSS Exception: `license.spdx: GPL-2.0-only WITH Universal-FOSS-exception-1.0`, `restrictive: true`. |
| `mariadb` | current 4.0.0, previous 3.5.11 | `org.mariadb.jdbc:mariadb-java-client`; LGPL-2.1-or-later. |
| `oracle` | current 23.26.4.0.0 | `com.oracle.database.jdbc:ojdbc17`. License: Oracle Free Use Terms, with `license.spdx: LicenseRef-Oracle-FUTC` and `restrictive: true`. |
| `mssql` | current 13.6.3.jre11 | `com.microsoft.sqlserver:mssql-jdbc`. Metadata `<release>` is a `-preview` build, so do not use it. |
| `sqlite` | current 3.54.1.0 | `org.xerial:sqlite-jdbc`; in-process. |
| `h2` | current 2.4.240, newer 2.5.252 | `com.h2database:h2`. 2.4.240 is the version Hibernate 7.4 is tested against. It is auto-included as the demo database. |
| `mongodb` | current 5.16.0 | `org.mongodb:mongodb-driver-sync`. |
| `jedis` | current 8.1.0, previous 7.5.3 | `redis.clients:jedis`. |
| `lettuce` | current 7.9.0.RELEASE, previous 6.9.0.RELEASE | `io.lettuce:lettuce-core`. Brings netty 4.2.17.Final and reactor-core 3.8.7. |
| `testcontainers` | current 2.0.5, previous 1.21.4 | `org.testcontainers:testcontainers-bom` (import), `testcontainers` plus one module per selected driver: `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-oracle-free`, `-mssqlserver`, `-mongodb`; Redis uses `GenericContainer`. In 1.x the module ids drop the `testcontainers-` prefix, and 1.x still brings `junit:junit` 4.13.2. Scope test. |
| `flyway` | current 13.13.0, previous 12.11.0 | `org.flywaydb:flyway-core`; database modules come from the hidden options below; community edition is Apache-2.0 (Enterprise is paid and is not offered). |
| `flyway-postgresql`, `flyway-mysql`, `flyway-sqlserver`, `flyway-oracle` | status `hidden`, same versions as `flyway` (variant labels mirror `flyway`) | `org.flywaydb:flyway-database-postgresql`, `flyway-mysql` (for MySQL and MariaDB), `flyway-sqlserver`, `flyway-database-oracle`. |
| `liquibase` | current 5.0.4, previous 4.33.0 | `org.liquibase:liquibase-core`. 5.x is `FSL-1.1-ALv2`, so `restrictive: true` (G14). The 4.33.0 Apache-2.0 line is named in `details`. Brings commons-lang3 3.20.0, commons-io 2.22.0 and commons-text 1.15.0. |

Convergence facts to pin, as `managedOnly` at the highest version any catalog option requests:
- slf4j-api: Hikari brings 2.0.17; Jedis 8.1.0 and Testcontainers 2.0.5 bring 1.7.36.
- jboss-logging: hibernate-core wants 3.6.1 and hibernate-models wants 3.6.3.
- Liquibase commons-* against the existing web pins.
- Any other divergence the harness shows.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data: no option id may appear in engine logic.
  - Templates may test only `has.<flag>` / `here.<optionId>`.
  - A new derived flag is added only to the flag map in `packages/generator/src/generate.ts`, the block that sets `has['jupiter']`, `has['bdd']`, `has['multiWeb']` and `has['httpApi']`.
  - The new flags: `has.relationalDb` (any of `jdbc`, `spring-jdbc`, `jdbi`, `hibernate`, `mybatis`), `has.dbMigrations` (`flyway` or `liquibase`) and `has.anyDb` (`relationalDb`, `mongodb`, `jedis` or `lettuce`).
- Every new or changed option YAML has:
  - `summary` (≤ 3 sentences) and `details` in both `en` and `uk`;
  - `verifiedAt: "2026-12-05"`;
  - `sourceUrls` (at minimum the Maven Central metadata URL);
  - `license.spdx` and `pricing`.

  Hidden options need the same fields; the wizard does not show them.
- G8: an incompatible option is disabled with a reason (en + uk), `fixStep` and, where one exists, `alternatives`.
- The step order is shifted by one. `catalog/java/steps/db.yaml` gets id `db`, `order: 6`, title en "Database" / uk "База даних", `select: multi`, `required: false`. Assertions moves to 7, logging to 8, reports to 9 and ci to 10.
- No option of the `db` step is `default: true`, so a new wizard state and `harness/combos/defaults-multi.json` stay without a database (Ruling in Task 1).
- One migration tool per project: `flyway` `conflictsWith [liquibase]`. One Redis client per project: `jedis` `conflictsWith [lettuce]`.
- Version pins follow the 3b rule: a pin equals the highest version any catalog option requests, and is `managedOnly`. The catalog check from 3b2 (one version per pinned coordinate) must keep passing.
- Generated projects:
  - English only.
  - Layers follow `tests → steps → pages / api / db → core`; repositories hold SQL and queries, and assertions stay in tests.
  - No credentials in config files: `stage`/`prod` take `db.url`, `db.user` and `db.password` from `DB_URL`, `DB_USER` and `DB_PASSWORD`. `.env.example` lists them with empty values.
- Quality bar:
  - For every harness combo, `.\mvnw.cmd test -Psmoke -Denv=dev` and `./mvnw test -Psmoke -Denv=dev` pass with no external services and no Docker.
  - `-Psmoke` runs only `@smoke` tests and scenarios.
  - Every combo has an `expect` block.
  - `@docker` tests never run in smoke or in the default run. They run only with `-Pdocker`.
- The browser ZIP stays byte-identical to the CLI ZIP for every harness combo. The existing parity tests cover new combos automatically.
- `catalogVersion` becomes `2026.12.4`, once, in Task 1.
- Local host:
  - Set `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'` and `$env:HARNESS_OUT_DIR='C:\fbh'`.
  - Java 17 combos need a process-local `$env:JAVA_HOME_17_X64=$env:JAVA_HOME` (JDK 21), or they SKIP. Java 25 combos SKIP locally; CI runs them.
  - E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- Commits:
  - The author is the repo-local git identity (Alex). Never change git config.
  - Each commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Old selections:** a saved selection without a `db` key loads unchanged and generates the same files as on main. The only expected differences are the catalog version stamp and the step numbering in the README, if it has any. This is pinned in Task 1 with a generator test on `defaults-multi`.
2. **A driver without an access library:** choosing `postgresql` alone shows it as disabled, with reason and `fixStep: db`. An access library chosen alone auto-includes PostgreSQL unless another relational driver is explicitly chosen. This is pinned in Task 2.
3. **No Docker on the machine:** with Testcontainers selected, `-Psmoke` and the default run pass, and `-Pdocker` skips with a clear message instead of failing. This is pinned in Task 6.
4. **Multi-module with web + API + DB:** `framework-db` and `db-tests` exist. `e2e-tests` does not depend on `framework-db`. DB example tests are written only to `db-tests`. This is pinned in Tasks 1 and 2.
5. **A migration tool together with the demo database:** with Flyway or Liquibase, the `users` table comes from the migration, not from `schema.sql`. Running the suite twice in one JVM does not fail on "table exists". This is pinned in Task 5.

---

### Task 1: Module kinds `db`/`tests-db`, the Database step, flags and the catalog version

**Files:**
- Create: `catalog/java/steps/db.yaml`; `docs/research/2026-12-05-plan-3c-db-versions.md` (a copy of `.superpowers/research-3c-db-versions.md`).
- Modify: `catalog/java/steps/{assertions,logging,reports,ci}.yaml` (`order` +1); `catalog/java/catalog.json` (`2026.12.4`); `catalog/java/schema/option.schema.json` (`module` enum adds `db`, `tests-db`).
- Modify: `packages/engine/src/types.ts` (`ModuleKind`), `packages/engine/src/modules.ts`:
  - `framework-db` with kind `db`, depending on `framework-core`;
  - `db-tests` with kind `tests-db`, depending on `framework-db`;
  - both added to `DEFAULT_MODULE_NAMES`.
- Modify: `packages/generator/src/generate.ts`:
  - `placement.library` handles `db`, and `tests` maps `db` → `tests-db`;
  - `MODULE_NOTES`: `db` → "DB library: connection pool, repositories, schema"; `tests-db` → "database tests";
  - new flags `relationalDb`, `dbMigrations`, `anyDb`.
- Modify: the app's step-number labels, if any are hard-coded. Check `packages/app/src` and `packages/app/e2e` for assumptions about the step count.
- Test: `packages/engine/test/modules.test.ts`, `packages/generator/test/generate-db.test.ts` (new), and the existing catalog tests.

**Interfaces:**
- Produces:
  - `ModuleKind` includes `'db' | 'tests-db'`;
  - multi-module names `framework-db` and `db-tests`;
  - flags `has.relationalDb`, `has.dbMigrations` and `has.anyDb`;
  - step id `db`.

- [ ] **Step 1: Write the failing tests**
  - `modules.test.ts`: options `[{module:'core'},{module:'db'}]` in a multi-module project give `framework-core`, `framework-db` (dependsOn `framework-core`) and `db-tests` (dependsOn `framework-db`). With a `ui` option as well, `e2e-tests` exists only when `api` is also present, and it never depends on `framework-db`.
  - `generate-db.test.ts`: a synthetic catalog option `{step:'db', module:'db', templates:[...]}` places its main-code template under `framework-db/src/main/java/...` and its test template only under `db-tests/...`.
  - The same file: `defaults-multi.json` generates no `framework-db` and no `db` files (Review Focus 1).
- [ ] **Step 2: Run and see them fail.** Run `npx vitest run packages/engine/test/modules.test.ts packages/generator/test/generate-db.test.ts`. Expect FAIL: unknown module kind `db`.
- [ ] **Step 3: Implement** the module kinds, step file, order shift, flags, schema enum and catalog version. Copy the research file into `docs/research/`.
- [ ] **Step 4: Verify.** Run `npm test`, `npm run typecheck` and `$env:PW_CHANNEL='msedge'; npm run app:e2e`. All must pass. The wizard shows a "Database" step with no options yet; if the app hides empty steps, keep that behaviour.
- [ ] **Step 5: Commit** `feat(engine): database module kinds, Database step and DB flags`.

### Task 2: JDBC access, HikariCP, relational drivers and the H2 demo database

**Files:**
- Create: `catalog/java/options/db/{jdbc,hikaricp,postgresql,mysql,mariadb,oracle,mssql,sqlite,h2}.yaml`.
- Create: `templates/java/db-common/`:
  - `src/main/java/{{packagePath}}/db/DbConfig.java.hbs`;
  - `db/DataSources.java.hbs`: `static HikariDataSource create(DbConfig config)`;
  - `db/DemoDatabase.java.hbs`: `static void ensureSchema(DataSource ds)`; it runs `db/schema.sql` unless `has.dbMigrations`, and must be idempotent;
  - `db/models/DbUser.java.hbs`: `record DbUser(long id, String username, String displayName, boolean active)`;
  - `src/main/resources/db/schema.sql.hbs`: table `users` (`id BIGINT PRIMARY KEY, username VARCHAR(64) NOT NULL UNIQUE, display_name VARCHAR(128) NOT NULL, active BOOLEAN NOT NULL`) with seed row `(1,'demo-user','Demo User',TRUE)`, using `CREATE TABLE IF NOT EXISTS` / `MERGE INTO` so it is idempotent on H2.
- Create: `templates/java/db-jdbc/`:
  - `db/jdbc/JdbcUserRepository.java.hbs`: `Optional<DbUser> findByUsername(String)`, `long count()`;
  - test `tests/db/JdbcUserSmokeTest.java.hbs`, following the runner/BDD/examples guards of `api-rest-assured/.../UserSmokeTest.java.hbs`.
- Modify:
  - `templates/java/core/src/main/resources/config/{{env}}.properties.hbs`, under `{{#if has.relationalDb}}`: `db.url`, `db.user`, `db.password`. In `dev`, `db.url=jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1`, user `sa` and an empty password. Other envs get empty values plus a comment naming `DB_URL` / `DB_USER` / `DB_PASSWORD`.
  - `templates/java/core/.env.example` (the same three keys, empty, under `has.relationalDb`).
  - `Config.java.hbs`: accessors `dbUrl()`, `dbUser()` and `dbPassword()` under `has.relationalDb`.
- Modify: `templates/java/core/README.md.hbs`, a Database section: the demo DB, env keys, how to point at a real DB, and the layer rule.
- Create: harness combos `db-jdbc-junit6-single.json` (jdbc only, which auto-includes postgresql, h2 and hikaricp) and `db-jdbc-testng-multi.json` (jdbc + mysql + sqlite, TestNG, multi, plus web `[selenium]` and api `[rest-assured]` for Review Focus 4).
- Test: `packages/engine/test/resolve.test.ts` (DB rules) and `packages/generator/test/generate-db.test.ts`.

**Interfaces:**
- Consumes: Task 1 kinds and flags.
- Produces:
  - `DbConfig.fromConfig()`, which returns `DbConfig(String url, String user, String password)`;
  - `DataSources.create(DbConfig)`;
  - `DemoDatabase.ensureSchema(DataSource)`;
  - `DbUser`;
  - template folders `db-common` and `db-jdbc`.

  Later access libraries list `db-common` first in `templates`, as `api-common` is in 3b2.

Catalog rules for this task:
- **Relational drivers** (`postgresql`, `mysql`, `mariadb`, `oracle`, `mssql`, `sqlite`, `h2`): `module: db`, depth `wired`, `requiresAnyOf [jdbc, spring-jdbc, jdbi, hibernate, mybatis]` with reason en "A JDBC driver needs a database access library." / uk "JDBC-драйверу потрібна бібліотека доступу до БД.", `fixStep: db`. List all five access ids now, even though only `jdbc` exists until Task 3; otherwise catalog validation fails. If it does fail, add the ids when their option lands and record the deviation in the report.
- **`jdbc`:** `module: db`, depth `full`, templates `[db-common, db-jdbc]`. `autoInclude`:
  - `hikaricp`;
  - `h2`;
  - `{option: postgresql, unlessSelected: [mysql, mariadb, oracle, mssql, sqlite]}`.

  `h2` is not in that list: it is the demo database, not a production choice.
- **`h2`:** scope `compile` in `framework-db`, because `DemoDatabase` runs in the tests' JVM. Its details say it is the `dev` demo database.

- [ ] **Step 1: Write the failing tests**
  - `resolve.test.ts`:
    - `{db:[postgresql]}` → postgresql is disabled with the reason above.
    - `{db:[jdbc]}` → resolved ids include `postgresql`, `h2` and `hikaricp`.
    - `{db:[jdbc, mysql]}` → no `postgresql`.
  - `generate-db.test.ts`:
    - Single module: `JdbcUserRepository`, `JdbcUserSmokeTest`, `db/schema.sql` and the `dev` properties `db.url=jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1`.
    - The `stage` properties contain no password value.
    - The multi-module combo puts the smoke test only in `db-tests`.
    - The POM has HikariCP, postgresql and h2, each with a version in the root `dependencyManagement`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** the options, templates, config keys and README section.
- [ ] **Step 4: Verify**
  - `npm test` and `npm run typecheck` pass.
  - Harness: `node harness/run-harness.mjs db-jdbc-junit6-single db-jdbc-testng-multi defaults-multi` → PASS.
  - If the enforcer `dependencyConvergence` fails, add `managedOnly` pins at the highest catalog version with a YAML comment (Global Constraints).
- [ ] **Step 5: Commit** `feat(catalog): JDBC access, HikariCP, relational drivers and H2 demo database`.

### Task 3: Spring JdbcTemplate, Jdbi and MyBatis

**Files:**
- Create: `catalog/java/options/db/{spring-jdbc,jdbi,mybatis}.yaml`.
- Create: templates `db-spring-jdbc/`, `db-jdbi/` and `db-mybatis/`. Each has:
  - `db/<access>/<Access>UserRepository.java.hbs` with the same two methods as `JdbcUserRepository`;
  - `tests/db/<Access>UserSmokeTest.java.hbs`.

  For MyBatis, `UserMapper` uses annotations, so no XML is needed. The `SqlSessionFactory` is built in code from the `DataSource`.
- Create: harness combo `db-access-junit5-multi.json` (spring-jdbc + jdbi + mybatis + mariadb, JUnit 5, multi).
- Test: `generate-db.test.ts`.

**Interfaces:**
- Consumes: Task 2 `db-common` (`DataSources`, `DemoDatabase`, `DbUser`).
- Produces: classes `SpringJdbcUserRepository`, `JdbiUserRepository` and `MyBatisUserRepository`.

Each option has the same `autoInclude` as `jdbc`, `module: db`, depth `full` and templates `[db-common, db-<access>]`.

- [ ] **Step 1: Failing generator test.** All three repositories and smoke tests are emitted. No `JdbcUserRepository` appears unless `jdbc` is selected.
- [ ] **Step 2: Run, see FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Harness: `db-access-junit5-multi` and `db-jdbc-junit6-single` → PASS, with pins as needed.
- [ ] **Step 5: Commit** `feat(catalog): Spring JdbcTemplate, Jdbi and MyBatis access`.

### Task 4: Hibernate ORM

**Files:**
- Create: `catalog/java/options/db/hibernate.yaml` with variants 7.4.17.Final (current) and 6.6.59.Final (previous).
- Create: `templates/java/db-hibernate/`:
  - `db/hibernate/UserEntity.java.hbs`: `@Entity @Table(name="users")`, mapping the four columns;
  - `db/hibernate/HibernateSessions.java.hbs`: builds a `SessionFactory` in code from `DbConfig`. It uses the Hikari `DataSource`, sets `hibernate.hbm2ddl.auto=none`, and leaves the dialect to auto-detection;
  - `db/hibernate/HibernateUserRepository.java.hbs`;
  - the smoke test.
- Create: harness combo `db-hibernate-junit6-single.json` (hibernate + postgresql; Task 5 adds flyway to it).
- Test: `generate-db.test.ts`.

Catalog rules for this task:
- `warnWith [sqlite]`: en "Hibernate has no SQLite dialect in core; add org.hibernate.orm:hibernate-community-dialects (same version) when you use SQLite." / uk "У ядрі Hibernate немає діалекту SQLite; додайте org.hibernate.orm:hibernate-community-dialects (тієї ж версії), якщо використовуєте SQLite." (Ruling in Task 1's ledger.)
- `details` names the license difference (7.4 Apache-2.0, 6.6 LGPL-2.1) and the 8.0 CR status.

- [ ] **Step 1: Failing tests**
  - Generator: the entity, repository and smoke test exist.
  - The resolve test: hibernate + sqlite gives a warning, not a disabled state.
- [ ] **Step 2: Run, see FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Harness: `db-hibernate-junit6-single` → PASS. Pin jboss-logging and anything else the enforcer reports.
- [ ] **Step 5: Commit** `feat(catalog): Hibernate ORM access`.

### Task 5: Flyway and Liquibase

**Files:**
- Create: `catalog/java/options/db/{flyway,flyway-postgresql,flyway-mysql,flyway-sqlserver,flyway-oracle,liquibase}.yaml`.
- Create: `templates/java/db-flyway/`:
  - `src/main/resources/db/migration/V1__users.sql.hbs`, with the same table and seed as `schema.sql`;
  - `db/Migrations.java.hbs`: `static void migrate(DataSource)`, which runs `Flyway.configure().dataSource(ds).load().migrate()`.
- Create: `templates/java/db-liquibase/`:
  - `src/main/resources/db/changelog/db.changelog-master.yaml.hbs` (one changeset with the table and the seed insert);
  - `Migrations.java.hbs`, the same signature, using `liquibase.command.CommandScope("update")` with the `DataSource`'s connection. Check the exact 5.0.4 API against its sources jar.
- Modify: `db-common/DemoDatabase.java.hbs`. With `has.dbMigrations` it calls `Migrations.migrate(ds)` instead of running `schema.sql`. `schema.sql` is not emitted then.

Catalog rules for this task:
- `flyway` and `liquibase`: `module: db`, depth `wired`, `requiresAnyOf [jdbc, spring-jdbc, jdbi, hibernate, mybatis]`.
- `flyway` `conflictsWith [liquibase]`, with alternatives.
- `flyway` `autoInclude`:
  - `{option: flyway-postgresql, ifSelected: [postgresql]}`;
  - `{option: flyway-mysql, ifSelected: [mysql, mariadb]}`;
  - `{option: flyway-sqlserver, ifSelected: [mssql]}`;
  - `{option: flyway-oracle, ifSelected: [oracle]}`.
- The hidden `flyway-*` options mirror the `flyway` variant labels (`current` 13.13.0, `previous` 12.11.0).
- `liquibase`: `license.spdx: FSL-1.1-ALv2`, `restrictive: true`. `details` names 4.33.0 (Apache-2.0) as the previous variant.

Harness combos:
- Modify `db-hibernate-junit6-single.json` (from Task 4): add `flyway`.
- Create `db-liquibase-jdbi-testng-single.json`.

- [ ] **Step 1: Failing tests**
  - Generator: with flyway there is `V1__users.sql` and no `schema.sql`, and `DemoDatabase` calls `Migrations.migrate`.
  - Resolve: flyway + postgresql auto-includes `flyway-postgresql`; flyway + liquibase gives a conflict.
  - A Java-level idempotency check (Review Focus 5) goes into each generated smoke test as a second `ensureSchema` call before the query.
- [ ] **Step 2: Run, see FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Harness: both new combos, `db-access-junit5-multi` and `db-jdbc-testng-multi` → PASS. Pin the Liquibase commons-* versions if the enforcer reports them.
- [ ] **Step 5: Commit** `feat(catalog): Flyway and Liquibase migrations`.

### Task 6: Testcontainers and the `docker` profile

**Files:**
- Create: `catalog/java/options/db/testcontainers.yaml` and the hidden `catalog/java/options/db/testcontainers-{postgresql,mysql,mariadb,oracle,mssql,mongodb}.yaml` (variant labels mirror `testcontainers`). Rules for `testcontainers`:
  - `module: db`, depth `full`;
  - `requiresAnyOf [postgresql, mysql, mariadb, oracle, mssql, mongodb, jedis, lettuce]`;
  - variant `current` 2.0.5 with the 2.x module artifactIds, and `previous` 1.21.4 with the 1.x artifactIds;
  - per-driver modules come from hidden options, as in the Flyway pattern: `testcontainers-postgresql`, `-mysql`, `-mariadb`, `-oracle`, `-mssql`, `-mongodb`, auto-included `ifSelected` on the driver.
- Create: `templates/java/db-testcontainers/`:
  - `tests/db/docker/<Driver>ContainerTest.java.hbs`, one per selected driver (`here.<driver>` guards), tagged `docker`.
    - Lifecycle: start the container in `@BeforeAll`/`@BeforeClass` after `DockerClientFactory.instance().isDockerAvailable()`. If Docker is missing, skip: JUnit `Assumptions.assumeTrue(false, "Docker is not available")` or TestNG `throw new SkipException("Docker is not available")`.
    - The test runs `DemoDatabase.ensureSchema` (or the migrations) against the container and asserts on the seed row through `JdbcUserRepository` if `jdbc` is selected, otherwise through plain JDBC.
    - Mongo and Redis tests are added in Task 7.
- Modify: root POM profiles. The `docker` profile includes only the `docker` tag (Surefire `groups=docker`). Smoke and the default run exclude `docker`; check how `smoke` is wired in `pom/root/profiles.xml` and follow it for JUnit and TestNG.
- Modify: `harness/run-harness.mjs`. When `HARNESS_DOCKER=1` and the combo's `expect.docker` is `true`, also run `test -Pdocker -Denv=dev` and require at least one executed test. Without the env var, print "docker run skipped (HARNESS_DOCKER not set)".
- Modify: `.github/workflows/ci.yml`. Set `HARNESS_DOCKER=1` on the `ubuntu-latest` harness matrix entry only.
- Create: harness combo `db-testcontainers-junit6-single.json` (jdbc + postgresql + testcontainers, `expect.docker: true`).
- Test: `generate-db.test.ts`; a harness unit test, if `run-harness` has one.

- [ ] **Step 1: Failing tests**
  - Generator: `PostgresqlContainerTest` is tagged `docker` and has the Docker skip guard.
  - The POM has the `docker` profile, and the `smoke` profile still excludes `docker`.
  - Resolve: `testcontainers` alone is disabled.
- [ ] **Step 2: Run, see FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Harness locally: `db-testcontainers-junit6-single` → PASS for smoke and the default run. Docker is not assumed on this Windows host.
  - Run `./mvnw test -Pdocker -Denv=dev` once in the generated project. It reports the skip, not an error (Review Focus 3).
  - If Docker is available locally, also run it with `HARNESS_DOCKER=1`.
- [ ] **Step 5: Commit** `feat(catalog): Testcontainers with a docker profile and CI job`.

### Task 7: MongoDB and Redis (Jedis, Lettuce)

**Files:**
- Create: `catalog/java/options/db/{mongodb,jedis,lettuce}.yaml`. Rules:
  - `module: db`, depth `wired`;
  - `jedis` `conflictsWith [lettuce]`, with alternatives.
- Create: templates `db-mongodb/` (`db/mongo/MongoClients.java.hbs`) and `db-redis/` (`db/redis/RedisClients.java.hbs`; the body differs for Jedis and Lettuce via `here.jedis`).
  - Config keys `mongo.uri` and `redis.uri` go under `has.mongodb` / `has.redis`. Add a `redis` flag to the flag map: `jedis` or `lettuce`.
  - There is no smoke test, because these need a server.
  - With `testcontainers`, add `MongoContainerTest` / `RedisContainerTest` in `db-testcontainers` (tag `docker`).
- Modify: README Database section, with a usage example for each client.
- Modify: the `db-testcontainers-junit6-single.json` combo, adding mongodb and jedis.
- Create: combo `bdd-cucumber-db-junit6-single.json` (Cucumber + jdbc + lettuce). It checks that a BDD project with a database still passes. No DB step definitions are generated, and the README says so.

- [ ] **Step 1: Failing tests**
  - Generator: client factories and config keys are present.
  - With testcontainers, the Mongo and Redis container tests are present.
  - Resolve: jedis + lettuce gives a conflict.
- [ ] **Step 2: Run, see FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.**
  - `npm test` and `npm run typecheck` pass.
  - Harness: `db-testcontainers-junit6-single` and `bdd-cucumber-db-junit6-single` → PASS. Pin netty and reactor if the enforcer reports them.
- [ ] **Step 5: Commit** `feat(catalog): MongoDB and Redis clients`.

### Task 8: Docs, decisions and the full run

**Files:**
- Modify:
  - `README.md`: the step list and the DB combos in the harness list.
  - `docs/decisions.md`:
    - a Ukrainian block "Повторна перевірка (2026-12-05, план 3c: Database)" with the facts from the Versions table, including the Hibernate 8.0 CR change and the mssql/lettuce preview releases;
    - the rulings from this plan's ledger;
    - known limits.
  - `docs/catalog-verification.md`: rows for the new options.
  - `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`: the roadmap gets "3c (Database) done; 3c2 — steps 10 + 11 and the test-data rules; then 3d".

- [ ] **Step 1: Write** the doc changes. `decisions.md` is in Ukrainian, like the existing blocks.
- [ ] **Step 2: Verify**
  - `npm test`, `npm run typecheck` and `app:e2e` pass.
  - Full harness: all PASS; SKIP only for Java 25.
- [ ] **Step 3: Commit** `docs: Database step; G9 re-check for plan 3c`.
