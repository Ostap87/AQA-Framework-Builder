# Changelog: Java catalog

All notable changes to the Java catalog of AQA Framework Builder (`catalog/java`), newest first. The
format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar
versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records
its catalog version in `framework-builder.json`.

Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status
and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are
described by the summaries and notes only.

Generated from `changelog.yaml` (which also has the Ukrainian texts) by `npm run catalog:changelog`; do not
edit this file by hand.

## 2026.12.31 - 2026-12-21

Freshness bot: 50 version bump(s) from Maven Central. _(freshness bot)_

- `ca.uhn.hapi.fhir:hapi-fhir-base`, `ca.uhn.hapi.fhir:hapi-fhir-structures-r4` 9.0.0 → 9.0.1 (options: hapi-fhir).
- `ch.qos.logback:logback-classic` 1.6.8 → 1.6.10 (options: slf4j-logback).
- `com.fasterxml.jackson.core:jackson-databind` 2.21.9 → 2.21.10 (options: jackson2).
- `com.fasterxml.jackson.dataformat:jackson-dataformat-yaml` 2.21.9 → 2.21.10 (options: jackson2-yaml).
- `com.fasterxml.jackson:jackson-bom` 2.21.9 → 2.21.10 (options: avro, axe-playwright, axe-selenium, azure-sdk, cucumber, google-cloud, minio, serenity).
- `com.google.cloud:libraries-bom` 26.94.0 → 26.97.0 (options: google-cloud).
- `com.google.protobuf:protobuf-java`, `com.google.protobuf:protobuf-java-util`, `com.google.protobuf:protoc` 4.36.2 → 4.37.1 (options: protobuf-java).
- `com.icegreen:greenmail` 2.1.16 → 2.1.18 (options: greenmail).
- `com.microsoft.playwright:playwright` 1.66.0 → 1.66.1 (options: playwright, playwright-api).
- `com.nimbusds:nimbus-jose-jwt` 10.11 → 10.11.1 (options: nimbus-jose-jwt).
- `com.rabbitmq:amqp-client` 5.38.0 → 5.39.0 (options: rabbitmq).
- `com.squareup.okhttp3:okhttp` 4.12.0 → 4.12.1 (options: okhttp, websocket-okhttp).
- `io.gatling.gradle:io.gatling.gradle.gradle.plugin` 3.16.1 → 3.17.0 (options: gatling).
- `io.gatling.highcharts:gatling-charts-highcharts` 3.16.1 → 3.17.0 (options: gatling).
- `io.gatling:gatling-maven-plugin` 4.22.4 → 4.23.0 (options: gatling).
- `io.github.bonigarcia:selenium-jupiter` 6.3.2 → 6.4.0 (options: selenium-jupiter).
- `io.github.cdimascio:dotenv-java` 3.2.0 → 3.3.0 (options: dotenv).
- `io.github.classgraph:classgraph` 5.0.2 → 5.0.3 (options: classgraph).
- `io.github.classgraph:classgraph` 6.0.2 → 6.0.3 (options: classgraph).
- `io.karatelabs:karate-junit6` 2.1.4 → 2.1.5 (options: karate).
- `io.netty:netty-bom` 4.2.19.Final → 4.2.22.Final (options: azure-sdk, mqtt-hivemq, opcua-milo).
- `io.opentelemetry:opentelemetry-bom` 1.68.0 → 1.69.1 (options: google-cloud).
- `io.qameta.allure:allure-bom`, `io.qameta.allure:allure-jupiter`, `io.qameta.allure:allure-testng` 3.1.1 → 3.2.0 (options: allure, allure-cucumber).
- `io.qase:qase-junit5-reporter` 4.1.67 → 4.1.71 (options: qase).
- `io.qase:qase-testng-reporter` 4.1.67 → 4.1.71 (options: qase).
- `io.rest-assured:json-path-gpath`, `io.rest-assured:rest-assured`, `io.rest-assured:rest-assured-bom`, `io.rest-assured:xml-path-gpath` 7.0.0 → 7.0.1 (options: rest-assured).
- `io.smallrye.config:smallrye-config` 4.3.0 → 4.3.1 (options: smallrye-config).
- `net.serenity-bdd:serenity-screenplay`, `net.serenity-bdd:serenity-screenplay-webdriver` 5.4.2 → 5.4.3 (options: screenplay).
- `org.apache.groovy:groovy-bom` 5.1.3 → 5.1.4 (options: rest-assured).
- `org.apache.poi:poi-ooxml` 6.0.0 → 6.0.1 (options: data-excel).
- `org.awaitility:awaitility` 4.4.0 → 4.4.1 (options: awaitility).
- `org.eclipse.milo:milo-sdk-client`, `org.eclipse.milo:milo-sdk-server` 1.1.8 → 1.2.0 (options: opcua-milo).
- `org.flywaydb:flyway-core` 13.13.0 → 13.15.0 (options: flyway).
- `org.flywaydb:flyway-database-oracle` 13.13.0 → 13.15.0 (options: flyway-oracle).
- `org.flywaydb:flyway-database-postgresql` 13.13.0 → 13.15.0 (options: flyway-postgresql).
- `org.flywaydb:flyway-mysql` 13.13.0 → 13.15.0 (options: flyway-mysql).
- `org.flywaydb:flyway-sqlserver` 13.13.0 → 13.15.0 (options: flyway-sqlserver).
- `org.hibernate.orm:hibernate-core` 7.4.17.Final → 7.4.18.Final (options: hibernate).
- `org.liquibase:liquibase-core` 5.0.4 → 5.0.5 (options: liquibase).
- `org.mongodb:mongodb-driver-sync` 5.16.0 → 5.17.0 (options: mongodb).
- `org.owasp.dependencycheck:org.owasp.dependencycheck.gradle.plugin` 13.0.0 → 13.1.0 (options: dependency-check).
- `org.owasp:dependency-check-maven` 13.0.0 → 13.1.0 (options: dependency-check).
- `org.seleniumhq.selenium:selenium-bom`, `org.seleniumhq.selenium:selenium-java` 4.54.0 → 4.55.0 (options: appium-android, appium-ios, selenide, selenium).
- `org.springframework:spring-context`, `org.springframework:spring-test` 7.1.0 → 7.1.1 (options: spring-di).
- `org.springframework:spring-jdbc` 7.1.0 → 7.1.1 (options: spring-jdbc).
- `org.wiremock:wiremock-standalone` 3.13.2 → 3.13.3 (options: java-httpclient, karate, okhttp, playwright-api, rest-assured, retrofit).
- `org.xerial:sqlite-jdbc` 3.54.1.0 → 3.55.0.0 (options: sqlite).
- `software.amazon.awssdk:bom` 2.59.16 → 2.61.4 (options: aws-sdk, aws-secrets-manager).
- `tools.jackson.core:jackson-databind`, `tools.jackson.dataformat:jackson-dataformat-yaml` 3.1.9 → 3.1.10 (options: data-json, hapi-fhir, jackson3, jackson3-yaml).
- `tools.jackson.core:jackson-databind`, `tools.jackson.dataformat:jackson-dataformat-yaml` 3.3.0 → 3.3.1 (options: jackson3, jackson3-yaml).

### Changed

- **Allure Report 2** (`allure`): 3.1.1, 2.35.6 → 3.2.0, 2.35.6.
- **Allure adapter for Cucumber** (`allure-cucumber`): 3.1.1, 2.35.6 → 3.2.0, 2.35.6.
- **Awaitility** (`awaitility`): 4.4.0 → 4.4.1.
- **AWS SDK for Java 2 (S3)** (`aws-sdk`): 2.59.16 → 2.61.4.
- **AWS Secrets Manager** (`aws-secrets-manager`): 2.59.16 → 2.61.4.
- **ClassGraph** (`classgraph`): 6.0.2, 5.0.2 → 6.0.3, 5.0.3.
- **Excel test data** (`data-excel`): 6.0.0, 5.5.1 → 6.0.1, 5.5.1.
- **JSON test data** (`data-json`): 3.1.9, 2.21.9, 2.15.0 → 3.1.10, 2.21.9, 2.15.0.
- **OWASP Dependency-Check** (`dependency-check`): 13.0.0 → 13.1.0.
- **dotenv-java** (`dotenv`): 3.2.0 → 3.3.0.
- **Flyway** (`flyway`): 13.13.0, 12.11.0 → 13.15.0, 12.11.0.
- **Flyway MySQL and MariaDB support** (`flyway-mysql`): 13.13.0, 12.11.0 → 13.15.0, 12.11.0.
- **Flyway Oracle support** (`flyway-oracle`): 13.13.0, 12.11.0 → 13.15.0, 12.11.0.
- **Flyway PostgreSQL support** (`flyway-postgresql`): 13.13.0, 12.11.0 → 13.15.0, 12.11.0.
- **Flyway SQL Server support** (`flyway-sqlserver`): 13.13.0, 12.11.0 → 13.15.0, 12.11.0.
- **Gatling** (`gatling`): 3.16.1 → 3.17.0.
- **Google Cloud Storage** (`google-cloud`): 26.94.0 → 26.97.0.
- **GreenMail** (`greenmail`): 2.1.16 → 2.1.18.
- **HAPI FHIR (FHIR R4)** (`hapi-fhir`): 9.0.0 → 9.0.1.
- **Hibernate ORM** (`hibernate`): 7.4.17.Final, 6.6.59.Final → 7.4.18.Final, 6.6.59.Final.
- **Jackson 2** (`jackson2`): 2.21.9 → 2.21.10.
- **Jackson 2 YAML** (`jackson2-yaml`): 2.21.9 → 2.21.10.
- **Jackson 3** (`jackson3`): 3.3.0, 3.1.9 → 3.3.1, 3.1.10.
- **Jackson 3 YAML** (`jackson3-yaml`): 3.3.0, 3.1.9 → 3.3.1, 3.1.10.
- **Karate** (`karate`): 2.1.4 → 2.1.5.
- **Liquibase** (`liquibase`): 5.0.4, 4.33.0 → 5.0.5, 4.33.0.
- **MongoDB** (`mongodb`): 5.16.0 → 5.17.0.
- **Nimbus JOSE + JWT** (`nimbus-jose-jwt`): 10.11 → 10.11.1.
- **OkHttp** (`okhttp`): 4.12.0 → 4.12.1.
- **OPC UA (Eclipse Milo)** (`opcua-milo`): 1.1.8 → 1.2.0.
- **Playwright for Java** (`playwright`): 1.66.0 → 1.66.1.
- **Playwright API (APIRequestContext)** (`playwright-api`): 1.66.0 → 1.66.1.
- **Protocol Buffers (protobuf-java)** (`protobuf-java`): 4.36.2 → 4.37.1.
- **Qase** (`qase`): 4.1.67 → 4.1.71.
- **RabbitMQ (Java client)** (`rabbitmq`): 5.38.0 → 5.39.0.
- **REST Assured** (`rest-assured`): 7.0.0, 6.3.0, 5.5.7 → 7.0.1, 6.3.0, 5.5.7.
- **Screenplay (Serenity BDD)** (`screenplay`): 5.4.2 → 5.4.3.
- **Selenium WebDriver 4** (`selenium`): 4.54.0 → 4.55.0.
- **Selenium-Jupiter** (`selenium-jupiter`): 6.3.2 → 6.4.0.
- **SLF4J + Logback** (`slf4j-logback`): 1.6.8 → 1.6.10.
- **SmallRye Config** (`smallrye-config`): 4.3.0, 3.18.3 → 4.3.1, 3.18.3.
- **Spring (dependency injection)** (`spring-di`): 7.1.0 → 7.1.1.
- **Spring JdbcTemplate** (`spring-jdbc`): 7.1.0 → 7.1.1.
- **SQLite** (`sqlite`): 3.54.1.0 → 3.55.0.0.
- **WebSocket (OkHttp)** (`websocket-okhttp`): 4.12.0 → 4.12.1.

## 2026.12.30 - 2026-12-20

Hardening: Docker Compose publishes every service port on 127.0.0.1 only; AuthClient accepts https only (http to localhost, 127.0.0.1 and ::1, or anywhere with AUTH_ALLOW_HTTP=true), checks the issuer of the discovery document, follows no redirects and refuses URLs with user info without echoing them; Selenium Grid in SeleniumGridContainerTest is published on 127.0.0.1 and RemoteBrowser masks hub credentials; Playwright 1.66.0 for Playwright for Java, the Playwright API and the Playwright server in Docker (image mcr.microsoft.com/playwright:v1.66.0-noble); the GitHub Actions workflow no longer keeps the git token after checkout (persist-credentials: false) and keeps uploaded artifacts 7 days instead of 90, and the Jenkinsfile deletes archived artifacts after 7 days. _(Пункти 30–32: hardening (Java hardening, Playwright 1.66.0, GitHub Actions))_

- Behaviour change: AuthClient checks the issuer of the discovery document, so Microsoft Entra ID needs the tenant ID (GUID) in auth.issuer (https://login.microsoftonline.com/<tenant-GUID>/v2.0); a domain-name tenant or common / organizations, which worked before, now fails (or set auth.token.url). The issuer must be a URL without a query or fragment, a token URL without a fragment; a token is cached for one day at most and a non-numeric expires_in is an error. AuthClient.Settings has a new allowHttp component (the 8-argument constructor stays); SimpleJson reads integers beyond the range of a long as BigInteger.
- Tests in the compose tests service reach Keycloak as http://keycloak:8080, so they need AUTH_ALLOW_HTTP=true and AUTH_ISSUER=http://keycloak:8080/realms/aqa (the compose file passes both). To reach a compose service from another machine, change its port mapping or use an SSH tunnel.
- The Playwright 1.66 breaking changes (locator.waitForFunction awaits a returned promise, aria snapshots with [required] and option labels, the RFC 6265 default cookie path) do not touch generated code. Screenshot baselines recorded with Playwright 1.65.2 (Chromium 159) may differ under 1.66.0 (Chromium 160): re-record them once with -Dvisual.update=true.
- GitHub Actions artifacts of earlier runs keep their 90-day retention; delete them by hand if they may hold tokens. Jenkins keeps the artifacts of the last successful and last stable build, and JUnit results (with test output) live as long as the build (up to 30 builds), not 7 days.

### Changed

- **Playwright for Java** (`playwright`): 1.65.2 → 1.66.0.
- **Playwright API (APIRequestContext)** (`playwright-api`): 1.65.2 → 1.66.0.
- **Playwright server (Docker)** (`playwright-server`): 1.65.2 → 1.66.0.

## 2026.12.29 - 2026-12-20

Fixed: the axe recommendations of the Government preset tied Section 508 to WCAG 2.1 AA, but Section 508 requires WCAG 2.0 AA. They now say WCAG 2.1 AA in the EU (EN 301 549) and WCAG 2.0 AA in the US (Section 508), as the preset note does. Media preset: the DRM note named only Playwright's bundled Chromium as a limit. It now maps Widevine, PlayReady and FairPlay to the browsers and devices that play them and says that Playwright's WebKit build cannot replace Safari for DRM; the WebKit recommendation says so too. The GitHub metrics now use the renamed repositories of Podman, TestRail (trcli) and Xray (xray-junit-extensions); the Xray repository is archived upstream. _(fix: preset wording, githubRepo renames)_

- Only the README.md of projects generated with the Government or Media preset changes (Domain notes and the reasons of the recommended options), plus the catalogVersion string. The repository renames affect only the GitHub metrics shown in the wizard, which now marks Xray as archived.

## 2026.12.28 - 2026-12-19

ZAP security scan: the generated ZapSecurityTest starts ZAP with -silent, so ZAP no longer downloads add-on updates at start; a newly published update of its network add-on restarted the proxy on its default port and broke the scan. _(fix: ZAP -silent)_

- Only ZapSecurityTest.java changes (and the catalogVersion string); the image stays zaproxy/zap-stable:2.17.1 and runs the add-ons it ships with.

## 2026.12.27 - 2026-12-12

Multi-language catalogs: catalog.json gets a title and a wizard order, and the option schema gets the npm fields packages and scripts (used by the new TypeScript catalog); no Java option changed. _(plan 7a)_

- Java projects are generated as before; only the catalogVersion string changes (framework-builder.json, README.md, ADRs). The catalog schema also allows structures (the project structures a language supports).

## 2026.12.26 - 2026-12-12

Gradle projects and the wizard with Gradle selected describe the Gradle setup: 71 options and 3 steps get Gradle texts (textsWith), with Gradle plugin ids, versions from gradlePlugins and Gradle commands instead of Maven plugins, Surefire and POM wording. Maven texts are unchanged. _(PR: plan 6c Gradle texts)_

## 2026.12.25 - 2026-12-12

Domain presets for Government / Public sector, Media / Streaming, Gaming and Travel / Hospitality, and a Streaming manifests option (HLS with m3u8-parser 0.30, DASH with the JDK XML parser). _(plan 3m)_

### Added

- Domain preset `gaming`.
- Domain preset `government`.
- Domain preset `media`.
- Domain preset `travel`.
- **Streaming manifests (HLS, DASH)** (`streaming-manifests`), step `protocols`: 0.30.

## 2026.12.24 - 2026-12-12

Gradle builds now support Serenity BDD, Gatling, OWASP Dependency-Check, gRPC, Protobuf, Avro, SonarQube, Xray and the re-run of failed tests (Gradle test-retry plugin). _(plan 6b)_

- Maven builds are unchanged; the options use the Gradle plugins of the same tools, checked by the freshness bot on the Gradle Plugin Portal.

## 2026.12.23 - 2026-12-11

Build tool step: Gradle 9.9.4 with the Kotlin DSL as an alternative to Maven; options Gradle does not support yet conflict with it. _(plan 6a)_

- Maven stays the default: existing selections, share links and starters generate the same project.

### Added

- Wizard step `buildtool`.
- **Gradle (Kotlin DSL)** (`gradle`), step `buildtool`: 9.9.4.

## 2026.12.22 - 2026-12-11

Learning step with English and Ukrainian TUTORIAL.md options; beginner explanations for every step. _(plan 5d)_

### Added

- Wizard step `learning`.
- **Tutorial in English** (`tutorial-en`), step `learning`: n/a.
- **Tutorial in Ukrainian** (`tutorial-uk`), step `learning`: n/a.

## 2026.12.21 - 2026-12-11

Gitleaks secret scanning: config, pre-commit hook and CI jobs. _(plan 5a)_

### Added

- **Gitleaks** (`gitleaks`), step `quality`: 8.30.1.

## 2026.12.20 - 2026-12-10

Ten domain presets with HAPI FHIR and Prowide SWIFT options. _(plan 3l)_

### Added

- Domain preset `automotive`.
- Domain preset `ecommerce`.
- Domain preset `edtech`.
- Domain preset `finance`.
- Domain preset `health-fitness`.
- Domain preset `insurance`.
- Domain preset `logistics`.
- Domain preset `medical`.
- Domain preset `sport-betting`.
- Domain preset `telecom`.
- **HAPI FHIR (FHIR R4)** (`hapi-fhir`), step `protocols`: 9.0.0.
- **Prowide Core (SWIFT MT)** (`prowide-swift`), step `protocols`: SRU2025-10.3.20.

## 2026.12.19 - 2026-12-10

Infrastructure step: remote browsers, containers, secret stores and identity providers, and its starter. _(plan 3k)_

### Added

- Wizard step `infrastructure`.
- Starter `web-infrastructure`.
- **Auth0** (`auth0`), step `infrastructure`: n/a.
- **AWS Secrets Manager** (`aws-secrets-manager`), step `infrastructure`: 2.59.16.
- **BrowserStack Automate** (`browserstack-web`), step `infrastructure`: n/a.
- **Docker (Dockerfile + Compose)** (`docker`), step `infrastructure`: n/a.
- **Microsoft Entra ID** (`entra-id`), step `infrastructure`: n/a.
- **Generic OIDC provider** (`generic-oidc`), step `infrastructure`: n/a.
- **HashiCorp Vault** (`hashicorp-vault`), step `infrastructure`: 2.2.2.
- **Keycloak** (`keycloak`), step `infrastructure`: 26.8.2.
- **Okta** (`okta`), step `infrastructure`: n/a.
- **Playwright server (Docker)** (`playwright-server`), step `infrastructure`: 1.65.2.
- **Podman** (`podman`), step `infrastructure`: n/a.
- **Sauce Labs** (`sauce-labs-web`), step `infrastructure`: n/a.
- **Selenium Grid 4** (`selenium-grid`), step `infrastructure`: 4.54.0.
- **TestMu AI (formerly LambdaTest)** (`testmu-ai-web`), step `infrastructure`: n/a.

## 2026.12.18 - 2026-12-10

Non-functional step: accessibility, visual, performance, security scans and fault injection, and its starter. _(plan 3j)_

### Added

- Wizard step `nonfunctional`.
- Starter `web-nonfunctional`.
- **axe-core for Playwright** (`axe-playwright`), step `nonfunctional`: 4.14.1.
- **axe-core for Selenium / Selenide** (`axe-selenium`), step `nonfunctional`: 4.14.1.
- **OWASP Dependency-Check** (`dependency-check`), step `nonfunctional`: 13.0.0.
- **Gatling** (`gatling`), step `nonfunctional`: 3.16.1.
- **Toxiproxy (Testcontainers)** (`toxiproxy`), step `nonfunctional`: 2.0.5.
- **Own VisualComparator (screenshot comparison)** (`visual-comparator`), step `nonfunctional`: n/a.
- **ZAP (dynamic security scan)** (`zap`), step `nonfunctional`: 1.17.0.

## 2026.12.17 - 2026-12-09

Protocols step: gRPC, GraphQL, SOAP, WebSocket, Kafka, RabbitMQ, Avro and Protobuf, and its starter. _(plan 3i)_

### Added

- Wizard step `protocols`.
- Starter `protocols`.
- **Apache Avro** (`avro`), step `protocols`: 1.12.2.
- **GraphQL over REST Assured** (`graphql-rest-assured`), step `protocols`: n/a.
- **gRPC (grpc-java)** (`grpc-java`), step `protocols`: 1.86.0.
- **Apache Kafka (kafka-clients)** (`kafka-clients`), step `protocols`: 4.4.0.
- **WebSocket in the browser (Playwright routeWebSocket)** (`playwright-websocket`), step `protocols`: n/a.
- **Protocol Buffers (protobuf-java)** (`protobuf-java`), step `protocols`: 4.36.2.
- **RabbitMQ (Java client)** (`rabbitmq`), step `protocols`: 5.38.0.
- **SOAP over REST Assured (XmlPath)** (`soap-rest-assured`), step `protocols`: n/a.
- **WebSocket (OkHttp)** (`websocket-okhttp`), step `protocols`: 4.12.0.
- **WebSocket (Jakarta WebSocket, Tyrus)** (`websocket-tyrus`), step `protocols`: 2.2.2.

## 2026.12.16 - 2026-12-09

Hardware / QAT step with Modbus, MQTT, OPC UA, SNMP, SCPI and serial options, and its starter. _(plan 3h)_

### Added

- Wizard step `hardware`.
- Starter `hardware-qat`.
- **Modbus TCP (j2mod)** (`modbus-j2mod`), step `hardware`: 3.4.0.
- **MQTT (HiveMQ MQTT Client)** (`mqtt-hivemq`), step `hardware`: 1.4.2.
- **OPC UA (Eclipse Milo)** (`opcua-milo`), step `hardware`: 1.1.8.
- **SCPI over TCP (generated)** (`scpi-socket`), step `hardware`: n/a.
- **Serial ports (jSerialComm)** (`serial-jserialcomm`), step `hardware`: 2.11.4.
- **SNMP (SNMP4J)** (`snmp-snmp4j`), step `hardware`: 3.13.2.

## 2026.12.15 - 2026-12-08

Mobile step (Appium Android and iOS, BrowserStack, Sauce Labs) and the Mobile + API starter. _(plan 3g)_

### Added

- Wizard step `mobile`.
- Starter `mobile-api`.
- **Appium — Android (UiAutomator2)** (`appium-android`), step `mobile`: 11.1.0.
- **Appium — iOS (XCUITest)** (`appium-ios`), step `mobile`: 11.1.0.
- **BrowserStack App Automate** (`browserstack`), step `mobile`: n/a.
- **Sauce Labs Real Device Cloud** (`sauce-labs`), step `mobile`: n/a.

## 2026.12.14 - 2026-12-08

Browsers step and a per-browser CI matrix. _(plan 3e3)_

### Added

- Wizard step `browsers`.
- **Chrome** (`chrome`), step `browsers`: n/a.
- **Microsoft Edge** (`edge`), step `browsers`: n/a.
- **Firefox** (`firefox`), step `browsers`: n/a.
- **WebKit (Playwright)** (`webkit`), step `browsers`: n/a.

## 2026.12.13 - 2026-12-07

Comparison tiers 2 and 3: GitHub metrics, sourced criteria and approximate build time; no option changes. _(plan 3f2)_

- New metrics.json and build-time.json data files.

## 2026.12.12 - 2026-12-07

More CI systems (GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI), Sonar and Azure Test Plans. _(plan 3e2)_

### Added

- **Azure Pipelines** (`azure-pipelines`), step `ci`: n/a.
- **Azure Test Plans** (`azure-test-plans`), step `tms`: n/a.
- **Bitbucket Pipelines** (`bitbucket-pipelines`), step `ci`: n/a.
- **CircleCI** (`circleci`), step `ci`: n/a.
- **GitLab CI/CD** (`gitlab-ci`), step `ci`: n/a.
- **SonarQube Server / SonarQube Cloud** (`sonar`), step `quality`: 5.9.0.7382.
- **TeamCity (Kotlin DSL)** (`teamcity`), step `ci`: 2026.03.

## 2026.12.11 - 2026-12-07

Default patterns and the Screenplay pattern for Serenity. _(plan 3d4)_

### Added

- **Screenplay (Serenity BDD)** (`screenplay`), step `patterns`: 5.4.2.

## 2026.12.10 - 2026-12-06

Wizard features: starters, generated ADRs, option comparison, complexity and staleness data. _(plan 3f)_

- Options gain complexity and verification metadata (not tracked here).

### Added

- Starter `api-db`.
- Starter `api-only`.
- Starter `bdd-cucumber`.
- Starter `legacy-testng`.
- Starter `minimal`.
- Starter `web-api`.
- **Architecture decision records (ADRs)** (`adr`), step `patterns`: n/a.

## 2026.12.9 - 2026-12-06

Version control, Jenkins and Code quality steps. _(plan 3e)_

### Added

- Wizard step `quality`.
- Wizard step `vcs`.
- **Azure DevOps Repos** (`azure-repos`), step `vcs`: n/a.
- **Bitbucket Cloud** (`bitbucket`), step `vcs`: n/a.
- **Checkstyle** (`checkstyle`), step `quality`: 14.5.0, 12.3.1.
- **Dependabot** (`dependabot`), step `quality`: n/a.
- **GitHub** (`github`), step `vcs`: n/a.
- **GitLab** (`gitlab`), step `vcs`: n/a.
- **Jenkins (declarative pipeline)** (`jenkins`), step `ci`: 2.580.3.
- **PMD** (`pmd`), step `quality`: 7.30.0.
- **Renovate** (`renovate`), step `quality`: n/a.
- **SpotBugs** (`spotbugs`), step `quality`: 4.10.5.0.
- **Spotless** (`spotless`), step `quality`: 3.12.0.

## 2026.12.8 - 2026-12-06

Test management and Patterns steps, and AGENTS.md. _(plan 3d3)_

### Added

- Wizard step `patterns`.
- Wizard step `tms`.
- **AGENTS.md for coding agents** (`agents-md`), step `patterns`: n/a.
- **Allure TestOps** (`allure-testops`), step `tms`: n/a.
- **Object Mother** (`object-mother`), step `patterns`: n/a.
- **Page Factory** (`page-factory`), step `patterns`: n/a.
- **Qase** (`qase`), step `tms`: 4.1.67.
- **TestRail** (`testrail`), step `tms`: n/a.
- **Xray** (`xray`), step `tms`: 1.1.0, 0.12.0.
- **Zephyr Scale** (`zephyr-scale`), step `tms`: n/a.

## 2026.12.7 - 2026-12-06

Utilities in groups A-H: processors, cloud SDKs, security and test tools. _(plan 3d2)_

### Added

- **Angus Mail** (`angus-mail`), step `utilities`: 2.0.5.
- **Awaitility** (`awaitility`), step `utilities`: 4.4.0.
- **AWS SDK for Java 2 (S3)** (`aws-sdk`), step `utilities`: 2.59.16.
- **Azure SDK for Java (Blob Storage)** (`azure-sdk`), step `utilities`: 1.3.10.
- **Bouncy Castle** (`bouncy-castle`), step `utilities`: 1.87.
- **ClassGraph** (`classgraph`), step `utilities`: 6.0.2, 5.0.2.
- **Apache Commons IO** (`commons-io`), step `utilities`: 2.22.0.
- **Apache Commons Lang3** (`commons-lang3`), step `utilities`: 3.22.0.
- **Apache Commons Text** (`commons-text`), step `utilities`: 1.15.0.
- **Google Cloud Storage** (`google-cloud`), step `utilities`: 26.94.0.
- **GreenMail** (`greenmail`), step `utilities`: 2.1.16.
- **Guava** (`guava`), step `utilities`: 33.8.0-jre.
- **Hibernate Validator** (`hibernate-validator`), step `utilities`: 9.2.0.Final.
- **JSch** (`jsch`), step `utilities`: 2.28.9.
- **jsoup** (`jsoup`), step `utilities`: 1.24.1.
- **Lombok** (`lombok`), step `utilities`: 1.18.48.
- **Manifold** (`manifold`), step `utilities`: 2026.1.16.
- **MapStruct** (`mapstruct`), step `utilities`: 1.6.3.
- **MinIO Java SDK** (`minio`), step `utilities`: 9.0.4.
- **Mockito** (`mockito`), step `utilities`: 5.25.0.
- **Mockito extension for JUnit** (`mockito-junit`), step `utilities`: 5.25.0 (hidden companion option).
- **Nimbus JOSE + JWT** (`nimbus-jose-jwt`), step `utilities`: 10.11.
- **Apache PDFBox** (`pdfbox`), step `utilities`: 3.0.8.
- **Reflections** (`reflections`), step `utilities`: 0.10.2 (deprecated).

## 2026.12.6 - 2026-12-06

Assertions, logging, reports and retries, and the Utilities step. _(plan 3d)_

### Added

- Wizard step `utilities`.
- **Allure Report 3** (`allure3`), step `reports`: 3.33.0.
- **ChainTest** (`chaintest`), step `reports`: 1.0.12 (deprecated).
- **ExtentReports** (`extentreports`), step `reports`: 5.1.2 (deprecated).
- **JUnit Pioneer (retrying tests)** (`junit-pioneer`), step `utilities`: 2.3.0.
- **SLF4J + Log4j 2** (`log4j2`), step `logging`: 2.26.1, 2.25.6.
- **ReportPortal** (`reportportal`), step `reports`: 5.6.8, 5.5.8.
- **ReportPortal appender for Log4j 2** (`reportportal-log4j`), step `reports`: 5.4.0 (hidden companion option).
- **ReportPortal appender for Logback** (`reportportal-logback`), step `reports`: 5.4.0 (hidden companion option).
- **Surefire re-run of failed tests** (`surefire-rerun`), step `utilities`: 3.6.1.
- **TestNG retry analyzer** (`testng-retry`), step `utilities`: 7.12.0.
- **Google Truth** (`truth`), step `assertions`: 1.4.5.

## 2026.12.5 - 2026-12-05

Test data, Configuration and DI steps. _(plan 3c2)_

### Added

- Wizard step `config`.
- Wizard step `data`.
- **cucumber-guice** (`cucumber-guice`), step `config`: 8.1.0, 7.34.9 (hidden companion option).
- **cucumber-picocontainer** (`cucumber-picocontainer`), step `config`: 8.1.0, 8.0.4, 7.34.9 (hidden companion option).
- **cucumber-spring** (`cucumber-spring`), step `config`: 8.1.0 (hidden companion option).
- **CSV test data** (`data-csv`), step `data`: 1.14.1.
- **Excel test data** (`data-excel`), step `data`: 6.0.0, 5.5.1.
- **JSON test data** (`data-json`), step `data`: 3.1.9, 2.21.9, 2.15.0.
- **YAML test data** (`data-yaml`), step `data`: n/a.
- **Datafaker** (`datafaker`), step `data`: 3.0.0, 2.7.0.
- **dotenv-java** (`dotenv`), step `config`: 3.2.0.
- **EasyRandom** (`easy-random`), step `data`: 6.0.1.
- **Guice** (`guice`), step `config`: 7.0.0 (deprecated).
- **Instancio** (`instancio`), step `data`: 6.2.2, 5.6.0.
- **Jackson 2 YAML** (`jackson2-yaml`), step `data`: 2.21.9 (hidden companion option).
- **Jackson 3 YAML** (`jackson3-yaml`), step `data`: 3.3.0, 3.1.9 (hidden companion option).
- **Owner** (`owner`), step `config`: 1.0.12 (deprecated).
- **PicoContainer (Cucumber / Serenity)** (`picocontainer`), step `config`: 2.16, 2.15.2.
- **SmallRye Config** (`smallrye-config`), step `config`: 4.3.0, 3.18.3.
- **Spring (dependency injection)** (`spring-di`), step `config`: 7.1.0.
- **Typesafe Config** (`typesafe-config`), step `config`: 1.4.10.

## 2026.12.4 - 2026-12-05

Database step: JDBC drivers, access libraries, migrations, Redis and MongoDB clients and Testcontainers. _(plan 3c)_

### Added

- Wizard step `db`.
- **Flyway** (`flyway`), step `db`: 13.13.0, 12.11.0.
- **Flyway MySQL and MariaDB support** (`flyway-mysql`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway Oracle support** (`flyway-oracle`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway PostgreSQL support** (`flyway-postgresql`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **Flyway SQL Server support** (`flyway-sqlserver`), step `db`: 13.13.0, 12.11.0 (hidden companion option).
- **H2 (demo database)** (`h2`), step `db`: 2.5.252, 2.4.240.
- **Hibernate ORM** (`hibernate`), step `db`: 7.4.17.Final, 6.6.59.Final.
- **HikariCP** (`hikaricp`), step `db`: 7.1.0 (hidden companion option).
- **JDBC** (`jdbc`), step `db`: JDK.
- **Jdbi** (`jdbi`), step `db`: 3.55.0.
- **Jedis** (`jedis`), step `db`: 8.1.0, 7.5.3.
- **Lettuce** (`lettuce`), step `db`: 7.9.0.RELEASE, 6.9.0.RELEASE.
- **Liquibase** (`liquibase`), step `db`: 5.0.4, 4.33.0.
- **MariaDB** (`mariadb`), step `db`: 4.0.0, 3.5.11.
- **MongoDB** (`mongodb`), step `db`: 5.16.0.
- **Microsoft SQL Server** (`mssql`), step `db`: 13.6.3.jre11.
- **MyBatis** (`mybatis`), step `db`: 3.6.0.
- **MySQL** (`mysql`), step `db`: 26.10.0, 9.7.0.
- **Oracle Database** (`oracle`), step `db`: 23.26.4.0.0.
- **PostgreSQL** (`postgresql`), step `db`: 42.7.15.
- **Spring JdbcTemplate** (`spring-jdbc`), step `db`: 7.1.0.
- **SQLite** (`sqlite`), step `db`: 3.54.1.0.
- **Testcontainers** (`testcontainers`), step `db`: 2.0.5, 1.21.4.
- **Testcontainers MariaDB module** (`testcontainers-mariadb`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers MongoDB module** (`testcontainers-mongodb`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers SQL Server module** (`testcontainers-mssql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers MySQL module** (`testcontainers-mysql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers Oracle Database Free module** (`testcontainers-oracle`), step `db`: 2.0.5, 1.21.4 (hidden companion option).
- **Testcontainers PostgreSQL module** (`testcontainers-postgresql`), step `db`: 2.0.5, 1.21.4 (hidden companion option).

## 2026.12.3 - 2026-12-05

API clients, JSON libraries and API extras (Karate, Pact, JSON Schema validation and others). _(plan 3b2)_

### Added

- **Gson** (`gson`), step `api`: 2.15.0 (deprecated).
- **Jackson 3** (`jackson3`), step `api`: 3.3.0, 3.1.9.
- **Java HttpClient** (`java-httpclient`), step `api`: JDK.
- **JSON Schema Validator (REST Assured)** (`json-schema-validator`), step `api`: 6.3.0.
- **JsonUnit** (`jsonunit`), step `api`: 6.4.1.
- **Karate** (`karate`), step `api`: 2.1.4.
- **OkHttp** (`okhttp`), step `api`: 4.12.0.
- **Pact JVM** (`pact`), step `api`: 4.7.7.
- **Playwright API (APIRequestContext)** (`playwright-api`), step `api`: 1.65.2.
- **Retrofit** (`retrofit`), step `api`: 3.0.0, 2.12.0.

## 2026.12.2 - 2026-12-04

Web UI engines: Selenide, Selenium-Jupiter and WebDriverManager; Stagehand is listed as deprecated. _(plan 3b)_

### Added

- **Selenide** (`selenide`), step `web`: 7.19.3.
- **Selenium-Jupiter** (`selenium-jupiter`), step `web`: 6.3.2.
- **stagehand** (`stagehand`), step `web`: 2.1.0 (deprecated).
- **WebDriverManager** (`webdrivermanager`), step `web`: 6.4.1.

## 2026.12.1 - 2026-12-04

Runners and BDD approaches: JUnit 5, Cucumber and Serenity, and the new Approach step. _(plan 3a)_

- Allure Report gets the 2.35.6 adapter line, used with JUnit 5.

### Added

- Wizard step `approach`.
- **Allure adapter for Cucumber** (`allure-cucumber`), step `reports`: 3.1.1, 2.35.6 (hidden companion option).
- **Classic tests** (`classic`), step `approach`: n/a.
- **Cucumber (BDD)** (`cucumber`), step `approach`: 8.1.0, 7.34.9.
- **JUnit 5** (`junit5`), step `runner`: 5.14.5.
- **Serenity BDD** (`serenity`), step `approach`: 5.4.2.

### Changed

- **Allure Report** (`allure`): 3.1.1 → 3.1.1, 2.35.6.

## 2026.12.0 - 2026-12-04

First Java catalog: build, runner, web, API, assertions, logging, reports and CI steps with one or two options each. _(plans 1-2)_

### Added

- Wizard step `api`.
- Wizard step `assertions`.
- Wizard step `build`.
- Wizard step `ci`.
- Wizard step `logging`.
- Wizard step `reports`.
- Wizard step `runner`.
- Wizard step `web`.
- **Allure Report** (`allure`), step `reports`: 3.1.1.
- **AspectJ Weaver** (`aspectj`), step `reports`: 1.9.27.
- **AssertJ** (`assertj`), step `assertions`: 3.27.7.
- **GitHub Actions** (`github-actions`), step `ci`: n/a.
- **Jackson 2** (`jackson2`), step `api`: 2.21.9.
- **Java 17 LTS** (`java-17`), step `build`: 17.
- **Java 21 LTS** (`java-21`), step `build`: 21.
- **Java 25 LTS** (`java-25`), step `build`: 25.
- **JUnit 6** (`junit6`), step `runner`: 6.1.3.
- **Playwright for Java** (`playwright`), step `web`: 1.65.2.
- **REST Assured** (`rest-assured`), step `api`: 7.0.0, 6.3.0, 5.5.7.
- **Selenium WebDriver 4** (`selenium`), step `web`: 4.54.0.
- **SLF4J + Logback** (`slf4j-logback`), step `logging`: 1.6.8.
- **TestNG** (`testng`), step `runner`: 7.12.0.
