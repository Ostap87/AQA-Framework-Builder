# Plan 3j research — non-functional testing (spec step 15)

Date: 2026-12-09. Method: Maven Central `maven-metadata.xml` fetched live on 2026-12-09
(`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`), artifact POMs and plugin descriptors
(`META-INF/maven/plugin.xml` of the plugin jars), Docker Hub / GHCR tag lists, the GitHub REST API
(`https://api.github.com/repos/<owner>/<repo>`) and two spike projects (`C:\Dev\spike-3j\pom.xml`, `pom2.xml`: every
library alone and together with the catalog's shared pins, Maven Enforcer `dependencyConvergence` on). Anything not
fetched or run this session is marked **NOT VERIFIED**.

## 0. Summary / recommendation

* Step 15 of the spec is optional, multi-select and off by default. Every option must still pass
  `mvnw test -Psmoke -Denv=dev` **without Docker, network keys or any external service**, so the checks that need
  nothing external (accessibility, own visual comparison, a short Gatling run) run against the embedded demo SUT,
  and the ones that need Docker (ZAP, Toxiproxy) follow the `docker` pattern of plans 3c/3i: skipped automatically
  without Docker, never in smoke.

  | Area | Option | Runs without external services | Where it runs |
  |---|---|---|---|
  | A11y | axe-core Selenium ⭐ (Selenium, Selenide) | yes (axe script is bundled in the jar) | smoke check of the login page; full scan in `-Pa11y` |
  | A11y | axe-core Playwright ⭐ | yes | same |
  | Visual | own `VisualComparator` ⭐ | yes (JDK `ImageIO`) | smoke self-check; baseline comparison in `-Pvisual` |
  | Perf | Gatling ⭐ (Java DSL, `gatling-maven-plugin`) | yes (demo SUT inside the Gatling JVM) | `mvnw verify -Pperf` |
  | Security | ZAP by Checkmarx ⭐ (Docker image + Java API client) | no — needs Docker | `-Psecurity`, skipped without Docker |
  | Security | OWASP Dependency-Check (Maven plugin) | no — needs the NVD data feed (a free NVD API key is strongly advised) | `mvnw verify -Psecurity` |
  | Resilience | Toxiproxy (Testcontainers module) | no — needs Docker | `-Pdocker`, skipped without Docker |

* Deferred (§4): Applitools Eyes 💲, Percy 💲, JMeter DSL, JMeter + `jmeter-maven-plugin`; Gatling Enterprise 💲 is
  only mentioned (it runs the same simulations, nothing to generate).

## 1. Versions (Maven Central, 2026-12-09)

| Library | Coordinates | Chosen | Why not newer | Licence |
|---|---|---|---|---|
| axe-core Selenium | `com.deque.html.axe-core:selenium` | 4.14.1 | latest GA | MPL-2.0 |
| axe-core Playwright | `com.deque.html.axe-core:playwright` | 4.14.1 | latest GA | MPL-2.0 |
| Gatling | `io.gatling.highcharts:gatling-charts-highcharts` (brings `io.gatling:gatling-app`) | 3.16.1 | latest GA | Gatling Highcharts licence (free use of the report module, no modification) + Apache-2.0 (`gatling-app` and the engine) |
| Gatling Maven plugin | `io.gatling:gatling-maven-plugin` | 4.22.4 | latest GA | Apache-2.0 |
| ZAP API client | `org.zaproxy:zap-clientapi` | 1.17.0 | latest GA (Dec 2025; the API is stable) | Apache-2.0 |
| ZAP image | `zaproxy/zap-stable` | `2.17.1` | latest stable tag (2026-11-29) | Apache-2.0 |
| Testcontainers core | `org.testcontainers:testcontainers` | 2.0.5 | the catalog's line (DB and protocols steps) | MIT |
| Toxiproxy module | `org.testcontainers:testcontainers-toxiproxy` (brings `eu.rekawek.toxiproxy:toxiproxy-java` 2.1.11) | 2.0.5 | same line | MIT / Apache-2.0 |
| Toxiproxy image | `ghcr.io/shopify/toxiproxy` | `2.13.0` | latest release (2026-10-14) | MIT |
| Dependency-Check | `org.owasp:dependency-check-maven` | 13.0.0 | latest GA (2026-08-03) | Apache-2.0 |
| Applitools Eyes (deferred) | `com.applitools:eyes-selenium-java5` / `eyes-playwright-java5` | 5.90.1 / 5.91.1 | — | Applitools SDK EULA |
| Percy (deferred) | `io.percy:percy-java-selenium` / `percy-playwright-java` | 2.2.1 / 1.2.1 | — | MIT (SDK), service paid |
| JMeter DSL (deferred) | `us.abstracta.jmeter:jmeter-java-dsl` | 2.3 | — | Apache-2.0 |
| jmeter-maven-plugin (deferred) | `com.lazerycode.jmeter:jmeter-maven-plugin` | 3.8.0 | no release since 2023 | Apache-2.0 |

GitHub (2026-12-09): `dequelabs/axe-core-maven-html` 96★ (pushed 2026-12-04), `gatling/gatling` 6 974★ (v3.16.1,
2026-11-16), `zaproxy/zaproxy` 16 411★ (v2.17.1, 2026-11-29), `zaproxy/zap-api-java` 52★ (v1.17.0),
`dependency-check/DependencyCheck` 7 821★ (v13.0.0), `Shopify/toxiproxy` 12 583★ (v2.13.0). None archived.

Plugin parameters checked in the plugin descriptors:

* `gatling-maven-plugin:4.22.4:test` — default phase `integration-test`, `requiresDependencyResolution=test`,
  parameters `simulationClass`, `runMultipleSimulations`, `jvmArgs`, `skip` (`gatling.skip`), `failOnError`,
  `resultsFolder` (`target/gatling`). So the simulation runs in `mvnw verify -Pperf`, after the unit-test phase.
* `dependency-check-maven:13.0.0:aggregate` — aggregator goal, default phase `verify`, requires online mode;
  `skip` (`dependency-check.skip`), `failBuildOnCVSS` (default 11 = never), `nvdApiKeyEnvironmentVariable`,
  `nvdApiKey`, `ossIndexAnalyzerEnabled`, `formats`.

## 2. Java 17 / 21 / 25

* axe-core 4.14.1: Java 8 bytecode, Jackson databind; JDK 17/21/25 fine (harness).
* Gatling 3.16.1: Scala 2.13.18, needs Java 11+; officially tested on 17/21/25 per the Gatling docs; the harness runs a
  perf combo on JDK 17 and on JDK 25.
* ZAP client: Java 8 bytecode. Testcontainers 2.0.5: Java 8+.
* Dependency-Check 13: Java 11+ (`requiredJavaVersion` 11 in the plugin descriptor).

## 3. Convergence (Maven Enforcer `dependencyConvergence`)

Each library alone converges in a minimal project. Next to the other catalog options the following pins are needed
(all already used elsewhere in the catalog at the same version, so `dependencyManagement` writes each once):

* **axe-core Selenium:** depends on `selenium-java` and WebDriverManager itself; both are excluded (the project's
  Selenium / Selenide option supplies Selenium; WebDriverManager is not needed for axe). Pins jackson-bom 2.21.9,
  commons-lang3 3.22.0, commons-io 2.22.0.
* **axe-core Playwright:** `com.microsoft.playwright:playwright` excluded (the Web UI option supplies it); pins
  jackson-bom 2.21.9, commons-io 2.22.0, commons-codec 1.23.0.
* **Gatling:** scala-library 2.13.18, Netty 4.2.20.Final (incl. native transport classifiers), netty-tcnative
  2.0.85, typesafe config 1.4.10, caffeine (error_prone 2.50.0 → pinned 2.53.0), Saxon-HE, jul-to-slf4j and slf4j-api
  2.0.20, brotli4j, jakarta.jms-api, pebble. Everything is test scope in the `nonfunctional-tests` module (multi) and
  in the single module. The catalog's `netty-bom` 4.2.19.Final pin (Azure SDK, HiveMQ MQTT, Eclipse Milo) would
  manage Gatling's Netty down by one patch release when combined: see ruling R-P6.
* **ZAP client:** no transitive dependencies besides the JDK. Testcontainers core 2.0.5 is declared with its own
  version (as the RabbitMQ option does), pins slf4j-api 2.0.20.
* **Toxiproxy:** toxiproxy-java brings gson 2.13.1 → pinned to the catalog's 2.15.0.
* **Dependency-Check:** a build plugin only (its classpath is separate from the project's).

## 4. Deferred options

* **Applitools Eyes 💲** — the Java SDK (`eyes-sdk-core-java5`) depends on `eyes-universal-core`, whose POM selects
  an OS-specific native binary through OS-activated profiles (`eyes-universal-core-win` 27.5 MB,
  `-linux`, `-mac`, `-mac-arm`, `-arm`, `-alpine`): the dependency set of the generated project changes with the
  machine that builds it, and nothing of it can be exercised without a paid API key (the harness could only compile
  it). Its convergence also needs five extra pins (jackson, commons-*, gson). Own `VisualComparator` ⭐ covers the
  visual step offline. Deferred to a later plan (connection depth with a `cloud` tag).
* **Percy 💲** — the Java SDKs only post DOM snapshots to the local Percy agent of the Node.js `@percy/cli`
  (`npx percy exec -- mvn test`), a non-Java tool the spec excludes; without it every snapshot is a no-op.
* **JMeter DSL** — 166 transitive artifacts, Log4j 2.22.1 with a 1.x binding, commons-text 1.11 (catalog 1.15), and
  `org.codehaus.groovy:groovy` 3.0.20, whose packages clash at run time with REST Assured 6's `org.apache.groovy` 5.x
  (split packages the enforcer cannot detect). Gatling ⭐ covers load testing.
* **JMeter + `jmeter-maven-plugin`** — no release since 2023 (3.8.0); it also needs `.jmx` files edited in the JMeter
  GUI, which a generated framework cannot keep meaningful.
* **Gatling Enterprise 💲** — runs the same simulations (`mvnw gatling:enterprise-deploy`); mentioned in the option
  text, nothing extra is generated.

## 5. Not verified

* ZAP and Toxiproxy tests against a real Docker daemon on this machine (it has none). They compile and are reported as
  skipped locally; the CI harness on Ubuntu runs them with `HARNESS_DOCKER=1` (passed on `66fa2f3`). Windows and other
  Docker hosts are **NOT VERIFIED**.
* Dependency-Check `aggregate` with a real NVD download (needs online NVD access, an API key and tens of minutes on
  the first run); the harness runs the `security` profile with `-Ddependency-check.skip=true`. **NOT VERIFIED.**
