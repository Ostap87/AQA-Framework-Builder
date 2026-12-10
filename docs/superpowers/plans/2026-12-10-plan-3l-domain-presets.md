# Plan 3l: Domain Presets (spec step 19) Implementation Plan

> **Resume note (remove when the plan is done):** branch `plan/3l-domain-presets` (stacked on `plan/3k-infrastructure`,
> PR #23). Done: Task 1 (research, spike), Task 2 (engine), Task 3 (catalog + generator; industry-* combos PASS), Task 4 (CLI, preset-* combos + parity test), Task 5 (app, E2E). Task 6: docs, preset smokeTestsMin, regeneration diff (only version stamp), npm test 1738, e2e 61 done; full harness running (log C:\Dev\harness-3l.log); next: fill FULL_HARNESS_RESULTS in decisions.md, PR.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add the optional **domain preset** of the spec (step 19). The user picks a domain (Generic by default) on the
first wizard step; the preset pre-selects the options recommended for that domain, marks them with a 💡 badge and a
reason, and the generated README gets a "Domain notes" section. Ten domains: Medical / Healthcare, Health & Fitness,
Finance / Banking / FinTech, Insurance, Automotive, Sport / Betting, E-commerce / Retail, Telecom, Logistics, EdTech.
Two new domain libraries become protocol options: **HAPI FHIR** (FHIR R4 resources) and **Prowide Core** (SWIFT MT).

**Architecture:**
- **Catalog data:** a new folder `catalog/java/presets/*.yaml` (schema `preset.schema.json`): id, order, title, summary,
  notes, ordered `recommends` (option + reason, optional `preselect: false`) and `harnessCombo`. New option group
  `industry` in the protocols step.
- **Engine:** `Preset` type, `Catalog.presets`, `Selection.preset`; `applyPreset()` (data-driven, add-only, never
  removes a user's choice), `presetRecommendations()` (reverse lookup for the 💡 badge); `UNKNOWN_PRESET` issue; catalog
  validation of presets.
- **Generator:** context `domain` (title, summary, notes, recommendations with selected / not selected); README "Domain
  notes"; `framework-builder.json` writes the selection with a fixed key order (`preset` last); two new template folders.
- **CLI:** keeps `preset` from the selection file; `--preset <id>` applies a preset at generation.
- **App:** a Domain panel on the first step, the 💡 badge on option cards, `presetAdded` in the wizard state.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java generated projects, Vitest,
Playwright E2E, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-10-plan-3l-domain-presets.md` (versions, licences, convergence, deferrals, presets).
- Spec: `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (step 19, §5.2); decisions: `docs/decisions.md`
  ("Крок 19").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 3i–3k.

## Versions (verified 2026-12-10)

| Option | Artifacts | License |
|---|---|---|
| `hapi-fhir` | `ca.uhn.hapi.fhir:hapi-fhir-base`, `hapi-fhir-structures-r4` **9.0.0** | Apache-2.0 (Saxon-HE MPL-2.0 transitive) |
| `prowide-swift` | `com.prowidesoftware:pw-swift-core` **SRU2025-10.3.20** | Apache-2.0 |

Pins (`managedOnly`): HAPI FHIR — opentelemetry-instrumentation-annotations 2.28.0, Jackson 3 databind/core 3.1.9,
commons-io 2.22.0, commons-codec 1.23.0, commons-lang3 3.22.0, commons-text 1.15.0, slf4j-api 2.0.20,
error_prone_annotations 2.53.0; exclusions okhttp-jvm, okio, jcl-over-slf4j. Prowide — commons-lang3 3.22.0,
commons-text 1.15.0, gson 2.15.0.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id or preset id appears in engine, generator or app logic. Templates test only
  `has.<flag>` and context values.
- A selection saved before this plan (no `preset`) loads as Generic with no validation issue and generates the same
  files as before apart from `catalogVersion`.
- Every harness combo passes `mvnw test -Psmoke -Denv=dev` with no external service. The browser ZIP equals the CLI ZIP.
- Every new catalog text has `en` and `uk`.

## Rulings

- **R-P1 — presets are a catalog entity of their own.** Spec §5.2 sketched a `presets` field on each option. Instead a
  preset file lists its recommendations with a reason each (`catalog/java/presets/<id>.yaml`); the 💡 badge comes from a
  reverse lookup. One domain is one file (its notes, reasons and order in one place), options stay unchanged, and a
  recommendation of a removed option fails catalog validation. *Cost if wrong:* a per-option view of presets needs the
  lookup (already written).
- **R-P2 — `preset` in the selection, Generic = absent.** `Selection.preset` is optional and never written for
  Generic, so a selection saved before 3l loads as Generic and generates byte-identical files (apart from
  `catalogVersion`). An unknown preset id is an `UNKNOWN_PRESET` issue (the CLI exits 2); the wizard drops it on load
  with a notice, as it drops unknown options.
- **R-P3 — applying a preset only adds.** `applyPreset` walks the recommendations in order and adds an option unless it
  is unknown or hidden, already selected, marked `preselect: false`, paid, under a restrictive licence (⚖), disabled by
  the current choices, in a single-select step that already has a choice, or its addition would disable an option
  already selected. It never removes a choice. Everything skipped keeps its 💡 badge and the reason; the README lists it
  as "not selected".
- **R-P4 — switching domains in the wizard.** The wizard remembers which options the preset added and the user has not
  touched since (`presetAdded`). Choosing another domain or Generic first withdraws those (keeping one whose removal
  would disable another selected option), then applies the new preset. Toggling an option by hand makes it the user's.
  Applying a starter replaces the choices (as before) and re-applies the current preset. A share link or an imported
  file keeps its `preset` as a label but nothing counts as preset-added.
- **R-P5 — paid and ⚖ tools are only recommended.** The Medical TMS (Xray, TestRail) and HashiCorp Vault (BUSL-1.1)
  carry the 💡 badge but are never pre-selected (spec: a paid or restrictive option is never a default).
- **R-P6 — two new domain libraries, three deferred.** HAPI FHIR and Prowide Core are new options (protocols step,
  group "Industry standards") with offline smoke tests. jPOS (AGPL-3.0, Java 24 for 3.x, Bouncy Castle duplicate classes
  in 2.1.x), dcm4che (not on Maven Central, tri-licence) and Synthea (a generator, not a library) are domain notes.
- **R-P7 — HAPI FHIR without its web client.** The option parses and encodes resources; OkHttp 5 / Okio and
  jcl-over-slf4j are excluded (duplicate `okhttp3` and `commons-logging` classes next to other options). The FHIR REST
  client and the validator are deferred. The two artifacts are declared directly, **without** importing
  `hapi-fhir-bom`: the BOM inherits the HAPI parent's `dependencyManagement` (hundreds of pins), which downgraded
  Logback to 1.6.5 in the first harness run (`NoSuchMethodError`). The root `dependencyManagement` pins the HAPI
  transitive libraries that diverge (Jackson 3, commons-*, SLF4J, Error Prone annotations, OpenTelemetry annotations).
- **R-P8 — CLI `--preset`.** `fb generate --preset <id>` applies the preset to the selection file with the same engine
  function; the `preset` key of a file alone only labels the domain (README notes), it does not add options.
- **R-P9 — harness: one combo per preset.** `preset-<id>` combos equal `applyPreset` on the default selection with the
  combo's JDK and structure (checked by a CLI test, like the starters). JDK 17 / 21 / 25 and single / multi are spread
  over the ten; two `industry-*` combos cover the new libraries with TestNG and JUnit 5.

## Review Focus

- Old selections: no diff apart from `catalogVersion` (no `preset` key, no Domain notes).
- `applyPreset` never removes or overrides a user's choice and never produces an invalid selection.
- The badge, README and harness all read the same preset data (no preset id in code).

## Tasks

### Task 1: Research and spike
- [x] Versions, licences, convergence on JDK 17 and 25 (HAPI FHIR, Prowide Core, jPOS).

### Task 2: Engine
- [x] Types, `applyPreset`, `presetRecommendations`, `UNKNOWN_PRESET`, catalog validation (tests first).

### Task 3: Catalog and generator
- [x] Preset schema and ten presets (en/uk), options `hapi-fhir` and `prowide-swift`, group `industry`,
  `catalogVersion` 2026.12.20.
- [x] Context `domain`, README "Domain notes", stamp key order, templates `protocols-fhir`, `protocols-swift`.

### Task 4: CLI
- [x] Load presets, keep `preset`, `--preset`, real-catalog tests (preset parity with harness combos).

### Task 5: App
- [x] Domain panel, 💡 badge, `presetAdded`, sanitize/persist/share/import, starters with a preset; E2E.

### Task 6: Harness, docs, verification
- [x] Combos `preset-*` (10) and `industry-*` (2).
- [x] Roadmap, decisions (uk), catalog verification, README.
- [ ] `npm test`, typecheck, app E2E, full harness; PR.
