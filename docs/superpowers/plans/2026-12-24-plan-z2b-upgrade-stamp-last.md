# Plan z2b: `fb upgrade` writes the stamp last, resumes from a journal and keeps reporting what is unresolved

**Goal:** an upgrade that fails half-way can be run again and ends where an undisturbed one ends; conflict markers and
`.fb-new` files keep exit code 3 until the user resolves them.

**Defect (finding 5):** `framework-builder.json` was written in path order, before `pom.xml` and `src/**`. After a
failed write the rerun read the new stamp, so BASE equalled THEIRS, every file not updated yet was `kept`, and the exit
code was 0. The same happened after a finished run that left `.fb-new` files or conflict markers.

**Scope:** `packages/generator/src/upgrade`, `packages/cli/src/upgrade`, their tests, `README.md`, `docs/decisions.md`.
`fb generate`, the catalog and the templates do not change.

**Records:** decisions R-U130 to R-U139 in `docs/decisions.md`.

## Rejected in review

The first version guessed from the texts whether a file had already been merged, and ranked BASE candidates by files
that differ from the new generation. Both guesses went wrong in ordinary upgrades: a removed dependency stayed in a
`pom.xml` with repeated lines, and a file reverted to an older text was overwritten. The merge and the choice of BASE
are again those of plan 8a.

## Design

Order of a run: check every target (safe path, not read-only, temporary name free); write the journal; remove the
temporary files of the run whose journal was there; apply the actions and the report; replace the stamp; mark the
journal as finished; delete it. Every file is written through `<file>.fb-upgrade-<id>.tmp` and a rename; the id is in
the journal.

| Journal `.fb-upgrade.json` on the next run | What happens |
|---|---|
| none | a normal run |
| finished, same command | the journal is deleted, `UPGRADE.md` stays, exit 0 or 3 by the disk |
| finished, otherwise | a normal run that also lists what the journal knows as unresolved |
| old stamp, same new stamp, generation and BASE | resume: recorded BASE, finished paths are not planned again |
| anything else, or damaged | exit 1, nothing changed |

Finished: it has the mark, or (killed just before it) the new stamp is in place and either differs from the old one or
all files are as that run left them.

The journal is checked, not trusted: on a resume the planner works out every recorded change again (for a merge from
the original text in the journal), and a commit the search would not find needs a `--base-ref` that names it.

`--dry-run` shows the same and writes nothing.

| File on disk | `.fb-new` next to it | Status |
|---|---|---|
| has a marker line | any | `conflict`, not rewritten; THEIRS goes to `.fb-new` unless BASE equals it |
| differs from THEIRS | yes | `side-file`; the `.fb-new` file is refreshed |
| equals THEIRS, deleted, or no longer generated | yes | as before; the user is asked to delete the `.fb-new` file |

## Tasks (tests first)

1. Planner: `stamp`, `sideFiles`, `done`, `residue`, markers (`packages/generator/test/upgrade-leftovers.test.ts`).
2. Merge: regression tests against guessing (`packages/generator/test/upgrade-diff3.test.ts`).
3. CLI: journal, resume, atomic writes, unresolved files (`packages/cli/test/upgrade-resume.test.ts`).
4. `README.md`, decisions.
