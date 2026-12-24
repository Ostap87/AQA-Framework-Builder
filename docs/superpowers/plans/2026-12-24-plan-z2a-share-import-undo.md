# Plan z2a: undo for a share link and an import

**Goal:** a `#cfg=` share link (on load or in the open tab) and an import never lose the user's saved work: the replaced
selection can be brought back after other notices and after a reload, together with the saved entry of another
programming language that the replacement overwrote.

**Architecture:**

- **Storage:** a new key `fb.undo.v1` (`model/persist.ts`): `{ state, languages, applied }`. The shapes of
  `fb.state.v1`, `fb.languages.v1` and `fb.learning.v1` do not change.
- **Rules:** `keepReplaced` in `model/undo.ts`, a pure function: which state and which language entries a replacement
  keeps (decisions R-U120..R-U124).
- **UI:** `components/UndoBar.tsx`, separate from `Notice`: "Bring back the replaced selection" and "Discard the
  replaced selection". Starters and domains keep their own restore button in the notice.

## Global constraints

- The record never goes into links, exports, ZIPs or requests.
- The first-visit logic (plan y4a) does not read the new key.
- Storage is best effort: with blocked storage the bar works in memory.

## Tasks

- [x] **Task 1:** tests first: `test/model/persist.test.ts`, `test/model/undo.test.ts`, `test/components/undo.test.tsx`;
  the share link tests of `project-step.test.tsx` click the bar instead of the notice.
- [x] **Task 2:** storage functions, `keepReplaced`, `UndoBar`, the wiring in `App.tsx`, UI strings (en, uk).
- [x] **Task 3:** `e2e/undo.spec.ts` (reload, another language, import, blocked storage, axe in both colour schemes);
  `e2e/privacy.spec.ts` checks the storage keys with and without a record; `e2e/language.spec.ts` clicks the bar.
- [x] **Task 4:** decisions in `docs/decisions.md`.
