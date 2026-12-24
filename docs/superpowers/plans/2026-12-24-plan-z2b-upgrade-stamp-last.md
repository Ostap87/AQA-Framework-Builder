# Plan z2b: `fb upgrade` writes the stamp last and keeps reporting what is unresolved

**Goal:** an upgrade that fails half-way can be run again and ends where an undisturbed one ends; conflict markers and
`.fb-new` files keep exit code 3 until the user resolves them.

**Defect (finding 5):** `framework-builder.json` was written in path order, before `pom.xml` and `src/**`. After a failed
write the rerun read the new stamp, so BASE equalled THEIRS, every file not updated yet was `kept`, and the exit code
was 0. The same happened after a finished run that left `.fb-new` files or conflict markers.

**Scope:** `packages/generator/src/upgrade`, `packages/cli/src/upgrade`, their tests, `README.md`, `docs/decisions.md`.
`fb generate`, the catalog and the templates do not change.

**Records:** decisions R-U130 to R-U138 in `docs/decisions.md`.

## Design

- `UpgradePlan.stamp` holds the stamp write; `actions` no longer does. `applyActions(root, actions, stamp)` checks every
  target, applies the actions and the report, then replaces the stamp through a temporary file and a rename.
- A failed write or delete is an `ApplyError`; the command turns it into exit code 1 with the path and what to do next.
- `chooseBase` counts files equal to the new generation only to break ties, so a partly upgraded project keeps its BASE.
- `mergeLines` returns a file that already is a clean merge unchanged.
- `UpgradeInput.sideFiles` names the paths with a `.fb-new` file on disk.

| File on disk | `.fb-new` next to it | Status |
|---|---|---|
| differs from THEIRS | yes | `side-file`; the `.fb-new` file is refreshed |
| equals THEIRS, deleted, or no longer generated | yes | as before; the report asks to delete the `.fb-new` file (`residue`) |
| has unresolved markers | no | `conflict`, not rewritten; a generation the file does not have yet goes to `.fb-new` |

## Tasks (tests first)

1. Planner: `stamp`, `sideFiles`, `residue`, markers (`packages/generator/test/upgrade-leftovers.test.ts`).
2. Merge idempotence (`packages/generator/test/upgrade-diff3.test.ts`).
3. CLI: failure and rerun, atomic stamp, BASE choice, unresolved files (`packages/cli/test/upgrade-resume.test.ts`).
4. `README.md`, decisions.
