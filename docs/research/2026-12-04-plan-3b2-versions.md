# Research 3b2: Java API-testing library versions (verified 2026-12-04)

Sources use the prefix `C` = `https://repo1.maven.org/maven2/`. Release dates are the timestamps of the `.pom` file in the Central directory listing (or GitHub release / changelog date where noted). Pre-releases (alpha/beta/RC/M) excluded.

## Summary table

| # | Library | Latest stable (date) | Previous line (latest) | Min Java | Maven coordinates for a test project |
|---|---------|----------------------|------------------------|----------|--------------------------------------|
| 1 | Karate 2.x | 2.1.4 (2026-10-22) | 1.5.2 (2025-11-30), groupId `io.karatelabs`; 1.4.1 (2023-10-16) was the last `com.intuit.karate` | 2.x: 21; 1.5.x: 17 | 2.x: `io.karatelabs:karate-junit6:2.1.4` (+ `org.junit.jupiter:junit-jupiter` supplied by you); 1.5.x: `io.karatelabs:karate-junit5:1.5.2` |
| 2 | Retrofit | 3.0.0 (2025-05-15) | 2.12.0 (2025-05-15) | not stated in POM (UNVERIFIED; OkHttp 4.12 baseline is Java 8) | `com.squareup.retrofit2:retrofit:3.0.0`, `converter-jackson:3.0.0` (Jackson 2), `converter-gson:3.0.0` |
| 3 | OkHttp | 5.5.1 (2026-10-22) | 4.12.0 (2023-10-17) | not stated in POM (UNVERIFIED) | Maven: `com.squareup.okhttp3:okhttp-jvm:5.5.1` (or the BOM `com.squareup.okhttp3:okhttp-bom:5.5.1`); 4.x: `com.squareup.okhttp3:okhttp:4.12.0` |
| 4 | Jackson 3 | 3.3.0 (2026-11-07, non-LTS); LTS 3.1.9 (2026-11-24) | Jackson 2: 2.23.0 latest (non-LTS); LTS 2.21.9 (2026-11-24) | 17 (databind 3.x `javac.src.version`=17) | `tools.jackson.core:jackson-databind:3.1.9` (LTS) or `3.3.0`; BOM `tools.jackson:jackson-bom`; annotations stay `com.fasterxml.jackson.core:jackson-annotations` |
| 5 | Gson | 2.15.0 (2026-10-24) | 2.14.0 | 8 (2.12.0+) | `com.google.code.gson:gson:2.15.0` |
| 6 | REST Assured | 7.0.0 (2026-11-27) | 6.3.0 (2026-10-23) | 17 (both) | `io.rest-assured:rest-assured`, `json-schema-validator`; 7.0.0 additionally needs `json-path-gpath` (see notes) |
| 7 | JsonUnit | 6.4.1 (2026-11-21) | 5.1.2 | 17 | `net.javacrumbs.json-unit:json-unit-assertj:6.4.1` + one JSON library |
| 8 | Pact JVM | 4.7.7 (2026-11-03); 4.6.x latest 4.6.21 (2026-06-19) | 4.6.21 | 17+ (4.6.x and 4.7.x) | `au.com.dius.pact.consumer:junit5:4.7.7` |
| 9 | Playwright APIRequestContext | 1.65.2 (2026-12-01) | n/a | 8 | `com.microsoft.playwright:playwright:1.65.2` (no extra artifact) |
| 10 | `java.net.http.HttpClient` | JDK built-in | n/a | 11 | nothing to add |

## 1. Karate

- Versions, Central: `C io/karatelabs/karate-junit6/maven-metadata.xml` gives release 2.1.4, lastUpdated 20261022075448. `C io/karatelabs/karate-junit5/maven-metadata.xml` gives release 1.5.2 (versions 1.5.0, 1.5.1, 1.5.2 only; lastUpdated 20251130). GitHub release v2.1.4 published_at 2026-10-22T07:56:52Z (https://api.github.com/repos/karatelabs/karate/releases).
- Artifacts: there is `karate-junit6` (2.x) and `karate-junit5` (1.x). `karate-junit5` has NO 2.x version, so JUnit 5 and 2.x do not mix. The `io.karatelabs` namespace also has `karate-core`, `karate-js`, `karate-gatling`, `karate-image`, `karate-playwright`, `karate-robot`, `karate-websocket`, `karate-grpc`, `karate-kafka`, `karate-archetype` (https://repo1.maven.org/maven2/io/karatelabs/).
- `karate-junit6` 2.1.4 POM (`C io/karatelabs/karate-junit6/2.1.4/karate-junit6-2.1.4.pom`): depends on `karate-core:2.1.4` and `org.junit.jupiter:junit-jupiter-api:${junit.version}` with scope `provided`. Parent defines `junit.version` = 6.1.3 (`C io/karatelabs/karate-parent/2.1.4/karate-parent-2.1.4.pom`). So the project must declare `org.junit.jupiter:junit-jupiter` itself. Migration guide says the same: https://raw.githubusercontent.com/karatelabs/karate/master/docs/MIGRATION_GUIDE.md ("karate-junit6 declares JUnit as a provided dependency ... You must add junit-jupiter explicitly"). The guide's own example uses junit-jupiter 5.10.1 with karate-junit6 2.0.4; whether a JUnit 5 jupiter runtime works with 2.1.4 is UNVERIFIED (the POM builds against 6.1.3).
- Min Java: 2.x is Java 21 (parent POM `java.release.version` = 21; https://raw.githubusercontent.com/karatelabs/karate/master/README_V2.md "Java 21 or higher"; migration guide "Karate v2 requires Java 21+"). 1.5.x is Java 17 (`C io/karatelabs/karate-parent/1.5.2/karate-parent-1.5.2.pom`, `<java.version>17`). Confirmed.
- GroupId: 1.5.x is `io.karatelabs` (not `com.intuit.karate`; parent POM `<groupId>io.karatelabs</groupId>`). `com.intuit.karate:karate-junit5` stops at 1.4.1 (`C com/intuit/karate/karate-junit5/maven-metadata.xml`, lastUpdated 2023-10-16). Java package names in 1.x remain `com.intuit.karate.*`; v2 uses `io.karatelabs.*` (migration guide shows `com.intuit.karate.junit5.Karate` still works as delegate, v2 class `io.karatelabs.junit6.Karate`).
- TestNG: no TestNG module for 2.x in the `io.karatelabs` namespace on Central, and the repo's module list (karate-core, karate-junit6, karate-gatling, karate-image, karate-js, ...) has none (https://github.com/karatelabs/karate). Docs sitemap has no TestNG page. Conclusion: no TestNG support in 2.x as an artifact; I could not find an explicit "TestNG dropped" statement, so the reason is UNVERIFIED.
- License and pricing: core framework is MIT (`LICENSE` "MIT License, Copyright (c) 2025 Karate Labs"; POM license MIT). https://karatelabs.io/pricing shows: Free $0 forever "Karate Framework (MIT licensed)" for API, UI, performance; paid: Xplorer Premium $200/user/year, IDE Pro (IntelliJ and VS Code plugins) listed as $64/user/year or $640 (page text ambiguous between monthly/annual), and custom-priced Enterprise (Async Protocol Pack: Kafka, gRPC, WebSocket, Webhook, SSE; Karate Agent; Enterprise IDE licenses; API Coverage; API Governance). Exact price lines are from page text and could be partly mis-parsed; check the page before quoting prices.
- Transitive deps, 2.1.4 `karate-core` (`C io/karatelabs/karate-core/2.1.4/karate-core-2.1.4.pom`): karate-js 2.1.4 (own JS engine), json-smart 2.6.0, jayway json-path 3.0.0, httpclient5 5.6.5, netty-handler and netty-codec-http 4.2.19.Final, snakeyaml 2.7, fastcsv 4.4.0, thymeleaf 3.1.5.RELEASE, picocli 4.7.7, brotli dec 0.1.2. NO Jackson and NO GraalVM in 2.x. Jackson 2.22.3 appears only as a BOM pin in the parent for the gatling module.
- Transitive deps, 1.5.2 `karate-core`: GraalVM js-scriptengine and js-language 24.0.0, armeria 1.33.4, httpclient 4.5.14, thymeleaf 3.1.2.RELEASE, jayway json-path 2.9.0, json-smart 2.5.2, snakeyaml 2.3, logback-classic 1.5.20, slf4j 2.0.17, antlr4-runtime, picocli 4.7.6, classgraph 4.8.181. Jackson is shaded/relocated under `karate.com.fasterxml.jackson` in the shade config (karate-core 1.5.2 POM lines ~233-261), so it should not clash with project Jackson. 2.x Netty 4.2.x can clash with other Netty users (Pact 4.7.7 also uses netty-handler 4.2.19.Final; Playwright does not use Netty).

## 2. Retrofit

- Metadata: `C com/squareup/retrofit2/retrofit/maven-metadata.xml` release 3.0.0 (lastUpdated 20250515163423); 2.x latest 2.12.0. Both POMs dated 2025-05-15.
- `retrofit:3.0.0` POM deps: `com.squareup.okhttp3:okhttp:4.12.0` (compile) and `kotlin-stdlib:2.1.21`. So Retrofit 3.0.0 on Central depends on OkHttp 4.12.0, not 5.x. (Retrofit trunk `gradle/libs.versions.toml` already uses okhttp 5.5.1 and jackson 2.23.0, unreleased.) `retrofit:2.12.0` depends on okhttp 3.14.9.
- `converter-jackson:3.0.0`: depends on `com.fasterxml.jackson.core:jackson-databind:2.19.0` (Jackson 2 only). `converter-gson:3.0.0`: `com.google.code.gson:gson:2.13.1`.
- Jackson 3 converter: none. Central directory `https://repo1.maven.org/maven2/com/squareup/retrofit2/` has no jackson3 artifact; `converter-jackson` source on trunk imports `com.fasterxml.jackson.databind`. Retrofit CHANGELOG trunk "Unreleased" has no Jackson 3 entry. Verdict: no official Jackson 3 converter. `retrofit-bom` exists (3.0.0).

## 3. OkHttp

- Metadata: `C com/squareup/okhttp3/okhttp/maven-metadata.xml` release 5.5.1 (2026-10-22). 4.x latest 4.12.0 (2023-10-17).
- Maven needs `okhttp-jvm`: README (https://raw.githubusercontent.com/square/okhttp/master/README.md, "Maven and JVM Projects"): "Maven projects must select between `okhttp-jvm` and `okhttp-android`. The `okhttp` artifact will be empty in Maven projects." Confirmed in the 5.5.1 root POM, which has only runtime deps kotlin-stdlib and okio and no okhttp-jvm dependency. `okhttp-jvm` 5.5.1 exists on Central (lastUpdated 20261022025321). For Gradle `okhttp` is fine.
- `okhttp-jvm:5.5.1` deps: `kotlin-stdlib:2.1.21` and `okio-jvm:3.18.1` (compile). `okhttp:4.12.0` deps: okio 3.6.0, kotlin-stdlib-jdk8 1.8.21.
- BOM: `com.squareup.okhttp3:okhttp-bom:5.5.1` exists and lists `okhttp-jvm` (grep count 1 in `C com/squareup/okhttp3/okhttp-bom/5.5.1/okhttp-bom-5.5.1.pom`).
- Min Java: not stated in POM or README text I read; UNVERIFIED.
- Clash to handle: Retrofit 3.0.0 pulls `okhttp:4.12.0`. If you add `okhttp-jvm:5.x` too, you get both 4.12.0 `okhttp` and `okhttp-jvm` on the classpath, with duplicate classes. Needs exclusion or avoiding 5.x with Retrofit 3.0.0 (UNVERIFIED whether Retrofit 3.0.0 works against 5.x binaries).

## 4. Jackson

- Source: https://raw.githubusercontent.com/FasterXML/jackson/main/README.md: "Jackson 3.3 and Jackson 2.23 (non-LTS) released" on Nov 7, 2026; "Jackson 3.1 (LTS) released" Feb 23, 2026; "Jackson 2.21 (LTS) released" Jan 18, 2026; "Jackson 3.2 (non-LTS)" Jun 8, 2026. LTS lines: 3.1 and 2.21 (also 2.18 earlier). Your belief that 3.1 is LTS is confirmed.
- Central: `tools.jackson.core:jackson-databind` latest 3.3.0 (2026-11-08 on Central); 3.1.9 latest in 3.1 line (2026-11-24). `com.fasterxml.jackson.core:jackson-databind` latest 2.23.0; 2.21.9 is latest 2.21 patch (2026-11-24).
- BOM: `tools.jackson:jackson-bom` exists (3.3.0, 3.1.9; `C tools/jackson/jackson-bom/maven-metadata.xml`). Jackson 2 BOM: `com.fasterxml.jackson:jackson-bom` 2.23.0.
- Annotations: jackson-databind 3.x depends on `com.fasterxml.jackson.core:jackson-annotations` (POM comment "3.x retains dep to annotations 2.x"). In `jackson-bom` 3.3.0 `jackson.version.annotations` = `2.23`; in 3.1.9 = `2.21`. Annotations use two-digit versions (`2.21`, `2.22`, `2.23`; no patch digit since 2.20). Note `C com/fasterxml/jackson/core/jackson-annotations/maven-metadata.xml` lists `<release>3.0-rc5</release>` (a pre-release; do not use it).
- Modules for 3.x: `tools.jackson.core:jackson-core`, `jackson-databind`; the group for 3.x core is `tools.jackson.core` while the annotations group stays `com.fasterxml.jackson.core`.
- Min Java 17 for databind 3.x (`javac.src.version` 17 in its POM).

## 5. Gson

- `C com/google/code/gson/gson/maven-metadata.xml` release 2.15.0; POM dated 2026-10-24. Prior: 2.14.0.
- README quote (https://raw.githubusercontent.com/google/gson/main/README.md, line 9): "Gson is currently in maintenance mode; existing bugs will be fixed, but large new features will likely not be added." Confirmed. README: "Gson 2.12.0 and newer: Java 8".

## 6. REST Assured

Sources: `C io/rest-assured/rest-assured/maven-metadata.xml` (7.0.0 lastUpdated 20261127134324), changelog https://raw.githubusercontent.com/rest-assured/rest-assured/master/changelog.txt.

- 6.0.0 changelog (2025-12-12): "New minimum Java baseline is now 17", "New minimum Groovy base is now 5.x", "Support for Jackson 3 object mapping", "Support for Yasson 3 object mapping", "Support for jakarta JsonB/Johnzon 3 object mapping".
- So 6.3.0 supports Jackson 2, Jackson 3, Gson, JSON-B (Yasson/Johnzon), plus Jackson 1 (deprecated), json-simple, JAXB. Confirmed by `C io/rest-assured/rest-assured/6.3.0/rest-assured-6.3.0.pom` (optional deps: jackson-databind com.fasterxml, tools.jackson databind, jackson 1 asl, gson, json-simple, johnzon-mapper, yasson, jakarta.json-api). Also 6.3.0 changelog: "Added the object mapper factory interfaces ... Jackson2ObjectMapperFactory, Jackson3ObjectMapperFactory, ... JsonbObjectMapperFactory".
- 7.0.0 also supports Jackson 3 (optional `tools.jackson.core:jackson-databind` in its POM). 7.0.0-RC1 changelog: "Jackson 1 (org.codehaus.jackson) support is removed ... Use Jackson 2 or 3 instead". 7.0.0 changelog: "REST Assured prefers Jackson 3 for object mapping when it's on the classpath"; JsonPath "now prefers Jackson 3 over Jackson 2 when both are on the classpath".
- Object mapper libs are optional dependencies you add yourself. Compile-against versions in 7.0.0: Jackson 2 2.22.4, Jackson 3 3.2.4, Gson 2.15.0 (changelog 7.0.0-RC1; parent POM `jackson2.version` 2.22.4, `jackson3.version` 3.2.4).
- Min Java 17 for both (`maven.compiler.release` 17 in the 7.0.0 POM; 6.0.0 changelog).
- 7.0.0 breaking changes relevant to a generator: "REST Assured no longer includes a path engine or Groovy. Add io.rest-assured:json-path-gpath (and xml-path-gpath for XML and HTML) to keep using paths and jsonPath() as before"; `json-path` and `xml-path` renamed to `json-path-gpath` and `xml-path-gpath` (relocation poms in 7.x, removed in 8.0.0); default HTTP client switched to JDK `java.net.http.HttpClient` (`http-client-jdk`, runtime dep); new optional `json-path-jayway` module. `json-path-gpath`/`xml-path-gpath` are optional (not transitive) in the 7.0.0 `rest-assured` POM, so add them explicitly. 6.3.0 already published `json-path-gpath` as relocation pom and `rest-assured-bom`.
- `json-schema-validator`:
  - 6.3.0 (`C io/rest-assured/json-schema-validator/6.3.0/...pom`): `com.github.java-json-tools:json-schema-validator:2.2.14` (compile, excludes guava), `com.networknt:json-schema-validator:2.0.8` (excludes jackson-dataformat-yaml, snakeyaml), `com.google.guava:guava`, hamcrest. Both validators in 6.3.0; networknt 2.x is Jackson 2 based.
  - 7.0.0: `com.networknt:json-schema-validator:3.0.9` (primary), `tools.jackson.dataformat:jackson-dataformat-yaml`, `tools.jackson.core:jackson-databind`, and `java-json-tools` 2.2.14 marked optional. 7.0.0-RC1 changelog: "json-schema-validator now uses the networknt json-schema-validator 3.0.9 (was 2.0.8), which is built on Jackson 3, so the module brings Jackson 3 (and no longer Jackson 2 or Guava). REST Assured prefers Jackson 3 for object mapping when it's on the classpath, so if you use Jackson 2 for (de)serialization, configure ObjectMapperConfig.objectMapperConfig().defaultObjectMapperType(ObjectMapperType.JACKSON_2)". So a Jackson 2 project on 7.0.0 plus schema validation ends up with both Jackson 2 and 3 on the classpath.
- Also 6.3.0 `rest-assured` depends on Apache httpclient 4 (`org.apache.httpcomponents:httpclient`, httpmime); 7.0.0 does not.

## 7. JsonUnit

- `C net/javacrumbs/json-unit/json-unit-assertj/maven-metadata.xml` release 6.4.1 (POM 2026-11-21). 5.1.2 dated 2026-05-28 (previous major line).
- Min Java 17: parent POM `target.java.version` 17, used as compiler `<release>` (`C net/javacrumbs/json-unit/json-unit-parent/6.4.1/json-unit-parent-6.4.1.pom`). README does not state it, so this comes from the POM.
- `json-unit-assertj:6.4.1` deps: `json-unit-core:6.4.1`, `org.assertj:assertj-core:3.27.7` (compile), kotlin-stdlib (provided).
- `json-unit-core:6.4.1` hard dep: `com.jayway.jsonpath:json-path`. JSON libraries are optional and you must add one: Jackson 2 (`com.fasterxml.jackson.core:jackson-databind`), Jackson 3 (`tools.jackson.core:jackson-databind`), Johnzon (jakarta json), Gson, org.json, Moshi.
- Jackson 3 supported: yes. README (https://raw.githubusercontent.com/lukas-krecan/JsonUnit/master/README.md) has a "Jackson 3 Object Mapper customization" section with SPI `net.javacrumbs.jsonunit.providers.Jackson3ObjectMapperProvider`, and supported `json-unit.libraries` values: "gson, json.org, moshi, jackson2, jackson3". Built against Jackson 2.23.0 and 3.3.0.

## 8. Pact JVM

- `C au/com/dius/pact/consumer/junit5/maven-metadata.xml` release 4.7.7 (POM 2026-11-03). 4.6.x latest 4.6.21 (POM 2026-06-19). 4.7.0 had betas; 4.7.7 is stable.
- Artifact: `au.com.dius.pact.consumer:junit5:4.7.7`. Consumer submodules on Central: `groovy`, `java8`, `junit`, `junit5`, `kotlin`, `specs2_2.13`, `spock` (https://repo1.maven.org/maven2/au/com/dius/pact/consumer/). No JUnit 6 and no TestNG consumer module in 4.7.7. Provider side: `junit5`, `junit5spring`, `spring`, `spring6`, `spring7`, `maven`, `gradle`, no TestNG module.
- `junit5:4.7.7` depends on `consumer:4.7.7` and `org.junit.jupiter:junit-jupiter-api:5.14.4` (compile). JUnit 6 compatibility is UNVERIFIED (nothing in docs or POM about it).
- Min Java: 17+ for 4.7.x and 4.6.x (README table https://raw.githubusercontent.com/pact-foundation/pact-jvm/master/README.md: "4.7.x ... 17+ (tested up to 27) ... Kotlin 2.3.21"; "4.6.x ... 17+ ... Kotlin 1.8.22"; 4.5.x 11+). README "Latest Version" column is stale (says 4.7.0 / 4.6.20); Central is authoritative.
- 4.7.7 transitive versions (`C au/com/dius/pact/consumer/junit5/4.7.7/junit5-4.7.7.pom`): kotlin-stdlib 2.3.21, groovy 4.0.33 (plus groovy-json, groovy-xml), netty-handler 4.2.19.Final, ktor 3.6.0, httpclient5 5.6.5, org.json 20260814, guava 33.7.2-jre, tika-core 4.1.0, slf4j-api 2.0.20, commons-lang3 3.21.0. No Jackson in the 4.7.7 consumer/core POMs (grep count 0 for support, matchers, pactbroker; core model uses org.json). 4.6.21: kotlin-stdlib 1.8.22, groovy 4.0.29.

## 9. Playwright for Java: APIRequestContext

- Included in `com.microsoft.playwright:playwright` (class `com.microsoft.playwright.APIRequestContext` obtained via `playwright.request().newContext(...)`). The official API testing guide imports `com.microsoft.playwright.APIRequest`, `APIRequestContext`, `Playwright` with only the `playwright` artifact: https://playwright.dev/java/docs/api-testing. API reference page: https://playwright.dev/java/docs/api/class-apirequestcontext.
- Latest 1.65.2 (POM 2026-12-01; `C com/microsoft/playwright/playwright/maven-metadata.xml`). POM deps include gson, driver, driver-bundle (pulled in by the artifact), so a Gson version clash is possible. Min Java 8 (https://playwright.dev/java/docs/intro "Java 8 or higher").
- Test-runner deps for JUnit: add `org.junit.jupiter:junit-jupiter` yourself.

## 10. java.net.http.HttpClient

No Maven artifact; part of the JDK since Java 11 (module `java.net.http`). With a project baseline of 17+ nothing needs adding. (Source: JDK platform; I did not fetch an Oracle/OpenJDK page for this, so treat as general knowledge, not a read-from-URL fact.)

## Cross-cutting conflict notes

1. Java baselines: Karate 2.x needs 21; REST Assured 6/7, JsonUnit 6.4, Pact 4.6/4.7, Jackson 3 need 17; Karate 1.5.x needs 17. A generator must gate Karate 2.x on Java 21.
2. Jackson: Retrofit `converter-jackson` 3.0.0 is Jackson 2 only (2.19.0). REST Assured 7.0.0 prefers Jackson 3 if present and its `json-schema-validator` 7.0.0 drags in Jackson 3. Pact 4.7.7 and Karate 2.x bring no Jackson.
3. OkHttp: Retrofit 3.0.0 pulls `okhttp:4.12.0`; with OkHttp 5.x on Maven you need `okhttp-jvm` and must manage the duplicate.
4. Netty: Karate 2.1.4 and Pact 4.7.7 both use netty 4.2.19.Final (aligned).
5. JUnit: Karate 2.x (`provided` JUnit 6.1.3) vs Pact `junit5` (jupiter-api 5.14.4 compile). Mixing both in one project may force a JUnit version choice; UNVERIFIED how they behave together.
