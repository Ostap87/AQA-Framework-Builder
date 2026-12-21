import { evaluate, validateSelection } from './evaluate.ts';
import type { Catalog, OptionId, Preset, Selection } from './types.ts';

/** Why `applyPreset` did not add a recommended option (the wizard and the README still show its 💡 reason). */
export type PresetSkipReason =
  | 'unknown'
  | 'hidden'
  | 'selected'
  | 'not-preselected'
  | 'role-filled'
  | 'paid'
  | 'restrictive'
  | 'step-taken'
  | 'disabled'
  | 'breaks-selection';

export interface PresetApplication {
  selection: Selection;
  /** Options this call added, in recommendation order. */
  added: OptionId[];
  skipped: { option: OptionId; why: PresetSkipReason }[];
  /** Options of `withdraw` this call removed. */
  withdrawn: OptionId[];
}

export function findPreset(catalog: Catalog, id: string): Preset | undefined {
  return catalog.presets?.find((p) => p.id === id);
}

/** `choice` for `stepId`; an empty choice drops the step key (as the wizard does), so a withdrawal round-trips. */
function withChoice(selection: Selection, stepId: string, choice: OptionId[]): Selection {
  const choices = { ...selection.choices, [stepId]: choice };
  if (choice.length === 0) delete choices[stepId];
  return { ...selection, choices };
}

/** Every option id `selection` chooses, in any step. */
function selectedIds(selection: Selection): Set<OptionId> {
  return new Set(Object.values(selection.choices).flat());
}

/**
 * Applies the domain preset `presetId` (plan 3l) to `selection`, or Generic when `presetId` is null.
 *
 * First the options of `withdraw` (what an earlier preset added and the user has not touched since) are removed, last
 * added first, unless the removal would make the selection less valid (another selected option needs it). Then the
 * preset's recommendations are added in order. A recommendation is skipped when its option is unknown or hidden,
 * already selected, marked `preselect: false`, has an `unlessSelected` option selected (its role is filled), paid,
 * under a restrictive licence, disabled by the current choices, in a single-select step that already has a choice, or
 * when adding it would make the selection less valid. Nothing the user chose is ever removed or replaced. The result
 * carries `preset` (absent for Generic).
 */
export function applyPreset(
  catalog: Catalog,
  selection: Selection,
  presetId: string | null,
  withdraw: readonly OptionId[] = [],
): PresetApplication {
  const preset = presetId === null ? undefined : findPreset(catalog, presetId);
  if (presetId !== null && preset === undefined) throw new Error(`Unknown domain preset "${presetId}".`);
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  const issueCount = (s: Selection) => validateSelection(catalog, s).length;

  let current = selection;
  const withdrawn: OptionId[] = [];
  for (const id of [...withdraw].reverse()) {
    const stepId = byId.get(id)?.step;
    if (stepId === undefined || !(current.choices[stepId] ?? []).includes(id)) continue;
    const candidate = withChoice(current, stepId, (current.choices[stepId] ?? []).filter((x) => x !== id));
    if (issueCount(candidate) > issueCount(current)) continue;
    current = candidate;
    withdrawn.push(id);
  }

  const added: OptionId[] = [];
  const skipped: PresetApplication['skipped'] = [];
  const steps = new Map(catalog.steps.map((s) => [s.id, s]));
  for (const recommendation of preset?.recommends ?? []) {
    const id = recommendation.option;
    const option = byId.get(id);
    const skip = (why: PresetSkipReason) => skipped.push({ option: id, why });
    if (option === undefined) {
      skip('unknown');
      continue;
    }
    const chosen = current.choices[option.step] ?? [];
    const state = evaluate(catalog, current)[id];
    if (option.status === 'hidden' || state?.state === 'hidden') skip('hidden');
    else if (chosen.includes(id)) skip('selected');
    else if (recommendation.preselect === false) skip('not-preselected');
    else if (recommendation.unlessSelected?.some((other) => selectedIds(current).has(other))) skip('role-filled');
    else if (option.pricing.model === 'paid') skip('paid');
    else if (option.license.restrictive === true) skip('restrictive');
    else if (steps.get(option.step)?.select === 'single' && chosen.length > 0) skip('step-taken');
    else if (state?.state !== 'enabled') skip('disabled');
    else {
      const candidate = withChoice(current, option.step, [...chosen, id]);
      if (issueCount(candidate) > issueCount(current)) skip('breaks-selection');
      else {
        current = candidate;
        added.push(id);
      }
    }
  }

  const next: Selection = { ...current };
  delete next.preset;
  if (preset !== undefined) next.preset = preset.id;
  return { selection: next, added, skipped, withdrawn };
}
