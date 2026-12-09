# Plan 3i: Other Protocols and Formats Step (spec step 7) Implementation Plan

> **Resume note (2026-12-09, WIP commit; remove before the PR).**
> - Done: Tasks 1–5 code and docs: step `protocols` (order 8), 10 options, `catalogVersion` 2026.12.17, templates,
>   generator flags, `protocols` starter, 6 harness combos (each PASSED alone on real JDKs), `generate-protocols.test.ts`,
>   two-sided gRPC/Protobuf ↔ Google Cloud conflict, SpotBugs `exclude.xml.hbs`. `npm test` 1615/1615, typecheck clean,
>   `app:e2e` 54/54. The 122 old combos regenerate with no diff apart from `catalogVersion`.
>   Docs updated: this plan (rulings, self-review), the 3a roadmap, `decisions.md` step 7 status, `catalog-verification.md`, README.
> - In progress: the full harness run (128 combos); it was stopped after 2 PASS because of a shutdown.
> - Next: (1) run the full harness again (command in the 3a plan / plan 3h), target 0 FAIL / 0 SKIP. (2) Add to
>   `docs/decisions.md` a "Повторна перевірка (2026-12-09, план 3i …)" block with the R-P1…R-P10 rulings and the harness
>   counts, plus a "Відкладені відомі обмеження (план 3i)" section. (3) Update the `pom.ts` `testScopeFits` doc comment
>   (it should mention protocols). (4) Remove this note, push, and open the PR "Plan 3i: other protocols and formats
>   (step 7)". Then wait for CI, post a PR comment with the harness counts, and clean up `C:\Dev\fb-*-3i`,
>   `C:\Dev\spike3i-*`, `C:\Dev\gen-all-3i.mjs`, `C:\Dev\pmp.jar` and `C:\Dev\metrics-3i.json`.
> - Versions: grpc 1.86.0, protobuf 4.36.2 (protobuf-maven-plugin 5.1.13), avro 1.12.2, okhttp 4.12.0, tyrus 2.2.2,
>   kafka-clients 4.4.0, amqp-client 5.38.0 (Netty excluded), testcontainers-kafka/rabbitmq 2.0.5.
> - NOT VERIFIED: the Docker broker tests (only CI Linux runs them); Testcontainers previous (1.21.4) + Kafka at runtime.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add the optional step **Other protocols** of the spec (step 7): the user ticks only the protocols the product
speaks, and the generated project gets a client, a sample contract file and a smoke test that **really speaks the
protocol in-process** (no Docker, no broker, no external service):
- GraphQL and SOAP over HTTP on top of REST Assured (`.graphql` files in `resources/graphql/`, a WSDL in `resources/wsdl/`);
- gRPC with Java code generated from `src/test/proto/` (Maven plugin) and an in-process server; Protobuf and Avro
  message formats with build-time code generation;
- WebSocket with OkHttp or Tyrus against a generated echo server, and Playwright's `routeWebSocket` for browser tests;
- Kafka and RabbitMQ (`messaging/` package): producer/consumer configuration, an in-memory smoke test (Kafka
  `MockProducer`/`MockConsumer`) and real-broker tests through Testcontainers in the `docker` group (out of smoke);
- the **Protocols** starter.

**Architecture:**
- **Catalog data:** step `protocols` (order 8, after API; Database and every later step move one place down), ten
  options in six groups (`graphql`, `rpc`, `formats`, `soap`, `websocket`, `messaging`). GraphQL and SOAP have
  `module: api` (they extend the REST Assured client), Playwright WebSocket has `module: ui`, the rest
  `module: protocols`. New module kinds `protocols` and `tests-protocols`.
- **Engine:** multi-module projects get `framework/framework-protocols` (depends on `framework-core`) and
  `tests/protocols-tests` (depends on `framework-protocols`) when an option with `module: protocols` is chosen. No
  option id enters engine logic.
- **Generator:** `has.protocols` by step membership plus aliases (`has.graphqlRestAssured`, `has.soapRestAssured`,
  `has.grpcJava`, `has.protobufJava`, `has.websocketOkhttp`, `has.websocketTyrus`, `has.playwrightWebsocket`,
  `has.kafkaClients`); derived `has.protoCodegen` (gRPC or Protobuf), `has.generatedCode` (proto or Avro) and
  `has.dockerTests` (Testcontainers, Kafka or RabbitMQ). Test-scope artifacts whose owners are all `protocols` options
  go only to `protocols-tests` (the rule DB-only test artifacts already follow).
- **Templates:** one folder per option (`protocols-graphql`, `protocols-soap`, `protocols-grpc`, `protocols-protobuf`,
  `protocols-avro`, `protocols-ws-okhttp`, `protocols-ws-tyrus`, `protocols-ws-playwright`, `protocols-kafka`,
  `protocols-rabbitmq`) plus shared folders: `proto-build` (protobuf-maven-plugin), `ws-echo` (echo server),
  `docker-tests` (the `docker` profile and the Surefire `excludedGroups`, moved out of `db-testcontainers`).

**Tech Stack:** TypeScript (engine, generator), Handlebars templates, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-09-plan-3i-protocols.md` (versions, licences, convergence, deferrals).
- Spec: `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (step 7); decisions: `docs/decisions.md` ("Крок 7").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plan 3h.

## Versions (verified 2026-12-09 on Maven Central `maven-metadata.xml`)

| Option | Artifacts | License |
|---|---|---|
| `graphql-rest-assured` | none (REST Assured and WireMock of the API step) | generated code |
| `soap-rest-assured` | none (REST Assured `XmlPath`, WireMock) | generated code |
| `grpc-java` | `io.grpc:grpc-bom` **1.86.0** import; `grpc-protobuf`, `grpc-stub`, `grpc-inprocess` compile, `grpc-netty-shaded` runtime; plugin `protoc-gen-grpc-java` 1.86.0 | Apache-2.0 |
| `protobuf-java` | `com.google.protobuf:protobuf-java`, `protobuf-java-util` **4.36.2**; plugin `io.github.ascopes:protobuf-maven-plugin` **5.1.13**, `protoc` 4.36.2 | BSD-3-Clause |
| `avro` | `org.apache.avro:avro` **1.12.2**; plugin `avro-maven-plugin` 1.12.2 | Apache-2.0 |
| `websocket-okhttp` | `com.squareup.okhttp3:okhttp` **4.12.0** (the API option's pin) | Apache-2.0 |
| `websocket-tyrus` | `org.glassfish.tyrus.bundles:tyrus-standalone-client` **2.2.2** | EPL-2.0 OR GPL-2.0-with-classpath-exception |
| `playwright-websocket` | none (Playwright 1.65.2 of the web step) | generated code |
| `kafka-clients` | `org.apache.kafka:kafka-clients` **4.4.0**; `org.testcontainers:testcontainers-kafka` 2.0.5 (test) | Apache-2.0 |
| `rabbitmq` | `com.rabbitmq:amqp-client` **5.38.0** (Netty excluded); `org.testcontainers:testcontainers-rabbitmq` 2.0.5 (test) | Apache-2.0 OR GPL-2.0 OR MPL-2.0 |

Pins (`managedOnly`, all already used by other options at the same version): protobuf-java 4.36.2, guava 33.8.0-jre,
error_prone_annotations 2.53.0, gson 2.15.0 (gRPC, Protobuf util); commons-io 2.22.0, commons-codec 1.23.0,
commons-lang3 3.22.0 (Avro's commons-compress); slf4j-api 2.0.20 (Kafka, RabbitMQ, Testcontainers); kotlin-stdlib
2.3.21 and org.jetbrains:annotations 26.1.0 (OkHttp).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` and `details` ("Why chosen … What is generated … When not …") in `en` and `uk`,
  `verifiedAt: "2026-12-09"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.16 → **2026.12.17** (once).
- Old selections generate the same files apart from the catalog version stamp (checked by regenerating all 122 old
  harness combos and diffing against `main`); harness smoke counts of existing combos stay the same.
- Every harness combo passes `mvnw test -Psmoke -Denv=dev` (and `verify` where quality tools are chosen) without Docker.

## Rulings

- **R-P1 — scope.** 3i ships GraphQL (REST Assured ⭐), SOAP (REST Assured + XmlPath ⭐), gRPC (grpc-java ⭐ with
  `.proto` code generation), Protobuf (protobuf-java ⭐ + util), Avro, WebSocket (OkHttp ⭐, Tyrus, Playwright
  `routeWebSocket`), Kafka (kafka-clients ⭐ + Testcontainers Kafka) and RabbitMQ (Java client + Testcontainers).
  Deferred: Spring `HttpGraphQlTester`, Spring-WS and Spring Kafka (need a Spring Boot test context; precedent plan 3c2
  R-P2), Apache CXF (WSDL → JAX-WS client; ~40 transitive artifacts and a JAXB toolchain, the REST Assured variant covers
  request/response checks), the WireMock gRPC extension (only `1.0.0-beta.5` on Central, G11), Confluent Avro
  serializers and Schema Registry (not on Central, Confluent Community License), a docker-compose file with brokers
  (Testcontainers starts them from the tests; a compose file would be a second source of truth), Cucumber step
  definitions for protocols (as for hardware in 3h). *Cost if wrong:* a follow-up plan per item.
- **R-P2 — ⭐ is the first option of its group, not a default.** The step is optional and nothing is pre-selected (old
  selections keep their meaning). The recommended variant is listed first in its group and its "Why chosen" says so.
  *Cost if wrong:* a `default` flag later.
- **R-P3 — MQTT is not duplicated.** MQTT stays the `mqtt-hivemq` option of the Hardware / QAT step (plan 3h), with its
  in-process broker; the step 7 text in `docs/decisions.md` points there. *Cost if wrong:* moving one option.
- **R-P4 — module kinds `protocols` and `tests-protocols`.** Multi-module: `framework/framework-protocols` and
  `tests/protocols-tests`. GraphQL/SOAP live in the API modules (they extend `ApiClient`), the Playwright WebSocket test in
  the UI tests. `.proto` and `.avsc` contracts are test sources of the tests module (`src/test/proto`, `src/test/avro`):
  the generated message classes are test fixtures; the library holds the protocol-neutral helpers. *Cost if wrong:* a
  placement change when a user wants generated stubs in the library.
- **R-P5 — in-process smoke for every option, Docker only for brokers.** GraphQL and SOAP: own WireMock server per test
  class. gRPC: `grpc-inprocess` server with the generated `Greeter` service. Protobuf/Avro: binary (and JSON) round trips
  of generated messages. WebSocket: a generated RFC 6455 echo server (text, binary, ping, close; no extensions, no TLS)
  on 127.0.0.1 and a free port. Playwright: the page's WebSocket is answered by `routeWebSocket`. Kafka: `MockProducer`
  and `MockConsumer`. RabbitMQ: the client configuration and a fast failure against a closed port (the client has no
  in-memory broker). Real brokers: `KafkaContainerTest` and `RabbitMqContainerTest` in the `docker` group / tag, skipped
  without Docker, excluded from the default and smoke runs and enabled by `-Pdocker` (the Testcontainers DB pattern).
  The harness key `protocolTests` checks the smoke run executed exactly that many `*ProtocolTest` classes. *Cost if
  wrong:* a broker-specific behaviour shows up only in the `docker` run.
- **R-P6 — one protobuf line.** gRPC 1.86.0 is built against protobuf-java 3.25.9; the catalog pins 4.36.2 for runtime
  and `protoc`, because the generated code must match the runtime and 4.x is the maintained line (grpc-protobuf runs on
  4.x). gRPC auto-includes the Protobuf option. gRPC and Protobuf conflict with the Google Cloud option (its
  libraries BOM manages its own gRPC/protobuf lines); the constraint is declared on both sides (`fixStep: utilities` on
  the protocol options, `fixStep: protocols` on Google Cloud), so whichever is chosen second shows as disabled. *Cost if wrong:* a refused combination.
- **R-P7 — RabbitMQ without Netty.** amqp-client 5.38.0 declares Netty 4.2.21 but uses it only after `useNettyIo()`; the
  catalog excludes `netty-transport`, `netty-codec` and `netty-handler`, so the client uses blocking socket IO and does
  not conflict with the Netty 4.1 (AWS/Google SDK) or 4.2.19 (Azure, HiveMQ, Milo) options. *Cost if wrong:* a user who
  calls `useNettyIo()` adds Netty back.
- **R-P8 — Testcontainers modules without the BOM.** Kafka and RabbitMQ declare `testcontainers-kafka` /
  `testcontainers-rabbitmq` 2.0.5 directly (test scope) and do not require the Testcontainers DB option. With the DB
  option's previous variant (BOM 1.21.4) the core is managed to 1.21.4 under the 2.0.5 module: checked at pom
  level by a generator unit test (the CLI and the harness cannot select a previous variant); compilation and the Docker
  run of that mix are NOT VERIFIED. *Cost if wrong:* that mix fails at `-Pdocker` runtime.
- **R-P9 — Avro trusted packages.** Avro 1.12 refuses to instantiate generated classes outside its trusted packages;
  the generated `AvroCodec.trust(package)` adds the project's generated package to `ClassSecurityValidator`.
- **R-P10 — generated code and quality tools.** Generated classes live in `<basePackage>.generated.*`; the SpotBugs
  exclude file (now a template) skips that package when code generation is selected; PMD already skips
  `generated-*-sources`; Checkstyle checks only `src/`.

## Review Focus

- Convergence: every pin above is the version other options already use (catalog validation enforces one version per
  coordinate).
- Old selections: no diff apart from `catalogVersion` (the `docker-tests` move and the SpotBugs `.hbs` rename must be
  byte-identical).
- Smoke tests talk the protocol (no mocks of the client itself, except Kafka's official `MockProducer`/`MockConsumer`).

## Tasks

### Task 1: Research and spike
- [x] Versions, licences, convergence on JDK 17/21/25 in a spike project (gRPC in-process, Protobuf JSON, Avro, Kafka
  mocks, OkHttp/Tyrus against the echo server, RabbitMQ without Netty).

### Task 2: Catalog and engine
- [x] Module kinds `protocols` / `tests-protocols` (test first).
- [x] Step `protocols`, ten options, metrics, starter `protocols`, `catalogVersion`.

### Task 3: Generator and templates
- [x] `generate-protocols.test.ts` (fails first), flags, placement rule, templates, README section.
- [x] Regenerate the 122 old combos and diff.

### Task 4: Harness
- [x] Combos covering every option, JDK 17 and 25, single and multi, TestNG and JUnit, Cucumber, quality `verify`;
  key `protocolTests`. (Testcontainers previous + Kafka: unit test only, see R-P8.)

### Task 5: App and docs
- [x] Wizard E2E (step, starter), roadmap, `docs/decisions.md`, README.

## Self-review

- Spec step 7 coverage: every ? variant ships; the non-? variants that ship are Avro, Tyrus, Playwright
  `routeWebSocket`, Testcontainers Kafka/RabbitMQ. Deferred items and reasons are in R-P1; MQTT in R-P3.
- Catalog purity: no option id in engine or generator logic; templates test `has.protocols`, `has.generatedCode`,
  `has.dockerTests` and per-option flags.
- Old selections: all 122 old combos regenerated and diffed against `main` ? 0 files added, 0 removed, 0 changed
  apart from `catalogVersion`.
- Disabled states: every conflict has en/uk reasons and a `fixStep`; gRPC/Protobuf ? Google Cloud is two-sided.

## Execution notes

- New harness combos (all PASS on real JDKs, no Docker): `protocols-junit6-multi` (JDK 21, starter combo),
  `protocols-web-testng-java17-single`, `protocols-quality-java25-single` (`verify`),
  `protocols-cucumber-db-junit6-multi`, `protocols-all-no-examples-junit5-java17-multi` (all ten options, no
  examples), `protocols-grpc-web-testng-java25-multi`.
- Fixes found by the harness: RabbitMQ's container test needs Awaitility (`autoInclude`); SpotBugs flagged the
  generated protobuf/Avro classes, so its exclude file became a template that skips `*.generated.*`.
- The wizard E2E found the one-sided gRPC ? Google Cloud conflict; the reverse constraint was added to Google Cloud.
- NOT VERIFIED locally: the `docker` runs (`KafkaContainerTest`, `RabbitMqContainerTest`) ? only CI Linux with
  `HARNESS_DOCKER=1` runs them; the Testcontainers previous variant + Kafka/RabbitMQ at runtime.
