# Plan 8a research: upgrading an already generated project (`fb upgrade`)

Date: 2026-12-13. Question: how can a user who generated a framework earlier pick up a newer catalog (library versions,
template fixes) and/or change the selection, without losing the edits they made since?

## 1. How other generators do it

| Tool | What it stores in the project | How it gets the "old" output | Merge | Conflicts |
|---|---|---|---|---|
| **Copier** (`copier update`) | `.copier-answers.yml`: answers plus the template's git commit (`_commit`) | re-renders the **old template version** (git tag/commit of the template repo) with the stored answers into a temp dir | 3-way: diff(old render → project) applied on top of the new render (`git apply --3way`-like) | inline conflict markers (default) or `.rej` files (`--conflict rej`); refuses to run on a dirty git tree |
| **Cruft** (Cookiecutter) | `.cruft.json`: template URL, commit, context | checks out the template at the stored commit, renders it | diff(old render → new render) applied with `git apply -3` | `.rej` files when a hunk does not apply; `cruft check` in CI tells whether the project is behind |
| **JHipster** (`jhipster upgrade`) | `.yo-rc.json` (answers) plus the project's own git history | a dedicated `jhipster_upgrade` git branch holds the **pure generator output**; the old version is regenerated there first if missing | `git merge` of the upgrade branch into the user's branch (git's 3-way) | git conflict markers; needs a clean git tree |
| **Angular** (`ng update`) | `package.json` versions | none: migrations are code (schematics) that edit the AST | programmatic edits | none (migrations are written defensively) |
| **Rails** (`rails app:update`) | nothing | none: renders the new files | interactive per-file overwrite / diff / skip | the user decides per file |
| **Yeoman** (generic) | `.yo-rc.json` | none | "conflicter": asks per changed file (overwrite / skip / diff) | interactive |

Lessons:
- The tools that merge (Copier, Cruft, JHipster) all need the **exact old output** (BASE) and all get it by regenerating
  the **old generator version** with the stored answers, from git. None stores file hashes in the project.
- All three refuse (or warn) on a dirty git tree, so the user can review the upgrade as one diff and undo it with git.
- Conflicts: inline markers are the default everywhere; a side file is used when markers are impossible.
- When BASE is unknown, the honest fallback is two-way (Rails/Yeoman): keep the user's file, show the new one.

## 2. Diff3

`git merge-file` / GNU `diff3 -m` semantics (Khanna, Kuber, Pierce, "A Formal Investigation of Diff3", 2007):
1. diff O→A and O→B (longest common subsequence of lines);
2. walk O; where O, A and B match in lockstep the chunk is *stable*; between stable runs is an *unstable* chunk;
3. an unstable chunk where only one side changed takes that side; both sides changed the same way takes it once;
   otherwise it is a conflict and is written with markers `<<<<<<<`, (`|||||||` base,) `=======`, `>>>>>>>`.

Myers' O(ND) algorithm (1986) is the standard LCS-diff for lines (git, GNU diff, jsdiff); with common prefix/suffix
trimming it is fast for the typical "few edits in a long file" case.

### JS libraries (npm, checked 2026-12-13)

| Package | Version | Licence | Maintained | Size | Notes |
|---|---|---|---|---|---|
| `node-diff3` | 4.0.0 | MIT | yes (2025) | ~155 KB unpacked | diff3Merge, mergeDiff3 with labels; ESM; no dependencies |
| `diff3` | 0.0.4 | MIT | no (2022) | small | port of the old Google diff3 |
| `three-way-merge` | 0.1.0 | MIT | no | small | minimal |
| `diff` (jsdiff) | 9.0.0 | BSD-3-Clause | yes | ~500 KB | two-way diffs and patches only, no 3-way merge |

`node-diff3` would work, but: the merge core must also own EOL/BOM handling, marker labels and the "already
identical" shortcuts; the algorithm is ~150 lines; a dependency changes `package-lock.json` (which other open
branches also touch) and the app bundle. Decision (R-U3): own implementation, tested against hand cases and a seeded
fuzz test; `node-diff3` stays the fallback if the own one ever proves wrong.

## 3. Facts of this repository that shape the design

- Every generated project carries `framework-builder.json` = `{ generatorVersion, catalogVersion, selection }`
  (canonical selection, preset options already applied). `parseSelectionDocument` reads it (`kind: 'stamp'`).
- `GENERATOR_VERSION` has been `0.1.0` since plan 1: it does **not** identify the template/generator state.
- `catalogVersion` is bumped by every plan that changes the catalog, but templates also change without a bump
  (e.g. `b52049c`), so one catalogVersion can map to several different outputs.
- History of `main` is linear (squash merges): `ff83746` 2026.12.24 (6b), `0bd43e5` 2026.12.23 (6a), `b52049c` and
  `787a57c` 2026.12.22, `8452dc5` 2026.12.21, …
- Generator output: LF everywhere except `*.cmd`/`*.bat` (CRLF); `gradle-wrapper.jar` is binary; `mvnw`/`gradlew` have
  mode `0o755`. Users on Windows with `core.autocrlf=true` get CRLF on disk after a commit/checkout.
- The CLI is run from a clone of this repository (`node packages/cli/src/main.ts`), so the repository's git history is
  normally available; CI checkouts are shallow unless `fetch-depth: 0`.
- Node refuses to strip TypeScript types under `node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`), so old
  sources extracted for regeneration must live outside any `node_modules` directory.

## 4. Getting BASE: options

1. **Regenerate with the current code** when the stamped `catalogVersion` equals the current one. Cheap, works without
   git. Not exact when templates changed without a bump, so it must be verified.
2. **Regenerate with the old code from git** (Copier/Cruft approach): find the commits of the CLI's repository whose
   `catalog/<language>/catalog.json` has the stamped version, extract `packages/{engine,generator,cli}`,
   `catalog/<language>`, `templates/<language>` of each into a temp dir (a temporary git index; the user's index and
   work tree are not touched), link the old packages for `@fb/*`, let third-party packages resolve from the
   repository's `node_modules`, run that commit's `generate`. Works only inside a clone with history.
3. **A manifest of file hashes in every generated project.** Would allow exact "modified by the user?" checks without
   history, but changes every generated project (out of scope, collides with other open work) and still gives no BASE
   *content* for a 3-way merge. Not needed: options 1+2 with verification cover it. Not done.

Verification of a BASE candidate: its regenerated `framework-builder.json` must equal the one on disk (after EOL
normalisation), and it is scored by how many of its files are byte-equal (EOL-normalised) to the files on disk; the
best candidate wins, a perfect score stops the search. A generated file that equals disk proves itself unmodified, so a
wrong-but-close BASE can only make a merge *more* conservative, never drop a user edit: every user-changed file still
goes through diff3 or a side file.

## 5. Findings during implementation

- `git read-tree --prefix=<p>/ <commit>:<p>` into a temporary `GIT_INDEX_FILE` followed by `git checkout-index -a
  --prefix=<tmp>/` extracts a subset of an old commit without `tar` (Windows' bsdtar and Git's GNU tar disagree on
  `C:` paths) and without touching the user's index or work tree.
- Module resolution of the extracted old CLI: `<tmp>/node_modules/@fb/*` junctions point to `<tmp>/packages/*`; all
  other packages are found by Node's walk-up in `<repo>/node_modules` because `<tmp>` lives in `<repo>/.fb-upgrade/`.
  No link to the repository's `node_modules` is created, so removing `<tmp>` can never touch it.
- `git checkout-index --prefix` must end with `/`, use forward slashes on Windows, and its target directory must exist.
- Building an old commit takes about 6 s (three commits back to `8452dc5` all build with today's `node_modules`), so
  candidates are produced lazily: an in-process candidate that reproduces every file stops the search before any git
  work. Commits whose generation inputs (`git ls-tree` of `packages/engine/src`, `packages/generator/src` without
  `upgrade/` and `index.ts`, `catalog/<language>`, `templates/<language>`) equal an already tried one are skipped, and so
  is HEAD when those inputs are clean in the working tree. A same-version dry run takes about 5 s.
- `787a57c` and `b52049c` both carry 2026.12.22 and generate the same API projects; the search picks the newer one,
  which is equally exact.
- The upgrade check (`harness/upgrade-check.mjs`): all five cases pass locally on Windows with `core.autocrlf=true`
  (old commits are extracted with the repository's `.gitattributes`, so the old generation is LF like the new one).
