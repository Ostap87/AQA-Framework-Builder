# C# for beginners: from the wizard to your first test

[Українською](csharp-beginner.uk.md)

This guide takes you from an empty folder to a green run and a test of your own. You need to know a little C#; no test
automation experience is needed. The generated project has its own, more detailed guide when you choose a tutorial (step 1).

## 0. What to install

- **.NET 10 SDK**: <https://dotnet.microsoft.com/download>. Check it with `dotnet --list-sdks`: one line starts with `10.0.`.
- **Microsoft Edge or Google Chrome**, or **PowerShell 7** (`pwsh`) to download the browsers of Playwright. A project
  without web tests needs neither.
- An editor for .NET 10: Visual Studio 2026 (18.0 or later), Rider 2025.3 or later, or VS Code with C# Dev Kit. Visual Studio
  2022 cannot target .NET 10.
- **Docker** only when you choose options that start containers. A plain
  `dotnet test` always leaves these tests out; run them with `dotnet test --filter Category=Docker`.

## 1. Build a project in the wizard

1. Choose **C#** in the header.
2. Choose a tutorial on the first step ("Tutorial in English"): the project gets a `TUTORIAL.md` about the tools you chose, with
   exercises and solutions.
3. Take a starter instead of answering every step:

   | You want to test | Starter |
   |---|---|
   | A web page and its API | Web UI + API (the default) |
   | An API only, no browser | API only |
   | As little as possible, to look around | Minimal |
   | With scenarios in plain language | BDD with Reqnroll |

4. Or turn on **Simple mode** above the step list: only the ten key steps stay in it.
5. On the last step give the project a name and download the ZIP.

## 2. First run

Unpack the ZIP and open a terminal in the folder with the `.slnx` file.

```powershell
dotnet build
```

The first build downloads the NuGet packages, so it takes longer. For web tests use the installed browser, no download needed:

```powershell
$env:PW_CHANNEL = 'msedge'
```

(In bash: `export PW_CHANNEL=msedge`; for Google Chrome the value is `chrome`.) Now the quick tests, then all of them:

```powershell
dotnet test --filter Category=Smoke
```

```powershell
dotnet test
```

With MSTest the filter is `TestCategory=Smoke`. A green run ends with `Passed!` and the counts. Web and API tests open a
small demo application the run starts by itself, so nothing depends on the internet or on your product yet. The Minimal starter
has no such application: its tests check only the configuration and the test data.

## 3. Where to look first

| What | Where |
|---|---|
| Versions of all packages | `Directory.Packages.props` |
| Addresses and settings per environment | `appsettings.json`, `appsettings.<ENV>.json` |
| Tests | `Tests/` of the test project |
| Page objects: locators and actions of one page (web tests) | `Pages/` |
| API clients (API tests) | `Api/` |
| Scenarios and their steps (BDD with Reqnroll) | `Features/`, `StepDefinitions/`, `Hooks/` |
| Reports of the last run | `TestResults/` |

With the multi-project structure the shared code is in `src/<Name>.Framework` and the tests are in one or more projects under `tests/`.

## 4. Your first test

Add `MyFirstTests.cs` to the `Tests/` folder of a test project (NUnit, the default runner). Replace `MyProject` with the
name of your solution:

```csharp
using MyProject.Config;

namespace MyProject.Tests;

public sealed class MyFirstTests
{
    [Test]
    public void EnvironmentHasAName() =>
        Assert.That(TestSettings.Current.EnvironmentName, Is.Not.Empty);
}
```

Run only it:

```powershell
dotnet test --filter "FullyQualifiedName~MyFirstTests"
```

## 5. Point the tests at your application

This step is for a project with web or API tests; Minimal has no `BaseUrl`.

Set `BaseUrl` in `appsettings.<ENV>.json`, or for one run the variable `TEST_BASEURL`. Then replace the demo page objects and
tests with yours, one test per user story. Never write passwords into these files: use environment variables. With
the DotNetEnv option they can also be in a `.env` file, which Git ignores; `.env.example` lists the names.

## 6. When something fails

| Message | What to do |
|---|---|
| `A compatible .NET SDK was not found` | Install the SDK version `global.json` names |
| `Executable doesn't exist` from Playwright | Set `PW_CHANNEL`, or run `playwright.ps1 install` as the README of the project says |
| `Unsupported firefox channel` | `PW_CHANNEL` works with Chromium only: add `-- Playwright.BrowserName=chromium` to `dotnet test` |
| A browser test failed | Open its trace with PowerShell 7, see below |

The trace shows every step of a failed browser test. It is in `playwright-traces/` of the test output:

```powershell
pwsh tests/MyProject.Tests/bin/Debug/net10.0/playwright.ps1 show-trace <path of the .zip>
```

With the "Web UI + API" starter the folder is `tests/MyProject.Web.Tests`.

## 7. Later

- `README.md` of the project lists every command and setting.
- When the catalog gets newer versions, `fb upgrade` updates the project and keeps your changes: see "Upgrading a generated
  project" in the [README of the builder](../../README.md).
