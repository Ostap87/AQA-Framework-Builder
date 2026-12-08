# Plan 3d4: Default Patterns, Screenplay and Azure Test Plans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish spec step 16 ("Patterns & architecture"):
- the **default patterns** the spec lists (decisions.md, step 16, "За замовчуванням") are generated into every project that has examples, and the wizard shows them as a read-only list on the Patterns step;
- the missing defaults become code: **Page Component** (a `LoginForm` component for every web engine), **test-data Builder** (`UserBuilder`), the **steps layer** of the classic approach (a `LoginSteps` Facade per web engine);
- a new option **Screenplay** (Serenity BDD only) rewrites the login scenario's steps as actors, tasks and questions;
- **Azure Test Plans** is decided (R-P2: deferred to 3e2 together with Azure Pipelines).

Every allowed combination still builds, passes smoke offline and passes the enforcer's dependency convergence. The smoke-test counts of the existing harness combos do not change (no new test methods are added for the defaults; the existing login and data tests use the new classes).

**Architecture:**
- **Default patterns are generator behaviour, not options.** They have no option id, so nothing in a saved selection or share link changes; the generated files of every project with examples change (R-P3).
- **Read-only list in the wizard.** `step.schema.json` gets an optional `defaults` array (`id`, `title`, `summary`, both i18n). `catalog/java/steps/patterns.yaml` lists the twelve defaults of the spec; `StepView` renders them under the option cards as an "Always included" list without inputs. The engine only carries the field (`Step.defaults`); nothing in the engine reads it.
- **Screenplay** (`screenplay`, step `patterns`, module root like `serenity`): `requiresAnyOf [serenity]` (`fixStep: approach`) and `requiresAnyOf [selenium]` (`fixStep: web`). Artifacts `net.serenity-bdd:serenity-screenplay` and `serenity-screenplay-webdriver` 5.4.2, test scope. Templates `patterns-screenplay`: the Screenplay `LoginSteps` (same path as the page-object steps of `bdd-serenity`, which render blank with `has.screenplay`), a `ScreenplayStage` hook (`OnStage.setTheStage(new OnlineCast())` / `drawTheCurtain()`), and `tests.screenplay` classes `LoginTargets` (targets), `LogIn` (task), `TheStatusMessage` (question).
- **Derived flag** `has.screenplay` needs no alias (the id has no hyphen).

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`.
- `docs/decisions.md`: step 16 ("Патерни та архітектура": defaults and options), step 13.3 (Azure Test Plans), the 3d3 rulings block (R-P1 moves this scope here, R-P6 ties Azure Test Plans to Azure Pipelines).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Facts: `docs/research/2026-12-06-plan-3d3-patterns-agents-md.md`, `docs/research/2026-12-06-plan-3d3-tms.md` (Azure DevOps Test Plans section), and the checks below (2026-12-07).

## Versions (verified 2026-12-07)

| Option id | Step | Variants / artifacts | Scope, depth, notes |
|---|---|---|---|
| `screenplay` | patterns | **5.4.2** `net.serenity-bdd:serenity-screenplay`, `net.serenity-bdd:serenity-screenplay-webdriver` (maven-metadata `latest`/`release` 5.4.2, lastUpdated 2026-11-02, the same release as `serenity-core` 5.4.2 in the catalog). | test, full. Both POMs depend on `serenity-core` of the same version (no new third-party library; `junit:junit` is `optional` in `serenity-screenplay`, test-scoped in `-webdriver`). `versionHold`: none — both artifacts have no own version and inherit the variant version, so the freshness bot moves them together with Serenity (a variant-level hold would block that). Apache-2.0. Classes used were checked with `javap` in the 5.4.2 jars: `actors.OnStage` (`setTheStage(Cast)`, `theActorCalled(String)`, `drawTheCurtain()`), `actors.OnlineCast`, `actions.Open.url(String)`, `actions.Enter.theValue(..).into(Target)`, `actions.Click.on(Target)`, `targets.Target.the(String).located(By)`, `questions.Text.of(Target)` → `Question<String>`, `Task.where(String, Performable...)`, `Actor.attemptsTo`, `Actor.asksFor`. |

No other artifact changes. G11: 5.4.2 is 35 days old; nothing is held back.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure (no `fs`, `path`, `process`, DOM); the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` / `here.<optionId>`.
- The new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-07"`, `sourceUrls` (Maven Central metadata), `license.spdx`, `pricing`, `docsUrl`. Summaries and details never name a class ending in `Test`, `Factory` or `Page` unless such a template file exists.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.10 → **2026.12.11** (once).
- Generated code passes the quality combos (Spotless, Checkstyle, PMD, SpotBugs with `verify: true`): lines ≤ 120, Javadoc on public types, no unused imports.
- Harness smoke counts of existing combos stay the same; new combos get counts measured from real runs.

## Rulings

- **R-P1 — scope.** 3d4 ships: the default patterns (README section, wizard list, the three missing defaults as code), Screenplay, and the Azure Test Plans decision. *Cost if wrong:* small; anything missing is a template.
- **R-P2 — Azure Test Plans deferred to 3e2.** The documented, script-free route is the `PublishTestResults@2` task of Azure Pipelines (research 3d3, Azure DevOps Test Plans section), and Azure Pipelines is a 3e2 option. A GitHub Actions upload would need a hand-written REST client (create run, add results, complete run) whose behaviour against a live organisation cannot be checked here (NOT VERIFIED), and associating Java tests with test cases is a manual step in the web portal. So `azure-test-plans` is added in 3e2 with `requiresAnyOf [azure-pipelines]`. *Cost if wrong:* users of GitHub Actions with Azure Test Plans wait for 3e2.
- **R-P3 — defaults are always on.** The spec lists twelve defaults: POM, Page Component, Fluent, Builder, Factory, ThreadLocal, Strategy, Service Object, Facade (steps), Template Method (`BaseTest`), Singleton only for `Config`, Decorator/Listener. They are not options (nothing to switch off), so saved selections stay valid, but the files of every project with examples change (new classes; `LoginPage` delegates to its component). *Cost if wrong:* an option per pattern later.
- **R-P4 — read-only list.** The Patterns step shows the defaults from `patterns.yaml` (`defaults:`, new optional step-schema field) under the cards, headed "Always included", each with a one-sentence summary. No input, no state, no URL parameter. *Cost if wrong:* a UI change.
- **R-P5 — Page Component.** One component, `pages.components.LoginForm`, per web engine, rooted at the `#login-form` element: Playwright `Locator` (children by label and role inside the root), Selenium `WebElement` (children by id inside the root; with Page Factory, `@FindBy` fields initialised with `PageFactory.initElements(new DefaultElementLocatorFactory(root), this)`), Selenide `SelenideElement`. `LoginPage.loginAs` delegates to it; the public API of `LoginPage` (and `LoginScreen`) is unchanged, so BDD steps are untouched. *Cost if wrong:* one class per engine.
- **R-P6 — Builder.** `core.data.UserBuilder` (`UserBuilder.aUser().withName(..).withEmail(..).build()`) starts from `TestDataFactory.user()`, so the id stays unique per run. It is generated always (like `TestDataFactory`). `UserMother` builds its personas with it. *Cost if wrong:* one class.
- **R-P7 — steps layer (Facade) only for the classic approach.** `ui.<engine>.steps.LoginSteps` (library module, one per web engine, examples only, not with BDD — Cucumber/Serenity step definitions are that layer there) with `logInAs(DemoUser, String)` returning the `LoginPage`; the classic `LoginSmokeTest` uses it with a user from `UserBuilder`. *Cost if wrong:* one class per engine.
- **R-P8 — Decorator/Listener needs no new class.** The spec names one default "Decorator/Listener"; every generated project already has it (`ScreenshotOnFailure`, `TestNameMdcExtension` and the TestNG listeners wrap each test). A decorator class that nothing needs would be dead code; the README and the wizard list name the existing listeners. *Cost if wrong:* one class later.
- **R-P9 — Screenplay only with Serenity BDD and Selenium.** It is Serenity's Screenplay implementation (`serenity-screenplay-webdriver`); with Cucumber or classic tests it would mean adding a second BDD framework. It replaces only the steps of `login.feature`; the page objects stay for other code. *Cost if wrong:* a disabled card for non-Serenity users.
- **R-P10 — no holdback.** 5.4.2 is the release already in the catalog. *Cost if wrong:* none.

## Review Focus

- `LoginPage` API unchanged for every engine and both Selenium styles (BDD steps and `LoginScreen` compile unchanged).
- Screenplay steps keep `ScenarioContext` (`has.bddDi`) behaviour of the page-object steps.
- Quality combos (`verify: true`) pass with the new classes.
- Old selections: no option id changes; files change only as R-P3 states.

## Tasks

### Task 1: Default patterns in the generated code

**Files:** `templates/java/core/src/main/java/{{packagePath}}/core/data/UserBuilder.java.hbs` (new), `templates/java/patterns-object-mother/.../UserMother.java.hbs`, `templates/java/web-{playwright,selenium,selenide}/src/main/java/{{packagePath}}/ui/<engine>/pages/components/LoginForm.java.hbs` (new), `.../pages/LoginPage.java.hbs`, `.../ui/<engine>/steps/LoginSteps.java.hbs` (new), `.../tests/ui/<engine>/LoginSmokeTest.java.hbs`, `packages/generator/test/generate-patterns.test.ts`.

- [x] Failing tests: `UserBuilder` is generated always; `LoginForm` for every engine with examples; `LoginSteps` with classic, not with Cucumber/Serenity; `LoginPage` delegates to `LoginForm` (both Selenium styles); the smoke test uses `LoginSteps` and `UserBuilder`.
- [x] Implement the templates; run `npx vitest run packages/generator`.
- [x] Commit.

### Task 2: README and AGENTS.md

**Files:** `templates/java/core/README.md.hbs`, `templates/java/agents-md/AGENTS.md.hbs`, generator tests.

- [x] Failing tests: the "Architecture and patterns" section exists in every project with examples and names the defaults present in the project (Strategy only with several web engines, Service Object only with an API client).
- [x] Implement; commit.

### Task 3: Default patterns list in the wizard

**Files:** `catalog/java/schema/step.schema.json`, `catalog/java/steps/patterns.yaml`, `packages/engine/src/types.ts`, `packages/app/src/components/StepView.tsx`, `packages/app/src/i18n/ui.ts`, `packages/app/test/components/step-view.test.tsx`, `packages/app/e2e/wizard.spec.ts`, `packages/cli/test/real-catalog.test.ts`.

- [x] Failing tests (component + e2e): the Patterns step shows "Always included" with twelve entries and no inputs.
- [x] Implement; commit.

### Task 4: Screenplay option

**Files:** `catalog/java/options/patterns/screenplay.yaml`, `templates/java/patterns-screenplay/**`, `templates/java/bdd-serenity/.../LoginSteps.java.hbs`, `templates/java/core/README.md.hbs`, `packages/generator/test/generate-patterns.test.ts`, `packages/cli/test/real-catalog.test.ts`, `catalog/java/catalog.json` (2026.12.11).

- [x] Failing tests: disabled without Serenity (`fixStep: approach`) and without Selenium; the POM gets both artifacts; the Screenplay steps replace the page-object steps; README section.
- [x] Implement; commit.

### Task 5: Harness

- [x] Combos `patterns-screenplay-serenity-junit6-single` and `patterns-screenplay-serenity-quality-java17-single`; measure counts; run them, then the full harness (0 FAIL, 0 SKIP).
- [x] Commit.

### Task 6: Docs

- [x] Roadmap (3d4 done; Azure Test Plans moved to 3e2), `docs/decisions.md` (3d4 block, step 13.3/16 state, known limits), `docs/catalog-verification.md`, `README.md`.
- [x] Commit.

## Self-review

- Spec coverage: step 16 defaults (all twelve listed in the wizard and README; the three missing ones generated), options (Page Factory and Object Mother from 3d3, Screenplay here; Repository/DAO already generated with the relational database options), 13.3 Azure Test Plans decided (R-P2).
- No option id in engine logic; `Step.defaults` is display data.
- Every ruling has a cost if wrong.

## Execution notes

- Tasks 1–6 done on `plan/3d4-patterns-azure-test-plans` (one commit per task; Task 5 also fixes final newlines).
- **Deviations:**
  - Playwright finds the login form by role (`getByRole(FORM, "Login form")`); the demo SUT's `<form>` got `aria-label="Login form"`.
  - The README "Architecture and patterns" section is always present (also without examples, then without the example-based bullets).
  - `screenplay` has no `versionHold` (R-P10): its artifacts inherit the variant version, so the freshness bot moves them with Serenity.
  - The Screenplay targets class is `LoginTargets` (the name `LoginForm` belongs to the Page Component).
  - The second combo is `patterns-screenplay-serenity-quality-java17-single` (Screenplay + Object Mother + `AGENTS.md` + the full quality gate with `verify`) instead of a multi-module one. No multi-module Serenity combo exists, so a failure there would not have been about Screenplay.
- The quality combo's Checkstyle run found that `UserMother` (rewritten in Task 1) lacked a final newline. All templates changed on the branch now end with one.
- **Counts:**
  - `patterns-screenplay-serenity-junit6-single`: 23 smoke / 26 full.
  - `patterns-screenplay-serenity-quality-java17-single`: 25 smoke / 28 full, verify passed.
  - Smoke counts of the existing combos are unchanged.
- **Verification (2026-12-07):**
  - Full harness on 3dee708 (later commits are docs only) with real JDKs 17, 21 and 25 and `HARNESS_REQUIRE_ALL=1`: **107 PASS, 0 FAIL, 0 SKIP**.
  - `npm test`: 1463 tests.
  - `npm run typecheck`: OK.
  - App e2e: 44/44.
