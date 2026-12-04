import type { Option, OptionId } from './types.ts';

/**
 * Option ids that `option` auto-includes. A plain `autoInclude` entry always applies. An
 * `{ option, ifSelected, unlessSelected }` entry applies when `ifSelected` is absent or any of it is in `selected`,
 * and none of `unlessSelected` is in `explicit`.
 *
 * - `selected`: the explicit selection plus the targets auto-included so far. Callers repeat until nothing changes,
 *   so an `ifSelected` condition is met by an option that is itself auto-included.
 * - `explicit`: only the options the user chose. `unlessSelected` looks at these alone, so it does not depend on the
 *   order in which options are auto-included (the result only ever grows).
 */
export function autoIncludeTargets(
  option: Option,
  selected: ReadonlySet<OptionId>,
  explicit: ReadonlySet<OptionId>,
): OptionId[] {
  return (option.autoInclude ?? []).flatMap((entry) => {
    if (typeof entry === 'string') return [entry];
    const wanted = entry.ifSelected === undefined || entry.ifSelected.some((id) => selected.has(id));
    const blocked = (entry.unlessSelected ?? []).some((id) => explicit.has(id));
    return wanted && !blocked ? [entry.option] : [];
  });
}

/** Every option id an `autoInclude` entry refers to (target and conditions), for validation. */
export function autoIncludeRefs(option: Option): OptionId[] {
  return (option.autoInclude ?? []).flatMap((entry) => (typeof entry === 'string' ? [entry] : [entry.option, ...(entry.ifSelected ?? []), ...(entry.unlessSelected ?? [])]));
}
