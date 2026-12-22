// Reads a harness combo: a selection plus the optional harness-only `expect` block (see run-harness.mjs).
// Shared by the harness and the tests that use the combos, so all of them generate from the same selection.
import { readFileSync } from 'node:fs';

/** The combo at `path` split into the selection (without `expect`) and its `expect` block (or undefined). */
export function readCombo(path) {
  const { expect, ...selection } = JSON.parse(readFileSync(path, 'utf8'));
  return { selection, expect };
}

/** The steps whose catalog defaults are add-ons (data, logging, reports, quality, patterns: plan audit-quickfix, P1-4). */
const ADD_ON_STEPS = ['data', 'logging', 'reports', 'quality', 'patterns'];

/**
 * The selection with the add-on steps emptied: the core of a defaults combo (runner, engines, config, VCS, CI) that
 * the generator tests add their options to, so their expectations do not move when an add-on default changes.
 */
export function coreSelection(selection) {
  const choices = { ...selection.choices };
  for (const step of ADD_ON_STEPS) choices[step] = [];
  return { ...selection, choices };
}
