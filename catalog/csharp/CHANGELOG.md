# Changelog: C# catalog

All notable changes to the C# catalog of AQA Framework Builder (`catalog/csharp`), newest first. The
format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar
versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records
its catalog version in `framework-builder.json`.

Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status
and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are
described by the summaries and notes only.

Generated from `changelog.yaml` (which also has the Ukrainian texts) by `npm run catalog:changelog`; do not
edit this file by hand.

## 2026.12.1 - 2026-12-22

C# (.NET 10) joins as the fourth language: NUnit, Playwright, RestSharp and 22 more options in a single test project, with the starter minimal (plan 10a). _(plan 10a)_

- Every NuGet package the catalog offers has a permissive open-source licence; packages with a commercial, non-commercial or proprietary licence (FluentAssertions, NBomber, EPPlus, Moq and others) are never offered, and the harness audits the licences of the whole resolved package graph.
- The wizard shows the NuGet packages of an option in the comparison table and the summary and counts them in the complexity estimate (C#: Lean up to 18 points, Moderate up to 45; temporary limits until the catalog has domain presets).

### Added

- Wizard step `api`.
- Wizard step `approach`.
- Wizard step `assertions`.
- Wizard step `browsers`.
- Wizard step `build`.
- Wizard step `ci`.
- Wizard step `config`.
- Wizard step `data`.
- Wizard step `infrastructure`.
- Wizard step `learning`.
- Wizard step `logging`.
- Wizard step `patterns`.
- Wizard step `quality`.
- Wizard step `reports`.
- Wizard step `runner`.
- Wizard step `vcs`.
- Wizard step `web`.
- Starter `minimal`.
- **Architecture decision records (ADRs)** (`adr`), step `patterns`: n/a.
- **AGENTS.md (instructions for AI coding agents)** (`agents-md`), step `patterns`: n/a.
- **Allure Report (Allure.NUnit)** (`allure`), step `reports`: 2.15.0.
- **AwesomeAssertions** (`awesome-assertions`), step `assertions`: 9.6.0.
- **Bogus** (`bogus`), step `data`: 35.6.5.
- **Chromium / Chrome** (`chrome`), step `browsers`: n/a.
- **Classic tests** (`classic`), step `approach`: n/a.
- **JSON test data files** (`data-json`), step `data`: n/a.
- **Docker (Dockerfile + Compose)** (`docker`), step `infrastructure`: n/a.
- **.NET 10 (LTS)** (`dotnet-10`), step `build`: 10.
- **dotnet format** (`dotnet-format`), step `quality`: n/a.
- **DotNetEnv (.env files)** (`dotnetenv`), step `config`: 3.2.0.
- **Microsoft Edge** (`edge`), step `browsers`: n/a.
- **Firefox (Playwright)** (`firefox`), step `browsers`: n/a.
- **GitHub** (`github`), step `vcs`: n/a.
- **GitHub Actions** (`github-actions`), step `ci`: n/a.
- **Microsoft.Extensions.Configuration** (`ms-configuration`), step `config`: 11.0.1.
- **NUnit** (`nunit`), step `runner`: 4.6.1.
- **Playwright for .NET** (`playwright`), step `web`: 1.66.1.
- **Playwright API (APIRequestContext)** (`playwright-api`), step `api`: 1.66.1.
- **RestSharp** (`restsharp`), step `api`: 114.1.0.
- **Serilog** (`serilog`), step `logging`: 4.4.2.
- **Tutorial in English** (`tutorial-en`), step `learning`: n/a.
- **Tutorial in Ukrainian** (`tutorial-uk`), step `learning`: n/a.
- **WebKit (Playwright)** (`webkit`), step `browsers`: n/a.
