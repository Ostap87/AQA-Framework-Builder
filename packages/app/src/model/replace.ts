import { evaluate, validateSelection } from '@fb/engine';
import type { Catalog, Option, OptionId, Selection, SelectionIssue } from '@fb/engine';

const chosenInStep = (selection: Selection, option: Option): readonly OptionId[] => selection.choices[option.step] ?? [];

/** Whether `id` declares a conflict with `other`. */
const excludes = (catalog: Catalog, id: OptionId, other: OptionId): boolean =>
  (catalog.options.find((o) => o.id === id)?.constraints ?? []).some((c) => c.type === 'conflictsWith' && c.options.includes(other));

/** The chosen options of the option's own step that it conflicts with. */
function conflicting(selection: Selection, option: Option): OptionId[] {
  const against = new Set((option.constraints ?? []).flatMap((c) => (c.type === 'conflictsWith' ? c.options : [])));
  return chosenInStep(selection, option).filter((id) => against.has(id));
}

/** Tells the problems of two selections apart. */
const issueKey = ({ code, stepId, optionId, field }: SelectionIssue) => [code, stepId, optionId, field].join('|');

/** `selection` with `add` in place of `remove` in one step. */
export function withReplaced(selection: Selection, stepId: string, remove: readonly OptionId[], add: OptionId): Selection {
  const kept = (selection.choices[stepId] ?? []).filter((id) => id !== add && !remove.includes(id));
  return { ...selection, choices: { ...selection.choices, [stepId]: [...kept, add] } };
}

/**
 * What to take out so that the unavailable option `optionId` can be chosen (plan w1, R-U206): the chosen options of the
 * same step it conflicts with, those of the step that conflict with it (a catalog may say so on one side only), and those
 * that only work with a replaced one. `null` when that does not help: nothing conflicts, something is missing, the cause
 * is in another step, or the selection would get a new problem.
 */
export function replacementFor(catalog: Catalog, selection: Selection, optionId: OptionId): OptionId[] | null {
  const option = catalog.options.find((o) => o.id === optionId);
  if (option === undefined) return null;
  const remove = conflicting(selection, option);
  if (remove.length === 0) return null;
  const before = evaluate(catalog, selection);
  for (;;) {
    const next = withReplaced(selection, option.step, remove, optionId);
    const states = evaluate(catalog, next);
    if (states[optionId]?.state !== 'enabled') return null;
    const orphans = (next.choices[option.step] ?? []).filter(
      (id) => id !== optionId && states[id]?.state === 'disabled' && (before[id]?.state === 'enabled' || excludes(catalog, id, optionId)),
    );
    if (orphans.length === 0) {
      const known = new Set(validateSelection(catalog, selection).map(issueKey));
      return validateSelection(catalog, next).every((issue) => known.has(issueKey(issue))) ? remove : null;
    }
    remove.push(...orphans);
  }
}

/** The options of the same step that decide about `optionId`: the chosen ones it conflicts with, else the ones it needs. */
export function blockersInStep(catalog: Catalog, selection: Selection, optionId: OptionId): OptionId[] {
  const option = catalog.options.find((o) => o.id === optionId);
  if (option === undefined) return [];
  const conflicts = conflicting(selection, option);
  if (conflicts.length > 0) return conflicts;
  const chosen = new Set(chosenInStep(selection, option));
  return (option.constraints ?? []).flatMap((c) =>
    c.type === 'requiresAnyOf' && !c.options.some((id) => chosen.has(id))
      ? c.options.filter((id) => catalog.options.some((o) => o.id === id && o.step === option.step && o.status !== 'hidden'))
      : [],
  );
}
