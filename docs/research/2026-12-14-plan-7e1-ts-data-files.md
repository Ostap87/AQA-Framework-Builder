# Research for plan 7e1: test data files and factories for the TypeScript `data` step

Probe run on 2026-12-14 (Windows 11, Node.js 24, 22 and 26 through fnm; npm 11, pnpm 12 and Yarn 4 through Corepack):
four generated projects (npm single with Faker and pino, Yarn 4 `multi` on Node.js 22 without Faker, pnpm single with
Excel only, single without examples) ran `typecheck`, `lint`, `format:check`, `test` and `test:smoke`. Java has the same
four data-file options (`data-json`, `data-yaml`, `data-csv`, `data-excel`: Jackson/Gson, Jackson YAML, OpenCSV and
Apache POI) and the factories EasyRandom and Instancio; the TypeScript options keep the Java ids.

## Packages (registry data of 2026-12-14)

| Package | Version | Published | License | Weekly downloads | Dependencies | Install scripts | Notes |
|---|---|---|---|---|---|---|---|
| yaml | 2.9.1 | 2026-09-11 | ISC | 345 M | none | none | YAML 1.2 and 1.1, own types |
| csv-parse | 7.0.3 | 2026-09-25 | MIT | 30.8 M | none | none | ESM; `csv-parse/sync` parses a string at once |
| read-excel-file | **9.3.26** (latest 9.3.28) | 2026-12-11 | MIT | 7.1 M | fflate, saxen, unzipper-esm, worker-f | none | ESM; `read-excel-file/node` reads a path |
| fflate | 0.8.4 | 2026-12-07 | MIT | 184.6 M | none | none | Already a dependency of read-excel-file |
| fishery | 2.4.0 | 2025-12-08 | MIT | 1.5 M | lodash.mergewith | none | Own types; `Factory.define<T, I>` |

JSON needs no package: `JSON.parse` of `readFileSync`.

## Alternatives not chosen

| Package | Version (date) | Weekly downloads | Why not |
|---|---|---|---|
| js-yaml | 5.6.0 (2026-12-09) | 438.6 M | Fine, but `yaml` has no dependency, keeps YAML 1.2 by default and ships its own types; the choice is not visible in the generated API |
| papaparse | 5.7.2 (2026-12-14) | 29.0 M | Browser-oriented API, no types in the package (`@types/papaparse` needed) |
| csv-parser | 3.2.1 (2026-05-07) | 4.8 M | Stream API only; a test reads a small file at once |
| exceljs | 4.4.0 (**2023-10-19**) | 31.5 M | No release for over three years; nine dependencies (archiver, unzipper, tmp, uuid 8 …) with deprecation warnings |
| xlsx (SheetJS) | 0.18.5 (**2022-03-24**) | 14.5 M | The npm package is frozen with known advisories (prototype pollution CVE-2023-30533, ReDoS CVE-2024-22363); fixed builds come only from cdn.sheetjs.com, not from the registry |
| node-xlsx | 0.25.0 (2026-11-09) | 0.7 M | A wrapper over a bundled SheetJS |
| factory.ts | 1.4.2 (2024-10-13) | 0.3 M | Smaller, less active; no transient parameters |
| rosie | 2.1.1 (2023-11-11) | 0.7 M | No types |
| @mswjs/data | 0.16.2 (2024-09-09) | 0.2 M | A mock database with queries, not object factories; 13 dependencies |
| interface-forge | 2.8.1 (2026-11-14) | 6.6 k | Young; Faker as a hard dependency |

## Findings

- **Release-age gate.** read-excel-file 9.3.28 was published on 2026-12-14. Yarn 4 in the generated project quarantined it, and
  pnpm 12 added it to `minimumReleaseAgeExclude` by itself. The catalog takes 9.3.26 (2026-12-11), as the
  freshness rule G11 (`--min-age-days 3`) would.
- **No binary workbook in the repository.** read-excel-file only reads. Shipping a committed `users.xlsx` would add a binary
  template, and the generator would have to copy it byte for byte. Instead `writeWorkbook` builds a one-sheet `.xlsx` (content types, rels,
  workbook, sheet with `inlineStr` cells) with fflate's `zipSync` in under 60 lines. The example writes the workbook to
  `test.info().outputPath()` and reads it back, so the round trip proves both. Opening the file in Excel itself was
  not checked.
- **Header cells.** read-excel-file returns the header row as the first row; the reader maps columns by the trimmed,
  lower-cased header text, so `Email` and ` email ` both work and the column order does not matter.
- **Errors.** `readFileSync` of a missing file throws `ENOENT` with the bare path. The reader rethrows
  `Test data file not found: <absolute path>` with `{ cause }`, because ESLint 10's `preserve-caught-error` requires the cause. A user without
  `id`, `name` or `email` fails with the file and the user's number; a file that is not a list or unparsable JSON fails
  with the path.
- **Playwright lint.** `playwright/expect-expect` needs `expect` in the test body. Helpers that wrap `expect` are reported, so the
  spec compares each row with a module-level `expect.objectContaining` matcher through `toMatchObject`.
- **Fishery without Faker.** `Factory.define<User>(({ sequence }) => …)` gives distinct values per build. With Faker,
  `newUser()` of plan 7a is the default. Ids are prefixed with `env.runId` and 8 random hex characters of the worker
  process, so two workers never build the same id. `env.runId` therefore exists with Faker or Fishery.
- **Multi-module placement.** The readers and factories live in `framework/framework-core/src/data/`, the specs in
  `framework/framework-core/tests/data/`. `testdata/` stays at the project root, so the data is one folder per environment
  for every module, and `TEST_DATA_DIR` climbs four levels from the core module.

## Test counts of the probe projects

| Project | Full run | Smoke |
|---|---|---|
| npm single, Faker + all four formats + Fishery + pino | 22 | 15 |
| Yarn `multi`, Node.js 22, all four formats + Fishery, no Faker | 23 | 15 |
| pnpm single, Excel only | 9 | 5 |
| single without examples (Faker, JSON, CSV, Excel, Fishery) | 0 | 0 |

The data-file spec gives one smoke test per user and format (3 × 3 text formats), one Excel smoke test and one test of a
missing file. The Fishery spec gives one smoke test and three more.
