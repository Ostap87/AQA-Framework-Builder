# Plan 3m: More Domain Presets (Government, Media, Gaming, Travel) Implementation Plan

> **Resume note (remove at the end):** branch `plan/3m-more-domains`, stacked on `plan/6b-gradle-rest` (PR #31). Tasks
> are ticked below as they land; the harness log is `C:\Dev\harness-3m.log`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add the four domain presets plan 3l deferred (spec step 19, "later if needed"): **Government / Public
sector**, **Media / Streaming**, **Gaming** and **Travel / Hospitality**, with the 3l conventions unchanged. One new
option, **Streaming manifests** (HLS with m3u8-parser, DASH MPD with the JDK XML parser), becomes an industry-standard
protocol option; everything else the domains need is an existing option or a README domain note.

**Architecture:**
- **Catalog data:** four files `catalog/java/presets/{government,media,gaming,travel}.yaml` (orders 11–14). The preset
  schema gets two optional properties, `verifiedAt` and `sourceUrls` (the standards pages the notes were checked
  against), which the four new presets carry. New option `catalog/java/options/protocols/streaming-manifests.yaml`
  (group `industry`, module `protocols`) and template folder `templates/java/protocols-streaming`.
- **Engine:** the `Preset` type gets the two optional fields (data only; no logic change).
- **Generator:** the `has.streamingManifests` alias and a README row in "Other protocols and formats"; no other change.
- **App:** nothing in code (the Domain panel and the bundle are data-driven); the e2e test covers a new preset.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven and Gradle generated projects, Vitest,
Playwright E2E, the harness.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-3m-more-domains.md` (versions, licences, deferrals, presets).
- Plan 3l: `docs/superpowers/plans/2026-12-10-plan-3l-domain-presets.md` (R-P1…R-P9); decisions: `docs/decisions.md`
  ("Крок 19").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Versions (verified 2026-12-12)

| Option | Artifacts | License |
|---|---|---|
| `streaming-manifests` | `io.lindstrom:m3u8-parser` **0.30** (no dependencies; DASH via `javax.xml.parsers`) | MIT |

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; no option or preset id in engine, generator or app logic.
- A selection saved before this plan generates the same files as before apart from `catalogVersion` (and the three
  `industry-*` combos, which gain the new option on purpose). The protocols ADR of a project with an `industry` option
  also lists the new option among the considered ones (documentation only).
- Every harness combo passes with no external service; the browser ZIP equals the CLI ZIP.
- Every new catalog text has `en` and `uk` (UTF-8, no `??`).
- Every option works with Maven and Gradle (plans 6a/6b).

## Rulings

- **R-P10 — four more domains, same rules.** Government, Media, Gaming and Travel are preset files like the ten of 3l:
  add-only, Generic by default, paid and restrictive options 💡 only. Orders 11–14 (after EdTech), so the existing order
  of the list does not change.
- **R-P11 — one new option, the rest notes.** `streaming-manifests` passes the 3l bar (Maven Central, MIT, no
  dependencies, Java 8+, offline smoke, Maven and Gradle). DASH is read with the JDK XML parser: `mpd-parser` needs Java
  21 and Jackson XML. veraPDF (GPL/MPL), EU DSS (LGPL), the AltTester driver (own licence agreement, old compile-scope
  dependencies), GameDriver (commercial), Moneta (not needed), DRM, smart TVs, UDP netcode and GDS/NDC certification
  are domain notes.
- **R-P12 — presets may cite their sources.** The preset schema gets optional `verifiedAt` (date) and `sourceUrls`
  (https URLs), as options have; the four new presets fill them with the standards they cite (WCAG 2.2, Section 508,
  EN 301 549, the European Accessibility Act, RFC 8216 …). Backfilling the ten 3l presets is deferred (it means
  re-checking their standards pages).
- **R-P13 — harness: a Maven and a Gradle combo per new preset.** `preset-<id>` (Maven, the parity combo of R-P9) and
  `gradle-preset-<id>-…` (Gradle, with the English or Ukrainian tutorial), spread over JDK 17 / 21 / 25 and single /
  multi. The new option joins the three `industry-*` combos (Maven JUnit 5 multi JDK 25, Maven TestNG single JDK 17,
  Gradle TestNG single JDK 17).
- **R-P14 — fix found during verification: Gradle Spotless skips generated classes.** The Gaming Gradle combo (Spotless
  with gRPC/Protobuf) failed `spotlessJavaCheck` on the classes the Protobuf plugin generates in `target/`: Gradle
  Spotless checks every source set, Maven Spotless only `src/`. Checkstyle and PMD already excluded the build directory
  when `has.generatedCode`; Spotless now does too, through a new fragment
  `templates/java/quality-spotless/gradle-build/root/build.kts.hbs` (`targetExclude(fileTree(layout.buildDirectory))`).
  It is empty without Protobuf or Avro, so no existing combo changes (no plan 6b combo combined Spotless with generated
  code).

## Review Focus

- The four presets apply to the default selection without issues and skip only `selected`, `paid`, `restrictive`,
  `disabled` or `breaks-selection`.
- The new option's smoke test runs offline on JDK 17, 21 and 25 with Maven and Gradle, JUnit and TestNG.
- Existing combos other than the three `industry-*` ones generate byte-identical output apart from `catalogVersion`.

## Tasks

### Task 1: Research and spike

- [x] Versions, licences and Java levels of m3u8-parser, mpd-parser, veraPDF, EU DSS, AltTester, Moneta; the
  m3u8-parser 0.30 API from the sources jar; standards URLs (research doc).
- [ ] Spike: the option's smoke test in generated projects (Maven JDK 17 and 25, Gradle JDK 17).

### Task 2: Catalog, engine and generator (TDD)

- [ ] Tests first: preset count 10 → 14 and order, new presets carry `verifiedAt`/`sourceUrls`, schema rejects a bad
  `sourceUrls` entry, the option count and list, generator tests for `streaming-manifests` (files, README row, TestNG
  and JUnit variants, multi-module placement). No separate CLI `--preset media` test: the CLI path is data-driven and
  already covered by the Finance CLI tests, the `preset-*` parity test and the e2e UI ZIP == CLI ZIP check.
- [ ] Preset schema + `Preset` type; four preset YAMLs; the option YAML and templates; `has.streamingManifests`; README
  row; `catalogVersion` bump and changelog (`fb changelog`); `metrics.json`; `docs/catalog-verification.md`.

### Task 3: Harness combos and app

- [ ] `preset-government`, `preset-media`, `preset-gaming`, `preset-travel` (parity with `applyPreset`) and four
  `gradle-preset-*` combos with tutorials; the new option in the `industry-*` combos.
- [ ] App e2e: the Media preset pre-selects Streaming manifests, the README has its Domain notes, UI ZIP == CLI ZIP.

### Task 4: Verification and docs

- [ ] `npm test`, `npm run typecheck`, `npm run catalog:validate`, app e2e (msedge); before/after generation diff of all
  combos; the full harness.
- [ ] Docs: `docs/decisions.md` (rulings, deferrals, step 19 status), `docs/improvements.md`, 3a roadmap, README.
- [ ] PR (base `plan/6b-gradle-rest`), CI green, verification comment.
