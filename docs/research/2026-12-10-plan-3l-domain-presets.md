# Plan 3l research — domain presets (spec step 19)

Date: 2026-12-10. Method: Maven Central `maven-metadata.xml` and artifact POMs fetched live on 2026-12-10
(`https://repo1.maven.org/maven2/<group path>/<artifact>/...`), project licence files, and a spike project (HAPI FHIR,
Prowide Core and jPOS next to REST Assured 6.3.0, OkHttp 4.12.0 and Jackson 3.1.9, Maven Enforcer
`dependencyConvergence` on) built with `mvnw verify` on JDK 17 and 25. Anything not fetched or run this session is
marked **NOT VERIFIED**.

## 0. Summary / recommendation

* Step 19 of the spec is a **domain preset**: it does not add a technology of its own; it pre-selects options that
  already exist (💡 "recommended for …" with a reason) and adds a "Domain notes" section to the generated README.
  Generic (no preset) stays the default.
* Almost every recommendation of `docs/decisions.md` (step 19) is already a catalog option after plans 3g–3k (Appium,
  MQTT, SNMP4J, gRPC, Kafka, WebSocket, Gatling, axe-core, ZAP, Dependency-Check, Bouncy Castle, Nimbus JOSE, PDFBox,
  Excel/CSV data, SOAP, Vault, TMS). Only the domain *standards* libraries are new.
* Two new options pass the bar (Maven Central, permissive licence, offline smoke test, convergence with pins only):
  **HAPI FHIR** (healthcare, FHIR R4 resources) and **Prowide Core** (finance, SWIFT MT messages).
* **jPOS** (ISO 8583), **dcm4che** (DICOM) and **Synthea** (synthetic patients) are deferred to README notes (§3).

## 1. Versions (Maven Central, 2026-12-10)

| Library | Coordinates | Chosen | Why not newer / older | Java | Licence |
|---|---|---|---|---|---|
| HAPI FHIR | `ca.uhn.hapi.fhir:hapi-fhir-base`, `hapi-fhir-structures-r4` (no BOM import, see §2) | 9.0.0 | latest GA (previous line 8.12.1) | 17+ (class files major 61) | Apache-2.0 |
| Prowide Core | `com.prowidesoftware:pw-swift-core` | SRU2025-10.3.20 | latest GA (2026-10-07); no SRU2026 release yet | 11+ | Apache-2.0 |
| jPOS | `org.jpos:jpos` | — (deferred) | 3.0.2 needs Java 24; 2.1.10 is the Java 8 line | 24+ / 8+ | AGPL-3.0 (commercial licence available) |
| dcm4che | `org.dcm4che:dcm4che-core` | — (deferred) | not on Maven Central (dcm4che.org repository) | — | MPL-1.1 / GPL-2.0 / LGPL-2.1 |
| Synthea | `org.mitre.synthea:synthea` | — (README only) | 4.0.0 is a command-line generator, not a test library | 17+ | Apache-2.0 |

HAPI FHIR brings, transitively: `org.hl7.fhir.utilities` / `org.hl7.fhir.r4` 6.10.3 (Apache-2.0), Saxon-HE 13.0
(MPL-2.0), xmlresolver 6.0.23 (Apache-2.0), icu4j 78.1 (Unicode-3.0), Jackson 3.1.8 (`tools.jackson`), Guava 33.8.0-jre,
commons-lang3/-text/-codec/-io, OpenTelemetry API 1.62.0 and annotations, slf4j-api 2.0.16. Saxon-HE's MPL-2.0 is a
file-level copyleft: using the unmodified jar in a test project is fine; it is noted in the option's licence note.

## 2. Dependency convergence (Enforcer `dependencyConvergence`)

Spike findings:

* **HAPI FHIR 9.0.0 does not converge on its own**: `hapi-fhir-structures-r4` 9.0.0 brings `org.hl7.fhir.utilities`
  6.10.3, which depends on `hapi-fhir-base` **8.10.0**, and `opentelemetry-instrumentation-annotations` 2.27.0 vs 2.28.0.
  Fix: declare `hapi-fhir-base` 9.0.0 in the root `dependencyManagement` next to `hapi-fhir-structures-r4` (the
  transitive 8.10.0 is managed up) and pin the annotations to 2.28.0. **Do not import `hapi-fhir-bom`**: the spike used
  it, but the BOM's parent is the HAPI build parent, whose `dependencyManagement` (hundreds of pins) comes in with the
  import. In the first harness run it downgraded `logback-core` to 1.6.5 next to `logback-classic` 1.5.x
  (`NoSuchMethodError` at start-up); without the BOM both `industry-*` combos pass.
* HAPI's transitive libraries are pinned to the versions other options already use (one version per coordinate):
  commons-io 2.22.0, commons-codec 1.23.0, commons-lang3 3.22.0, commons-text 1.15.0, slf4j-api 2.0.20,
  error_prone_annotations 2.53.0 (Guava 33.8.0-jre is already the catalog's), Jackson 3 `jackson-databind` /
  `jackson-core` 3.1.9 (the `jackson3` option's line; HAPI brings 3.1.8).
* **Excluded from HAPI** (not needed to parse and encode resources):
  * `com.squareup.okhttp3:okhttp-jvm` 5.3.2 and `com.squareup.okio:okio` 3.16.4 — the FHIR utilities' own web client
    (terminology servers). OkHttp 5 has the same `okhttp3.*` classes as the OkHttp 4.12.0 the `okhttp`, `retrofit` and
    `websocket-okhttp` options use (different artifactId, so convergence would not catch the duplicate classes), and
    Okio 3.16 does not converge with OkHttp 4.12's Okio 3.6.
  * `org.slf4j:jcl-over-slf4j` — duplicates the `org.apache.commons.logging` classes of `commons-logging`, which REST
    Assured's Apache HttpClient brings.
* **Prowide Core** brings commons-lang3 3.20.0, commons-text 1.15.0 and gson 2.14.0 (runtime): pinned to 3.22.0, 1.15.0
  and 2.15.0 (the catalog's versions).
* **jPOS 2.1.10** brings `bcprov-lts8on` / `bcpg-lts8on` 2.73.6 (the same `org.bouncycastle.*` classes as the Bouncy
  Castle option's `bcprov-jdk18on` 1.87, a duplicate-class clash convergence does not see), BeanShell 2.0b6 (a beta),
  jline 3.23, sleepycat `je`, `sshd-core`, `jdbm`, OSGi core and slf4j-api 1.7.32. jPOS 3.0.2 needs Java 24 (only the
  JDK 25 projects could use it) and brings jline 4, jna, micrometer, Jackson 2.22 and Bouncy Castle 1.86.

Result: HAPI FHIR + Prowide + REST Assured 6.3.0 + OkHttp 4.12.0 + Jackson 3.1.9 converge with the pins above; the spike
test (parse a FHIR R4 Bundle and round-trip it; build an MT103, write the FIN text and parse it back) passes on JDK 17
and JDK 25. JDK 21 is covered by the harness.

## 3. Deferrals

| Item | Why | Instead |
|---|---|---|
| jPOS (ISO 8583) | AGPL-3.0 (network copyleft; a ⚖ option could not be pre-selected anyway), 3.x needs Java 24, 2.1.x duplicates Bouncy Castle classes and drags a beta (BeanShell) and several runtime libraries | Finance domain note: when to use jPOS, its licence, how to add it |
| dcm4che (DICOM) | not on Maven Central (needs the dcm4che.org repository in the POM), tri-licence MPL/GPL/LGPL | Medical domain note |
| Synthea | a command-line generator of synthetic patients, not a library a test calls | Medical domain note: generate FHIR bundles with Synthea, read them with the HAPI FHIR option |
| HAPI FHIR REST client and validator | the client needs a FHIR server (or a stub), the validator needs `hapi-fhir-validation` + terminology packages (≈100 MB) | note in the option details |
| HAPI HL7 v2 (`ca.uhn.hapi:hapi-structures-v2x`) | last release 2.5.1 (2023), separate project | Medical domain note |
| Prowide ISO 20022 (`pw-iso20022`) | very large (≈ 60 MB of generated model classes) | Finance domain note |
| Domains Government, Media/Streaming, Gaming, Travel | decisions.md: "later if needed" | backlog |
| HIL, CAN / CAN FD, LIN, SOME/IP (Automotive), BLE wearables (Health & Fitness) | no maintained Java test stack; vendor tools (Vector CANoe, dSPACE) or Python (`python-can`) | ⚠ domain notes |

## 4. Presets (recommendations checked against the catalog, 2026-12-10)

Applied to the default selection (Playwright, REST Assured, JUnit 6, Java 21). "💡 only" = recommended but never
pre-selected (paid, restrictive licence, or not available with the current choices).

| Domain | Pre-selected (default selection) | 💡 only |
|---|---|---|
| Medical / Healthcare | HAPI FHIR, axe-core (Playwright), OWASP ZAP, Dependency-Check | Xray, TestRail (paid TMS), HashiCorp Vault (BUSL), axe-core (Selenium) |
| Health & Fitness | Appium Android, Appium iOS, axe-core (Playwright) | axe-core (Selenium) |
| Finance / Banking / FinTech | Prowide Core, Bouncy Castle, Nimbus JOSE + JWT, OWASP ZAP, Dependency-Check | HashiCorp Vault (BUSL) |
| Insurance | Excel data, CSV data, PDFBox, SOAP | — |
| Automotive | Appium Android (AAOS), HiveMQ MQTT client, Kafka | — |
| Sport / Betting | WebSocket (OkHttp), Kafka, Gatling | — |
| E-commerce / Retail | axe-core (Playwright), Gatling, visual comparison, GreenMail | axe-core (Selenium) |
| Telecom | gRPC, Protocol Buffers, Kafka, SNMP4J, Gatling | — |
| Logistics | Kafka, RabbitMQ, HiveMQ MQTT client, Appium Android, CSV data | — |
| EdTech | axe-core (Playwright), Gatling, Nimbus JOSE + JWT (LTI 1.3), visual comparison | axe-core (Selenium) |

REST Assured, Datafaker and Awaitility, recommended for several domains, are already in the default selection; they keep
their 💡 badge and the README lists them as "selected".
