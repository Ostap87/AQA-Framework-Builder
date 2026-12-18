# Plan 7i1b: TypeScript parity — domain presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript catalog gets the fourteen domain presets of the Java catalog (same ids, order and titles),
each recommending the TypeScript analogs of the Java recommendations, with notes rewritten for Node.js, and the
generated TypeScript README gets the "Domain notes" section. Java output stays byte-identical; existing TypeScript
selections change only by the catalog stamp.

**Architecture:** the engine (`applyPreset`, `validateSelection`), `fb validate`, the CLI `--preset` flag, the app's
catalog bundle and `DomainPanel` already load `catalog/<language>/presets/*.yaml`, and the TypeScript preset schema is
the Java one. The generator change is small: `domainNotes()` moves from `generate.ts` to the shared
`domain-notes.ts`, the TypeScript template context gets `domain`, and `templates/typescript/core/README.md.hbs` renders
it before "Environments and configuration".

| Order | Preset | Recommends (TypeScript options) |
|---|---|---|
| 1 | `medical` | `fhir-kit-client`, `faker`, `xray`, `testrail` |
| 2 | `health-fitness` | `playwright-request`, `faker` |
| 3 | `finance` | `jose`, `playwright-request` |
| 4 | `insurance` | `data-excel`, `data-csv`, `pdfjs-dist`, `soap`, `playwright-request`, `faker` |
| 5 | `automotive` | `mqtt`, `kafka`, `playwright-request` |
| 6 | `sport-betting` | `ws`, `kafka`, `playwright-request` |
| 7 | `ecommerce` | `faker`, `mailpit`, `playwright-request` |
| 8 | `telecom` | `grpc-js`, `protobufjs`, `kafka`, `net-snmp`, `playwright-request` |
| 9 | `logistics` | `playwright-request`, `kafka`, `rabbitmq`, `mqtt`, `data-csv` |
| 10 | `edtech` | `playwright-request`, `jose` |
| 11 | `government` | `pdfjs-dist`, `soap`, `jose`, `faker`, `playwright-request` |
| 12 | `media` | `streaming-manifests`, `firefox`, `webkit`, `playwright-request` |
| 13 | `gaming` | `ws`, `grpc-js`, `protobufjs`, `kafka`, `jose`, `faker`, `playwright-request` |
| 14 | `travel` | `soap`, `pact`, `mailpit`, `pdfjs-dist`, `faker`, `playwright-request` |

Option mapping: rest-assured → playwright-request, mqtt-hivemq → mqtt, kafka-clients → kafka, datafaker → faker,
greenmail → mailpit, nimbus-jose-jwt → jose, websocket-okhttp → ws, grpc-java → grpc-js, protobuf-java → protobufjs,
pdfbox → pdfjs-dist, soap-rest-assured → soap, hapi-fhir → fhir-kit-client, snmp-snmp4j → net-snmp; same id for
data-excel, data-csv, rabbitmq, streaming-manifests, firefox, webkit, xray, testrail, pact. Not recommended (no
TypeScript option yet): Appium, axe, Gatling, ZAP, visual comparison, Dependency-Check, HashiCorp Vault, Prowide,
Bouncy Castle, Awaitility — the notes name the Node.js way where one exists.

**Records:** decisions R-T196 … R-T199 in `docs/decisions.md`.

## Tasks

- [x] **Task 1 — tests first.** `generate-typescript-presets.test.ts` (README "Domain notes" with a preset, none and
  no `preset` stamp without one); `typescript-catalog.test.ts` (fourteen presets in the Java order, each equal to its
  harness combo, valid, Cyrillic Ukrainian texts, no Java tool names outside the two Java-only tools).
- [x] **Task 2 — generator.** Shared `domain-notes.ts`; `TsTemplateContext.domain`; the README block.
- [x] **Task 3 — catalog.** Fourteen `catalog/typescript/presets/*.yaml`, `catalogVersion` 2026.12.22, changelog entry
  (source "plan 7i1b").
- [x] **Task 4 — harness.** Combos `ts-preset-<id>-single` (default selection, Node.js 24, `single`, the preset
  applied) with exact expects from the run.
- [x] **Task 5 — app and CLI tests.** `validate.test.ts` (TypeScript presets count), `language.test.tsx` (the domain
  select lists the fourteen presets; Medical pre-selects FHIR and Faker), `language.spec.ts` (Medical: README Domain
  notes, ZIP equals the CLI output).
- [x] **Task 6 — verification.** vitest, typecheck, app e2e, `catalog:validate` (also with `--base`), identity check
  of every combo, harness of the fourteen new combos with Docker and `HARNESS_GITLEAKS`.
- [x] **Task 7 — review** by a code-review subagent; fixes; records in `docs/decisions.md`.
