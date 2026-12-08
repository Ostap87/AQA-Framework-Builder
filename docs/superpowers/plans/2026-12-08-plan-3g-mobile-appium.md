# Plan 3g: Mobile Step (Appium) and the Mobile + API Starter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the mobile step that the spec plans as step 6 and that plan 3f2 (R-P1) left out of the starters:
- a new multi-select wizard step **Mobile** with two groups: platforms (Appium Android via UiAutomator2, Appium iOS via XCUITest) and device clouds (BrowserStack and Sauce Labs as capability presets, no secrets);
- a generated Appium layer (configuration, capabilities, driver factory, screen objects) whose smoke tests pass in CI and in the harness **without an emulator, a device or an Appium server**;
- the **Mobile + API** starter.

**Architecture:**
- **Catalog data:** step `mobile` (order 6; later steps move one place down), options `appium-android`, `appium-ios` (`depth: full`, `module: mobile`, java-client 11.1.0) and `browserstack`, `sauce-labs` (`depth: wired`, no artifact). New module kinds `mobile` and `tests-mobile`.
- **Engine:** multi-module projects get `framework/framework-mobile` and the tests module `mobile-tests` when a mobile option is chosen (driven by the option's `module`, like ui/api/db).
- **Generator:** derived flags by step membership (`has.mobile`) plus aliases of the hyphenated ids (`has.appiumAndroid`, `has.appiumIos`, `has.sauceLabs`) and `has.mobileCloud`. No option id enters engine logic.
- **Runtime:** `MobileConfig` reads `mobile.platform.name`, `appium.url`, `mobile.app`, `mobile.device.name`, `mobile.platform.version` (and `mobile.cloud`) through `ConfigLoader`; `MobileCapabilities` builds the W3C options; `MobileDriverFactory` opens the session; `BaseScreen` uses the Appium page factory.
- **Tests:** `MobileSetupSmokeTest` (smoke, no device) and `MobileSessionDeviceTest` (tag/group `mobile`: excluded by default, run by profile `-Pmobile`, skipped while `APPIUM_URL` is empty).

**Tech Stack:** TypeScript (engine, generator), Handlebars templates, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (step 6 Mobile).
- `docs/decisions.md`: the Mobile step entry and the 3f2 rulings (R-P1 deferred the Mobile + API starter to 3g).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Facts: `docs/research/2026-12-08-plan-3g-mobile-appium.md` (every source).

## Versions (verified 2026-12-08)

- `io.appium:java-client` **11.1.0** (Maven Central `maven-metadata.xml`; published 30 Nov 2026, 8 days old, outside the G11 holdback of 3 days). It needs `selenium-api` `[4.50.0, 5.0)`; the catalog's Selenium line 4.54.0 is inside the range.
- The Appium options import `selenium-bom` 4.54.0 (the version of the `selenium` option; the real-catalog test keeps every selenium-bom import on one line) and pin `com.google.errorprone:error_prone_annotations` 2.53.0 as `managedOnly`: java-client's gson and Selenium's guava bring different versions, and the enforcer's dependency convergence failed without the pin.
- Appium server: the user's own (3.x; 4.x with java-client 11 NOT VERIFIED, see R-P8).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-08"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.14 → **2026.12.15** (once).
- No secret in a generated file: cloud credentials come only from environment variables.
- Harness smoke counts of existing combos stay the same.

## Rulings

- **R-P1 — scope.** 3g ships Appium Android and iOS, two cloud capability presets, device-free smoke tests, a tagged device test and the Mobile + API starter. Deferred: running on a real device or an emulator in CI (needs KVM or macOS runners; no generated CI job starts a device), Espresso, Flutter (appium-flutter-driver), Selenide-Appium, serenity-appium, iOS on macOS CI, AWS Device Farm and Firebase Test Lab, LambdaTest/TestMu AI (facts NOT VERIFIED), Cucumber step definitions for mobile, the BrowserStack SDK (`browserstack.yml`, Java agent). *Cost if wrong:* a follow-up plan per item.
- **R-P2 — a separate step after Browsers.** `mobile` is its own multi-select step (order 6) between Browsers and API, as in the spec. Nothing is a default, so old selections keep their meaning and produce the same files. *Cost if wrong:* moving four options.
- **R-P3 — one java-client line.** Only 11.1.0 (`current`); 10.1.1 is not offered because 11.0.0 changed the API (vendored page factory, `AppiumDriver` no longer a `RemoteWebDriver`) and the templates target 11. The options import selenium-bom 4.54.0, so java-client's open Selenium range resolves to the catalog's Selenium line, the same as the Selenium, Selenide and Serenity options (one selenium-bom version, checked by the real-catalog test), and pin error_prone_annotations 2.53.0 (`managedOnly`). The pom property is `java-client.version` (explicit artifact version), shared by both platforms. *Cost if wrong:* a variant per line.
- **R-P4 — module kinds `mobile` and `tests-mobile`.** Multi-module: `framework/framework-mobile` (depends on `framework-core`) and the tests module `mobile-tests` (depends on `framework-mobile`); single-module: one module. Mobile + Web adds no e2e module (only UI + API does). *Cost if wrong:* a placement change.
- **R-P5 — device-free smoke, tagged device tests.**
  - `MobileSetupSmokeTest` (`@Tag("smoke")` / TestNG group `smoke`) checks configuration loading, capability building per platform, the cloud blocks with fake credentials, the error for a missing `APPIUM_URL`, an unknown platform, and the screen-object wiring through the Appium field decorator against a fake driver (a `java.lang.reflect.Proxy`). It never opens a session.
  - `MobileSessionDeviceTest` (tag/group `mobile`) opens a session. Surefire excludes the group `mobile` by default (`docker,mobile` with Testcontainers), so neither `-Psmoke` nor the default run executes it. Profile `-Pmobile` runs only it; without `APPIUM_URL` it is skipped (JUnit assumption, TestNG `SkipException`).
  - **What is NOT run:** no Appium session, no emulator, no simulator, no device, in CI or in the harness. The harness proves that the device tests are excluded from the smoke and default runs and are reported as skipped under `-Pmobile`.
  - *Cost if wrong:* the first real device run may show capability issues the fake driver cannot.
- **R-P6 — cloud presets.** `browserstack` and `sauce-labs` add no library: with `mobile.cloud=browserstack|sauce-labs` the capabilities get `bstack:options` (`userName`, `accessKey`) or `sauce:options` (`username`, `accessKey`), with credentials from `BROWSERSTACK_USERNAME`/`BROWSERSTACK_ACCESS_KEY` or `SAUCE_USERNAME`/`SAUCE_ACCESS_KEY` only (missing → a clear error). `mobile.cloud` defaults to `none`, so the same project runs locally. The hub URL is not generated (BrowserStack's App Automate hub URL NOT VERIFIED); the user sets `APPIUM_URL`. Each preset requires a platform (`requiresAnyOf`, `fixStep: mobile`); the two presets conflict (one device cloud per project). *Cost if wrong:* a capability fix in one template.
- **R-P7 — approaches.** Serenity conflicts with the Appium options (`fixStep: approach`; serenity-appium is deferred). With Cucumber the Appium layer is generated, but no mobile test classes or step definitions (deferred, R-P1). *Cost if wrong:* a disabled card or extra templates.
- **R-P8 — the Appium server is the user's.** The project does not install Node, Appium or drivers; the README lists the commands and the Node requirements (Appium 3: `^20.19.0 || ^22.12.0 || >=24.0.0`, registry metadata of appium 3.9.1; Appium 4: 22.22.2+, 24.15+ or 26+). java-client 11 with an Appium 4 server is NOT VERIFIED. *Cost if wrong:* README text.
- **R-P9 — the Mobile + API starter equals a harness combo.** Starter `mobile-api` (order 6): Java 21, JUnit 6, classic, no web, Appium Android, REST Assured, AssertJ, SLF4J + Logback, ADR, GitHub, GitHub Actions, multi-module; harness combo `mobile-android-api-junit6-multi` with the same choices. *Cost if wrong:* starter data.
- **R-P10 — config key `mobile.platform.name`, resources in `src/main`.** `mobile.platform` would clash in HOCON with `mobile.platform.version` (the same reason as `browser.name` in 3e3, R-P3). Extra capabilities live in `mobile/<platform>.properties` under `src/main/resources` of the mobile library (not `src/test/resources` as decisions.md planned), because `MobileCapabilities` lives in the library module and the test modules read it from the classpath. Keys have no `appium:` prefix: `.properties` treats `:` as a separator, and the options classes add the prefix. *Cost if wrong:* moving two files.

## Review Focus

- Old selections: no file changes besides the catalog version stamp.
- Surefire `excludedGroups` merges with Testcontainers (`docker,mobile`); profile `mobile` overrides it (`combine.self="override"`).
- No credential value in any generated file; `.env.example` lists only the names.
- Constraint states have reasons and `fixStep`.

## Tasks

### Task 1: Research

- [x] `docs/research/2026-12-08-plan-3g-mobile-appium.md`: versions, java-client 11 API, Selenium range, cloud facts, NOT VERIFIED facts.

### Task 2: Catalog and engine

**Files:** `catalog/java/steps/mobile.yaml`, `catalog/java/steps/*.yaml` (order +1 from api), `catalog/java/options/mobile/*.yaml`, `catalog/java/catalog.json`, `catalog/java/schema/option.schema.json`, `catalog/java/starters/mobile-api.json`, `packages/engine/src/{types,modules}.ts`, tests.

- [x] Failing tests: module tree with framework-mobile and mobile-tests; real catalog step list, option list, starters; selenium-bom line.
- [x] Implement; run `npx vitest run packages/engine packages/cli`.

### Task 3: Generator and templates

**Files:** `packages/generator/src/generate.ts`, `templates/java/mobile-appium/**`, `templates/java/core/**` (Config, config files, `.env.example`, README), `templates/java/config-typesafe/**`, `templates/java/db-testcontainers/pom/root/surefire.xml.hbs`, `packages/generator/test/generate-mobile.test.ts`.

- [x] Failing tests: placement; pom (java-client, BOM, pin, excluded groups, profile); config keys; cloud blocks; Cucumber; nothing without a mobile option; README.
- [x] Implement; run `npx vitest run packages/generator`.

### Task 4: Local validation

- [x] Generated projects (multi JUnit 6; single TestNG with Testcontainers and quality tools; single JUnit 5 on JDK 17 with Spotless, Checkstyle, PMD, SpotBugs): smoke, default run, `-Pmobile` (device test skipped), `verify`.

### Task 5: Harness

- [x] Expect key `mobile` in `harness/run-harness.mjs`; three combos; full harness 0 FAIL, 0 SKIP.

### Task 6: App and docs

- [x] App e2e for the mobile step and the starter.
- [x] Roadmap (3g done; next 3h), `docs/decisions.md`, `docs/catalog-verification.md`, `README.md`.

## Self-review

- Spec coverage: step 6 Mobile (Appium Android and iOS, device clouds) and the Mobile + API starter that 3f2 deferred.
- The critical constraint holds: every generated smoke and default run needs no device and no Appium server; what is not run is written in the generated README, here (R-P5) and in decisions.md.
- No option id in engine logic; placement by module kind; flags by step membership.
- Every ruling has a cost if wrong; unverified facts are marked and listed as known limits.

## Execution notes

- Findings while generating: `.properties` keys with `appium:` broke (`:` is a separator), so the files use unprefixed names; PMD `TooFewBranchesForSwitch` led to if-chains; `UiAutomator2Options` writes `automationName` as `UIAutomator2`; dependency convergence needed the error_prone_annotations pin.
