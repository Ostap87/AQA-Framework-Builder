import type { Selection } from '@fb/engine';

/** Harness-only expectations of a combo, checked by run-harness.mjs. */
export interface ComboExpect {
  smokeTestsMin?: number;
  smokeTestsMax?: number;
  /** TypeScript combos (plan 7a): executed tests of the full run (`npm test`). */
  fullTestsMin?: number;
  fullTestsMax?: number;
  fullRunExceedsSmoke?: boolean;
  /** The combo has Testcontainers tests tagged docker (see HARNESS_DOCKER in run-harness.mjs). */
  docker?: boolean;
}

/** The combo at `path` split into the selection (without `expect`) and its `expect` block (or undefined). */
export function readCombo(path: string): { selection: Selection; expect: ComboExpect | undefined };
