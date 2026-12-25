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

## 2026.12.5 - 2026-12-25

Utilities (AWS, Azure and Google Cloud SDKs, MinIO, MailKit, Mailpit, SSH.NET, JWT, Bouncy Castle, AngleSharp, PdfPig, Mapster, NSubstitute, FakeTimeProvider), hardware clients (Modbus, MQTT, OPC UA, SCPI, serial, SNMP), non-functional checks (axe-core for Playwright and Selenium, visual comparison, k6, ZAP, Toxiproxy, NuGet audit), analyzers, SonarQube, Renovate, Object Mother and Loadable Component, for every runner and both layouts (plan 10f). _(plan 10f)_

- The tests that need a server or a tool start it in Docker and carry the Docker category: dotnet test skips them, dotnet test --filter Category=Docker (MSTest: TestCategory=Docker) runs them, and in GitHub Actions the docker job does with the variable RUN_DOCKER_TESTS.
- The type names of the new options are reserved: a project whose artifact id equals one of them, such as users, messenger or load-tests, now gets the suffix Framework in its namespace, solution and folders (UsersFramework). Projects you already generated do not change; choose another id to avoid the suffix in a new one.
- With StyleCop and Roslynator, .editorconfig switches off the rules that disagree with the code style of the generated project; the reasons stand next to them. Renovate cannot be chosen together with Dependabot, which is on by default.
- README of projects with infrastructure options: the project structure lists the folder Infra/, and the Docker section names the registries of the images that do not come from Docker Hub.

### Added

- Wizard step `hardware`.
- Wizard step `nonfunctional`.
- **AngleSharp** (`anglesharp`), step `utilities`: 1.11.4.
- **AWS SDK for .NET (S3)** (`aws-sdk`), step `utilities`: 4.1.100.2.
- **axe-core for Playwright** (`axe-playwright`), step `nonfunctional`: 4.14.0.
- **axe-core for Selenium** (`axe-selenium`), step `nonfunctional`: 4.14.0.
- **Azure SDK for .NET (Blob Storage)** (`azure-sdk`), step `utilities`: 12.30.2.
- **Bouncy Castle** (`bouncy-castle`), step `utilities`: 2.7.0.
- **Google Cloud Storage** (`google-cloud`), step `utilities`: 5.1.0.
- **JSON Web Tokens** (`jwt`), step `utilities`: 8.26.0.
- **Grafana k6** (`k6`), step `nonfunctional`: 2.4.0.
- **Loadable Component** (`loadable-component`), step `patterns`: n/a.
- **MailKit** (`mailkit`), step `utilities`: 5.2.0.
- **Mailpit** (`mailpit`), step `utilities`: 1.35.1.
- **Mapster** (`mapster`), step `utilities`: 10.0.16.
- **MinIO client** (`minio`), step `utilities`: 7.0.0.
- **NModbus** (`modbus`), step `hardware`: 3.0.83.
- **MQTTnet** (`mqtt`), step `hardware`: 5.2.0.1603.
- **.NET analyzers (NuGet)** (`net-analyzers`), step `quality`: 11.0.101.
- **NSubstitute** (`nsubstitute`), step `utilities`: 6.2.0.
- **NuGetAudit** (`nuget-audit`), step `nonfunctional`: n/a.
- **Object Mother** (`object-mother`), step `patterns`: n/a.
- **OPC UA .NET Standard** (`opcua`), step `hardware`: 2.0.4.
- **PdfPig** (`pdfpig`), step `utilities`: 0.1.16.
- **Renovate** (`renovate`), step `quality`: n/a.
- **Roslynator** (`roslynator`), step `quality`: 5.1.0.
- **SCPI over TCP (generated)** (`scpi-socket`), step `hardware`: n/a.
- **System.IO.Ports** (`serial`), step `hardware`: 11.0.1.
- **#SNMP (SharpSnmpLib)** (`snmp`), step `hardware`: 12.5.11.
- **SonarQube (Cloud or Server)** (`sonar`), step `quality`: 12.2.0.
- **SSH.NET** (`ssh-net`), step `utilities`: 2026.0.1.
- **StyleCop.Analyzers** (`stylecop`), step `quality`: 1.3.180.
- **FakeTimeProvider** (`time-provider-testing`), step `utilities`: 11.1.0.
- **Toxiproxy** (`toxiproxy`), step `nonfunctional`: 2.13.0.
- **Visual comparison (Magick.NET)** (`visual-comparator`), step `nonfunctional`: 15.1.2.
- **ZAP baseline scan** (`zap`), step `nonfunctional`: 2.17.1.

### Changed

- **Auth0** (`auth0`): generated output changed (see the notes).
- **AWS Secrets Manager** (`aws-secrets-manager`): generated output changed (see the notes).
- **Azure Key Vault** (`azure-key-vault`): generated output changed (see the notes).
- **BrowserStack Automate** (`browserstack-web`): generated output changed (see the notes).
- **Microsoft Entra ID** (`entra-id`): generated output changed (see the notes).
- **Generic OIDC provider** (`generic-oidc`): generated output changed (see the notes).
- **HashiCorp Vault** (`hashicorp-vault`): generated output changed (see the notes).
- **Keycloak** (`keycloak`): generated output changed (see the notes).
- **Okta** (`okta`): generated output changed (see the notes).
- **Playwright server (Docker)** (`playwright-server`): generated output changed (see the notes).
- **Sauce Labs** (`sauce-labs-web`): generated output changed (see the notes).
- **Selenium Grid 4** (`selenium-grid`): generated output changed (see the notes).
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`): generated output changed (see the notes).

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
