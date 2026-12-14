# Research for plan 7e2: configuration layers and winston for TypeScript

Probe run on 2026-12-14 (Windows 11, Node.js 24 and 22 through fnm; npm 11 and Yarn 4 through Corepack): three
generated projects (npm single with winston, dotenv, node-config, envalid and Faker; npm single without examples with
pino, dotenv, convict and envalid; Yarn 4 `multi` on Node.js 22 with winston, convict, envalid and the data files) ran
`typecheck`, `lint`, `format:check`, `test` and `test:smoke`. Java has the configuration options dotenv, Owner,
Typesafe Config and SmallRye Config, and the logging options SLF4J + Logback and Log4j 2. Owner and SmallRye bind a
typed interface to property sources; the TypeScript analog of the typed binding is `src/config/env.ts` itself, and the
analogs of the sources and the checks are the options below.

## Packages (registry data of 2026-12-14)

| Package | Version | Published | License | Weekly downloads | Dependencies | Notes |
|---|---|---|---|---|---|---|
| winston | 3.19.0 | 2025-12-07 | MIT | 40.8 M | 11 (logform, winston-transport, …) | Own types; transports, formats |
| envalid | 9.0.0 | 2026-10-23 | MIT | 1.1 M | none | Own types; `cleanEnv` with a custom reporter |
| config (node-config) | 5.0.1 | 2026-08-18 | MIT | 2.2 M | json5 | Own types; ESM build loaded through `require(esm)` |
| convict | 6.2.5 | 2026-03-19 | Apache-2.0 | 2.0 M | lodash.clonedeep, yargs-parser | Types in `@types/convict` 6.1.6 |

## Alternatives not chosen

| Package | Version (date) | Weekly downloads | Why not |
|---|---|---|---|
| zod | 4.6.7 (2026-10-12) | 481.6 M | A general schema library; the generated `env.ts` would hand-write what envalid gives (optional URL, port, choices, one error for all variables). A project that already uses Zod can swap it in |
| @t3-oss/env-core | 0.13.11 (2026-03-22) | 6.1 M | Built for client/server split of web apps (prefixes, runtimeEnv); still 0.x |
| env-var | 8.0.0 (2026-12-07) | 1.6 M | Reports one variable at a time; 8.0.0 is a week old |
| nconf | 0.13.0 (2025-04-14) | 1.5 M | Hierarchy of sources like node-config, but older API (yargs, async) and no types in the package |
| dotenv-flow | 4.1.0 (2023-12-26) | 2.3 M | `.env.<env>` cascades that dotenv already covers in `env.ts`; no release for three years |
| cosmiconfig | 10.0.1 (2026-08-30) | 185.8 M | Finds a tool's config file; no environments, no schema |
| log4js | 6.9.1 (2023-03-08) | 9.4 M | No release for over three years |
| bunyan | 1.8.15 (2021-01-08) | 6.2 M | Unmaintained; depends on moment and dtrace-provider |
| tslog | 5.5.1 (2026-12-10) | 1.7 M | Pretty console logs, fewer transports; younger than the three-day release-age gate |
| consola | 3.4.2 (2025-03-18) | 68.4 M | A CLI console reporter, not a structured logger |
| loglevel | 1.9.2 (2024-09-06) | 37.7 M | Browser-first, no structured output |

## Findings

- **Lookup order.** A setting is read from the environment variable, then `.env.<env>` (dotenv loads it into
  `process.env` and never overrides a set variable), then `config/<env>.json` (node-config or convict), then the
  default of `env.ts`. The file layer is read in `read()` after `process.env`, so CI and a developer can still override
  any value. With a file layer
  `.env.<env>` keeps only `APP_USERNAME` and `APP_PASSWORD`, so a value is not declared in two places.
- **node-config is a singleton read at load.** It takes `NODE_CONFIG_DIR` and `NODE_CONFIG_ENV` when it is first
  loaded, so `env.ts` sets both (and `SUPPRESS_NO_CONFIG_WARNING`) before `createRequire(import.meta.url)('config')`.
  `config` 5.0.1 ships `lib/config.js` as `require('./config.mjs').default`, which needs `require(esm)` (Node.js
  20.19+/22.12+) — the same floor as the package. The directory is resolved from `import.meta.dirname`, so a test run
  from another folder (a module of a multi-module project) finds `config/` at the project root.
- **convict reads only the file.** `convict(schema, { env: {}, args: [] })` stops convict reading `process.env` and the
  Playwright command line (which it would parse with yargs-parser), so the order above holds. Every key is
  `nullable` with `default: null`, which tells "not in the file" from a value. `validate({ allowed: 'strict' })` fails
  on an unknown key (`configuration param 'baseURl' not declared in the schema`) and on a wrong format
  (`demoSutPort: ports must be within range 0 - 65535`).
- **envalid without `process.exit`.** The default reporter prints and exits the process; a custom reporter throws one
  `Invalid environment variables: K (message); …` with every wrong variable, which Playwright shows as the error of the
  config. `default: undefined` makes a variable optional. `bool()` accepts `1`, `yes` and `on`, while `env.ts` compares
  with `'true'`, so `DEMO_SUT` uses `str({ choices: ['true', 'false'] })`. `LOG_LEVEL` uses the levels of the chosen
  logger. Blank values are left out, so an empty `BASE_URL=` in `.env.<env>` still falls back to the default.
- **winston loses lines on exit.** The File transport writes asynchronously, and a Playwright worker exits before the
  last lines are flushed. A Stream transport over a `Writable` that calls `fs.writeSync` writes every line at once, as
  pino's `sync` destination does. The console output is JSON as well, so the two loggers look the same in CI.
- **One Logger API.** `logger`, `componentLogger(name)` and `child` keep the signatures of the pino option, so
  `ApiClient`, `BasePage` and the fixtures switch logger through `has.logging` and need no per-logger code.

## Test counts of the probe projects

| Project | Full run | Smoke |
|---|---|---|
| npm single: winston, dotenv, node-config, envalid, Faker | 7 | 4 |
| npm single without examples: pino, dotenv, convict, envalid | 0 | 0 |
| Yarn `multi`, Node.js 22: winston, convict, envalid, data files and Fishery | 24 | 15 |
