# Plan 7f1d2: TypeScript parity — the Quality step (strict lint rules, Biome, Knip, Husky + lint-staged) Implementation Plan

Під час злиття в main: catalogVersion 2026.12.25 (у стеку було .20).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the rest of the approved `quality` list: the strict type-checked rules of typescript-eslint,
Biome, Knip and Husky with lint-staged. Java output stays byte-identical; existing TypeScript selections change only by
the catalog stamp (and the template fixes of task 1, which are style-neutral for ESLint and Prettier).

**Architecture:**

- **Options.**

  | Group | Option | What it adds |
  |---|---|---|
  | `checks` | `eslint-strict` (requires ESLint) | `strictTypeChecked` through the project service, four rules tuned for test code |
  | `checks` | `biome` (conflicts with ESLint and Prettier) | `@biomejs/biome` 2.6.11, `biome.json`, `lint` / `format` / `format:check` |
  | `checks` | `knip` | `knip` 6.55.0, generated `knip.json`, script `knip` |
  | `hooks` (new) | `husky` (requires ESLint, Prettier or Biome) | `husky` 9.1.7, `lint-staged` 17.7.0 (16.4.0 on Node.js 22), `.husky/pre-commit`, `.lintstagedrc.json` |

- **Groundwork.** A `checks` context (`checks.lint`, `checks.format`, `checks.knip`: whether `package.json` has the
  `lint`, `format:check` or `knip` script) for the CI templates, the
  pull request checklists, AGENTS.md, README and the tutorials; the package field `loadedByName` (engine type, both
  option schemas, CONTRIBUTING).
- **Generator.** `buildKnipJson` writes `knip.json` from the emitted files; `package-json.ts` moves `prepare` to
  `postinstall` for Yarn.
- **Templates.** `biome/biome.json`, `husky/.husky/pre-commit` and `.lintstagedrc.json`, the ESLint config with the
  strict branch, init-git with the Husky branch, README sections.
- **Harness.** `expect.husky`; `checkGitHook` checks the Husky hook (hooks path `.husky/_`, a commit formatted by
  lint-staged) and the gitleaks hook behind it; the TypeScript checks include `knip`.
- **Records.** Decisions R-T184 … R-T191 in `docs/decisions.md`; the research is in
  `docs/research/2026-12-15-plan-7f1d2-ts-lint.md`.

**Tech Stack:** as plan 7f1d1, plus typescript-eslint 8.75.0 (already there), `@biomejs/biome` 2.6.11, `knip` 6.55.0,
`husky` 9.1.7 and `lint-staged` 17.7.0 / 16.4.0.

## Tasks

- [x] **Task 1 — template fixes.** All 60 combos clean with `strictTypeChecked`, `biome ci` and `knip`; one-line
  reporter list for Prettier; the `SQL_CONTAINERS` export only where a test uses it.
- [x] **Task 2 — groundwork.** `checks` context and `loadedByName`, output of all combos byte-identical.
- [x] **Task 3 — options, tests first.** `generate-typescript-lint.test.ts` and the quality tests: files, scripts,
  packages, constraints, the Yarn `postinstall`, init-git, output without the options unchanged; one option per commit
  (`eslint-strict`, `biome`, `knip`, `husky`).
- [x] **Task 4 — catalog.** Four option files, the `hooks` group, `conflictsWith` on both sides, `catalogVersion`
  2026.12.20, changelog entry (source "plan 7f1d2").
- [x] **Task 5 — harness.** `husky` expect key, `knip` in the checks, `checkGitHook` for Husky; combos
  `ts-quality-eslint-strict-knip-husky-single` (npm, Node.js 24, ESLint strict, Prettier, Knip, Husky, Gitleaks),
  `ts-pnpm-biome-knip-husky-multi` (pnpm `multi`, Node.js 26, Biome, Knip, Husky) and
  `ts-yarn-eslint-husky-node22-single` (Yarn, Node.js 22, ESLint only, Husky with lint-staged 16).
- [x] **Task 6 — verification.** vitest, typecheck, app e2e, `catalog:validate`, identity check of every combo,
  harness of the three new combos with `HARNESS_GITLEAKS` (without Anaconda on the PATH, see the research).
- [x] **Task 7 — review** by a code-review subagent; fixes; records in `docs/decisions.md`.
