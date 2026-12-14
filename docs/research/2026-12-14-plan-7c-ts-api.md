# Plan 7c research: API clients, contract tests and OpenAPI types for TypeScript projects

Date: 2026-12-14. Plan: `docs/superpowers/plans/2026-12-14-plan-7c-ts-api.md`. Versions from the npm registry
(`npm view <package> version`) on the day; no pre-releases. Scope: the API row of the user-approved parity list.

## 1. Java feature → TypeScript analog (this stage)

| Java (step `api`) | TypeScript (7c) | Notes |
|---|---|---|
| java.net.http.HttpClient (JDK) | `fetch` (Node.js, built in) | No package; `AbortSignal.timeout` instead of a client timeout. |
| REST Assured (fluent given/when/then) | PactumJS 3.9.1 | The closest fluent REST testing DSL in JavaScript (`spec().get().expectStatus()`). |
| OkHttp / Retrofit | Axios (7a), Supertest 7.3.2 | Supertest: the HTTP assertion library of the Node ecosystem (`request(url).get().expect(200)`). |
| Pact JVM consumer | Pact JS 17.1.4 (`@pact-foundation/pact`) | The same Pact specification V4 and the same pact file format. |
| (none; the Java catalog has no OpenAPI option) | openapi-typescript 7.13.0 + openapi-fetch 0.17.0 | Types generated from an OpenAPI 3 spec and a client typed by them. |
| Karate, Jackson, Gson | — | Karate runs on the JVM only; JSON is built into JavaScript. |

Weekly downloads (npm, on the day): Supertest 29.4 M, openapi-typescript 20.1 M, openapi-fetch 20.0 M, Pact JS
0.98 M, PactumJS 0.11 M. Considered and not chosen for OpenAPI: `@hey-api/openapi-ts` 0.99 (supports TypeScript 6, but
0.x with breaking changes in minor releases) and orval (generates a whole client per operation, heavier to read).

## 2. Lab results (Windows, Node.js 24.24.0, npm 11.21.3, TypeScript 6.0.3, Playwright Test 1.65.2)

A generated `ts-defaults-node24-single` project with the five clients: one spec each under `tests/api`, run against
the demo service with `DEMO_SUT=true`. All 12 tests pass (with the request-fixture examples), `tsc --noEmit` is clean.

- **fetch:** `new URL(path, base + '/')` keeps the `/api` prefix of the base URL; the body is parsed only when not
  empty (the 204 of DELETE has none).
- **Supertest:** `request(baseUrl)` with a URL string works against a running server (no app object needed);
  `@types/supertest` 7.2.1 types it.
- **PactumJS:** default import `pactum` under ESM works; `request.setBaseUrl` and `setDefaultTimeout` are global, so
  the helper sets them once per worker. Ships its own types.
- **Pact JS:** `PactV4().addInteraction().given().uponReceiving().withRequest().willRespondWith().executeTest()`
  starts the Rust mock server on a free port; the pact file `<consumer>-<provider>.json` is written to the `dir`
  option. The native core comes as an optional dependency per platform (`@pact-foundation/pact-core-windows-x64`
  and others), no build step. It requires Node.js 22 or newer (`engines`), which every Node option satisfies.
- **openapi-typescript:** `openapi-typescript <spec> -o <file>` writes LF line endings (matches `.gitattributes`);
  `--check` exits 1 with "Generated types are not up-to-date!" when the file differs, 0 otherwise. The output uses
  four spaces and double quotes, so Prettier and ESLint must skip it.
- **openapi-fetch:** `createClient<paths>({ baseUrl })`; `GET('/users/{id}', { params: { path: { id } } })` returns
  `{ data, error, response }` typed per status.

## 3. Installation findings

- **openapi-typescript declares the peer `typescript ^5.x`**, the project pins TypeScript 6.0.3:
  - npm 11 fails (`ERESOLVE`). `"overrides": { "openapi-typescript": { "typescript": "$typescript" } }` in
    `package.json` accepts the project's TypeScript (`$typescript` follows the root dependency). Source:
    https://docs.npmjs.com/cli/configuring-npm/package-json#overrides.
  - pnpm 12.29 installs and warns (`pnpm peers check` fails). `overrides: { 'openapi-typescript>typescript:peer':
    6.0.3 }` in `pnpm-workspace.yaml` replaces the peer range; `peerDependencyRules` is deprecated (pnpm 13 drops it).
    Source: https://pnpm.io/settings/dependency-resolution#overriding-peer-dependencies.
  - Yarn 4.19 installs and warns (YN0060). It has no setting that replaces a peer range (`packageExtensions` only
    adds fields, YN0069), so the warning stays; it does not fail the install.
  - The generator works: openapi-typescript 7.13.0 runs on TypeScript 6.0.3 (only the type printer is used).
- **`@scarf/scarf`** (a dependency of Pact JS) has a `postinstall` that sends install analytics:
  - npm 11.21 blocks dependency install scripts by default and warns about each one not covered by `allowScripts`;
    `"allowScripts": { "@scarf/scarf": false }` records the denial. Source: npm `install-scripts` documentation.
  - pnpm 12 fails the install (`ERR_PNPM_IGNORED_BUILDS`, `strictDepBuilds` is the default) until each build is
    ruled on: `allowBuilds: { '@scarf/scarf': false }` in `pnpm-workspace.yaml`. Source: https://pnpm.io/settings/build.
  - Yarn 4.19 runs no dependency build scripts here (YN0004 lists them), nothing to add.
- `pnpm-workspace.yaml` holds settings even without `packages` (a single project): pnpm reads it as the root
  project's configuration.

## 4. Where the files go

- Pact writes `pacts/` at the project root (as Java's `target/pacts`): git-ignored, and `pacts` becomes a reserved
  module name like the other output folders (R-T54).
- The OpenAPI spec lives next to the generated types (`src/api/openapi/users.yaml`, `schema.d.ts`), so in a
  multi-module project it belongs to the API framework module; the scripts name the placed paths.
