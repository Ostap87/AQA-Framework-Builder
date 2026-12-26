import type { MavenArtifact, Option, OptionId, VersionVariant } from './types.ts';

type Preference = VersionVariant['label'];

const FALLBACK_ORDER: Preference[] = ['current', 'previous', 'newer'];

/**
 * Picks the variant for `option`: the first one with the preferred label whose `requiresAnyOf`
 * is absent or satisfied by `selected`; otherwise falls back current -> previous -> newer.
 */
export function pickVariant(option: Option, selected: Set<OptionId>, preference: Preference = 'current'): VersionVariant {
  const satisfied = (v: VersionVariant) => !v.requiresAnyOf || v.requiresAnyOf.some((id) => selected.has(id));
  for (const label of [preference, ...FALLBACK_ORDER]) {
    const found = option.versions.find((v) => v.label === label && satisfied(v));
    if (found) return found;
  }
  throw new Error(`No version variant of option "${option.id}" matches the selection`);
}

/** `variant` with only the artifacts whose `ifSelected` and `unlessSelected` hold for `selected` (R-J670); the same object when all do. */
export function activeVariant(variant: VersionVariant, selected: Set<OptionId>): VersionVariant {
  const active = (a: MavenArtifact): boolean =>
    (a.ifSelected === undefined || a.ifSelected.some((id) => selected.has(id))) && !(a.unlessSelected ?? []).some((id) => selected.has(id));
  return variant.artifacts.every(active) ? variant : { ...variant, artifacts: variant.artifacts.filter(active) };
}
