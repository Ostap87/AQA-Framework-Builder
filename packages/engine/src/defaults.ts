import type { AppliesWhen, OptionId } from './types.ts';

/**
 * Whether an always-included item of a step applies: true without `appliesWhen`; otherwise at least `min` (default 1)
 * of its `anyOf` options are chosen, counting the options of `examples` (all of them for `true`) only in a project
 * with example tests, and none of its `noneOf` options is chosen. The wizard, the README and the decision records list
 * only the items that apply.
 */
export function defaultApplies(
  item: { appliesWhen?: AppliesWhen },
  chosen: Iterable<OptionId>,
  includeExamples: boolean,
): boolean {
  const when = item.appliesWhen;
  if (when === undefined) return true;
  if (when.examples === true && !includeExamples) return false;
  const examplesOnly = new Set(Array.isArray(when.examples) && !includeExamples ? when.examples : []);
  const picked = new Set(chosen);
  if ((when.noneOf ?? []).some((id) => picked.has(id))) return false;
  const count = when.anyOf.filter((id) => picked.has(id) && !examplesOnly.has(id)).length;
  return count >= (when.min ?? 1);
}