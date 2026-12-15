# Plan 7f1b: TypeScript parity, stage 10 — the Hardware / QAT step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the `hardware` step of Java: device clients and in-process simulators for Modbus TCP, MQTT,
OPC UA, SNMP, SCPI and serial ports, and the QAT core the procedures share. Java output stays byte-identical. Existing
TypeScript selections change only by the catalog stamp.

**Architecture:** a new step `hardware` (order 9, after `db`; `assertions` … `learning` move to 10 … 20) with six
options: `modbus-serial`, `mqtt` (MQTT.js with an Aedes broker), `node-opcua`, `net-snmp`, `scpi-socket` (generated,
`node:net`) and `serialport`. Every option adds the template `qat-core` (`src/hardware/qat/`: limits with a marginal
band, a test record that collects every measurement, JSON evidence attached to the Playwright report, the station and
operator, `freePort()`) and its own `qat-<protocol>` template (a device client and a simulator in
`src/hardware/<protocol>/`, a spec in `tests/hardware/` with the examples). In `multi` the code goes to
`framework-hardware` and the specs to `hardware-tests`. The README gets a "Hardware and QAT" section. Decisions
R-T153 … R-T160 in `docs/decisions.md`. Research in `docs/research/2026-12-15-plan-7f1b-ts-hardware.md`.

**Tech Stack:** as plan 7f1a, plus modbus-serial 8.0.25, MQTT.js 5.17.0, Aedes 2.1.0, node-opcua 2.193.0,
net-snmp 3.29.3 (`@types/net-snmp` 3.23.0) and serialport 13.0.0.

## Global Constraints

- Branch `plan/7f1b-hardware`, on top of `plan/7f1a-patterns`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion`.
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: prototype

- [x] A prototype project with every device client, its simulator and one procedure each (12 tests on Windows).

### Task 2: catalog

- [x] Step `hardware` (order 9) and the six options; `assertions` … `learning` renumbered.
- [x] `@serialport/bindings-cpp` in `blockedScripts` of `serialport` and `modbus-serial`; a `warnWith node-22` for
      `mqtt` (Node.js 22.19) and `node-opcua` (22.13).
- [x] `catalogVersion` 2026.12.16 with a changelog entry.

### Task 3: generator and templates

- [x] `layout.ts`: `src/hardware/**` → `framework-hardware`, `tests/hardware/**` → `hardware-tests`.
- [x] Templates `qat-core` and `qat-modbus`, `qat-mqtt`, `qat-opcua`, `qat-snmp`, `qat-scpi`, `qat-serial`; specs only
      with the examples, with the project's fixtures when a logger is chosen.
- [x] README: "Hardware and QAT", the module table and the structure list.
- [x] The Modbus simulator takes a free port itself (modbus-serial reads port 0 as 502).

### Task 4: tests, harness and verification

- [x] Catalog test (step order) and generator tests (`hardware and QAT (plan 7f1b)`).
- [x] Combos `ts-hardware-single`, `ts-pnpm-hardware-multi` and `ts-yarn-hardware-single`; generated projects:
      install, typecheck, lint, `format:check`, `test`, `test:smoke`; the hardware specs 30 times with parallel workers.
- [ ] Typecheck, all unit tests, `catalog:validate`, Java identity; app build and e2e.
- [ ] The new `ts-*` combos with `HARNESS_REQUIRE_ALL=1`.
- [ ] Expert subagent review; findings fixed.
