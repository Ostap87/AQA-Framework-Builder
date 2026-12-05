# AQA-Framework-Builder
Step-by-step wizard that builds a production-ready test automation framework: pick your goals, tools and patterns, then download a working Maven project with expert-curated, compatibility-checked libraries.

## Web app

The wizard runs in the browser. You choose the options step by step, fill in the project details and
download the generated Maven project as a ZIP file.

Requirements: Node.js `^22.18.0` or `>=24.3.0`.

```sh
npm install
npm run app:dev       # development server with live reload
npm run app:build     # production build into packages/app/dist
npm run app:preview   # serves the production build locally
```

What the app offers:

- **Step-by-step choices.** Each option shows its badges and a short summary; an unavailable option
  explains why and links to the step that fixes it.
- **Build.** The button stays disabled while the selection has problems; each problem is listed with a
  link to its step. The ZIP is byte-identical to the one the CLI produces for the same selection
  (`npm run fb -- generate --selection <file> --out <dir> --zip`).
- **Saved progress.** Your progress is kept in the browser's local storage.
- **Export, import and share.** Export the selection as JSON, import it again later, or copy a link
  that contains the selection. The exported file can be passed to the CLI as is (`--selection`). Both
  the app and the CLI also read a bare selection and a generated project's `framework-builder.json`.
- **Languages.** English and Ukrainian; the generated project is always in English.

What the generated project can use:

- **Runners.** JUnit 6 (default), JUnit 5 or TestNG.
- **Approaches** (step "Approach"). Classic (default); Cucumber (8.1.0 with JUnit 6 and TestNG, 7.34.9 with JUnit 5;
  with TestNG it is allowed with a ⚠, because `cucumber-testng` is deprecated for removal); Serenity BDD (5.4.2,
  JUnit 6 only; not available with Playwright or Selenide). Cucumber also writes `target/cucumber-report.html` and
  `target/cucumber.json`.
- **Web UI engines** (step "Web UI", multi-select). Playwright (default), Selenium WebDriver 4 and Selenide 7.19.3
  (on the same Selenium 4.54.0 line as Selenium). Playwright page objects use role-first locators
  (`getByLabel` / `getByRole`). With two or more engines the project gets a shared layer (`ui.UiEngine`,
  `ui.BrowserSession`, `ui.Ui`); the `ui.engine` key picks the engine (default: the first selected of Playwright,
  Selenium, Selenide), and Cucumber scenarios run on it (for example `-Dui.engine=selenide`).
- **Web extras.** WebDriverManager 6.4.1 (needs Selenium or Selenide; ⚠ with Serenity), Selenium-Jupiter 6.3.2
  (JUnit 6 and Selenium only) and stagehand 2.1.0 (⚠ deprecated, no release since 2022; needs Playwright). The
  extras are added as dependencies; WebDriverManager is also wired into the generated driver factories.
- **API** (step "API client"). JSON libraries: Jackson 2 (2.21.9), Jackson 3 (3.1.9) or Gson (2.15.0, deprecated:
  maintenance mode); only one per project. Clients: REST Assured (6.3.0 default, 7.0.0, 5.5.7; 5.5.7 needs Jackson 2
  or Gson), Java `HttpClient`, OkHttp 4.12.0, Retrofit (3.0.0 or 2.12.0; needs Jackson 2 or Gson, not Jackson 3),
  Playwright `APIRequestContext` (needs Playwright) and Karate 2.1.4 (JUnit 6 and Java 21+ only; not with Cucumber or
  Serenity). Without a JSON library the generated `User` is a plain record and there is no `Json` helper.
- **API extras.** REST Assured `json-schema-validator` (needs REST Assured), JsonUnit 6.4.1 (needs one JSON
  library) and Pact JVM 4.7.7 (JUnit 5 only; the example asserts on the body string and opts out of Pact telemetry).

- **Database** (step "Database", multi-select, optional; nothing is preselected). Access: JDBC, Spring JDBC 7.1.0
  (without Spring Boot), Jdbi 3.55.0, MyBatis 3.6.0, Hibernate (7.4.17.Final or 6.6.59.Final; 6.6 is LGPL) and a hidden
  HikariCP 7.1.0 pool that the access options bring. Drivers: PostgreSQL, MySQL (GPL-2.0 with the Universal FOSS Exception,
  marked restrictive), MariaDB, Oracle (`ojdbc17`, Oracle FUTC, marked restrictive), SQL Server, SQLite and H2. Migrations:
  Flyway 13.13.0 (or 12.11.0) or Liquibase 5.0.4 (FSL-1.1-ALv2, marked restrictive; 4.33.0 is Apache-2.0); one tool per
  project. Containers: Testcontainers 2.0.5 (or 1.21.4). NoSQL: MongoDB, Jedis (8.1.0 with `RedisClient`, 7.5.3 with
  `JedisPooled`) and Lettuce; one Redis client per project. A database project keeps the DB code in the one module (single-module) or gets the modules
  `framework-db` and `db-tests` (multi-module), an in-memory H2 demo database in the default environment (`db.url`, `db.user`,
  `db.password`), and `stage`/`prod` read `DB_URL`, `DB_USER` and `DB_PASSWORD` from the environment. `mongo.uri` and
  `redis.uri` are empty everywhere and are set through `MONGO_URI` / `REDIS_URI`. No
  database step definitions are generated for Cucumber.
- **Docker profile.** Container tests are tagged `docker`, run only with `-Pdocker` and are skipped when Docker is not
  available; smoke and default runs never start containers.

### Privacy

The app runs entirely in your browser; nothing you enter leaves it; no trackers. It has no analytics,
loads no external fonts or scripts, and sends no requests to other servers. Downloads are created in the
browser. An automated end-to-end check verifies that every request goes to the site that serves the app.

### Checks

```sh
npm test            # unit tests
npm run typecheck
npm run app:e2e     # end-to-end, accessibility (axe, WCAG 2.2 AA) and privacy checks in a browser
```

`npm run app:e2e` uses Playwright. On a machine without Playwright's browsers, run it against an
installed browser channel instead, for example Microsoft Edge: set `PW_CHANNEL=msedge`
(PowerShell: `$env:PW_CHANNEL='msedge'; npm run app:e2e`).

### Harness

The harness generates a project for every `harness/combos/*.json` and runs its smoke suite with the Maven
Wrapper (`npm run harness`, or `npm run harness -- <combo>`). A smoke run that executes no tests fails. A combo can
carry an `expect` block that the harness removes before generating:

```json
"expect": { "smokeTestsMin": 11, "smokeTestsMax": 11, "fullRunExceedsSmoke": true }
```

`fullRunExceedsSmoke` adds a run without the `smoke` profile, which must pass and execute more tests than the smoke
run. Web combos include `selenide-junit6-single`, `bdd-cucumber-selenide-testng-single`, `multi-web-junit6-multi`,
`bdd-cucumber-multiweb-testng-single`, `wdm-selenium-junit6-single` and `bdd-serenity-junit6-selenium-single`.

API combos include `api-only-multi`, `api-clients-junit6-multi`,
`api-jackson3-junit5-single`, `api-gson-testng-single`, `api-extras-junit5-single`, `api-extras-selenium-junit5-multi`,
`api-clients-selenium-gson-junit6-single`, `karate-junit6-single`,
`playwright-api-junit6-multi`, `bdd-cucumber-okhttp-junit6-single`, `bdd-cucumber-junit6-playwright-api-multi` and
`bdd-cucumber-testng-api-single`.

Database combos include `db-jdbc-junit6-single`, `db-jdbc-testng-multi`, `db-access-junit5-multi`,
`db-hibernate-junit6-single`, `db-liquibase-jdbi-testng-single`, `db-testcontainers-junit6-single`,
`db-api-testcontainers-junit5-multi` and `bdd-cucumber-db-junit6-single`.

`"docker": true` marks a combo with Testcontainers tests (tagged `docker`). The smoke run and the run without profile
must not run them; with `HARNESS_DOCKER=1` (a Docker daemon is needed; CI sets it on Linux only) the harness also runs
`test -Pdocker -Denv=dev`, which must execute at least one test. Without the variable it prints
`docker run skipped (HARNESS_DOCKER not set)`. Locally without Docker, `-Pdocker` reports the container tests as skipped.

Local workaround for Windows only: if a long combo name makes the module path exceed 260 characters (Surefire
cannot fork), set `HARNESS_OUT_DIR` to a short directory, for example
`$env:HARNESS_OUT_DIR='C:\h'; npm run harness`.

### Publishing to GitHub Pages

The `pages` workflow builds the app and deploys it to GitHub Pages on every push to `main` (it can also
be started by hand). One-time step for the repository owner: **Settings → Pages → Source: GitHub
Actions**. Until then the workflow cannot publish the site; the other workflows are not affected.
