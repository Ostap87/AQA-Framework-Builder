# Plan y4a: wizard quick wins for beginners (audit P2-3 and P2-8)

> **Resume note:** Tasks 1 to 5 and 7 are done. The rerun of `e2e/beginner.spec.ts` at `a525bab`, before the merge with
> y4b, passed (10 of 10, Java in 10.0 s). The full e2e and the full
> `npm test` on the merged tree run in the CI of the PR.

**Goal:** a first-time visitor sees the explanations without looking for a switch, can pick the tutorial next to the
starters, and sees in the step list which steps they opened, skipped or have not seen yet. Generated output does not
change.

**Scope:** `packages/app`, `README.md`, `docs/decisions.md`. Nothing in `catalog/`, `templates/`, `harness/`,
`packages/engine`, `packages/generator` or `packages/cli`. P2-7 (the implicit build tool) is stream y4b.

**Records:** decisions R-U100 to R-U109 in `docs/decisions.md`.

## Design

**First visit.** No new storage key. A first visit = `fb.learning.v1` holds neither `on` nor `off`, nothing is stored
under `fb.state.v1` (raw presence), and the page was not opened with a readable share link. Learning mode is then on
and `on` is recorded on mount, because the app saves its state on mount and a reload would look like a second visit.

| Browser | Learning mode | Recorded on mount |
|---|---|---|
| empty | on | `on` |
| empty, readable share link | off | nothing |
| empty, damaged share link | on | `on` |
| saved state, no preference | off | nothing |
| preference `on` / `off` | as stored | nothing |
| storage blocked, no readable share link | on, at every opening | nothing (no error) |

**Tutorial on the first screen.** `TutorialPanel` after `StartersPanel`: a radio group over
`selection.choices.learning`, changed by `toggleOption`. Options and texts come from the catalog; the step id is one
constant, `TUTORIAL_STEP`. A starter keeps a chosen tutorial unless it chooses its own, and "Matches your selection"
ignores the tutorial step.

**Step statuses.** A pure function, `stepStatuses` in `model/step-status.ts`; the first match wins:

| Status | When | Icon | en / uk |
|---|---|---|---|
| `issue` | a problem on the step | `!` | Needs attention / Потребує уваги |
| `requiredEmpty` | required, nothing chosen | `○` | Required, not chosen / Обов’язковий, нічого не вибрано |
| `current` | the step on screen | `►` | Current step / Поточний крок |
| `skipped` | optional, nothing chosen, no `implicitDefault`; left or passed | `»` | Skipped / Пропущено |
| `visited` | opened | `✓` | Visited / Відвідано |
| `notVisited` | the rest | `–` | Not visited / Не відвідано |

`AppState.visited` holds the opened step ids, inside the existing `fb.state.v1` and `fb.languages.v1` entries.

| Event | `visited` |
|---|---|
| step change | plus the new step |
| reload | known ids plus the current step; no list (older version): steps 0 to the current one |
| starter, domain, import of the same language | unchanged |
| language switch, import or share link of another language | that language's saved list plus the current step |
| share link, same language, saved progress | unchanged plus `project` |
| share link on an empty browser | `project` only |
| restoring the previous selection | the previous list; in the same language, plus the steps opened since |

## Tasks (tests first in each)

- [x] **Task 1: step statuses.** `test/model/step-status.test.ts`, `visited` in `state`, `persist`, `share-open` and
  `languages` tests, `test/components/step-nav.test.tsx`, contrast in `styles.test.ts`; then `model/state.ts`,
  `model/step-status.ts`, `model/persist.ts`, `model/share-open.ts`, `StepNav.tsx`, `App.tsx`, `ui.ts`, `styles.css`.
- [x] **Task 2: first visit.** The matrix above in `test/components/first-visit.test.tsx` and `persist.test.ts`; then
  `persist.ts` and `App.tsx`.
- [x] **Task 3: tutorial panel.** `test/components/tutorial-panel.test.tsx` over the four bundled catalogs, starter
  tests; then `TutorialPanel.tsx`, `OptionReasons.tsx` (shared with `OptionCard`), `StartersPanel.tsx`, `StepView.tsx`.
- [x] **Task 4: e2e.** `e2e/beginner.spec.ts` (first visit, tutorial, statuses, four languages, ZIP equals the CLI's),
  `privacy.spec.ts` (storage keys, link and export); existing specs follow the new defaults.
- [x] **Task 5: docs.** `README.md`, `docs/decisions.md`.
- [x] **Task 6: verification.** Typecheck, unit tests of `packages/app`, `app:build`, full `app:e2e`.
- [x] **Task 7: merge with y4b and QA findings.** A step with `implicitDefault` is never skipped (`App.tsx`,
  `step-nav.test.tsx`, `beginner.spec.ts`); the wide step list scrolls inside the window (`Layout.tsx`, `StepNav.tsx`,
  `styles.css`, `e2e/step-list.spec.ts`, R-U109).

## Checks

```sh
npm run typecheck
npx vitest run --project app --project app-dom
npm run app:e2e
```
