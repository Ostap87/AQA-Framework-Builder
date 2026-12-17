# Research for plan 7i2: catalog tooling for npm

Probe run on 2026-12-14 (Windows 11, Node.js 24.24.0, npm 11) against the public npm registry
(`registry.npmjs.org`) and the downloads API (`api.npmjs.org`), with the packages of `catalog/typescript`
(catalogVersion 2026.12.9). The question: what `fb freshness`, `fb status` and `fb metrics` need from npm to do for the
TypeScript catalog what they do for the Java catalog with Maven Central, and what the harness needs to give the wizard a
build-time estimate.

## Registry endpoints

| Request | What it returns | Size (examples) | Used for |
|---|---|---|---|
| `GET /<name>` with `Accept: application/vnd.npm.install-v1+json` (abbreviated metadata) | `dist-tags`, `modified`, every version with `engines` and `deprecated` | knex 0.5 MB, @types/node 2.3 MB, drizzle-orm 2 MB, @playwright/test 5 MB | versions, pre-release, `latest`, engines, deprecation |
| `GET /<name>` (full metadata) | everything above plus `time` (publish date per version), `repository`, readme | knex 1.4 MB, @playwright/test 9.9 MB, @types/node 11.2 MB, drizzle-orm **64.8 MB (4 s)** | the release date of a candidate only (min-age rule G11) |
| `GET /<name>/<version>` | the manifest of one version: `repository`, `deprecated`, `engines` | a few KB | `fb status`, the repository of a package for `fb metrics` |
| `GET api.npmjs.org/downloads/point/last-week/<names>` | weekly downloads | – | `fb metrics` |

- Scoped names are encoded as `@scope%2Fname` in registry paths; the downloads API accepts `@scope/name` as well.
- The abbreviated metadata has no `time`: the publish date of a candidate needs the full document. The tool reads it
  only for a name that has a candidate newer than the catalog, once per name (drizzle-orm's 65 MB would otherwise be read on
  every run).
- Responses come through Cloudflare with `cache-control: max-age=300`.
- The downloads API answers several **unscoped** names in one request (comma list, up to 128); scoped names are
  answered one by one. Unknown names give a 404 with a JSON error body.
- **Rate limit:** about 70 concurrent per-package downloads requests produced HTTP 429 (Cloudflare HTML page,
  `retry-after: 0`). The client therefore sends unscoped names in bulk, scoped names one after another with a 500 ms
  pause, and retries 429 and 5xx with exponential backoff (1 s, 2 s, 4 s; `Retry-After` when larger). With that the
  real run of 72 packages passed without a 429. The registry itself did not throttle 6 parallel metadata requests.

## Version rules found in the catalog's packages

- **dist-tags:** `latest` is the stable line to follow. Other tags are pre-releases or maintenance lines:
  `@playwright/test` — `latest` 1.66.0, `next` 1.67.0-alpha-2026-12-14, `beta` 1.66.0-beta-…, an old `rc` 1.18.0-rc1;
  eslint — `latest` 10.17.0, `maintenance` 9.39.5, `next` 10.0.0-rc.2. A version above `latest` is never proposed
  unless the catalog already pins one above it.
- **Deliberate pre-release pin:** drizzle-orm and drizzle-kit are pinned to 1.0.0-rc.6 (R-T108) while `latest` is
  0.45.4 / 0.31.11. The registry also has snapshot builds such as `1.0.0-rc.5-ab785fc`: by SemVer precedence an
  alphanumeric identifier sorts **after** a numeric one, so `rc.5-ab785fc` is "newer" than `rc.6`. The first real dry
  run proposed exactly that downgrade; the rule now accepts only the next stage of the same pre-release (alpha < beta <
  rc with a numeric counter) or the stable release, never a lower line and never a snapshot.
- **engines.node:** @playwright/test, eslint, typescript-eslint and most tools declare `engines.node`; @types/node and
  many small packages declare nothing (treated as "supports every Node.js"). The catalog offers Node.js 22, 24 and 26
  (step `build`); a candidate whose `engines.node` drops a major the current version supports is reported, not applied.
- **@types/node** has a line per Node.js major (22.x, 24.x, 26.x): bumps stay inside the major of the catalog's version
  (the same line rule as Maven, R-P5).
- **Package managers:** `packageManager: pnpm@<v>` maps to the npm package `pnpm`, `yarn@<v>` to `@yarnpkg/cli-dist`
  (Yarn 4 is published there; the `yarn` package is Yarn 1). pnpm 11 declares `engines.node >=18`, @yarnpkg/cli-dist
  4.19.0 `>=18.12.0`.
- **Deprecation:** the registry marks a version (or every version) with a `deprecated` message, e.g. `request`. A
  deprecated version is never proposed; `fb status` reports a deprecated pinned version and a deprecated `latest`.
- **Repositories:** `repository` of the manifest is a URL (`git+https://github.com/owner/name.git`), a shorthand
  (`github:owner/name`, `owner/name`) or an object with `url` and `directory` (monorepos such as typescript-eslint).
  All 72 packages of the catalog resolve to a GitHub repository.

## Cross-check of the dry run with `npm view` (2026-12-14)

The tool's dry run (`fb freshness --catalog catalog/typescript`) proposed 2 bumps and held back 4 younger than 3 days.
`npm view` gave the same `latest`: `@playwright/test` 1.66.0 (catalog 1.65.2), eslint 10.17.0 (catalog 10.16.0).
drizzle-orm stayed on 1.0.0-rc.6 (no rc.7 or 1.0.0 published). The full figures are in the report of plan 7i2.

## Metrics

`fb metrics` for the TypeScript catalog: the repositories named by options (`githubRepo`) plus the repository of every
package of the catalog (from its manifest), and the weekly downloads of every package. The real run wrote 51
repositories and 72 packages; examples: @playwright/test 145,264,124 downloads a week, knex 7,497,228;
microsoft/playwright 102,506 stars. One repository was renamed on GitHub (ladjs/supertest → forwardemail/supertest; `fb status` reports it).

## Build time

The harness measures, for every PASS TypeScript combo, the package manager's `install` and the first `test:smoke` run
(`nodeTiming` in `timings.json`). `harness/build-times.mjs --language typescript` turns them into levels per complexity
and per package manager, as for Java (Maven/Gradle build plus smoke).

## Decision

npm registry support inside the existing tools, chosen by the data of an option (`packages` and `packageManager` →
npm, `artifacts` → Maven), never by option ids; no new dependencies (SemVer and range checks are implemented in
`packages/cli/src/freshness/semver.ts`). Decisions R-T600…R-T612 in `docs/decisions.md`.
