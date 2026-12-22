import type { Selection } from '@fb/engine';

/** Harness-only expectations of a combo, checked by run-harness.mjs. */
export interface ComboExpect {
  smokeTestsMin?: number;
  smokeTestsMax?: number;
  /** TypeScript and Python combos (plans 7a, 9a): executed tests of the full run (`npm test`, `uv run pytest`). */
  fullTestsMin?: number;
  fullTestsMax?: number;
  fullRunExceedsSmoke?: boolean;
  /** The combo has Testcontainers tests tagged docker (see HARNESS_DOCKER in run-harness.mjs). */
  docker?: boolean;
}

/** The combo at `path` split into the selection (without `expect`) and its `expect` block (or undefined). */
export function readCombo(path: string): { selection: Selection; expect: ComboExpect | undefined };

/** The selection with the add-on steps (data, logging, reports, quality, patterns) emptied. */
export function coreSelection(selection: Selection): Selection;
