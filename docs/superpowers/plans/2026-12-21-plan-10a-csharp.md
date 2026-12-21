# Plan 10a: fourth language: C# (.NET) foundation and starter `minimal`

**Goal:** C# is the fourth language of the generator: a .NET 10 solution with one NUnit 4 test project, Playwright for
.NET (web and API), selectable in the wizard and the CLI. Java, TypeScript and Python output stay byte-identical for
every existing combo.

**Architecture:** the multi-language core is reused: `catalog/csharp/`, `templates/csharp/`,
`Selection.language: 'csharp'`, and `generate()` dispatches to `packages/generator/src/csharp/generate-cs.ts`. NuGet
packages are `VersionVariant.nuget: [{ id, version }]`; the engine validates them against the deny-list of
`packages/engine/src/nuget.ts`. The generator builds `global.json`, `Directory.Packages.props` (Central Package
Management), the `.csproj` and the `.slnx` in code; the rest comes from Handlebars templates.

**Spike:** `docs/research/2026-12-21-csharp-spike.md`.

## Global constraints

- `packages/engine` and `packages/generator` stay pure; no C# option id in engine, CLI or app logic.
- Java, TypeScript and Python byte-identity for every existing combo (`harness/compare-trees.mjs`).
- Every C# option YAML: `summary`/`details` in `en` and `uk`, `verifiedAt`, `sourceUrls`, `license`, `pricing`,
  `artifacts: []`, `nuget` with exact ids; only packages of the licence policy.
- Generated files: UTF-8 without BOM, LF, an `.editorconfig` always; the code builds with `-warnaserror` on `net10.0`
  and `net11.0` and passes `dotnet format --verify-no-changes`.

## Tasks

1. Engine: `Language` `csharp`, `nuget` variants, deny-list, validation (commit `engine`).
2. Catalog `catalog/csharp/`: 25 options, the steps with the built-in patterns (3.18), the starter `minimal`, the
   `catalogVersion` and the changelog.
3. Generator `packages/generator/src/csharp/`: layout (single), `global.json` (`test.runner: VSTest`),
   `Directory.Packages.props`, `.csproj`, `.slnx`, `runner-attrs.ts` (parallelism, retries); templates
   `templates/csharp/`; generator tests (BOM/LF, CPM, sorting, R-C25, R-C29, R-C30, patterns).
4. Harness: `harness/csharp-combo.mjs` (pure helpers), `harness/nuget-licence-audit.mjs`, `runCsharpCombo` in
   `run-harness.mjs` (restore, build `-warnaserror`, `dotnet format --verify-no-changes`, licence audit, smoke and
   full runs counted from the JUnit XML, Allure check, Docker), 11 `cs-*` combos and their tests.
5. CLI and app: `--language csharp`; `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` refuse C# until plan
   10i (NuGet); the wizard picks C# from the catalog title.
6. CI: three harness shards per OS, `actions/setup-dotnet`, NuGet and Playwright browser caches keyed by the catalog
   and the Playwright version.
7. Docs: README (languages, "Picking C#"), CONTRIBUTING en/uk, this plan and the spike report.

## Combos

`cs-defaults-single`, `cs-starter-minimal-single`, `cs-allure-single`, `cs-browsers-chrome-firefox-single`,
`cs-docker-single`, `cs-format-quality-single`, `cs-playwright-api-single`, `cs-tutorial-en-agents-md-single`,
`cs-tutorial-uk-data-json-single`, `cs-webkit-edge-single`, `cs-no-examples-single`.

## Deviations from the C# plan

- Single structure only; `multi`, other runners, VCS and CI systems come in 10b.
- `retries` is 0 in the catalog defaults; `runner-attrs.ts` supports N.
- The catalog starts at the scheme of the other catalogs (2026.12.1, 2026-12-21) with an initial changelog entry,
  because catalog validation requires one; the version is final at publish.
- DotNetEnv's `Microsoft.Extensions.Configuration` dependency is pinned to 11.0.1 for the licence audit.
- Serilog logs through `Serilog.Extensions.Logging` without a direct `Microsoft.Extensions.Logging` reference.
- The harness downloads Firefox and WebKit only on CI or with `HARNESS_PLAYWRIGHT_INSTALL=1`; locally the Chromium
  runs use `PW_CHANNEL=msedge`.
- `cs-no-examples-single` expects 0 tests (the empty `<testsuites />` report counts 0); the Allure check runs only
  when tests ran.
- CI installs the SDK with `dotnet-version: 10.0.x` (the repository has no `global.json`) and writes
  `dotnet --version` to the job summary; the harness logs the SDK of every C# combo. The NuGet cache key hashes
  `catalog/csharp/**/*.yaml`; the browsers key adds the shard. Only a push to the default branch saves the caches
  (shard 1 the NuGet one, every shard that downloaded browsers its own); pull requests only restore them.
