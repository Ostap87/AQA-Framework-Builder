# Research for plan 7f1d2: the Quality step for TypeScript (strict lint rules, Biome, Knip, Husky + lint-staged)

Під час злиття в main: catalogVersion 2026.12.25 (у стеку було .20).

Probe run on 2026-12-15 … 2026-12-20 (Windows 11, Node.js 24 and 22 through fnm; npm 11, pnpm 12 and Yarn 4 through
Corepack; Gitleaks 8.30.1; Microsoft Edge as the browser). Steps:

- All 60 TypeScript harness combos were generated and linted with `strictTypeChecked` (project service), with
  `biome ci` and with `knip`; every finding in the template code was fixed first, so the new options pass on every
  combo (see "Template fixes").
- Four sweep projects (npm, pnpm `multi` with Biome, Yarn with Biome, Yarn on Node.js 22 with ESLint only) ran install,
  `git init` through `init-git`, commits with fixable and unfixable problems and with a fake AWS key.
- Three new harness combos ran end to end (see the "Перевірено" line of plan 7f1d2 in `docs/decisions.md`).

This is the second half of the Quality step; plan 7f1d1 brought Dependabot, Renovate, Gitleaks and Sonar.

## The Java step and its TypeScript analogs

| Java (`quality`) | TypeScript | Why |
|---|---|---|
| Error Prone, the strict Checkstyle rules | `eslint-strict` — `strictTypeChecked` of typescript-eslint 8.75.0 (no package of its own) | The type-aware rules are the compile-time bug finders of the TypeScript world |
| Spotless (format and check in one tool) | `biome` — `@biomejs/biome` 2.6.11, `biome.json` | One native tool for lint and format, the fast alternative to ESLint + Prettier |
| (no direct analog; the Maven dependency analyzer is closest) | `knip` 6.55.0, generated `knip.json` | Unused files, exports and dependencies of a test framework |
| (Maven / Gradle has no commit hook tool; Java uses `.githooks`) | `husky` 9.1.7 + `lint-staged` 17.7.0 (16.4.0 on Node.js 22) | The usual way of an npm project to keep and install git hooks |

## Findings

- **Groundwork.**
  - The CI templates, the pull request checklists, AGENTS.md, README and the tutorials asked whether ESLint or
    Prettier was chosen. They now ask whether the project has a `lint`, `format:check` or `knip` script (a `checks`
    context), so Biome gets the same CI steps without new conditions. Output of all 60 combos stayed byte-identical.
  - A package field `loadedByName` marks npm packages that the project loads by name, not by an import (a Playwright
    reporter in the reporter list, the SQLite driver Knex and TypeORM require); Knip ignores them.
- **Template fixes.** Before the options, the template code was made clean for the strictest rule sets:
  - `strictTypeChecked` found no-non-null assertions, `any` leaks, async functions without `await` and a Kysely id
    column typed `number | string`; all 60 combos lint clean now.
  - Biome's recommended rules found assignment-in-while loops (SCPI and serial helpers), a helper shadowing a global,
    a `forEach` with an expression body, an unused gRPC listener, a function expression and a string concatenation.
    The Playwright fixture `({}, use)` gets a `biome-ignore` comment when Biome is chosen (Playwright requires the
    destructuring pattern).
  - Without CI, TMS or report reporters the reporter list of `playwright.config.ts` now fits one line, so
    `prettier --check` passes.
  - Knip found `SQL_CONTAINERS` exported where no test imports it; the condition now matches the users.
- **eslint-strict.** `tseslint.configs.strictTypeChecked` with `parserOptions.projectService` (the same types as
  `tsc`), `disableTypeChecked` for `.mjs`, `.js` and `.cjs`. Four rules are tuned for test code:
  `restrict-template-expressions` allows numbers, `no-confusing-void-expression` ignores arrow shorthands, and
  `no-unnecessary-type-parameters` and `no-unsafe-class-instance-assignment` are off (they flag generic helpers and
  page objects without a real problem). `strictTypeChecked` over `stylisticTypeChecked`: style is the formatter's job.
  The lint gets several times slower; the option says so.
- **Biome.**
  - `biome.json` mirrors the Prettier option: single quotes, trailing commas, semicolons, 120 columns, LF; YAML in
    single quotes (Biome 2 formats YAML); the ignore list of `.prettierignore` (`*.md`, `framework-builder.json`, the
    lock file, the reports, generated code) through `files.includes` and the `.gitignore` (`vcs.useIgnoreFile`).
  - `complexity.useLiteralKeys` is off: the template code reads environment variables as `process.env['X']` (the
    style of the existing templates, which the ESLint rules accept), and the rule would ask for `process.env.X` in
    every one of them. `assist` is off, so `biome ci` does not fail on import order that Prettier does not enforce
    either.
  - Scripts: `lint` = `biome lint .`, `format` = `biome format --write .`, `format:check` = `biome format .`. Biome
    conflicts with ESLint and with Prettier (declared on both sides, because `conflictsWith` is one-sided).
  - Biome has no type-aware rules and no Playwright plugin; the option says so and points to ESLint + strict rules.
- **Knip.**
  - `knip.json` is built in code (`buildKnipJson`), not templated, because it depends on the emitted files: `entry`
    `src/**/*.ts` (and `allurerc.mjs`, for which Knip has no plugin), per workspace in `multi` (workspace packages are
    ignored as dependencies, the root `package.json` holds them), the Prisma config through the Prisma plugin, the
    `loadedByName` packages in `ignoreDependencies`, `ignoreExportsUsedInFile`, and without the examples the
    dependency rules are warnings (nothing imports them yet). The JSON is printed as Prettier and Biome print it.
  - Script `knip --no-config-hints` (the hints are advice, not failures). Every CI runs it after `format:check`.
  - Knip's plugins recognise Playwright, ESLint, Prettier, Biome, Husky and lint-staged; the Husky combos pass.
- **Husky + lint-staged.**
  - New group `hooks` of the step; `husky` requires ESLint, Prettier or Biome.
  - `.husky/pre-commit` calls `lint-staged` directly (Husky 9 puts `node_modules/.bin` on the PATH and runs the hook
    with `sh -e`); with Gitleaks it first runs `sh .githooks/pre-commit`, the hook of plan 7f1d1, so a secret stops the
    commit before any fix.
  - `.lintstagedrc.json`: Biome — `biome check --write --no-errors-on-unmatched --files-ignore-unknown=true` on every
    file; ESLint — `eslint --fix --no-warn-ignored` on code files, then Prettier when chosen; Prettier only —
    `prettier --write --ignore-unknown`. Unfixable errors (for example `no-debugger`) stop the commit.
  - The install turns the hook on: `prepare: husky` (npm, pnpm). Yarn Berry does not run `prepare`; the generator moves
    it to `postinstall` for Yarn (verified: the install sets `core.hooksPath .husky/_`). `husky` exits 0 without a
    `.git` folder (the Docker image, a ZIP download). The lock-only installs use `--ignore-scripts` (npm, pnpm) or
    `--mode=update-lockfile` (Yarn), so the generator never runs it.
  - `init-git.sh` / `init-git.ps1` run `node_modules/husky/bin.js` when the dependencies are installed, so the first
    commit is already checked; otherwise they say that the next install turns the hook on.
  - lint-staged 17.7.0 needs Node.js 22.22.1 or later; the `previous` variant with lint-staged 16.4.0 (Node.js 20.17+)
    is picked for Node.js 22 through the variant-level `requiresAnyOf`.
  - lint-staged prints "Skipping backup because there's no initial commit yet" on the first commit — harmless. It
    refuses a commit that its fixes make empty (exit 1), which is the intended behaviour.
- **Local quirk.** With the Git bundled with the Copilot app and Anaconda on the PATH, the `sh` shim of pnpm's
  `node_modules/.bin/lint-staged` calls Anaconda's `cygpath` (another MSYS root) and fails with "Cannot find module
  C:\...\anaconda3\Library\c\...". Git for Windows (`C:\Program Files\Git`) or a PATH without Anaconda works; CI
  runners are not affected. Not a generator problem; the harness is run without Anaconda on the PATH.

## Rejected

- `stylisticTypeChecked`: formatting rules; Prettier or Biome own the style.
- `eslint-plugin-unicorn`, `eslint-plugin-sonarjs`: opinionated, many rules fight test code; can be added by hand.
- Oxlint: a linter only; Biome covers lint and format with one tool and one config.
- `ts-prune`, `depcheck`: unmaintained or narrower; Knip replaces both.
- lefthook, simple-git-hooks: fine tools, but Husky is the common choice and keeps the hooks as plain shell files;
  the Java side keeps `.githooks` for Gitleaks, which Husky's hook calls.
- Husky's `prepare` in Yarn through `yarn dlx` or a plugin: `postinstall` is the documented way for Yarn 2+.
