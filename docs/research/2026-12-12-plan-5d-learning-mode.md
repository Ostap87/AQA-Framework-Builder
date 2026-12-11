# Research: plan 5d, learning mode and TUTORIAL.md (improvement A6)

Date: 2026-12-12. Input for `docs/superpowers/plans/2026-12-12-plan-5d-learning-mode.md`.

## 1. What A6 asks for

`docs/improvements.md`, row A6: "Learning mode: expanded explanations at every wizard step, plus a `TUTORIAL.md` in
the project with exercises such as 'add your first page object / API test'". Two parts:

1. **Wizard:** a learning mode that explains every step to a beginner.
2. **Generated project:** a `TUTORIAL.md` that walks through *this* project (its stack, its files, its commands) and
   ends with exercises.

Spec §7 says the generated project is English only. The user asked for the tutorial in the chosen language (en/uk), so
this needs a ruling: the project stays English and only `TUTORIAL.md` follows the learner's language.

## 2. What the codebase already offers

- **Catalog texts:** every option has `summary` and `details` in en/uk (why chosen, when not). Steps have only a
  `title`. A beginner explanation per step ("what is a test runner?") does not exist yet, so a new optional step field
  is needed. The step schema (`catalog/java/schema/step.schema.json`) is strict (`additionalProperties: false`), so
  the field has to be added there. The schema test requires a `description` for every property.
- **Generator:** the README already has a stack table (`stack`), a module tree (`structureTree`) and the run
  commands. ADRs (`adrRecords`) already turn catalog data into Markdown. Templates are Handlebars in strict mode:
  a missing value fails the generation, so a wrong context field is caught by the tests.
- **Where files go** (`placement()` in `generate.ts`): single module puts everything in the root
  (`src/main/java/<pkg>`, `src/test/java/<pkg>`). Multi module uses `framework/framework-<kind>` for libraries and
  `tests/<kind>-tests` for tests. Group directories collapse, and modules can be renamed. A tutorial must take its
  paths from the module tree (`ModuleNode.dir`), not from hard-coded strings.
- **Order of options:** `resolve()` adds auto-included options while it loops, so an option of the last step can come
  before an auto-included option of an earlier step. A template that lists "the files every option produced" must
  therefore render after all the others.
- **What every combo has** (checked on the 159 baseline projects in `C:\fbbase5d`):
  - `core/config/Config.java` with `baseUrl()`;
  - `tests/BaseTest.java` in the primary tests module (BDD and Karate projects too);
  - a `FrameworkSmokeTest` tagged or grouped `smoke`;
  - TestNG smoke runs select group `smoke` in package `<pkg>.*`;
  - Jupiter smoke runs select tag `smoke`.
- **Page objects:** the base classes share one API across the variants (Selenium plain, PageFactory and
  Selenium-Jupiter; Selenide; Playwright, single and multi engine, JUnit and TestNG).
  - `ui.<engine>.pages.BasePage` has `navigate(path)`. Selenium and Selenide have `visible(By)`; Playwright has the
    `page` field.
  - The test bases are `tests.ui.<engine>.<Engine>Test`. Playwright exposes `page`, Selenium `driver`; Selenide has
    none.
  - The demo SUT index has `<h1 id="title">Demo SUT</h1>`.
- **API:** REST Assured with examples gives `api.ApiClient.create()`, `api.services.UserService.getUser(id)` and
  `api.models.User`. The local stubs serve user 1 (`demo-user`, `Demo User`). The other HTTP clients each have their
  own service class.
- **BDD:** every BDD project with examples has `src/test/resources/features/config/config.feature` in each tests
  module. Its steps ("the configuration of the selected environment is loaded", "the setting "x" is not empty" /
  "is a positive number") can be reused by a new feature.
  - Cucumber on Jupiter selects the package `features` (every `.feature` below it), and Gherkin tags become JUnit
    tags.
  - On TestNG, `cucumber.filter.tags=@smoke` applies to smoke runs.
- **Changelog (plan 5b):** a new step or option is a catalog release: bump `catalogVersion` and add an entry with
  `fb changelog add`. The replay check compares step and option ids.
- **ADR:** `adrRecords` writes one record per step with an explicitly chosen option. A selected tutorial option adds
  a "Tutorial" ADR. That is acceptable and consistent, and existing combos are unaffected.
- **Wizard:** `StepView` shows the title, a hint, the comparison table and the cards. `OptionCard` keeps `details` in a
  closed `<details>`. `LangSwitch` sits in the header. App state is persisted under `fb.state.v1`, and its shape is
  used by share links, import and restore.

## 3. Options considered

| Question | Options | Choice |
| --- | --- | --- |
| How to switch the tutorial on | (a) a project field `learningMode`; (b) a catalog option | (b): it needs no change to selection, share-link, CLI or schema code. It is visible in the wizard, recorded in `framework-builder.json` and covered by `fb validate` coverage and the changelog. |
| Language | (a) English only; (b) one option per language | (b) `tutorial-en` / `tutorial-uk` in a single-select, optional step |
| Which step | (a) `patterns` (next to `adr`); (b) a new last step `learning` | (b): `adr` is a default and lists every option of its step as "considered", so putting the tutorial there would change the ADR of existing projects |
| Step explanations | (a) hard-coded in the app; (b) catalog `learn` text per step | (b): one source for the wizard and the tutorial, translated with the catalog |
| Exercises | (a) TODO stubs in generated code; (b) text with collapsed solutions in `TUTORIAL.md` | (b): generated code stays unchanged and cannot break the build. The harness writes the solutions into the project and runs them. |
| Wizard toggle | (a) linked to the tutorial option; (b) a separate UI preference | (b): no option ids in the app. The toggle only changes how much the wizard explains. |

## 4. Exercises per project

| Exercise | When | Solution files |
| --- | --- | --- |
| 1. Your first test | always | `tests/MyFirstTest.java` in the primary tests module: extends `BaseTest`, smoke tag or group, checks `Config.baseUrl()` with the runner's assertions |
| 2. Your first page object | web UI, examples, classic approach | `ui/<engine>/pages/HomePage.java` (library module) and `tests/ui/<engine>/MyFirstUiTest.java` (UI tests module), first engine of Playwright, Selenium, Selenide |
| 3. Your first API test | REST Assured, examples, classic | `tests/api/MyFirstApiTest.java` using `UserService` |
| 4. Your first scenario | BDD, examples | `features/learning/my-first.feature` reusing the configuration steps |

Every solution block starts with a `// File: <path>` or `# File: <path>` line. A harness check (`expect.tutorial`)
writes the blocks into the project and reruns the smoke suite. The new tests must run and pass.

## 5. Risks

- **Byte identity:** the new step adds no template to existing selections. Only `catalogVersion` changes in
  `framework-builder.json` and the README, as in plan 5a. This is proven by diffing all 159 combos.
- **Ukrainian text** may be saved as `???`. Files are written with UTF-8 editors and the tests check for `???`/U+FFFD.
- **Long paths on Windows:** the tutorial combos use short names.
