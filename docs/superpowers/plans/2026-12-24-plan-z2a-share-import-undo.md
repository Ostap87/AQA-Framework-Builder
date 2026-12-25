# Plan z2a: undo for a share link and an import

**Goal:** a `#cfg=` share link (on load or in the open tab) and an import never lose the user's saved work: the replaced
selection can be brought back after other notices and after a reload, together with the saved entry of another
programming language that the replacement overwrote.

**Architecture:**

- **Storage:** a new key `fb.undo.v1` (`model/persist.ts`): a stack of at most five records `{ id, state, languages, applied }`,
  newest last. The shapes of `fb.state.v1`, `fb.languages.v1` and `fb.learning.v1` do not change.
- **Rules:** `model/undo.ts`, pure functions: what a link or an import pushes (`keepReplaced`), what bringing a selection
  back pushes (`bringBack`), what a language switch changes (`leaveApplied`). Decisions R-U120..R-U129.
- **UI:** `components/UndoBar.tsx`, separate from `Notice`: a "Bring back" button for every record and one "Discard …". Starters and
  domains keep their own restore button in the notice; the edits made since go onto the stack.

## Global constraints

- The record never goes into links, exports, ZIPs or requests.
- The first-visit logic (plan y4a) does not read the new key.
- Storage is best effort: with blocked storage the bar and the language switch work in memory, and the wizard says so once.

## Tasks

- [x] **Task 1:** tests first: `test/model/persist.test.ts`, `test/model/undo.test.ts`, `test/components/undo.test.tsx`;
  the share link tests of `project-step.test.tsx` click the bar instead of the notice.
- [x] **Task 2:** storage functions, `keepReplaced`, `UndoBar`, the wiring in `App.tsx`, UI strings (en, uk).
- [x] **Task 3:** `e2e/undo.spec.ts` (reload, another language, import, blocked storage, axe in both colour schemes);
  `e2e/privacy.spec.ts` checks the storage keys with and without a record; `e2e/language.spec.ts` clicks the bar.
- [x] **Task 4:** decisions in `docs/decisions.md`.
- [x] **Task 5 (iteration 2, after review and browser QA):** the single record became a stack; failed writes, two tabs,
  validation of stored records; the last state of every language also in memory; the restore button of starters and domains.
- [x] **Task 6 (iteration 3, after the second review):** the bar lists every record, each with its own button; the untouched
  result of any record is not pushed; records that do not fit stay in memory; storage that accepts nothing counts as
  blocked; a restore stores the replaced work first.
- [x] **Task 7 (iteration 4, after the third review):** a restore never drops an older record to make room and rolls back in
  reverse order; a failed write leaves the stored stack as it is; the restore button of starters and domains takes the same
  path; records have ids. A row names the other languages it holds, and a long project name takes one line.
