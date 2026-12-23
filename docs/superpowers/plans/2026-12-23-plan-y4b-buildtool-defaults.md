# Plan y4b: the implicit default of the build tool step is a chosen card (audit P2-7)

**Goal:** the step `buildtool` shows what an empty step means (Java: Maven, TypeScript: npm, Python: uv) as a selected
radio card. Before, the wizard showed a read-only list "Always included (1): Maven" and a checked radio "None: Skip this
step", which contradict each other.

**Architecture:**

- **Catalog:** a new optional step field `implicitDefault` (`title`, `summary`, `license.spdx`, `docsUrl`) replaces the
  one-item `defaults` list of the three `steps/buildtool.yaml` files. `defaults` stays for the patterns and
  infrastructure steps.
- **Engine:** the type `ImplicitDefault`, the step schema and three validation rules.
- **App:** `ImplicitDefaultCard.tsx`, rendered by `StepView` instead of the "None" radio. It holds no id: choosing it
  clears the step, exactly as "None" did.
- **Generator:** no change. It never reads the field, so a test ties the text of the card to the generated project.

## Global constraints

- No option id and no tool name in `packages/*/src`.
- The selection semantics stay: a cleared step has no key in `choices`, a starter may write `buildtool: []`.
- The generated output of every combo stays byte-identical; `catalogVersion` and the changelogs are untouched.
- `catalog/csharp/**` belongs to another stream. C# has no `buildtool` step and must work unchanged.
- `LearningToggle`, `StartersPanel` and `StepNav` belong to plan y4a.

## Facts (checked on 2026-12-23)

- **Maven:** `pom.xml`, `mvnw`, Maven 3.9.16. Licence Apache-2.0: `LICENSE` of `apache/maven`, tag `maven-3.9.16`.
  Documentation: `https://maven.apache.org/guides/`.
- **npm:** no `packageManager` in `package.json`. Licence Artistic-2.0: `LICENSE` and `package.json` of `npm/cli`, npm
  registry (npm 12.2.3). Documentation: `https://docs.npmjs.com/cli/`.
- **uv:** `[tool.uv]` in `pyproject.toml`, `uv sync` in the README. Licence MIT OR Apache-2.0: `Cargo.toml` and the
  licence files of `astral-sh/uv`, PyPI (uv 0.14.0). Documentation: `https://docs.astral.sh/uv/`.

`docs.npmjs.com` did not answer from the development PC (timeout). The page `/cli` was confirmed in the source
of that site (`npm/documentation`, `content/nav.yml`), and `package.json` of npm names the site as its homepage.

## Tasks

- [x] **Task 1: engine.** Tests in `packages/engine/test/catalog-validate.test.ts` first: accepted on an optional
  single-select step; an error on a multi-select step, on a required step and next to a non-hidden `default: true`
  option; the schema requires every field and rejects unknown keys and links that are not https.
- [x] **Task 2: schema copies.** The same field in the Java, TypeScript and Python copies. `schemas.test.ts` lets the C#
  copy lack this one field (R-U113) and compares the rest.
- [x] **Task 3: catalog.** `implicitDefault` in three `steps/buildtool.yaml` files; `real-catalog.test.ts` updated.
- [x] **Task 4: generator test.** `generate-implicit-default.test.ts`: `[]` and an absent key give the tool of the card,
  every option of the step gives another one, and what the summary names is in the project.
- [x] **Task 5: app.** `implicit-default.test.tsx`, the card, the "Choose one" hint, `e2e/implicit-default.spec.ts`.
- [x] **Task 6: docs.** Decisions R-U110…R-U114, CONTRIBUTING (en, uk), this plan. The README describes the step and its
  default already, so it does not change.
- [x] **Task 7: focused verification.** The affected test files, `typecheck`, `catalog:validate`, changelog check.
  The full `npm test`, `app:build`, `app:e2e` and the byte identity of all combos are not part of this task: they
  check the whole branch before the merge and are recorded in the pull request.

## Known limitations

- A TypeScript or Python starter loses its mark "Matches your selection" after another tool is chosen and the default
  is chosen again: the starter has `buildtool: []`, a cleared step has no key. The step behaved so before.
- "Compare options" lists only options, so the implicit default is not in the table.
