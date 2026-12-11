# Plan 3i research — other protocols and formats (spec step 7)

Date: 2026-12-09. Method: Maven Central `maven-metadata.xml` fetched live on 2026-12-09
(`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`), artifact POMs, GitHub REST API
(`https://api.github.com/repos/<owner>/<repo>`) and a spike project (generated API-only multi-module project plus the
libraries below) built with `mvnw verify` (Maven Enforcer `dependencyConvergence` on) on JDK 17, 21 and 25. Anything
not fetched or run this session is marked **NOT VERIFIED**.

## 0. Summary / recommendation

* Step 7 of the spec ("Other protocols and formats") is optional and multi-select. Every option must pass
  `mvnw test -Psmoke -Denv=dev` **without Docker or any external service**, so each option gets an in-process
  counterpart for its smoke test:

  | Protocol | Smoke counterpart (no Docker) |
  |---|---|
  | GraphQL over HTTP | WireMock stub (WireMock is already compile scope in the REST Assured options) |
  | SOAP over HTTP | WireMock stub returning a SOAP envelope |
  | gRPC | grpc-java in-process transport (`grpc-inprocess`) with a generated test service |
  | Protobuf | binary and JSON (`JsonFormat`) round trip of a generated message |
  | Avro | binary round trip of a generated `SpecificRecord` |
  | WebSocket (OkHttp, Tyrus) | a generated minimal RFC 6455 echo server on 127.0.0.1 and a free port |
  | WebSocket in Playwright | `page.routeWebSocket` (the page's socket is answered by the test itself) |
  | Kafka | kafka-clients `MockProducer` / `MockConsumer` |
  | RabbitMQ | client configuration + fast failure against a closed port |

  Kafka and RabbitMQ also get a real-broker test through Testcontainers, tagged `docker`, excluded from smoke and
  skipped automatically without Docker (spec §8, same pattern as the Testcontainers DB option of plan 3c).

* Spring-only variants (`HttpGraphQlTester`, Spring-WS, Spring Kafka), Apache CXF, the WireMock gRPC extension,
  Confluent serializers and a docker-compose file are deferred (§4).

## 1. Versions (Maven Central, 2026-12-09)

| Library | Coordinates | Chosen | Why not newer | Licence |
|---|---|---|---|---|
| gRPC | `io.grpc:grpc-bom` (grpc-protobuf, grpc-stub, grpc-inprocess, grpc-netty-shaded) | 1.86.0 | latest GA | Apache-2.0 |
| gRPC codegen | `io.grpc:protoc-gen-grpc-java` | 1.86.0 | same line as the BOM | Apache-2.0 |
| Protobuf | `com.google.protobuf:protobuf-java`, `protobuf-java-util` | 4.36.2 | 4.37.x only RC on Central | BSD-3-Clause |
| protoc | `com.google.protobuf:protoc` (binary pulled by the plugin) | 4.36.2 | same as runtime | BSD-3-Clause |
| Proto Maven plugin | `io.github.ascopes:protobuf-maven-plugin` | 5.1.13 | latest GA; needs Java 17+ (the floor here) | Apache-2.0 |
| Avro | `org.apache.avro:avro`, `avro-maven-plugin` | 1.12.2 | latest GA | Apache-2.0 |
| OkHttp | `com.squareup.okhttp3:okhttp` | 4.12.0 | same pin as the API `okhttp` option (5.x is Kotlin-multiplatform, separate ruling of plan 3b) | Apache-2.0 |
| Tyrus | `org.glassfish.tyrus.bundles:tyrus-standalone-client` | 2.2.2 | 2.3.0 only milestones | EPL-2.0 OR GPL-2.0-with-classpath-exception |
| Kafka | `org.apache.kafka:kafka-clients` | 4.4.0 | latest GA | Apache-2.0 |
| RabbitMQ | `com.rabbitmq:amqp-client` | 5.38.0 | latest GA of 5.x | Apache-2.0 OR GPL-2.0 OR MPL-2.0 |
| Testcontainers modules | `org.testcontainers:testcontainers-kafka`, `testcontainers-rabbitmq` | 2.0.5 | same line as the DB option | MIT |
| Awaitility | `org.awaitility:awaitility` | 4.4.0 | existing catalog option | Apache-2.0 |
| Playwright | `com.microsoft.playwright:playwright` | 1.65.2 | existing catalog option; `routeWebSocket` since 1.48 | Apache-2.0 |

Docker images for the `docker` tests: `apache/kafka:4.4.0` (KRaft, matches the client) and
`rabbitmq:4.4.1-management-alpine`. Image tags NOT VERIFIED against Docker Hub in this session (no Docker on the
machine); the tests are skipped without Docker, so a wrong tag fails only the opt-in `-Pdocker` run.

## 2. Dependency convergence (Enforcer `dependencyConvergence`)

Findings of the spike (all with REST Assured + Jackson 2 in the same project):

* **gRPC 1.86.0** brings protobuf-java 3.25.9, guava 33.7.2-android, error_prone_annotations 2.51.0, gson 2.13.x.
  Pins: protobuf-java 4.36.2 (runtime and codegen are one line; grpc-protobuf works on 4.x), guava 33.8.0-jre,
  error_prone_annotations 2.53.0, gson 2.15.0 — all already used by other catalog options (guava, truth, minio,
  webdrivermanager, gson, extentreports), so they are written once with the same version.
* **protobuf-java-util 4.36.2** brings guava, gson, error_prone and j2objc — covered by the same pins.
* **Avro 1.12.2** brings jackson-core 2.22.1 (managed by jackson-bom 2.21.9 when Jackson 2 is selected),
  commons-compress 1.28.0 → commons-io 2.20.0, commons-codec 1.19.0, commons-lang3 3.18.0. Pins: commons-io 2.22.0,
  commons-codec 1.23.0, commons-lang3 3.22.0 (same as data-csv/webdrivermanager/liquibase).
* **kafka-clients 4.4.0** brings slf4j-api 1.7.36 at runtime scope → pin slf4j-api 2.0.20 (same as logging options).
* **amqp-client 5.38.0** declares netty-transport/codec/handler 4.2.21 as non-optional dependencies, but uses Netty only
  when `ConnectionFactory.useNettyIo()` is called; the default is blocking socket IO. The spike excluded the three
  Netty artifacts and the client connected/failed as expected → no Netty on the classpath, so no conflict with the
  AWS/Google Cloud SDK (Netty 4.1) or HiveMQ/Azure (Netty 4.2.19) options.
* **Testcontainers 2.0.5 modules** depend on `testcontainers` 2.0.5. With the DB option's *previous* variant
  (BOM 1.21.4) the core is managed to 1.21.4 while the module stays 2.0.5 — compile-tested in the harness combo
  `protocols-tc-previous`; runtime with Docker NOT VERIFIED.
* **google-cloud** (libraries-bom) manages its own grpc and protobuf lines; gRPC and Protobuf options are marked
  `conflictsWith google-cloud` rather than tested for convergence against the BOM (cost if wrong: a valid combination
  is refused; the user still can pick AWS/Azure/MinIO).

## 3. Code generation

* `.proto` → Java: ascopes `protobuf-maven-plugin` 5.1.13, goal `generate-test`, `protoc` 4.36.2 downloaded as a Maven
  binary (`kind="binary-maven"`), `protoc-gen-grpc-java` 1.86.0 plugin only when gRPC is selected. Sources in
  `src/test/proto`. The older `org.xolstice.maven.plugins:protobuf-maven-plugin` 0.6.1 (2018) is unmaintained.
* `.avsc` → Java: `avro-maven-plugin` 1.12.2, goal `schema`, `src/test/avro`, `stringType=String`.
* **Avro 1.12 trusted packages.** Avro 1.12.2 refuses to instantiate `SpecificRecord` classes outside its trusted
  packages (`SecurityException: class ... not trusted`). The generated helper registers the project's generated
  package with `ClassSecurityValidator.setGlobal(ClassSecurityValidator.composite(getGlobal(), predicate))`
  (package `org.apache.avro.util`). Without it, `fromByteBuffer` fails.
* Generated classes are excluded from SpotBugs (they are generated, findings are not actionable); PMD already skips
  `generated-*-sources`; Checkstyle checks only `src/`.

## 4. Deferred / not offered

| Option | Reason |
|---|---|
| Spring `HttpGraphQlTester`, Spring-WS, Spring Kafka | Need a Spring Boot test context (precedent: plan 3c2 R-P2 deferred Spring Boot-only variants) |
| Apache CXF 4.2.4 (WSDL → client) | ~40 transitive artifacts, wsdl2java plugin, JAXB/Jakarta convergence; the REST Assured + XmlPath variant covers request/response testing |
| WireMock gRPC extension | only `1.0.0-beta.5` on Central (no GA) |
| Confluent Avro serializers | not on Maven Central (packages.confluent.io), Confluent Community License for Schema Registry |
| docker-compose with brokers | Testcontainers starts the brokers from the tests; a compose file would be a second source of truth |
| MQTT in step 7 | already offered by plan 3h (`mqtt-hivemq`, hardware step) with an in-process broker; not duplicated |

## 5. Sources

* https://repo1.maven.org/maven2/io/grpc/grpc-bom/maven-metadata.xml
* https://repo1.maven.org/maven2/io/grpc/protoc-gen-grpc-java/maven-metadata.xml
* https://repo1.maven.org/maven2/com/google/protobuf/protobuf-java/maven-metadata.xml
* https://repo1.maven.org/maven2/io/github/ascopes/protobuf-maven-plugin/maven-metadata.xml
* https://repo1.maven.org/maven2/org/apache/avro/avro/maven-metadata.xml
* https://repo1.maven.org/maven2/org/glassfish/tyrus/bundles/tyrus-standalone-client/maven-metadata.xml
* https://repo1.maven.org/maven2/org/apache/kafka/kafka-clients/maven-metadata.xml
* https://repo1.maven.org/maven2/com/rabbitmq/amqp-client/maven-metadata.xml
* https://repo1.maven.org/maven2/com/rabbitmq/amqp-client/5.38.0/amqp-client-5.38.0.pom
* https://repo1.maven.org/maven2/org/testcontainers/testcontainers-kafka/maven-metadata.xml
* https://repo1.maven.org/maven2/org/wiremock/wiremock-grpc-extension/maven-metadata.xml
* https://playwright.dev/java/docs/api/class-page#page-route-web-socket
* https://grpc.io/docs/languages/java/, https://protobuf.dev/, https://avro.apache.org/docs/
* https://www.rfc-editor.org/rfc/rfc6455 (echo server)
