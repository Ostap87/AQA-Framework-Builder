# Plan 3f research — wizard features A1, A2, A3, A5, C1

Date: 2026-12-06. Scope: the five R1 improvements that plan 3a assigns to plan 3f
(`docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md:24`; plan 2 deferred them at
`docs/superpowers/plans/2026-12-04-plan-2-wizard-ui.md:251`).

Conventions used here:

- Facts about the current code cite a repo path with line numbers.
- External facts cite a URL that was opened on 2026-12-06.
- Anything not confirmed is marked **NOT VERIFIED**.
- Everything the project would have to decide or build is labelled **PROPOSAL**.
- Catalog statistics were computed by parsing all 92 files under `catalog/java/options/**` with the
  `yaml` npm package in a scratch directory outside the repo (deleted afterwards).

Source rows in `docs/improvements.md`: A1 line 13, A2 line 14, A3 line 15, A5 line 17, C1 line 33,
C2 line 34. Architecture hooks are in the spec table at
`docs/superpowers/specs/2026-12-03-framework-builder-design.md:172-180`.

---

## 0. Current state in one table (code facts)

| Question | Answer | Source |
|---|---|---|
| Option fields | 19 top-level fields are allowed: id, step, name, summary, details, status, deprecatedNote, pricing, license, default, depth, module, constraints, autoInclude, versions, templates, verifiedAt, sourceUrls, docsUrl. Unknown fields are rejected (`additionalProperties: false`). | `catalog/java/schema/option.schema.json:6-9`, `:109` |
| Does `whyNot` exist? | **No.** It is not in the schema or the engine types, and no YAML or `.ts` file uses it. The spec mentions it as a source for A1 (`spec:172`). | schema above; `packages/engine/src/types.ts:57-74` |
| Does `criteria` exist? | **No.** It is only planned in the spec (`spec:174`). | same |
| Do `presets` / `contributes` exist? | **No.** They are planned in the spec (`spec:79`, `spec:82`), together with a `catalog/presets/` folder (`spec:57`); none of them is implemented. | same |
| Is any starter or preset concept present? | **No.** There is no `catalog/starters/` or `catalog/presets/` folder and no starter code in the app, engine or generator. The closest existing artifacts are the 76 harness combos (§2.3). | `harness/combos/*.json` |
| Field presence in the 92 options | id, step, name, summary, details, status, pricing, license, depth, module, versions, verifiedAt and sourceUrls are present in all 92. Optional fields: docsUrl 68, templates 52, constraints 43, autoInclude 21, default 12, deprecatedNote 6. | computed |
| Option status | 67 active, 6 deprecated, 19 hidden. Deprecated: gson, guice, owner, chaintest, extentreports, stagehand. | computed |
| Is `verifiedAt` shown in the UI? | **No.** It is used only in `types.ts:74`, in the format check `catalog-validate.ts:91-92` and in tests. It is not read anywhere in `packages/app/src` or `packages/generator/src`. | grep |
| Catalog version | `catalogVersion` is `"2026.12.6"`. | `catalog/java/catalog.json` |
| Steps that exist | 13 steps: build, runner, approach, web, api, db, assertions, data, config, logging, reports, utilities, ci. **There are no mobile, protocols, patterns, infra or domain-preset steps yet.** | `catalog/java/steps/*` |
| Is the ZIP deterministic? | Yes. ZIP entries use `FIXED_DATE = 2000-01-01` (`packages/generator/src/zip.ts:8`, `:22`), so the UI ZIP is byte-identical to the one the CLI produces. | plan 2 global constraints |
| Does the C2 bot (`tools/catalog-check`) exist? | **No.** `Test-Path tools` returns False. | repo root |

---

## 1. A1 — ADRs in the generated project

### 1.1 External facts

**Nygard (2011).** "Documenting Architecture Decisions", Michael Nygard, Cognitect blog,
2011-11-15: <https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions>.

- Format: **Title** (a short noun phrase, e.g. "ADR 9: LDAP for Multitenant Integration"),
  **Context** ("value-neutral … simply describing facts"), **Decision** ("We will …"),
  **Status** (proposed / accepted / deprecated / superseded) and **Consequences** (positive,
  negative and neutral).
- Rules:
  - ADRs are numbered "sequentially and monotonically. Numbers will not be reused."
  - A reversed decision is kept and marked superseded.
  - Each record is "one or two pages long", written "as if it is a conversation with a future
    developer".
  - Nygard stored them as `doc/arch/adr-NNN.md`.
- adr.github.io calls this post the one "that popularized the concept":
  <https://adr.github.io/>.

**MADR (Markdown Architectural Decision Records).**

- Latest release is **4.0.0, 2024-09-17**:
  - <https://adr.github.io/madr/> (News section);
  - `gh api repos/adr/madr/releases/latest`;
  - CHANGELOG at <https://raw.githubusercontent.com/adr/madr/develop/CHANGELOG.md>.
- Earlier releases: 4.0.0-beta (2024-09-02) and 3.0.0 (2022-10-09).
- The CHANGELOG `[unreleased]` section lists wording changes (#162, #210).
- The repo is active: the last commit on `develop` was on 2026-12-04, and it is not archived
  (`gh api repos/adr/madr`).
- **Licence:** the LICENSE file says `MIT OR CC0-1.0`
  (<https://raw.githubusercontent.com/adr/madr/4.0.0/LICENSE>). The GitHub API reports it as
  NOASSERTION because it is a dual licence. Either way it is permissive, so a generated
  `docs/adr/` that follows the template has no licence issue. Copying MADR's own explanatory
  template text verbatim would fall under MIT/CC0, which is also fine.
- **Template sections in 4.0.0**
  (<https://raw.githubusercontent.com/adr/madr/4.0.0/template/adr-template.md>):
  - Optional YAML front matter: `status`, `date`, `decision-makers`, `consulted`, `informed`.
  - `# {short title, representative of solved problem and found solution}`.
  - `## Context and Problem Statement`.
  - `## Decision Drivers` (optional).
  - `## Considered Options`.
  - `## Decision Outcome` ("Chosen option: …, because …"), with `### Consequences` (Good/Bad,
    because …) and `### Confirmation`.
  - `## Pros and Cons of the Options`, with one `### {option}` per option (Good/Neutral/Bad,
    because …).
  - `## More Information`.
- 4.0.0 also ships "minimal" and "bare" variants. Per the changelog,
  `adr-template-minimal.md` "only contains mandatory sections".
- 4.0.0 renamed "Deciders" to `decision-makers:` and moved "Validation" to "Confirmation" under
  Decision Outcome (CHANGELOG 4.0.0-beta).

**Y-statements** (Olaf Zimmermann): <https://medium.com/olzzio/y-statements-10eb07b5a177>,
2020-05-07. adr.github.io bases its work on this format: "the Y-statement format suggested in
that article", <https://www.infoq.com/articles/sustainable-architectural-design-decisions>.

- Pattern: "In the context of <use case>, facing <concern>, we decided for <option> and against
  <alternatives>, to achieve <benefit>, accepting that <drawback>."
- It is a single sentence, which suits a README one-liner or an ADR summary line.

**Tooling status under G10** (`decisions.md:18`: unmaintained tools are not offered). All data
comes from `gh api`, read on 2026-12-06.

| Tool | Last release | Last commit | Archived | Verdict |
|---|---|---|---|---|
| npryce/adr-tools | 3.0.0, 2018-07-25 | 2020-03-30 on the default branch (`pushed_at` 2024-04-25) | no | Effectively unmaintained → do not reference it in generated docs. |
| thomvaill/log4brains | v1.1.0, 2024-12-17 | 2024-12-17 | no | About 2 years without activity → do not reference. |
| adr/madr | 4.0.0, 2024-09-17 | 2026-12-04 | no | Active; use the template only. No tool dependency is needed. |
| adr/adr-manager | — | `pushed_at` 2026-05-18 | no | A web tool, not needed. |
| joelparkerhenderson/architecture-decision-record | — | `pushed_at` 2026-12-04 | no | A collection of templates and examples; useful reading only. |

The ADR feature needs **no Maven or npm dependency** in the generated project. The files are
plain Markdown, so G10 only matters for what the README recommends.

### 1.2 What the catalog provides today

The structure of `details` is the key input, because an ADR generator would parse it.

- Counted over `details.en` in all 92 options:
  - **72 / 92** start with `Why chosen:` and contain `When not:` later. These are all 73 non-hidden
    options except easy-random.
  - **easy-random** has `Why chosen:` but no `When not:`. It uses an `Honest caveat:` marker
    instead.
  - The **19 hidden** options (auto-included helpers such as `testcontainers-postgresql` and
    `allure-cucumber`) have neither marker. They are never chosen by the user, so they need no ADR.
- Ukrainian side: 73 start with `Чому обирають`, the "When not" marker is `Коли не підходить:`,
  and the 19 hidden options start with `Додається ав…`.
- Other ad-hoc markers appear inside the texts: `Honest caveat`, `Known limit`, `Note:`.
- `details.en` length: min 209, median 535, max 2,079 characters.
- `details` mixes three kinds of text: rationale, runner-integration notes and caveats. Example:
  `playwright.yaml:13-19` has "Why chosen …", then "Runner integration: …", then "When not: …".
  So a parser can reliably split only into **"Why chosen" (everything before `When not:`)** and
  **"When not" (the rest)**.
- The generator already reuses catalog texts:
  - `stack()` at `packages/generator/src/generate.ts:135` uses `summary.en` for the README
    "Technology stack" table (`templates/java/core/README.md.hbs:148`).
  - `caveats()` at `generate.ts:145` feeds "Known caveats" (`README.md.hbs:830`).
  - The template context already carries `generatorVersion`, `catalogVersion` and `selection`
    (`generate.ts:241-242`).

**Gap:** there is no `whyNot` (a per-alternative reason for rejection). Two options:

- (a) **Derive it.** For each non-selected, non-hidden alternative in the same step, use that
  alternative's own `When not:` sentence. It already describes when *that* alternative is the
  wrong choice; e.g. `selenium.yaml:15-16` says "for a new web project without Grid or Appium
  needs, Playwright is the default". No schema change is needed.
- (b) **Add an optional field** `whyNot: { <optionId>: I18n }` or a free `I18n`. This needs a
  schema change (`additionalProperties: false`) plus authoring for 73 options × N alternatives,
  i.e. hundreds of new verified texts.

**PROPOSAL:** start with (a). Add (b) later only for pairs where the derived text reads poorly.
Also normalise easy-random to the `Why chosen:` / `When not:` markers. That is a text edit in a
later plan, not part of this research.

### 1.3 PROPOSAL — what to generate

- **One ADR per step that has at least one user-selected (non-auto) option.** That gives at most
  13 ADRs today.
- Multi-select steps (web, api, db, …) get one ADR listing all chosen options. This follows
  Nygard's "one significant decision" rule: the decision is "which web engine(s)".
- Steps the user skipped (an empty multi-select) get **no ADR**. An alternative is one ADR
  "No DB layer", which is left for a ruling (R-P2).
- File name: `docs/adr/NNNN-<step-id>-<slug>.md`, numbered in catalog step order (build = 0001,
  …), plus `docs/adr/README.md` as an index. A 4-digit number is the MADR convention (e.g. its
  `0000-use-madr.md` in CHANGELOG 4.0.0-beta). An optional ADR `0000-record-architecture-decisions.md`
  could be written in Nygard's own self-describing style.
- Format: **MADR 4.0.0 minimal sections**. Each section is filled from the catalog as follows.

  | ADR section | Catalog source |
  |---|---|
  | Front matter `status` | `"accepted"`. A deprecated option instead gets an `accepted` status plus a ⚠ note built from `deprecatedNote`. |
  | Front matter `date` | **Must be deterministic.** Use the chosen option's `verifiedAt` (or `catalogVersion`), never the clock (§5.3). |
  | Title | "Use <name> for <step title>". |
  | Context and Problem Statement | The step's own description from `catalog/java/steps/*`. |
  | Considered Options | Every non-hidden option of the step: `name` + `summary`. |
  | Decision Outcome | "Chosen option: <name>, because <details "Why chosen" part>". |
  | Consequences | The chosen option's "When not" part (as "Bad, because"), `optionWarnings` from `evaluate.ts:48`, constraint reasons, and licence/pricing notes (`types.ts:59-60`). |
  | Pros and Cons of the Options | One subsection per rejected option, with its "Why chosen" part ("Good") and its "When not" part ("Bad"). |
  | More Information | The chosen option's `sourceUrls` and `docsUrl`, `verifiedAt`, `catalogVersion` and the version used. |

- Where to implement it: generator code next to `stack()` / `caveats()`, emitting through a
  `templates/java/core/docs/adr/*.hbs` template. This keeps the ZIP byte-identical to the CLI
  output, because both paths call the same `generate()`.
- Languages: generate English only, like the README. A generated `uk` copy could follow later
  (R-P3).

### 1.4 Worked example (English, built only from catalog text)

The example assumes the user chose only Playwright in the web step. Quoted text comes verbatim
from:

- `catalog/java/options/web/playwright.yaml`: summary lines 5-7, details lines 13-19, license
  line 32, version line 38, verifiedAt line 54, sourceUrls lines 56-58;
- `selenium.yaml`: summary lines 6-7, details lines 13-16, verifiedAt line 45;
- `selenide.yaml`: summary lines 6-7, details lines 13-19, verifiedAt line 66.

Deprecated `stagehand` and the add-ons `selenium-jupiter` and `webdrivermanager` are omitted
from Considered Options: they require Playwright or Selenium (their `requiresAnyOf` constraints)
and are not standalone engines. That is itself a design choice (R-P4).

```markdown
---
status: "accepted"
date: 2026-12-03
---

# 0004. Use Playwright for Java for Web UI tests

## Context and Problem Statement

The framework needs an engine that drives a browser for Web UI tests.

## Considered Options

* Playwright for Java — "Playwright for Java, the default web UI engine. Actively developed with
  monthly releases; built-in locator assertions (assertThat(locator)) come with it."
* Selenium WebDriver 4 — "Selenium WebDriver 4, the alternative web UI engine. Selenium Manager is
  built in, so a separate WebDriverManager is optional."
* Selenide — "Selenide, a concise wrapper around Selenium WebDriver with built-in waits and its own
  browser start and shutdown. The generated SelenideFactory configures it from the project settings."

## Decision Outcome

Chosen option: "Playwright for Java", because: default engine of the web step, Apache-2.0, runs on
Java 8 and newer. Runner integration: the official @UsePlaywright annotation is built against
JUnit 5 and has no declared JUnit 6 support, and TestNG has no built-in integration, so for both
runners the generator creates its own base class PlaywrightTest: it manages the browser lifecycle
and takes a screenshot when a test fails (a JUnit extension or a TestNG listener).

### Consequences

* Bad, because it does not fit when you need Selenium Grid (it serves Selenium and Selenide only)
  or mobile tests with Appium, whose Java client builds on Selenium.
* Neutral: several web engines can be combined in one project.

## Pros and Cons of the Options

### Selenium WebDriver 4

* Good, because it works with Selenium Grid 4 and cloud browser farms, does not depend on the test
  runner, and the Appium Java client for mobile tests builds on it. Actively developed, Apache-2.0,
  Java 11 or newer.
* Bad, because for a new web project without Grid or Appium needs, Playwright is the default.

### Selenide

* Good, because of short tests (the $ and $$ element finders with conditions such as
  shouldBe(visible) wait for the element on their own), no manual WebDriver or wait code, and failed
  checks save a screenshot and the page source. MIT, runs on Java 17 or newer, built on Selenium
  4.54.0, which the project keeps on one line with the Selenium option.
* Bad, because teams that run Selenium Grid infrastructure or Appium mobile tests build on Selenium
  directly and need its full WebDriver API in their own code; Serenity BDD cannot be combined with
  it, and the Playwright option has no dependency on Selenium at all.

## More Information

* Version 1.65.2 (com.microsoft.playwright:playwright), licence Apache-2.0.
* Sources: https://playwright.dev/java/docs/intro, https://playwright.dev/java/docs/junit,
  https://github.com/microsoft/playwright-java/pull/2031
* Catalog facts verified on 2026-12-03 (catalog 2026.12.6).
```

What this example shows:

1. "Why chosen" and "When not" split cleanly at the marker. The runner-integration paragraph stays
   with "Why chosen", which reads acceptably.
2. The rejected options' "When not" sentences serve as their "Bad, because". This is the
   derived-`whyNot` approach (a), and needs no new field.
3. The "Bad, because" lines need a small grammatical glue ("Bad, because …"). The template must add
   that glue; the generator must not rewrite catalog text.
4. The Context line is not in any option YAML. It would come from the step description, which this
   research did not quote verbatim, so the Context sentence above is **NOT VERIFIED** wording.

---

## 2. A2 — Starters (Express mode)

### 2.1 Format to reuse

The spec says `catalog/starters/*.json` uses the same format as the settings export (`spec:173`).

The engine accepts three shapes (`packages/engine/src/selection-file.ts:44-63`):

1. **The export envelope:**
   `{ "format": "aqa-framework-builder/selection", "formatVersion": 1, "catalogVersion", "selection" }`.
   The constants are at `selection-file.ts:4-6`. The app writes this shape in `exportJson`
   (`packages/app/src/model/transfer.ts:18`).
2. **A bare `Selection`:** `{ project, structure, choices, moduleRenames? }`.
3. **The stamp** `{ generatorVersion, catalogVersion, selection }` that the generator writes as
   `framework-builder.json` (`templates/java/core/framework-builder.json.hbs`).

On import, `selectionFromValue` / `importJson` (`transfer.ts:41`, `:49`) sanitise the selection by
dropping unknown ids. The state reducer already has `replaceSelection`
(`packages/app/src/model/state.ts:60`, `:126`), which a starter can dispatch.

**PROPOSAL:** a starter file is the **export envelope plus a `starter` metadata block**:

```json
{
  "format": "aqa-framework-builder/selection",
  "formatVersion": 1,
  "catalogVersion": "2026.12.6",
  "starter": {
    "id": "web-api-saas",
    "title": { "en": "…", "uk": "…" },
    "summary": { "en": "…", "uk": "…" }
  },
  "selection": { "structure": "multi", "choices": { … } }
}
```

- The starter must **not** carry `project`; the user's own project data (step 20, `decisions.md:189`)
  is kept when a starter is applied.
- Because `parseSelectionValue` requires a full `Selection`, either the loader merges
  `{ project: current.project }` before parsing, or the `starter` block lives in a sidecar. The
  extra `starter` key is ignored by today's parser (it reads only the known keys,
  `selection-file.ts:53-63`), but that is **NOT VERIFIED** beyond reading the code.
- Catalog validation (`catalog-validate.ts`) should check, as a harness-like test, that each
  starter resolves with zero G8 issues (`validateSelection`, `evaluate.ts:104`).

### 2.2 PROPOSAL — 7 starters mapped to real ids

Every id below was checked against the non-hidden option list computed from
`catalog/java/options/**`. Constraint checks are quoted from the YAML where relevant. "Combo"
names an existing harness combo with the same or a near-identical selection; the harness generates
and compiles combos, so those selections are already proven to build.

| # | Starter | structure | choices | Proven by combo | Notes |
|---|---|---|---|---|---|
| S1 | **Web + API for SaaS** (= all defaults) | multi | build `java-21`, runner `junit6`, approach `classic`, web `playwright`, api `rest-assured`, assertions `assertj`, data `datafaker`,`data-json`, config `dotenv`, logging `slf4j-logback`, reports `allure`, ci `github-actions` | `defaults-multi.json` (identical) | Equals `defaultSelection` (`evaluate.ts:159`) plus multi (`state.ts:41`). It is still useful as a named card. |
| S2 | **API-only microservices** | multi | java-21, junit6, classic, api `rest-assured`,`json-schema-validator`, assertj, slf4j-logback, allure, github-actions | `api-only-multi.json` (rest-assured only); `db-api-testcontainers-junit5-multi.json` uses `json-schema-validator` | Adding `data-json`/`datafaker`/`dotenv` like S1 is a judgement call. |
| S3 | **BDD Cucumber web + API** | multi | java-21, junit6, approach `cucumber`, web `playwright`, api `playwright-api`, assertj, slf4j-logback, allure, github-actions | `bdd-cucumber-junit6-playwright-api-multi.json` (identical) | The hidden `allure-cucumber` is auto-included (autoInclude); the user does not choose it. |
| S4 | **Data-heavy: DB + API** | multi | java-21, junit6 (combo uses junit5), classic, api `rest-assured`, db `jdbc`,`postgresql`,`testcontainers`,`flyway`, assertj, data `datafaker`, slf4j-logback, allure, github-actions | `db-api-testcontainers-junit5-multi.json` (without flyway) | Constraints hold: flyway requires one of jdbc/spring-jdbc/jdbi/hibernate/mybatis (`db/flyway.yaml`, constraints); testcontainers requires a driver such as postgresql (`db/testcontainers.yaml`); postgresql requires jdbc. Auto-include brings `testcontainers-postgresql` and `flyway-postgresql`. The exact combo with flyway + junit6 is **NOT VERIFIED** by any harness combo. |
| S5 | **Minimal JUnit** | single | build `java-21`, runner `junit6`, approach `classic`, nothing else | `minimal-junit6-single.json` (identical) | Smallest generated project. |
| S6 | **Selenium Grid / TestNG (enterprise legacy)** | single | build `java-17`, runner `testng`, classic, web `selenium`, api `rest-assured`, assertj, slf4j-logback, allure, github-actions | `testng-selenium-java17-single.json` (identical) | Matches selenium's own "Why chosen" (Grid, cloud farms; `selenium.yaml:13-15`). |
| S7 | **Serenity BDD web** | single | java-21, junit6, approach `serenity`, web `selenium`, … | `bdd-serenity-junit6-selenium-single.json` | Optional 7th card. Serenity conflicts with selenide (`selenide.yaml:18`). |
| — | **Mobile + API** (named in `improvements.md:14`) | — | — | — | **Must wait:** there is no mobile step in the catalog (§0). |

Also waiting for unfinished steps: performance, security and contract starters. Pact exists in the
api step, but other contract or protocol steps do not. Domain starters such as Finance or Medical
depend on step 19.

### 2.3 Reusing `harness/combos/*.json`

- There are 76 files. Each is a **bare `Selection` plus an extra `expect` block**, for example
  `harness/combos/api-only-multi.json`, which has `"expect": { "smokeTestsMin": 24, "smokeTestsMax": 24 }`.
  `harness/combo.mjs` strips `expect` before use.
- What makes them unsuitable as starters directly:
  - each carries a full test `project` block (name "API Only Multi", basePackage
    `com.example.apionly`);
  - they have no title or summary;
  - some older combos lack `data`/`config` keys.
- **PROPOSAL:**
  - Keep starters as separate, hand-curated files in `catalog/starters/`.
  - Add a harness rule that **every starter must also exist as a combo**, or have the harness read
    `catalog/starters/*.json` directly, injecting a test `project`. Then every starter is compiled
    and smoke-tested by the same pipeline (`improvements.md:34` C2 relies on the harness too).

### 2.4 Starters vs domain presets (G5, step 19)

- G5 (`decisions.md:13`): domain presets are a **recommendation, not a requirement**.
- Step 19 (`decisions.md:183`): a preset only **pre-marks** options (💡 "recommended for …") and adds
  a README "Domain notes" section. The default is Generic.

| | Starter (A2) | Domain preset (step 19) |
|---|---|---|
| What it is | A complete `Selection` (choices + structure) | Advisory marks on options + README notes |
| Effect | Replaces the current choices (`replaceSelection`) | Changes nothing in `choices` |
| Where it lives | `catalog/starters/*.json` (`spec:173`) | `catalog/presets/` + option `presets` field (`spec:57`, `:79`) |

**PROPOSAL:** keep them orthogonal. A user can pick a starter *and* a domain. The preset then shows
💡 on top of whatever the starter selected and never mutates the selection, which keeps G5
literally true.

---

## 3. A3 — Side-by-side comparison

### 3.1 How external sources structure comparisons (only sources that opened)

- **Thoughtworks Technology Radar, Playwright**
  (<https://www.thoughtworks.com/radar/languages-and-frameworks/playwright>):
  - a ring per edition: Adopt Sep 2023, Trial Apr 2021, Assess Oct 2020;
  - "Last updated: Sep 27, 2023";
  - flagged "NOT ON THE CURRENT EDITION".
  - The criteria are narrative: browsers (Chrome, Firefox, WebKit), "built-in auto-waits",
    browser contexts, parallel runs, tracing and stability.
  - Lesson: radar rings are opinion plus a date, and they go stale. That fits C1's freshness
    thinking, but it is not an auto-derivable fact.
- **Playwright docs:**
  - <https://playwright.dev/java/docs/browsers>: "Chromium, WebKit and Firefox browsers as well as
    branded browsers such as Google Chrome and Microsoft Edge"; "Each version of Playwright needs
    specific versions of browser binaries".
  - <https://playwright.dev/java/docs/actionability>: "It auto-waits for all the relevant checks to
    pass", with a table of checks per action.
- **Selenium docs** (<https://www.selenium.dev/documentation/webdriver/waits/>):
  - implicit wait "default value is `0`";
  - explicit waits are the recommended synchronisation.
  - So the criterion "built-in waiting" has a different, sourceable answer per engine.
- **Selenide** (<https://selenide.org/>): "Every check retries until the condition holds or the
  timeout runs out"; browsers "Chrome, Firefox, Edge or Safari". Its marketing figures (e.g.
  "8,000+ companies") are vendor claims and must not be used as comparison data.
- **JetBrains "The State of Java 2025"** (<https://lp.jetbrains.com/the-state-of-java-2025/>):
  - It has Java-version and build-tool data (Maven 67%).
  - The page as opened shows **no testing-framework (JUnit/TestNG) question**.
  - The older DevEco 2023 Java page contains a quote "JUnit is widely used", but its numbers could
    not be extracted from the rendered HTML.
  - Usage share of JUnit vs TestNG is therefore **NOT VERIFIED** from a primary source.
- **State of JS** is not relevant to a Java catalog, and no Java testing data was found there
  (not pursued).
- **OpenSSF "Concise Guide for Evaluating Open Source Software"**, 2025-03-28
  (<https://best.openssf.org/Concise-Guide-for-Evaluating-Open-Source-Software>):
  - gives objective maintenance criteria: "Activity Level … within the previous 12 months",
    "Release Recency … within the previous 12 months", "Maintainer Diversity", "Version Stability";
  - this is the best external basis found for objective comparison criteria.

### 3.2 Objective, auto-derivable measures

Maven Central exposes release data:

- `https://repo1.maven.org/maven2/com/microsoft/playwright/playwright/maven-metadata.xml` gives
  `<latest>1.65.2`, `<release>1.65.2`, `<lastUpdated>20261201231555` and 92 versions.
- The `Last-Modified` header of the `.pom` gives a per-version date
  (`playwright-1.65.2.pom`: Tue, 01 Dec 2026 23:07:50 GMT).
- The search API (`https://search.maven.org/solrsearch/select?...&core=gav`) returns a
  `timestamp` per version. However, in the response read, the newest docs listed were 1.52.0, so
  the index looked stale. **Prefer `maven-metadata.xml` + POM headers.**

**PROPOSAL** — three tiers of criteria:

1. **Catalog-derived (exists now, zero cost):** licence SPDX + restrictive flag, pricing model,
   status (deprecated ⚠), `verifiedAt`, version, Java floor (currently only inside `details`
   prose, e.g. "Java 11 or newer" at `selenium.yaml:15`; it should become a field), module,
   number of direct artifacts, constraints (requires / conflicts).
2. **Auto-derivable by the C2 bot (objective, sourced):**
   - last release date and release count in the last 12 months (`maven-metadata.xml` + POM
     `Last-Modified`);
   - last commit and archived flag (`gh api repos/...`);
   - 12-month activity, following the OpenSSF thresholds above.
   - These are recomputed weekly and stamped with their own date.
3. **Per-step factual criteria (curated, each with a source URL):**

   | Step | Criteria (fact + sourceUrl each) |
   |---|---|
   | web | browsers supported; built-in waiting (yes/no + doc link); Selenium Grid support; Appium path; runner integration (JUnit 5/6/TestNG: official / generated) |
   | runner | parallel execution model; parameterised tests; extension model; Java floor |
   | api | HTTP client vs DSL; JSON-schema validation built in; async support |
   | db | access style (SQL / mapper / ORM); migrations; container support |
   | reports | output format (static HTML / server); history across runs; server needed (yes/no) |
   | config / logging / data | input formats; Java floor |

Avoid subjective 1–5 scores ("learning curve", "speed"), which `improvements.md:15` lists, unless
each score has a published benchmark URL. No such benchmark was verified in this research. Where a
criterion is inherently subjective, show the catalog's own "Why chosen / When not" text instead of
a number.

### 3.3 PROPOSAL — schema sketch

Steps get a `criteria` definition, and options get values:

```yaml
# catalog/java/steps/web.yaml (addition)
criteria:
  - id: browsers
    label: { en: Browsers, uk: Браузери }
    kind: list          # list | boolean | text | date | number
  - id: autoWait
    label: { en: Built-in waiting, uk: Вбудовані очікування }
    kind: boolean

# catalog/java/options/web/playwright.yaml (addition)
criteria:
  browsers:
    value: [chromium, firefox, webkit]
    source: https://playwright.dev/java/docs/browsers
    verifiedAt: "2026-12-06"
  autoWait:
    value: true
    source: https://playwright.dev/java/docs/actionability
    verifiedAt: "2026-12-06"
```

- Rule: every criterion value requires a `source` URL. This mirrors "every fact has a source".
  `catalog-validate.ts` must enforce that each option's criteria keys exist in its step's
  definition.
- Bot-derived metrics (tier 2) should **not** be hand-written in the YAML. They belong in a
  generated `catalog/java/metrics.json` (bot output, reviewed through PR), so manual edits and
  bot updates do not conflict.
- UI: a "Compare" button per step opens a dialog with the selected or checked options as columns
  and the criteria as rows. Tier 1 rows are always shown; tier 2 and 3 rows appear once they exist.

---

## 4. A5 — Complexity indicator

### 4.1 What the engine can already compute

The engine output is `ResolvedProject` (`packages/engine/src/resolve.ts:9-19`):
`{ project, structure, javaVersion, runner, options: ResolvedOption[], modules: ModuleNode,
catalogVersion, selection }`. Each `ResolvedOption` has `{ option, variant, auto }`.

| Metric | Computable now? | How |
|---|---|---|
| Explicit vs auto-included options | yes | `ResolvedOption.auto` |
| Options per step (e.g. number of web engines) | yes | group by `option.step` |
| Direct Maven artifacts | yes | Count the selected variant's `artifacts` that are not `managedOnly`. BOM-managed entries can be counted separately. Examples: rest-assured has 4, serenity 7, cucumber 6, log4j2 4. webdrivermanager has 1 direct + 7 managed pins. java-*, classic, jdbc and github-actions have 0. |
| Pins / managed-only entries | yes | `managedOnly: true` artifacts (e.g. `playwright.yaml`, the error_prone pin in the `versions` section) |
| Modules | yes | Count nodes in the `modules` tree. Groups collapse below 2 children, and `e2e-tests` appears when both ui and api exist (`packages/engine/src/modules.ts`). |
| Deprecated (⚠) options | yes | `option.status === 'deprecated'` (`types.ts:57`) |
| Restrictive licences | yes | `license.restrictive` (`types.ts:60`). In the catalog: liquibase `FSL-1.1-ALv2`, mysql `GPL-2.0-only WITH Universal-FOSS-exception-1.0`, oracle `LicenseRef-Oracle-FUTC` |
| Freemium / paid | yes | `pricing.model` (`types.ts:59`). The catalog has 90 free, 2 freemium (karate, github-actions) and 0 paid. |
| Warnings | yes | `optionWarnings` (`evaluate.ts:48`) |
| **Transitive artifact count / JAR size** | **no** | No dependency resolution in the browser. It would need a build-time precomputed table (bot or harness). |
| **Build time** ("приблизний час збирання", `improvements.md:17`) | **no** | Nothing measures it. The harness could record `mvn` durations per combo, but these are machine-dependent; **NOT VERIFIED** as useful. |

### 4.2 External guidance

- OpenSSF Concise Guide (URL in §3.1): "Consider Necessity … Every new dependency increases the
  attack surface", and the 12-month activity and release rules.
- **No published numeric threshold** for "too many dependencies" or for the maintenance cost per
  dependency was found. All thresholds below are proposals only.

### 4.3 PROPOSAL — indicator and thresholds

The indicator lives in the Summary (`packages/app/src/components/Summary.tsx`): direct artifacts N,
modules M, selected options K, plus a 3-level label (Lean / Moderate / Heavy) computed in the
**engine** as a pure function `complexity(resolved)`, so the CLI can print it too.

Warnings (all thresholds are PROPOSALS):

- ≥ 2 web engines → info ("several web engines can be combined", per the catalog's own sentence in
  `playwright.yaml:18-19`). ≥ 3 → warning (the `improvements.md:17` example).
- ≥ 2 report systems (allure/allure3 + reportportal, …) → warning.
- ≥ 2 HTTP/API clients excluding helpers (json-schema-validator, jsonunit, jackson*) → info.
- ≥ 2 DB-access libraries (jdbc, spring-jdbc, jdbi, hibernate, mybatis) → info.
- Any deprecated option → warning (already badged ⚠).
- Any restrictive licence → info.
- Freemium → info.
- Direct-artifact thresholds: Lean ≤ 10, Moderate 11–25, Heavy > 25. These are purely
  illustrative; calibrate them against the 76 combos before fixing (R-P7).

---

## 5. C1 — Freshness badge

### 5.1 Current `verifiedAt` distribution (all 92 options)

| verifiedAt | Count | Which |
|---|---|---|
| 2026-12-03 | 8 | java-17, java-21, java-25, github-actions, junit6, testng, playwright, selenium |
| 2026-12-04 | 18 | the API options, classic, junit5, selenide, selenium-jupiter, stagehand, webdrivermanager |
| 2026-12-05 | 66 | all remaining options |

- min = 2026-12-03, max = 2026-12-05. Today nothing exceeds 90 days.
- The first options cross 90 days on **2027-03-03** (2026-12-03 + 90 days).
- The format is checked by the schema pattern (`option.schema.json:109`) and by
  `catalog-validate.ts:91-92`.
- `verifiedAt` is **not shown anywhere in the UI** (§0). Today's badges are default ⭐, freemium
  🆓💲, deprecated ⚠, caveat ⚠ and restrictive ⚖ (`packages/app/src/components/Badges.tsx:14-33`).
  The `details` disclosure is at `OptionCard.tsx:80-95`.

### 5.2 PROPOSAL — the badge

- Inside the OptionCard details: "Verified 2026-12-05". When the age is over 90 days, show a ⚠
  "Data may be outdated (verified N days ago)" badge in `Badges.tsx` using the same non-blocking
  warning style as deprecated.
- The Summary could show the oldest `verifiedAt` among the selected options.

### 5.3 Determinism — which "now"?

| Option | Pros | Cons |
|---|---|---|
| Browser clock (`Date.now()`) | Honest for the user on the day they open the app; a static site with no rebuild still ages correctly | Non-deterministic. Tests must inject a clock (`now` parameter). |
| Build time (stamped into the bundle) | Deterministic per build | A site deployed once and never rebuilt never shows ⚠, which defeats C1's purpose |
| `catalogVersion` date (`2026.12.6`) | Deterministic and data-driven | Same problem: it only measures the internal spread of the catalog |

**PROPOSAL:**

- **UI badge:** use the browser clock, via a pure engine function `staleness(verifiedAt, now)`.
  `now` is passed in by the app and fixed in tests.
- **Generated artifacts (README, ADRs, `framework-builder.json`):** never use the clock. Print the
  raw `verifiedAt` dates only. This preserves the byte-identical ZIP property (`zip.ts:8`
  FIXED_DATE). The CLI and UI then produce the same bytes regardless of the day.
- The 90-day threshold should be one catalog-level constant (e.g. in `catalog.json`), not
  hard-coded in UI code.

### 5.4 Link to C2

- C2 (`improvements.md:34`, Plan 4 per plan-1 lines 16-17) is the weekly bot that would refresh
  `verifiedAt` through PRs checked by the harness. `tools/catalog-check` **does not exist yet**.
- Until C2 ships, C1 badges will start turning ⚠ on 2027-03-03 unless options are re-verified by
  hand. **PROPOSAL:** ship C1 together with, or after, a first C2 version, or accept the ⚠ as the
  honest signal it is.

---

## 6. Proposed rulings (open questions for the user)

- **R-P1 (A1):** Use the MADR 4.0.0 minimal sections, English only, with one ADR per step that has
  a user selection, written to `docs/adr/NNNN-<step>-<slug>.md` plus an index. Yes/no?
- **R-P2 (A1):** Should steps the user left empty get a "Not used" ADR, or nothing?
- **R-P3 (A1):** Should ADRs also be generated in Ukrainian, or English only like the README?
- **R-P4 (A1):** Should Considered Options list only standalone alternatives (excluding add-ons
  with `requiresAnyOf` and deprecated ones), or all non-hidden options in the step?
- **R-P5 (A1):** Derive "why not" from the alternatives' `When not:` text (no schema change), or
  add an optional `whyNot` field later? Also normalise easy-random to the standard markers?
- **R-P6 (A2):** Adopt the 6 starters S1–S6 (+ optional S7 Serenity), with Mobile + API postponed
  until a mobile step exists? Should starters carry no `project` block? Should the harness compile
  every starter?
- **R-P7 (A5):** Accept the proposed warning rules and calibrate the Lean/Moderate/Heavy cut-offs
  on the 76 combos? Should "approximate build time" be dropped as unmeasurable in the browser?
- **R-P8 (A3):** Allow only sourced factual criteria (no subjective scores)? Should bot metrics
  live in a generated `metrics.json`, separate from the hand-written YAML?
- **R-P9 (C1):** Use the browser clock for the UI badge and never a clock in generated files?
  Should the 90-day constant go in `catalog.json`?
- **R-P10 (C1/C2):** Ship C1 before C2 (accepting manual re-verification from March 2027), or
  bundle them?

---

## 7. NOT VERIFIED

1. Usage share of JUnit vs TestNG. JetBrains "The State of Java 2025" as opened has no testing
   question, and the numbers in DevEco 2023 could not be extracted.
2. The wording of the ADR "Context" sentence in §1.4. It would come from step descriptions, which
   were not quoted verbatim here.
3. That an extra `starter` key in the envelope is ignored by `parseSelectionValue` at runtime. This
   was only inferred by reading `selection-file.ts:53-63`; no test was run.
4. Starter S4 (junit6 + jdbc + postgresql + testcontainers + flyway + rest-assured) is not covered
   by any existing harness combo. Constraint compatibility was checked from the YAML only.
5. Whether harness `mvn` durations would be a usable "build time" metric for A5.
6. Any numeric industry threshold for "too many dependencies". None was found.
7. Freshness of the search.maven.org index. The response read listed 1.52.0 as the newest doc while
   `maven-metadata.xml` says 1.65.2; the cause was not investigated.

## Addendum: re-check against catalog 2026.12.7 (after plan 3d2, `79aeeca`)

- `catalogVersion` is now `2026.12.7` (`catalog/java/catalog.json`); the `2026.12.6` values above are historical examples, the mechanism is unchanged.
- The step list is still the same 13 steps; `utilities` now has 25 options in groups A–H (`catalog/java/steps/utilities.yaml`). The complexity score (C1) and ADR generator should treat utilities as many small, independent choices, and can use the option `group` field to summarise them.
- `has.utilities` in `packages/generator/src/generate.ts` l.210 is a hard-coded id list; any feature that iterates "chosen utilities" (ADR, comparison) should derive the list from `step === 'utilities'` instead.
