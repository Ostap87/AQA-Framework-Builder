# Plan 3m research — more domain presets (Government, Media, Gaming, Travel)

Date: 2026-12-12. Method: Maven Central `maven-metadata.xml`, artifact POMs and Gradle module metadata fetched live on
2026-12-12 (`https://repo1.maven.org/maven2/<group path>/<artifact>/...`), the GitHub API (licence, stars, last push,
archived), the m3u8-parser 0.30 sources jar (API after the "master" → "multivariant" rename), and the standards pages
listed in each preset's `sourceUrls` (HTTP 200 on 2026-12-12; the ISO page of ISO/IEC 23009-1 answers 403 to scripts, so
the DASH Industry Forum guidelines are cited instead). The new option was built in generated projects (Maven and Gradle,
JDK 17, 21 and 25) by the harness. Anything not fetched or run this session is marked **NOT VERIFIED**.

## 0. Summary / recommendation

* Plan 3l deferred four domains of spec step 19 ("later if needed"): Government / public sector, Media / streaming,
  Gaming and Travel / hospitality. They follow the 3l conventions exactly: a preset only adds options, never removes the
  user's choices, Generic stays the default, paid and restrictive options get the 💡 badge only.
* Almost all needs are already catalog options: axe-core, ZAP, Dependency-Check, PDFBox, SOAP, Bouncy Castle, Nimbus
  JOSE + JWT, Gatling, visual comparison, Firefox/WebKit, Appium, WebSocket, gRPC, Protocol Buffers, Kafka, Pact,
  GreenMail, Datafaker, Awaitility.
* **One new option passes the bar**: `streaming-manifests` — HLS playlists parsed with **m3u8-parser 0.30**
  (`io.lindstrom:m3u8-parser`, MIT, no dependencies, Java 8+, on Maven Central) and DASH MPD manifests read with the
  JDK's own XML parser (no library). Offline smoke test on bundled sample manifests: the bitrate ladder, codecs and
  resolutions, segment durations against the target duration, DASH representations and duration, and a broken playlist
  rejected.
* Everything else is a README domain note (§3): DASH mpd-parser (Java 21+ and Jackson XML), veraPDF (GPL/MPL), EU DSS
  (LGPL), AltTester (own licence agreement, old logback and JUnit in compile scope), GameDriver (commercial), Moneta
  (not needed for a test framework), DRM, smart TVs, UDP netcode, GDS/NDC certification environments.

## 1. Versions (Maven Central, 2026-12-12)

| Library | Coordinates | Chosen | Why | Java | Licence |
|---|---|---|---|---|---|
| m3u8-parser | `io.lindstrom:m3u8-parser` | **0.30** (2025-05-19) | latest; 0.30 renamed "master" playlists to "multivariant" (`MultivariantPlaylistParser`, `MultivariantPlaylist`) — the template uses the new names | 8+ (Gradle module metadata `org.gradle.jvm.version` 8) | MIT |
| mpd-parser | `io.lindstrom:mpd-parser` | — (note) | 0.23 (2026-01); ≥ 0.18 needs Java 21 (the catalog supports 17), brings `jackson-dataformat-xml` 2.18.1 next to the catalog's Jackson lines; small project (GitHub `carlanton/mpd-tools`, MIT) | 21+ | MIT |
| veraPDF | `org.verapdf:validation-model` | — (note) | 1.30.4 on Central | 11+ | GPL-3.0-or-later / MPL-2.0-or-later (dual) |
| EU DSS | `eu.europa.ec.joinup.sd-dss:*` | — (note) | modular, large; LGPL-2.1 (GitHub `esig/dss`) | 11+ / 17+ | LGPL-2.1 |
| AltTester driver | `com.alttester:alttester` | — (note) | 2.4.1 (2026-11) on Central; POM licence "AltTester SDK License Agreement", GitHub repo GPL-3.0; compile-scope logback 1.2.13, JUnit 5.5, Tyrus 1.9, Lombok | 8+ | proprietary agreement / GPL-3.0 |
| Moneta (JSR 354) | `org.javamoney:moneta-core` | — (note) | 1.4.5 (2025-03); the generated tests use `BigDecimal` and ISO 4217 codes; add Moneta when the product uses it | 8+ | Apache-2.0 |

m3u8-parser facts: GitHub `carlanton/m3u8-parser` — 215 stars, not archived, last push 2025-05-19; the POM declares no
dependencies (Immutables-generated classes, no runtime dependency); the parser is strict by default (`ParsingMode.STRICT`:
unknown tags and attributes fail), `readPlaylist(String)` splits on `\n` only, so the helper reads through a
`BufferedReader` (CRLF files from Windows checkouts parse too). `PlaylistParserException` extends `IOException`.

## 2. Dependency convergence and Gradle

m3u8-parser has no dependencies, so Maven Enforcer `dependencyConvergence` and Gradle's resolution see nothing new; it
is a plain `compile` artifact (no Gradle plugin, no `gradlePlugins` data — the 6a/6b conventions need nothing else).
The DASH half uses `javax.xml.parsers` with secure processing and DOCTYPEs disallowed (XXE-safe), so it needs no
library at all. Harness: the option is in the three `industry-*` combos (Maven JUnit 5 multi JDK 25, Maven TestNG single
JDK 17, Gradle TestNG single JDK 17) and in the Media preset combos (Maven multi JDK 21, Gradle single JDK 17).

## 3. Deferrals (README domain notes instead of options)

| Item | Why | Instead |
|---|---|---|
| DASH `mpd-parser` | Java 21+, Jackson XML 2.18 next to the catalog's Jackson; the JDK parser covers the smoke checks | Media note; the option's DASH helper uses the JDK |
| DRM (Widevine, FairPlay, PlayReady) | Playwright's bundled Chromium has no Widevine CDM; licence servers and test keys are the vendor's | Media note: branded Chrome/Edge channel or real devices, the DRM vendor's test licence server |
| Smart TV / set-top boxes (Tizen, webOS, Roku, tvOS) | vendor SDKs and tools, no Maven Central Java stack | Media note (Android TV / Fire TV via the Appium Android option) |
| ffprobe / media file checks, loudness (EBU R 128) | native tool, not a library | Media note |
| veraPDF (PDF/UA) | GPL/MPL dual licence (copyleft) | Government note |
| EU DSS (eIDAS signatures, AdES) | LGPL-2.1, large module set | Government note; Bouncy Castle option for certificates and CMS |
| X-Road security server | infrastructure, not a library; services are SOAP/REST | Government note; SOAP option |
| AltTester / GameDriver / Unreal Automation (game client UI) | AltTester driver: own licence agreement (repo GPL-3.0) and outdated compile-scope dependencies; GameDriver commercial; Unreal tools are C++ | Gaming note |
| UDP netcode, anti-cheat, RNG certification (GLI-11/GLI-19) | no Java test library; lab certification | Gaming notes |
| In-app purchases (Google Play Billing, StoreKit) | store sandboxes and device accounts | Gaming note |
| GDS (Amadeus, Sabre, Travelport) and IATA NDC | certification environments with credentials; XML/SOAP covered by the SOAP option | Travel note |
| Moneta (JSR 354) | not needed for tests; `BigDecimal` + ISO 4217 | Travel note |
| `verifiedAt` / `sourceUrls` for the ten 3l presets | the four new presets carry them (optional fields); backfilling the old ones means re-checking their standards pages | deferred (R-P12) |
| Domain-specific sample tests per preset (e.g. a booking flow) | a preset labels the domain and must not change the generated code by itself (3l rule) | deferred |

## 4. Presets (recommendations checked against the catalog, 2026-12-12)

Applied to the default selection (Playwright, REST Assured, JUnit 6, Java 21). "💡 only" = recommended but not
pre-selected (paid, restrictive licence, or not available with the current choices).

| Domain | Pre-selected (default selection) | 💡 only |
|---|---|---|
| Government / Public sector | axe-core (Playwright), OWASP ZAP, Dependency-Check, PDFBox, SOAP, Bouncy Castle, Nimbus JOSE + JWT | axe-core (Selenium) |
| Media / Streaming | Streaming manifests (new), Gatling, visual comparison, Firefox, WebKit, axe-core (Playwright), Appium Android | axe-core (Selenium) |
| Gaming | WebSocket (OkHttp), gRPC, Protocol Buffers, Gatling, Kafka, Nimbus JOSE + JWT | — |
| Travel / Hospitality | SOAP, GreenMail, PDFBox, Gatling, axe-core (Playwright) | Pact (needs JUnit 5), axe-core (Selenium) |

REST Assured, Datafaker and Awaitility, recommended for several domains, are already in the default selection; they keep
their 💡 badge and the README lists them as "selected".

### Why these options

* **Government**: WCAG 2.1/2.2 AA is the legal bar for public-sector sites and apps (EU Web Accessibility Directive
  2016/2102 through EN 301 549; US Section 508, which incorporates WCAG 2.0 AA) → axe-core. Public services are attack
  targets and procurement asks for SBOM / known-vulnerability checks → ZAP, Dependency-Check. Forms, notices and
  certificates are PDFs → PDFBox. Inter-agency exchange (X-Road, legacy ESBs) is SOAP → SOAP option. eID and qualified
  signatures use X.509 certificates and CMS → Bouncy Castle; national login (eIDAS nodes, Login.gov, ID-Austria …) is
  OIDC/SAML → Nimbus JOSE + JWT for the tokens. Datafaker: synthetic citizens only, never real personal data.
* **Media**: HLS/DASH manifests are the contract between the packager, the CDN and the player → new option. Live events
  spike traffic → Gatling. The player UI and artwork break visually → visual comparison. Safari plays HLS natively and
  Firefox/Chromium through MSE → Firefox and WebKit. The European Accessibility Act covers services giving access to
  audiovisual media (from June 2025) → axe-core. Mobile and Android TV / Fire TV apps → Appium Android.
* **Gaming**: real-time sessions and lobbies over WebSocket; backends over gRPC/Protocol Buffers; launch-day and
  matchmaking load → Gatling; telemetry and events → Kafka; player session tokens → Nimbus JOSE + JWT.
* **Travel**: GDS and IATA NDC messages are XML (often SOAP) → SOAP; booking confirmations and e-tickets arrive by e-mail
  → GreenMail; itineraries, tickets and invoices are PDFs → PDFBox; seasonal peaks and fare-search fan-out → Gatling;
  the European Accessibility Act covers passenger transport and e-commerce services, US 14 CFR Part 382 airline websites
  → axe-core; contract tests between booking, pricing and partner APIs → Pact (needs JUnit 5, 💡 with the default
  JUnit 6).
