import type { Option, OptionId } from './types.ts';

/**
 * Option ids that `option` auto-includes, given the ids `selected` so far. A plain `autoInclude`
 * entry always applies; an `{ option, ifSelected }` entry applies only when any of `ifSelected` is in
 * `selected`. Callers pass the explicit selection plus targets auto-included so far and repeat until
 * nothing changes, so a condition is met by an option that is itself auto-included.
 */
export function autoIncludeTargets(option: Option, selected: ReadonlySet<OptionId>): OptionId[] {
  return (option.autoInclude ?? []).flatMap((entry) => {
    if (typeof entry === 'string') return [entry];
    return entry.ifSelected.some((id) => selected.has(id)) ? [entry.option] : [];
  });
}

/** Every option id an `autoInclude` entry refers to (target and conditions), for validation. */
export function autoIncludeRefs(option: Option): OptionId[] {
  return (option.autoInclude ?? []).flatMap((entry) => (typeof entry === 'string' ? [entry] : [entry.option, ...(entry.ifSelected ?? [])]));
}
