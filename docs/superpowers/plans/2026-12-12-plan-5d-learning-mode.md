> **Resume note (remove at the end):** branch `plan/5d-learning-mode` (base `plan/5c-contributing`). Baseline of the 159
> combos before the change: `C:\fbbase5d` (catalogVersion 2026.12.21). Work through the tasks below in order; tick
> them as they land. Tasks 1-6 landed (the 6 tutorial combos PASS).
> **State at the interruption (2026-12-11, PC reboot):**
> - Done in Task 7:
>   - byte diff: 159 old combos, 12010 files, 0 added or removed; 636 changed, all only the catalogVersion string;
>   - `npm test`: 87 files, 1963 tests;
>   - typecheck clean;
>   - `catalog:validate` OK, including `--base` against the 5c catalog;
>   - e2e msedge 64/64, plus the new axe learning-mode test passed on its own;
>   - uk TUTORIAL has no `???`.
> - Full harness (`C:\Dev\harness-5d.log`) was stopped at 111/165 with 0 FAIL / 0 SKIP. The last combo,
>   `protocols-quality-java25-single`, was interrupted.
> - Task 8 docs are done (decisions, improvements, roadmap, README). `docs/decisions.md` still holds the line
>   `VERIFICATION_PLACEHOLDER`, which needs the final counts.
> - PR #28 is open (base `plan/5c-contributing`). The Catalog PR check is green after the `verifiedAt` fix. CI unit and
>   app passed; the CI harness jobs were still running.
> - Next:
>   1. Rerun the remaining combos of the full harness (from `protocols-quality-java25-single` on), or all of it.
>   2. Rerun the full e2e (expect 65).
>   3. Replace `VERIFICATION_PLACEHOLDER`, tick Tasks 7-8 and remove this note.
>   4. Update the PR #28 body's verification section ("in progress" line).
>   5. Check CI is green and post the verification comment (session file `pr-5d-body.md` / the 5c comment template).

# Plan 5d: Learning Mode and TUTORIAL.md (improvement A6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Improvement A6 of `docs/improvements.md` has two parts:
- a learning mode in the wizard that explains every step for a beginner;
- an optional `TUTORIAL.md` in the generated project, in English or Ukrainian. It is built from the actual selection:
  how to run the tests, where things live, what every chosen tool does, and exercises with checked solutions.

**Architecture:**
- **Catalog:**
  - a new optional step `learning` (order 24, single select, not required) with the options `tutorial-en` and
    `tutorial-uk` (module `root`, templates `tutorial-en` / `tutorial-uk`);
  - every step gets an optional `learn` text (en/uk), its beginner explanation;
  - `catalogVersion` 2026.12.21 → 2026.12.22 with a changelog entry.
- **Engine:** `Step.learn?: I18n`; the step schema gets `learn` (validated by `validateCatalog` through the schema).
- **Generator:**
  - a `learn` template context, built from catalog data:
    - the steps with their `learn` text and resolved options (summary in both languages, files they produced);
    - where the core, UI, API and tests code lives (module directories);
  - `has.learningMode` when an option of the `learning` step is chosen;
  - options of the `learning` step render after all others, so the file lists are complete;
  - the README points to `TUTORIAL.md` in learning mode.
- **Templates:** `templates/java/tutorial-en/TUTORIAL.md.hbs`, `templates/java/tutorial-uk/TUTORIAL.md.hbs`.
- **Harness:**
  - `harness/tutorial.mjs` extracts the solution blocks (shared with the Vitest tests);
  - the `expect.tutorial` check writes them into the project and reruns the smoke suite;
  - new tutorial combos.
- **App:** a learning-mode toggle in the header, persisted separately from the selection. In learning mode the step
  shows its `learn` text and the option cards open their details.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars, React, Vitest, Playwright e2e, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-12-plan-5d-learning-mode.md`.
- Improvements list: `docs/improvements.md` (A6); spec §7 (generated project language), §9.
- Decisions: `docs/decisions.md` ("План 5d"). Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure.
- No option id in engine, CLI or app logic. The generator `has` map stays the one mapping place.
- With learning mode off, generated projects are byte-identical to plan 5c apart from the `catalogVersion` string. This is
  proven by generating all 159 existing combos before and after and diffing the trees.
- Every new catalog and UI text has `en` and `uk`, checked for `???`.
- Smoke runs need no external service; the exercises never become part of the generated build.

## Rulings

- **R-L1: the tutorial is a catalog option of a new last step.**
  - Step `learning` ("Tutorial" / "Навчальний посібник") with `tutorial-en` and `tutorial-uk`. Single select, not
    required, no default.
  - Not in `patterns`, because `adr` (a default) lists the options of its step as "considered" and existing ADRs
    would change.
  - Choosing it is visible in `framework-builder.json`, works in share links, the CLI and starters without new code,
    and is covered by `fb validate`.
- **R-L2: only `TUTORIAL.md` follows the learner's language.** The generated project stays English (spec §7). The
  Ukrainian tutorial is the only Ukrainian file. Code, paths and commands in it are identical to the English one.
- **R-L3: byte identity.** The new step, options and step texts are catalog data, so the catalog version goes up and
  a changelog entry is added. Existing projects change only in the `catalogVersion` string (`framework-builder.json`,
  README), as in plan 5a.
- **R-L4: step `learn` text.**
  - It is an optional `I18n` on a step: one or two sentences for someone who has never heard of the tool category.
  - The wizard shows it in learning mode, and the tutorial's "Your stack explained" section uses it.
  - Every step of the Java catalog has one; a test keeps it that way.
  - Option-level tutorial fragments are deferred, because the existing option `summary` and `details` already explain
    each tool.
- **R-L5: generator `learn` context.**
  - `learn.steps`: catalog-ordered steps with resolved options, except the `learning` step itself. Each step has
    `{ id, title, learn, options: [{ id, name, version, auto, summary, files, moreFiles }] }`.
  - `summary` is flattened en/uk text. `files` are the first five paths the option's own template folders produced;
    `moreFiles` is the rest count.
  - `learn.at.<core|ui|api|tests|uiTests|apiTests>`: `{ dir, main, test, mainResources, testResources }`. These are
    the module paths where the code of that kind goes, following the same placement as the files.
  - `learn.at.tests` is the primary tests module (the first tests module: `ui-tests` when there is one).
  - The UI exercise uses the first chosen web engine (`playwright` > `selenium` > `selenide`) through `has.*` in the
    template, so no extra context key is needed.
- **R-L6: two rendering rounds.** Template folders of options of the `learning` step render after all other folders,
  so `learn.*.files` is complete when `TUTORIAL.md` renders. Existing selections have no such option, so their order
  and output are unchanged. A deferred folder may not contain POM fragments (they would miss the POM): the generator
  throws.
- **R-L7: `has.learningMode`** is true when an option of the `learning` step is chosen. The README gets one pointer
  line to `TUTORIAL.md`, only then.
- **R-L8: exercises are text with collapsed solutions.**
  - Each solution is a fenced block whose first line is `// File: <path>` (Java) or `# File: <path>` (Gherkin).
  - Nothing is added to the generated sources, so an unfinished exercise cannot break the build.
  - `harness/tutorial.mjs` extracts the blocks. `expect.tutorial` writes them and reruns the smoke suite, which must
    pass and execute exactly one test more per solution test file.
  - Vitest checks that every backticked path in the tutorial exists in the generated tree, every `File:` path lies in
    an existing source directory and has a matching `package`, the commands name existing profiles, and en/uk have
    the same structure and code.
- **R-L9: the wizard learning mode is a UI preference.**
  - A header toggle (`aria-pressed`) stored under its own key `fb.learning.v1`, not in `AppState`, so share links,
    import and restore are unchanged.
  - When it is on, `StepView` shows the step's `learn` text under the title and `OptionCard` opens its details.
  - It is independent of the tutorial option: no option ids in the app.
- **R-L10: step membership, not option ids.** The generator recognises learning mode, the deferred round and the
  ADR exclusion by `option.step === 'learning'` (`LEARNING_STEP` in `adr.ts`). A third tutorial language is a new
  option and template folder; no code changes. The `learning` step gets no ADR: a tutorial documents the project and
  does not shape it, so `docs/adr/` stays byte-identical.

## Tasks

- [x] **Task 1: engine and schema.** Add `Step.learn?: I18n` and the step schema property `learn` (with a
  description). Test that `validateCatalog` rejects an empty `uk` and that every Java step has `learn`. Add the
  `learn` paragraph to CONTRIBUTING en/uk.
- [x] **Task 2: catalog.**
  - Add `steps/learning.yaml` and `learn` texts for all steps.
  - Add `options/learning/tutorial-en.yaml` and `tutorial-uk.yaml`.
  - Bump `catalogVersion` and run `fb changelog add`.
  - `fb validate` must pass; this needs a harness combo per option (Task 5).
- [x] **Task 3: generator.** Add the `learn` context, file tracking, the deferred round, `has.learningMode` and the
  README pointer. Test-first:
  - TUTORIAL is present only when chosen;
  - the README pointer appears only then;
  - a deferred POM fragment throws;
  - the files are complete;
  - existing combos are unchanged (byte diff).
- [x] **Task 4: templates.** Add `tutorial-en` and `tutorial-uk` `TUTORIAL.md.hbs`. Test-first: the paths exist,
  the `File:` packages match, en/uk parity, no `???`.
- [x] **Task 5: harness.**
  - Add `harness/tutorial.mjs`, the `expect.tutorial` check and its header doc.
  - Add tutorial combos (en/uk, single/multi, JDK 17/21/25, JUnit 5/6 and TestNG, Playwright, Selenium, Selenide,
    REST Assured, Cucumber, no examples).
- [x] **Task 6: wizard.** Add the toggle, persistence, the `StepView` `learn` text and open details. Include unit
  tests and an e2e test.
- [ ] **Task 7: verification.**
  - Byte diff of all old combos.
  - `npm test`, `npm run typecheck`, `npm run catalog:validate`, e2e (msedge).
  - Tutorial combos, then the full harness (0 FAIL / 0 SKIP).
  - Check the generated uk TUTORIAL for `???`.
- [ ] **Task 8: docs and PR.**
  - Roadmap entry, improvements A6 done, decisions (uk), README, CONTRIBUTING.
  - Remove the resume note.
  - Open the PR (base `plan/5c-contributing`), get CI green, post the verification comment.

## Deferred

- Option-level `tutorial` fragments in the catalog (R-L4).
- Exercises for the other API clients (OkHttp, Retrofit, HttpClient, Playwright API), Karate, mobile, DB and
  protocols. Every project still gets exercise 1. The UI exercise covers the first web engine only.
- A Ukrainian version of the rest of the generated project (spec §7 stays).
- A guided in-wizard tour (step-by-step overlay); learning mode explains, it does not walk the user through.
