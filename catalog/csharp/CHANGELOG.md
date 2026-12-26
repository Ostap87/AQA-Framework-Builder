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

## 2026.12.6 - 2026-12-25

Test data from CSV, YAML and Excel files, AutoFixture, Microsoft.Extensions.DependencyInjection, NLog, Shouldly, snapshots (Snapshooter), Allure Report 3, ReportPortal and the test management step (Xray, Zephyr Scale, TestRail, Qase, Allure TestOps, Azure Test Plans) (plan 10e). _(plan 10e)_

- Every option works with NUnit; with xUnit v3 and MSTest too, except those without a working stable package: Allure Report 3, Allure TestOps and Qase need NUnit, and snapshots do not work with MSTest. The wizard shows the reason.
- ReportPortal is off until RP_ENABLED=true, and no test management option sends anything without its secrets: the GitHub Actions workflow uses them only on nightly and manual runs, never for a pull request.
- Existing selections: .gitattributes keeps *.snap files (Snapshooter) with LF line ends instead of *.verified.* files, every CI file runs the tests with --blame-hang-dump-type none, so a hung test leaves its name but no memory dump with secrets in the artifacts, and the decision records list the new alternatives; nothing else in their output changes.

### Added

- Wizard step `tms`.
- **Allure TestOps** (`allure-testops`), step `tms`: 2.24.4.
- **Allure Report 3** (`allure3`), step `reports`: 3.34.1.
- **AutoFixture** (`autofixture`), step `data`: 4.18.1.
- **Azure Test Plans** (`azure-test-plans`), step `tms`: n/a.
- **CSV test data files (CsvHelper)** (`data-csv`), step `data`: 34.1.0.
- **Excel test data files (MiniExcel)** (`data-excel`), step `data`: 2.0.1.
- **YAML test data files (YamlDotNet)** (`data-yaml`), step `data`: 18.1.2.
- **Microsoft.Extensions.DependencyInjection** (`ms-di`), step `config`: 11.0.1.
- **NLog** (`nlog`), step `logging`: 6.2.2.
- **Qase (Qase.NUnit.Reporter)** (`qase`), step `tms`: 2.5.1.
- **ReportPortal** (`reportportal`), step `reports`: 4.9.0, 3.9.0.
- **Shouldly** (`shouldly`), step `assertions`: 4.3.0.
- **Snapshot testing (Snapshooter)** (`snapshot`), step `assertions`: 1.3.1.
- **TestRail** (`testrail`), step `tms`: 1.16.1.
- **Xray** (`xray`), step `tms`: n/a.
- **Zephyr Scale** (`zephyr-scale`), step `tms`: n/a.

### Changed

- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).

## 2026.12.5 - 2026-12-25

Generated CI: the gitleaks `secrets` job gets a 10-minute timeout in every CI system, and every GitHub Actions job now has a timeout. The Jenkins nightly run builds only `main`. The GitHub Actions test job writes the JUnit counts and up to 30 failed tests to the run summary. GitHub Actions and Azure Pipelines run on `ubuntu-24.04` instead of `ubuntu-latest`. The CODEOWNERS files of GitHub, GitLab and Bitbucket also cover the root CI files and `.gitleaks.toml`. _(CI backlog: timeouts, nightly on main, test summary, CODEOWNERS, Edge, ubuntu-24.04 (C-4, C-5, C-6, C-9, R-6))_

- Timeouts: `secrets` 10 minutes (GitHub Actions `timeout-minutes`, GitLab `timeout`, Bitbucket `max-time`, Azure Pipelines `timeoutInMinutes`, CircleCI `timeout 600` around gitleaks, Jenkins `timeout`, TeamCity `executionTimeoutMin`); in GitHub Actions all other jobs get 30 minutes.
- Jenkins: `cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')`. A Multibranch Pipeline no longer runs the nightly suite on every branch and pull request; it registers the timer of `main` after the first build of `main`, and a Pipeline from SCM (no BRANCH_NAME) still builds nightly.
- The summary step is a Python script of the runner (no third-party action), runs unless the run is cancelled and never fails the job: a report that cannot be read gives a warning and a line in the summary, a directory matching the glob is skipped, and without a report file it says "No JUnit report found". Test names are escaped for Markdown and HTML.
- CODEOWNERS lists `/.gitlab-ci.yml`, `/bitbucket-pipelines.yml`, `/azure-pipelines.yml`, `/Jenkinsfile`, `/.teamcity/` and `/.circleci/` only for the chosen CI. The GitHub header says that code owners need GitHub Pro, Team or Enterprise for a private repository; the GitLab header and option text say that Code Owners is a GitLab Premium/Ultimate feature and has no effect on GitLab Free. Azure Repos has no CODEOWNERS: the README suggests a branch policy with automatically included reviewers for the CI files.
- Microsoft Edge: the hosted Ubuntu images of GitHub Actions and Azure Pipelines already have it, so the jobs install it with Playwright only when `microsoft-edge-stable` is missing; the other browsers are installed as before. With Edge as the only browser of a job they also download the ffmpeg of Playwright, which records videos. Container-based CI systems are unchanged.
- The project name in the first comment line of the CI files can no longer add a line to the Jenkinsfile: a backslash in it becomes a slash.
- Only generated files change; no versions change.

### Changed

- **Architecture decision records (ADRs)** (`adr`): generated output changed (see the notes).
- **Azure Pipelines** (`azure-pipelines`): generated output changed (see the notes).
- **Azure DevOps Repos** (`azure-repos`): generated output changed (see the notes).
- **Bitbucket Cloud** (`bitbucket`): generated output changed (see the notes).
- **Bitbucket Pipelines** (`bitbucket-pipelines`): generated output changed (see the notes).
- **CircleCI** (`circleci`): generated output changed (see the notes).
- **GitHub** (`github`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **GitLab** (`gitlab`): generated output changed (see the notes).
- **GitLab CI/CD** (`gitlab-ci`): generated output changed (see the notes).
- **gitleaks** (`gitleaks`): generated output changed (see the notes).
- **Jenkins (declarative pipeline)** (`jenkins`): generated output changed (see the notes).
- **TeamCity (Kotlin DSL)** (`teamcity`): generated output changed (see the notes).
- **Tutorial in English** (`tutorial-en`): generated output changed (see the notes).
- **Tutorial in Ukrainian** (`tutorial-uk`): generated output changed (see the notes).

## 2026.12.4 - 2026-12-24

API clients (HttpClient, Refit, Newtonsoft.Json, NJsonSchema, PactNet, WireMock.Net), Polly and eleven protocols (GraphQL, SOAP, gRPC, Protocol Buffers, Avro, WebSocket, Playwright WebSocket, Kafka, RabbitMQ, HLS/DASH manifests, FHIR) for every runner and both layouts (plan 10c). _(plan 10c)_

- With the multi layout the clients, protocol helpers, schemas and .proto files live in the framework library (Grpc.Tools only as a build tool there); the protocol tests go to the API test project, which is created for any protocol other than Playwright WebSocket.
- Playwright WebSocket adds the Playwright package of the chosen runner (NUnit, xUnit v3 or MSTest). The complexity limits for C# stay Lean up to 19 points and Moderate up to 47.
- The demo application and the protocol stub server run on Kestrel, which binds a free loopback port itself (no port race), and a failing stub handler fails the test; every example call gets the test's cancellation token with all three runners; the HttpClient clients keep no cookies between tests; the Kafka broker test creates and deletes a topic of its own; the gRPC server package and server stubs are only in the project that hosts the example server.
- Every project that hosts the demo application or the protocol stub server, and with multi every test project that uses it from the framework library, references the ASP.NET Core shared framework (Microsoft.AspNetCore.App); on .NET 11 the Microsoft.Extensions.Configuration packages it already contains are no longer referenced separately.
- The usage statistics of Pact are off (.runsettings sets PACT_DO_NOT_TRACK). KAFKA_BOOTSTRAP_SERVERS and RABBITMQ_URI are read from .env too and listed in .env.example; an unencrypted amqp:// address of another host is refused unless RABBITMQ_ALLOW_PLAINTEXT=1.

### Added

- Wizard step `protocols`.
- Wizard step `utilities`.
- **Apache Avro** (`avro`), step `protocols`: 1.12.2.
- **HL7 FHIR (Firely .NET SDK)** (`fhir`), step `protocols`: 6.10.0.
- **GraphQL (HttpClient)** (`graphql`), step `protocols`: n/a.
- **gRPC (Grpc.Net.Client)** (`grpc`), step `protocols`: 2.85.0.
- **HttpClient (IHttpClientFactory)** (`httpclient`), step `api`: 11.0.1.
- **Apache Kafka (Confluent.Kafka)** (`kafka`), step `protocols`: 2.16.0.
- **Newtonsoft.Json (Json.NET)** (`newtonsoft-json`), step `api`: 13.0.4.
- **NJsonSchema** (`njsonschema`), step `api`: 11.6.2.
- **Pact (PactNet)** (`pact`), step `api`: 5.1.0.
- **Playwright WebSocket** (`playwright-websocket`), step `protocols`: 1.66.1.
- **Polly** (`polly`), step `utilities`: 8.9.1.
- **Protocol Buffers (Google.Protobuf)** (`protobuf`), step `protocols`: 3.37.1.
- **RabbitMQ (RabbitMQ.Client)** (`rabbitmq`), step `protocols`: 7.3.1.
- **Refit** (`refit`), step `api`: 18.2.1.
- **SOAP (HttpClient and XDocument)** (`soap`), step `protocols`: n/a.
- **Streaming manifests (HLS and DASH)** (`streaming-manifests`), step `protocols`: n/a.
- **WebSocket (ClientWebSocket)** (`websocket`), step `protocols`: n/a.
- **WireMock.Net** (`wiremock`), step `api`: 2.38.0.

### Changed

- **AGENTS.md (instructions for AI coding agents)** (`agents-md`): generated output changed (see the notes).
- **DotNetEnv (.env files)** (`dotnetenv`): generated output changed (see the notes).
- **Microsoft.Extensions.Configuration** (`ms-configuration`): generated output changed (see the notes).
- **MSTest** (`mstest`): generated output changed (see the notes).
- **NUnit** (`nunit`): generated output changed (see the notes).
- **Playwright for .NET** (`playwright`): generated output changed (see the notes).
- **Playwright API (APIRequestContext)** (`playwright-api`): generated output changed (see the notes).
- **RestSharp** (`restsharp`): generated output changed (see the notes).
- **Selenium WebDriver** (`selenium`): generated output changed (see the notes).
- **Serilog** (`serilog`): generated output changed (see the notes).
- **xUnit.net v3** (`xunit-v3`): generated output changed (see the notes).

## 2026.12.3 - 2026-12-24

Infrastructure step: Testcontainers Docker tests (Docker or Podman), Selenium Grid 4, a Playwright server, the cloud browsers of BrowserStack, Sauce Labs and TestMu AI, secrets from HashiCorp Vault (tested on OpenBao), AWS Secrets Manager and Azure Key Vault, and access tokens from Keycloak, Auth0, Okta, Microsoft Entra ID or any OpenID Connect provider (plan 10h). _(C# 10h: infrastructure (Testcontainers/Docker, Selenium Grid, Playwright server, cloud browsers, Vault/AWS/Azure secrets, Keycloak/OIDC))_

- The tests that need Docker or a paid account carry the categories Docker and Cloud: a plain dotnet test leaves them out, and dotnet test --filter Category=Docker (MSTest: TestCategory=Docker) runs them. Without an engine a Docker test is skipped locally and fails on a CI agent or with REQUIRE_DOCKER=1; GitHub Actions gets an optional nightly docker job (repository variable RUN_DOCKER_TESTS).
- Container ports are published on 127.0.0.1 only and test servers get random passwords; keys come from the environment or .env (a generated .env.example lists them) and are masked in the errors of the cloud browsers. The paid services are never defaults; HashiCorp Vault is BUSL-1.1, so its Docker test runs OpenBao (MPL-2.0) unless VAULT_TEST_SERVER=hashicorp.

### Added

- **Auth0** (`auth0`), step `infrastructure`: 7.51.0.
- **AWS Secrets Manager** (`aws-secrets-manager`), step `infrastructure`: 4.1.100.1.
- **Azure Key Vault** (`azure-key-vault`), step `infrastructure`: 4.12.0.
- **BrowserStack Automate** (`browserstack-web`), step `infrastructure`: n/a.
- **Microsoft Entra ID** (`entra-id`), step `infrastructure`: 4.94.0.
- **Generic OIDC provider** (`generic-oidc`), step `infrastructure`: 8.1.0.
- **HashiCorp Vault** (`hashicorp-vault`), step `infrastructure`: 2.2.2.
- **Keycloak** (`keycloak`), step `infrastructure`: 26.8.2.
- **Okta** (`okta`), step `infrastructure`: 8.1.0.
- **Playwright server (Docker)** (`playwright-server`), step `infrastructure`: 1.66.1.
- **Podman** (`podman`), step `infrastructure`: n/a.
- **Sauce Labs** (`sauce-labs-web`), step `infrastructure`: n/a.
- **Selenium Grid 4** (`selenium-grid`), step `infrastructure`: 4.55.0.
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`), step `infrastructure`: n/a.

## 2026.12.2 - 2026-12-23

Two more runners (xUnit.net v3, MSTest), Selenium WebDriver, .NET 11, the multi layout (framework library plus web and API test projects), six more CI systems with their VCS hosts, Dependabot, gitleaks, retries of failed tests and the web-api starter (plan 10b). _(plan 10b)_

- Dependabot and gitleaks are on by default; Dependabot also keeps the .NET SDK of global.json up to date within its major version. With a VCS host other than GitHub, untick Dependabot.
- Every CI keeps the Playwright traces or the Selenium screenshots of failed tests; GitHub Actions keys the browser cache by Directory.Packages.props, saves caches only outside pull requests and, with Docker, builds the image nightly. Container CIs and the Dockerfile name the Ubuntu release of the SDK image (10.0-noble, 11.0-resolute).
- Microsoft Edge is installed last; Jenkins and TeamCity agents without root leave Edge and the system libraries to the administrator, as in TypeScript and Python. The complexity limits for C# become Lean up to 19 points and Moderate up to 47.

### Added

- Starter `web-api`.
- **Azure Pipelines** (`azure-pipelines`), step `ci`: n/a.
- **Azure DevOps Repos** (`azure-repos`), step `vcs`: n/a.
- **Bitbucket Cloud** (`bitbucket`), step `vcs`: n/a.
- **Bitbucket Pipelines** (`bitbucket-pipelines`), step `ci`: n/a.
- **CircleCI** (`circleci`), step `ci`: n/a.
- **Dependabot** (`dependabot`), step `quality`: n/a.
- **.NET 11 (STS)** (`dotnet-11`), step `build`: 11.
- **GitLab** (`gitlab`), step `vcs`: n/a.
- **GitLab CI/CD** (`gitlab-ci`), step `ci`: n/a.
- **gitleaks** (`gitleaks`), step `quality`: 8.30.1.
- **Jenkins (declarative pipeline)** (`jenkins`), step `ci`: 2.580.3.
- **MSTest** (`mstest`), step `runner`: 4.5.3.
- **Retries of failed tests** (`retries`), step `quality`: n/a.
- **Selenium WebDriver** (`selenium`), step `web`: 4.55.0.
- **TeamCity (Kotlin DSL)** (`teamcity`), step `ci`: 2026.03.
- **xUnit.net v3** (`xunit-v3`), step `runner`: 4.0.4.

### Changed

- **Docker (Dockerfile + Compose)** (`docker`): generated output changed (see the notes).
- **GitHub Actions** (`github-actions`): generated output changed (see the notes).
- **NUnit** (`nunit`): generated output changed (see the notes).
- **Playwright for .NET** (`playwright`): generated output changed (see the notes).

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
