# Plan 3h: Hardware / QAT Step (Qualification and Acceptance Testing for hardware and firmware) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add a QAT library for hardware and firmware test benches:
- a new multi-select wizard step **Hardware / QAT** with two groups: device and field protocols (Modbus TCP, MQTT, OPC UA, SNMP) and instrument links (SCPI over TCP, serial ports);
- a generated QAT core (device lifecycle, test station, measurements with limits and a PASS / MARGINAL / FAIL outcome, soft collection, a JSON test record modelled on OpenHTF, attached to Allure when Allure is chosen);
- per protocol a device client **and an in-process simulator**, so every smoke test really talks the protocol over loopback in CI and in the harness, **without any hardware**;
- the **Hardware QAT** starter.

**Architecture:**
- **Catalog data:** step `hardware` (order 9, after Database; later steps move one place down), six options with `module: hardware`, `depth: full`: `modbus-j2mod`, `mqtt-hivemq`, `opcua-milo`, `snmp-snmp4j`, `serial-jserialcomm`, `scpi-socket`. New module kinds `hardware` and `tests-hardware`. A generic artifact field `exclusions` (schema, engine type, generator).
- **Engine:** multi-module projects get `framework/framework-hardware` (depends on `framework-core`) and the tests module `hardware-tests` (depends on `framework-hardware`) when a hardware option is chosen (driven by the option's `module`, like ui/api/db/mobile). No option id enters engine logic.
- **Generator:** `has.hardware` by step membership plus aliases `has.qatModbus`, `has.qatMqtt`, `has.qatOpcUa`, `has.qatSnmp`, `has.qatSerial`, `has.qatScpi`; artifact `exclusions` are written to the `dependencyManagement` entry.
- **Templates:** `qat-core` (shared by every option; template folders are deduplicated) plus one folder per protocol (`qat-modbus`, `qat-mqtt`, `qat-opcua`, `qat-snmp`, `qat-serial`, `qat-scpi`). Library code and simulators in `src/main` of the hardware library, smoke tests in `src/test` of the hardware tests module.

**Tech Stack:** TypeScript (engine, generator), Handlebars templates, Maven/Java generated projects, Vitest, Playwright E2E, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-08-plan-3h-qat-hardware.md` (every source; its recommendation is the starting point, the rulings below record where 3h differs).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Process template: `docs/superpowers/plans/2026-12-08-plan-3g-mobile-appium.md`.

## Versions (verified 2026-12-08 on Maven Central `maven-metadata.xml`; release dates from the POM `Last-Modified` header)

| Option | Artifacts | Released | License (POM / repo) |
|---|---|---|---|
| `modbus-j2mod` | `com.ghgande:j2mod` **3.4.0** | 2026-09-06 | Apache-2.0 |
| `mqtt-hivemq` | `com.hivemq:hivemq-mqtt-client` **1.4.2** | 2026-11-03 | Apache-2.0 |
| `opcua-milo` | `org.eclipse.milo:milo-sdk-client` and `milo-sdk-server` **1.1.8** | 2026-10-06 | EPL-2.0 |
| `snmp-snmp4j` | `org.snmp4j:snmp4j` **3.13.2** | 2026-11-02 | Apache-2.0 |
| `serial-jserialcomm` | `com.fazecast:jSerialComm` **2.11.4** | 2025-11-01 | LGPL-3.0-only OR Apache-2.0 |
| `scpi-socket` | none (generated code over `java.net.Socket`) | — | generated code |

- All are outside the G11 holdback (3 days, no pre-releases): Milo `1.2.0-RC4` is a release candidate and is not offered.
- Pins (`managedOnly`) and imports, each needed by the enforcer's `dependencyConvergence` in a spike project (JDK 17, 21, 25) and kept on the versions other catalog options already use:
  - `io.netty:netty-bom` **4.2.19.Final** import (MQTT and OPC UA; the version the `azure-sdk` option imports). HiveMQ client 1.4.2 is built on Netty 4.1.140 and Milo 1.1.8 on 4.1.138; both ran on 4.2.19 in the spike and in the harness.
  - MQTT: `org.reactivestreams:reactive-streams` 1.0.4 (HiveMQ asks for 1.0.4, RxJava 2.2.21 for 1.0.3), `org.jetbrains:annotations` 26.1.0 (the catalog's pin).
  - OPC UA: `org.bouncycastle:bcprov-jdk18on`, `bcpkix-jdk18on`, `bcutil-jdk18on` 1.87 (the `bouncy-castle` and `minio` options; Milo asks for 1.86), `org.jspecify:jspecify` 1.0.1, `org.slf4j:slf4j-api` 2.0.20.
  - Modbus: `org.slf4j:slf4j-api` 2.0.20 (j2mod asks for 2.0.9).

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` and context values.
- Every new option YAML has `summary` and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-08"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.15 → **2026.12.16** (once).
- Old selections generate the same files apart from the catalog version stamp; harness smoke counts of existing combos stay the same.
- Conflicts are catalog constraints, never engine code.

## Rulings

- **R-P1 — scope.** 3h ships Modbus TCP, MQTT 3.1.1, OPC UA, SNMP v2c, SCPI over raw TCP and serial ports, each with a generated simulator, plus the QAT core and the starter. Deferred: Pi4J (GPIO; its mock plugin is the stretch goal of the research and costs a fourth runtime model), CAN, BLE, USB, CoAP, Apache PLC4X, ATML/STDF records, JVisa/native VISA, Renode/QEMU/OpenOCD wrappers, Robot Framework remote, labgrid/LAVA, Modbus RTU and Modbus over serial, MQTT 5, OPC UA security policies and certificates, SNMPv3, Cucumber step definitions for hardware, a CI job with real hardware. Python tools (OpenHTF, pytest-embedded) stay out of generated code; the JSON record copies OpenHTF's concepts only. *Cost if wrong:* a follow-up plan per item.
- **R-P2 — a separate step after Database.** `hardware` is its own multi-select step (order 9) between Database and Assertions: protocols are integration targets like databases. Groups: `protocols` (Modbus TCP, MQTT, OPC UA, SNMP) and `instruments` (SCPI, serial). Nothing is a default, so old selections keep their meaning. *Cost if wrong:* moving six options.
- **R-P3 — module kinds `hardware` and `tests-hardware`.** Multi-module: `framework/framework-hardware` (depends on `framework-core`) and `tests/hardware-tests` (depends on `framework-hardware`); single-module: one module. Simulators live in `src/main` of the library (compile scope), so user tests in any module can start them and no test-scope placement rule is needed. *Cost if wrong:* a placement change.
- **R-P4 — one QAT core for every protocol.** Every option lists the template folders `[qat-core, qat-<protocol>]`; the generator renders a folder once. The core has `Device` (open/close/identify), `TestStation` (station and operator from `qat.station`/`QAT_STATION`, `qat.operator`/`QAT_OPERATOR`), `Limits` (low, high, unit, marginal band), `Outcome` (PASS, MARGINAL, FAIL), `Measurement`, and `TestRecord` (DUT id, station, operator, procedure, start and end, measurements, outcome; soft collection: every measurement is recorded, `assertPassed()` fails once with every failed measurement). The record is JSON written without a JSON library to `target/qat-records/<procedure>.json` (through the core's `ArtifactPaths`), and the tests attach it to the Allure report when Allure is chosen (Allure 2 with JUnit 5, Allure 3 otherwise, as the other attachments). MARGINAL passes but is visible in the record. *Cost if wrong:* the record format changes before any consumer exists.
- **R-P5 — real protocol traffic in the smoke run, no hardware.** Each protocol has a `<Protocol>SimulatorTest` (`@Tag("smoke")` / TestNG group `smoke`) that starts its simulator on a free loopback port, connects the generated client and measures through it: Modbus holding registers (j2mod slave), MQTT publish/subscribe (generated broker), OPC UA read and write (Milo server), SNMP GET (SNMP4J responder over UDP), SCPI `*IDN?`, `MEAS:VOLT:DC?` and `SOUR:VOLT` (generated SCPI server), serial command/response (in-memory transport). The harness key `qatSimulators` checks that the smoke run executed at least that many `*SimulatorTest` classes. **What is NOT run:** no physical device, no serial port, no instrument, no PLC; no serial port is opened; the smoke run only checks that jSerialComm's native library loads on the runner (`SerialPort.getVersion()`), so a platform without a bundled native library fails early. *Cost if wrong:* the first real bench may show protocol details a simulator hides.
- **R-P6 — one Netty line.** `mqtt-hivemq` and `opcua-milo` import `netty-bom` 4.2.19.Final, the version `azure-sdk` imports, so any mix of them writes one import. They conflict with `aws-sdk` and `google-cloud` (declared on both sides, `fixStep: utilities`), for the same reason the cloud SDKs exclude each other: those bring Netty 4.1. Selenium, Selenide, Playwright, Appium and Testcontainers (shaded) bring no Netty of their own; the mixed harness combo checks QAT with Selenide, Playwright, REST Assured, Allure and Azure. *Cost if wrong:* a conflict for a combination that works.
- **R-P7 — Milo 1.1.8, not 0.6.16.** The research recommended `org.eclipse.milo:sdk-client` 0.6.16 (April 2025); the maintained line moved to `milo-sdk-client`/`milo-sdk-server` 1.x (1.1.8, October 2026) with a different API. The simulator runs security policy None with anonymous users only, so no certificate is created. *Cost if wrong:* the templates target one API line.
- **R-P8 — a generated MQTT broker.** `io.moquette:moquette-broker` 0.17 (2023) brings reload4j, a version range for bugsnag, librato, HikariCP and H2; `hivemq-community-edition-embedded` 2026.5 brings Guice and Logback. Both were rejected. The simulator is a minimal MQTT 3.1.1 broker in plain Java (CONNECT, SUBSCRIBE with `+`/`#`, UNSUBSCRIBE, PUBLISH QoS 0/1 delivered at QoS 0, PINGREQ, DISCONNECT; no retained messages, sessions or TLS). *Cost if wrong:* a test double that lacks a feature the user needs; a real broker (for example Testcontainers with Mosquitto) is the documented next step.
- **R-P9 — generic artifact exclusions.** j2mod 3.4.0 declares `org.slf4j:slf4j-reload4j` at compile scope, which would add a second SLF4J provider and reload4j. A new optional artifact field `exclusions: [{groupId, artifactId}]` (schema, `MavenArtifact`, generator) writes `<exclusions>` into the artifact's `dependencyManagement` entry. It is data, usable by any option. *Cost if wrong:* a schema field to drop.
- **R-P10 — SNMP responder without snmp4j-agent.** The simulator answers GET and GETNEXT for a fixed OID table through SNMP4J's `CommandResponder` over loopback UDP (v2c, community `public`). `org.snmp4j:snmp4j-agent` 3.10.1 exists on Central but its MIB framework is not needed. SNMP4J has no GitHub repository (the POM `scm` is `git@snmp.app:snmp4j.git`; `github.com/snmp4j/snmp4j` returns 404), so the option has no `githubRepo` and no row in `metrics.json`; its sources are Central and `https://www.snmp4j.org/`. *Cost if wrong:* a richer agent later.
- **R-P11 — serial through a transport interface.** `SerialTransport` has a jSerialComm implementation and an in-memory one; the smoke test uses the in-memory transport with a scripted responder. Real ports and virtual null-modem pairs (socat, com0com) are not part of any run; a second smoke test loads the native library and lists ports without opening one (it passed on Windows x64 locally and on the Linux CI runner). The license is dual; the catalog records `LGPL-3.0-only OR Apache-2.0` (the POM lists "GNU Lesser GPL, Version 3" and "Apache Software License, Version 2.0"; whether the LGPL grant is "only" or "or later" is NOT VERIFIED, and `-only` is the narrower reading). *Cost if wrong:* the first real port run may need driver or permission set-up (documented).
- **R-P12 — SCPI without a library.** `ScpiInstrument` sends newline-terminated commands over TCP (port 5025 is the common raw-socket SCPI port; the LXI specification text is NOT VERIFIED here, so the port is a configurable default). JVisa and native VISA are deferred (no Java artifact found on Central, research §3). *Cost if wrong:* a VISA option later.
- **R-P13 — approaches.** With Cucumber or Serenity BDD the hardware library is generated but no simulator tests (as for mobile, 3g R-P7). No approach conflicts. *Cost if wrong:* extra templates.
- **R-P14 — the Hardware QAT starter equals a harness combo.** Starter `hardware-qat` (order 7, after `mobile-api`): Java 21, JUnit 6, classic, all six hardware options, AssertJ, SLF4J + Logback, Allure, ADR, GitHub, GitHub Actions, multi-module; harness combo `qat-all-allure-junit6-multi` with the same choices. *Cost if wrong:* starter data.

## Review Focus

- Old selections: no file changes besides the catalog version stamp.
- Dependency convergence with every pin; one `netty-bom` import in mixed projects.
- Simulators bind to loopback on a free port only; every socket and thread is closed by the tests.
- Generated code passes Spotless, Checkstyle, PMD and SpotBugs (one combo runs `verify`).
- Constraint states have reasons and `fixStep`.

## Tasks

### Task 1: Research and spike

- [x] Copy the research into `docs/research/2026-12-08-plan-3h-qat-hardware.md`.
- [x] Re-verify versions on Central; spike every protocol (client plus in-process simulator) under `dependencyConvergence` on JDK 17, 21 and 25.

### Task 2: Catalog and engine

**Files:** `catalog/java/steps/hardware.yaml`, `catalog/java/steps/*.yaml` (order +1 from assertions), `catalog/java/options/hardware/*.yaml`, `catalog/java/options/utilities/{aws-sdk,google-cloud}.yaml`, `catalog/java/catalog.json`, `catalog/java/schema/option.schema.json`, `catalog/java/starters/hardware-qat.json`, `catalog/java/metrics.json`, `packages/engine/src/{types,modules}.ts`, tests.

- [x] Failing tests: module tree with framework-hardware and hardware-tests; real catalog step list, option list, starters, Netty line.
- [x] Implement; run `npx vitest run packages/engine packages/cli`.

### Task 3: Generator and templates

**Files:** `packages/generator/src/{generate,pom}.ts`, `templates/java/qat-*/**`, `templates/java/core/README.md.hbs`, `packages/generator/test/generate-hardware.test.ts`.

- [x] Failing tests: placement; pom (artifacts, pins, exclusions); Allure attachment; Cucumber; nothing without a hardware option; README.
- [x] Implement; run `npx vitest run packages/generator`.

### Task 4: Harness

- [x] Expect key `qatSimulators`; combos for JUnit 6 multi (starter), JUnit 5 single on Java 17 with quality tools, TestNG single on Java 25, a mixed web + API + Allure + Azure multi combo, Cucumber; full harness 0 FAIL, 0 SKIP.

### Task 5: App and docs

- [x] App e2e for the hardware step and the starter.
- [x] Roadmap (3h done; deferrals), `docs/decisions.md`, `docs/catalog-verification.md`, `README.md`.

## Self-review

- Every protocol of the final set is exercised against its simulator in the smoke run of at least one combo on JDK 17, 21 and 25.
- No option id in engine logic; placement by module kind; flags by step membership.
- Every ruling has a cost if wrong; unverified facts are marked and listed as known limits.

## Execution notes

- Spike in a scratch Maven project (deleted after the plan): every client plus simulator under `dependencyConvergence` passed on JDK 17, 21 and 25 before templates were written.
- The first `verify` run failed on PMD `EnumComparison` (`Outcome.PASS.equals(...)` in `QatCoreTest`); fixed with `==`. No Checkstyle, Spotless or SpotBugs findings.
- Harness iteration: the five new combos passed (starter combo 31 smoke tests, 6 simulators; mixed web combo 94 smoke tests, 3 simulators).
- `metrics.json` rows for j2mod, hivemq-mqtt-client, milo and jSerialComm were added from the GitHub API on 2026-12-08; `collectedAt` stays as the last `fb metrics` run.
- Environment only: this machine cannot reach `*.github.io`, so the local full harness pins `WDM_CHROMEDRIVERVERSION`; CI does not need it.
- Full harness on `ca5a2f9` (later commits: the Ukrainian starter text, e2e and docs) with real JDK 17/21/25 and `HARNESS_REQUIRE_ALL=1`: 122 PASS, 0 SKIP, 0 FAIL. `npm test`: 1591 tests; `npm run typecheck`: clean; `npm run app:e2e`: 51/51; PR CI (unit, app, harness on Ubuntu and Windows): green, so the jSerialComm native library loads on the Linux and Windows runners.
- The Ukrainian title and summary of the starter had been written as `?` through a PowerShell pipe; fixed in a separate commit (no test checks the script of `uk` strings).
