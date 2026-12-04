// Reads a harness combo: a selection plus the optional harness-only `expect` block (see run-harness.mjs).
// Shared by the harness and the tests that use the combos, so all of them generate from the same selection.
import { readFileSync } from 'node:fs';

/** The combo at `path` split into the selection (without `expect`) and its `expect` block (or undefined). */
export function readCombo(path) {
  const { expect, ...selection } = JSON.parse(readFileSync(path, 'utf8'));
  return { selection, expect };
}
