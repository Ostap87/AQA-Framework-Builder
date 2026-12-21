# C# (.NET) spike 10-0 (2026-12-21)

Summary of the spike that preceded plan 10a, of its independent QA check and of the expert review, with the QA
corrections applied. The spike projects were throw-away; the numbers below are what plan 10a builds on.

## Environment

Windows 11, portable .NET SDKs 10.0.405 and 11.0.101 (`DOTNET_ROOT` without an installer), Microsoft Edge (Playwright's
`msedge` channel, no `playwright install`), NuGet packages in a fresh `NUGET_PACKAGES` folder.

## Verdicts

| Area | Verdict | Notes |
|---|---|---|
| SDKs 10.0.405 / 11.0.101 | pass | `net10.0` and `net11.0` both build every library below |
| NUnit 4.6.1 (and 5.0.0) + NUnit3TestAdapter 6.4.0 + Microsoft.Playwright.NUnit 1.66.1 | pass | Edge channel; Allure.NUnit 2.15.0 writes `allure-results`; JunitXml.TestLogger 8.1.0 and TRX both written |
| `[Retry]` | pass | NUnit repeats only assertion failures; browser and network exceptions need `[Retry]` with exception types (R-C30) |
| xUnit v3 and MSTest 4 | pass with corrections | `xunit.v3` 4.x defaults to the Microsoft Testing Platform and fails under `dotnet test` (VSTest) on SDK 10 (use `xunit.v3.mtp-off` or `global.json` `test.runner`); the `MSTest` metapackage pulls the proprietary `Microsoft.Testing.Extensions.CodeCoverage` |
| Smoke filter | pass | `--filter "Category=Smoke"` (NUnit); `Category=Smoke|TestCategory=Smoke` covers all three runners |
| Central Package Management + `global.json` + `.slnx` | pass | `dotnet new sln` in SDK 10 writes `.slnx` |
| `PW_CHANNEL` | pass with correction | run settings files do not expand `%PW_CHANNEL%`; the channel goes through MSBuild (`VSTestCLIRunSettings` in `Directory.Build.props`) |
| Libraries on net10.0 / net11.0 | pass with correction | NU1510 on net11.0 for a direct `Microsoft.Extensions.Options` reference: never reference a package of the shared framework (R-C29) |
| `dotnet format`, BOM, LF | pass with correction | without `.editorconfig` the formatter writes CRLF into changed lines; `dotnet new` writes CRLF and BOMs; the generator writes LF without BOM and an `.editorconfig` always |
| Licences | pass | policy by exact NuGet id; several packages carry a licence file instead of an SPDX expression, so the audit hashes the known texts |
| Time and cache | pass | warm `dotnet test` 17-26 s per project; Microsoft.Playwright is a 231 MB nupkg (about 921 MB in the packages folder, drivers for every OS) plus about 0.3 GB of NuGet HTTP cache |

## Surprises

1. `xunit.v3` 4.x runs on the Microsoft Testing Platform by default: a hard error under `dotnet test` with VSTest.
2. The `MSTest` metapackage depends on `Microsoft.Testing.Extensions.CodeCoverage` (Microsoft Software License);
   `Microsoft.CodeCoverage` (MIT) is a different package and is fine.
3. ReportPortal.NUnit 4.9.0 does not load with NUnit3TestAdapter 6.x without a copy workaround (issue #100), and fails
   the run when it loads without a configuration.
4. Run settings do not expand environment variables.
5. `dotnet format` without `.editorconfig` mixes CRLF into LF files.
6. The Playwright package is large; CI caches the packages folder and the browsers separately.
7. NU1510 on net11.0 for packages of the shared framework.
8. The native `SQLite` package (public domain) appears only on net11 through SQLitePCLRaw 3.x.

## QA corrections (applied)

- An aborted test host exits with `-1` (4294967295 on Windows): the harness fails every non-zero exit code.
- VSTest exits 0 when the filter finds no test: the harness counts the tests of the JUnit reports and fails a run with
  0 tests unless the combo expects none.
- Allure results are written only for classes with `[AllureNUnit]`: the generated `BaseTest` carries it, so every
  descendant reports.
- Warm run times widened to 17-26 s; the NuGet HTTP cache is counted in the disk estimate.

## Expert review (applied in plan 10a)

- `global.json` sets `test.runner: VSTest` explicitly, `rollForward: latestFeature` from the `x.0.100` band.
- Parallelism (`[Parallelizable(ParallelScope.Self)]` on every test class) and retries follow Playwright for .NET's
  documentation (generator helper `runner-attrs.ts`).
- `BaseTest : PageTest` overrides `ContextOptions()` from the settings; the configuration is a thread-safe `Lazy`
  singleton (`appsettings.json` -> `appsettings.{env}.json` -> `.env` -> environment variables).
- Analyzer policy: `AnalysisLevel latest-recommended` as warnings, CI builds with `-warnaserror`; logging through
  `[LoggerMessage]` source-generated methods.
- `.runsettings` never hard-codes the channel; `ReqnrollUseIntermediateOutputPathForCodeBehind` in
  `Directory.Build.props`.
- The licence audit allows a licence file only by the SHA-256 of its known text and an exact package id.
- CI cache keys include the Playwright version.
- The IDE versions that open `.slnx` (Visual Studio 2022 17.13+ or 2026, Rider 2024.3+, VS Code with C# Dev Kit) are in
  the generated README; they were not re-verified in the spike.
