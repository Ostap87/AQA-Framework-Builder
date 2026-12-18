# Research for plan 7f1a: the Patterns step for TypeScript

Probe run on 2026-12-15 (Windows 11, Node.js 24 through fnm; npm 11 and pnpm through Corepack; Microsoft Edge as the
browser): two generated projects (npm single with web and API tests, Faker, Fishery, Pino and all three new options;
pnpm `multi` with API tests only, AGENTS.md and an Object Mother without a data library) ran `typecheck`, `lint`,
`format:check`, `test` and `test:smoke`.

## The Java step and its TypeScript analogs

| Java (`patterns`) | TypeScript | Why |
|---|---|---|
| Page Object, Fluent interface, Page Component, Builder (read-only defaults) | Page Object, fixtures, Service Object, test isolation, one configuration module, reporters (read-only defaults) | The defaults name what every generated project does. A Playwright project has no Page Factory or fluent chains; fixtures are its dependency injection and the reporters of `playwright.config.ts` its observers |
| `page-factory` | none | `@FindBy` and proxy elements are a Selenium idea; Playwright locators are lazy already |
| `screenplay` | none | Excluded by the user together with BDD (Serenity/JS would be the analog) |
| `adr` | `adr` | Same records, from the same `adrRecords()` of the engine; the text names `package.json` instead of the build file |
| `agents-md` | `agents-md` | Same standard file, written for the package manager and layout of the project |
| `object-mother` | `object-mother` | `UserMother` on the factory or generator the project already has |

## AGENTS.md

- AGENTS.md (agents.md, stewarded by the Agentic AI Foundation of the Linux Foundation) is read by GitHub Copilot
  coding agent, OpenAI Codex, Cursor, Gemini CLI, Jules, Aider and others. Claude Code reads `AGENTS.md` itself only
  from v2.1.277 and only when there is no `CLAUDE.md`; older versions and some sessions read `CLAUDE.md` alone. A
  `CLAUDE.md` can import another file with an `@path` line, so `CLAUDE.md` holds `@AGENTS.md` and nothing has to be
  kept in sync (the import does not load the file twice).
- Codex stops reading at 32 KiB (`project_doc_max_bytes`) and every agent pays for the file in its context on every
  task, so the generated file stays under 8 KiB (a generator test checks the largest selection).
- Content follows the guidance of agents.md: commands first (install, smoke, all tests, one test, environments,
  checks), then layout, conventions and prohibitions. Every command is the one the project really has
  (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --immutable`; `typecheck`, `lint`, `format:check` only
  when chosen).

## Object Mother

- No new package. The persona functions build on Fishery (`userFactory.build`) when it is chosen, else on Faker
  (`newUser`), else on a plain object whose id is `env.runId` plus eight characters of `randomUUID()`; so `env.runId`
  now also exists when only the Object Mother needs it.
- Personas: `standard()`, `admin()`, `withEmail(email)`; each call returns a new user with a unique id, so parallel
  workers never share one.

## Alternatives not chosen

| Option | Why not |
|---|---|
| A `CLAUDE.md` copy of AGENTS.md | Two files drift; the `@AGENTS.md` import is the documented way |
| `.github/copilot-instructions.md` | Copilot reads AGENTS.md too; one file for every agent |
| A builder class (`UserBuilder`) for the Object Mother | Fishery already is the builder (`build(overrides)`); without it, object spread with `Partial<User>` does the same |
| Options for the default patterns | Nothing to turn off: removing fixtures or the configuration module would break the generated project |
