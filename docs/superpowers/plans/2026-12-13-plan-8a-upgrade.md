# Plan 8a: upgrading an already generated project (`fb upgrade`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** a user with a project generated earlier (it has `framework-builder.json`) runs `fb upgrade <dir>` to move it
to the current catalog and templates and/or to change the selection (`--add`, `--remove`, `--preset`, `--selection`),
without losing their own edits: unchanged files are updated, edited files are merged 3-way (diff3), conflicts get
markers or a `.fb-new` side file, files of the user are never touched, and `UPGRADE.md` reports what happened.

**Architecture:**
- **Pure core** `packages/generator/src/upgrade/` (exported from `@fb/generator`, no Node APIs, reused by the browser
  in plan 8b):
  - `diff3.ts`: Myers line diff and a diff3 merge with conflict markers;
  - `text.ts`: UTF-8/binary detection, EOL and BOM handling;
  - `paths.ts`: tree path safety;
  - `plan.ts`: per-file classification of BASE / THEIRS / OURS into statuses and write/delete actions;
  - `report.ts`: the `UPGRADE.md` Markdown.
- **CLI** `packages/cli/src/upgrade/` (Node IO): `command.ts` (flags, selection edits, flow, exit codes), `base.ts`
  (BASE candidates: in-process regeneration and old commits from git, verification and scoring), `git-source.ts`
  (extracting an old commit's generator into a temp dir and running its `generate`), `disk.ts` (reading the project,
  git cleanliness, applying actions inside `<dir>` only). `main.ts` only registers the command.
- **Harness:** `harness/upgrade-check.mjs` (`npm run harness:upgrade`) generates projects with old commits, applies
  scripted user edits, runs `fb upgrade`, asserts and runs the smoke tests; CI job in `.github/workflows/upgrade.yml`.

**Tech Stack:** TypeScript (generator, CLI), Node.js 24 type stripping, git plumbing (`read-tree`, `checkout-index`),
Vitest, Maven/Gradle smoke runs.

**Spec and facts:**
- Research: `docs/research/2026-12-13-plan-8a-upgrade.md` (Copier, Cruft, JHipster, diff3, libraries, BASE options).
- Decisions: `docs/decisions.md` ("План 8a", R-U1…). Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.

## Rulings (summary; the full text in Ukrainian is in `docs/decisions.md`)

- **R-U1 Command:** `fb upgrade <dir> [--selection <file>] [--add <id>]... [--remove <id>]... [--preset <id>]
  [--base-ref <git-ref>] [--dry-run] [--force] [--catalog <dir>] [--templates <dir>]`. The new selection is the
  `--selection` file (any format `generate` reads) or else the stamp's selection, then `--remove`, `--add` (on a
  single-select step it replaces that step's choice), `--preset` (adds its recommendations). Unknown option or preset
  ids exit 2; adding a chosen option or removing an unchosen one is a no-op noted in the output.
- **R-U2 BASE:** with `--base-ref` only that commit is tried; otherwise (1) the current generator when the stamped
  `catalogVersion` equals the current one, then (2) up to six first-parent commits of the CLI's own git repository whose
  `catalog/<language>/catalog.json` has the stamped `catalogVersion` (newest first, deduplicated by the trees of the
  generator, catalog and templates). A candidate counts only if its `framework-builder.json` equals the one on disk;
  the candidate with the most files equal to disk wins (all equal: stop searching). No candidate → two-way mode.
- **R-U3 diff3:** own implementation (Myers O(ND) with prefix/suffix trimming and a cap on the edit distance, beyond
  which the diff degrades to a full replacement, i.e. a conflict, never a wrong merge); no dependency (`node-diff3`
  was evaluated: MIT, maintained, but adds a lockfile change and we must own EOL/markers anyway).
- **R-U4 Classification** (b = BASE, t = THEIRS, o = disk; equality after EOL/BOM normalisation):
  - b,t,o: o≡t current; o≡b updated (write t); b≡t kept (your change); else merged or conflict;
  - b,t, no o: deleted by you, stays deleted;
  - b, no t: no o nothing; o≡b removed (deleted, as the generator no longer produces it and you never changed it);
    o changed: kept, reported as "no longer generated";
  - t, no b: no o added; o≡t current; o different: yours kept, the generated one written as `<path>.fb-new`;
  - files outside BASE ∪ THEIRS are never read for merging or written.
- **R-U5 Conflicts:** markers `<<<<<<< yours` / `=======` / `>>>>>>> generated` (git's default style, no base
  section); binary files or files not valid UTF-8 get `<path>.fb-new` instead; exit code 3 when any conflict or side file
  needs attention (0 clean, 1 error, 2 invalid selection, 64 usage).
- **R-U6 Line endings:** comparison and merging on LF-normalised text without BOM; a written file keeps the EOL style
  (CRLF if CRLF lines dominate) and the BOM of the file on disk; new files keep the generator's bytes.
- **R-U7 Two-way mode** (no verified BASE): THEIRS files missing on disk are added, equal ones are current, different
  ones are kept and the generated version is written to `.fb-new`; nothing is deleted; the report says why.
- **R-U8 Safety:** refuse (exit 1) when `<dir>` is inside a git work tree with uncommitted changes under it, unless
  `--force`; tree paths with `..`, absolute paths, backslashes or drive letters are rejected; writes resolve inside the
  real path of `<dir>`; `--dry-run` writes nothing into `<dir>`.
- **R-U9 Stamp and report:** `framework-builder.json` is always rewritten with THEIRS; `UPGRADE.md` (or
  `UPGRADE.fb.md` when the generator or the user owns `UPGRADE.md`) lists versions, BASE source, option changes,
  catalog changelog entries since the old version and every file by status.
- **R-U10 Executable bits:** written files get THEIRS' `mode` (`mvnw`, `gradlew`) where the platform supports it.
- **R-U11 Temp workspace for old commits:** `<repo>/.fb-upgrade/<random>/` (git-ignored, removed afterwards; old
  `@fb/*` packages linked inside it, third-party packages from the repository's `node_modules` by Node's lookup; no
  link to the repository's `node_modules` is ever created, so cleaning up cannot touch it).
- **R-U12 Placement:** the pure core in `packages/generator/src/upgrade/` (a test forbids `node:` imports there);
  `generate.ts`/`render.ts` unchanged; generated projects stay byte-identical.
- **R-U13 No hash manifest** in generated projects (would change every project; BASE regeneration with verification
  is enough).
- **R-U14 Language-agnostic:** only FileTrees; the language is read from the stamp (`selection.language`, default
  `java`) to choose `catalog/<language>` and `templates/<language>`.
- **R-U15 Harness:** `harness/upgrade-check.mjs` with cases Maven single (from 5c), Maven multi (from 5d), Gradle
  (from 6a), `--add`, and a deliberate conflict; smoke runs as in `run-harness.mjs`; CI workflow `upgrade.yml`.

## Global Constraints

- No catalog change, no `catalogVersion` bump; all 212 combos generate byte-identically before and after.
- Files of plan 7a (PR #34) and plan 9a are not modified, except three lines in `packages/cli/src/main.ts`.
- The merge never loses user content: every user-changed file is merged, kept, or kept with a side file.
- `UPGRADE.md`, `.fb-new` files and conflict markers are the only way the tool asks for attention.

## Tasks

- [ ] Task 1: research doc and this plan.
- [ ] Task 2: pure core (`diff3`, `text`, `paths`, `plan`, `report`) with tests `packages/generator/test/upgrade-*.test.ts`.
- [ ] Task 3: CLI (`command`, `base`, `git-source`, `disk`, registration) with tests `packages/cli/test/upgrade-*.test.ts`.
- [ ] Task 4: harness check `harness/upgrade-check.mjs`, npm script, CI workflow `upgrade.yml`.
- [ ] Task 5: verification (`npm test`, typecheck, catalog:validate, byte-identity of 212 combos, upgrade check,
  2–3 harness combos).
- [ ] Task 6: docs (README, CONTRIBUTING en/uk, decisions, roadmap) and PR.

## Resume note

Branch `plan/8a-upgrade` in `C:\Dev\AQA-8a` (from `origin/main` `ff83746`). Check `git log` for the last finished task;
tasks are committed one by one. Nothing pushed until Task 6.

## Verification

(filled in at the end)
