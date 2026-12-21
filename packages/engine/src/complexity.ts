import type { ModuleNode } from './modules.ts';
import type { ResolvedProject } from './resolve.ts';
import type { Language, OptionId, ResolvedOption, StepId } from './types.ts';

export type ComplexityLevel = 'lean' | 'moderate' | 'heavy';

/** Highest score of each level; above `moderate` the selection is `heavy`. Calibrated on the harness combos (plan 3f R-P8). */
export const COMPLEXITY_LIMITS = { lean: 20, moderate: 45 } as const;

/**
 * Limits per catalog language (audit P1-3). Java keeps the R-P8 limits: there the default selection scores 40 (Maven
 * defaults-multi), so `lean` ends at half of it and `moderate` a little above it, below the lightest domain preset (48),
 * and the widest harness combo scores 79. An npm or PyPI package is a coarser unit than a Maven artifact (one package
 * often replaces a BOM and several artifacts), so the scores of TypeScript and Python are lower and the Java limits
 * would call almost every selection lean. Their limits keep the same position relative to their own harness combos
 * (scores counted as below, December 2026): `lean` ends at half of the wizard's default selection, `moderate` at the
 * default selection plus the same 13 % of the way to the widest combo as in Java (40 + 0.13 × (79 − 40) ≈ 45).
 * - TypeScript: defaults 26, widest 57 → lean ≤ 13, moderate ≤ 30 (26 + 0.13 × 31). The minimal starter (7) is
 *   lean, the defaults and the lighter presets (26–29) moderate, the presets with protocols or many tools (32–40) heavy.
 * - Python: defaults 19, widest 65 → lean ≤ 10, moderate ≤ 25 (19 + 0.13 × 46). The minimal starter (5) is lean, the
 *   defaults and the lighter presets (21–24) moderate, the rest (26–37) heavy.
 */
export const COMPLEXITY_LIMITS_BY_LANGUAGE: Readonly<Record<Language, { lean: number; moderate: number }>> = {
  java: COMPLEXITY_LIMITS,
  typescript: { lean: 13, moderate: 30 },
  python: { lean: 10, moderate: 25 },
};

/** A step with at least `limit` standalone options chosen (see `Step.overloadAt`). */
export interface StepOverload {
  stepId: StepId;
  count: number;
  limit: number;
}

export interface Complexity {
  /** Options the user chose. */
  chosen: number;
  /** Options added automatically by the chosen ones. */
  auto: number;
  /**
   * Distinct direct dependencies: Maven artifacts (version pins and build plugins excluded) or npm / PyPI packages
   * (dev packages included: a test framework's tools are its dependencies).
   */
  dependencies: number;
  /** Distinct build plugins and tool engines (`plugin` artifacts). */
  plugins: number;
  /** Maven modules (POM files), the root included. */
  modules: number;
  deprecated: OptionId[];
  restrictive: OptionId[];
  /** Paid or freemium options. */
  paid: OptionId[];
  /** chosen + auto + dependencies. */
  score: number;
  level: ComplexityLevel;
  overloads: StepOverload[];
}

const countModules = (node: ModuleNode): number => 1 + node.children.reduce((n, c) => n + countModules(c), 0);

/** How heavy the resolved selection is. Pure: derived from the resolution and its catalog only. */
export function complexity(resolved: ResolvedProject): Complexity {
  const dependencies = new Set<string>();
  const plugins = new Set<string>();
  for (const { variant } of resolved.options) {
    for (const a of variant.artifacts) {
      const key = `${a.groupId}:${a.artifactId}`;
      if (a.plugin === true) plugins.add(key);
      else if (a.managedOnly !== true) dependencies.add(key);
    }
    for (const p of variant.packages ?? []) dependencies.add(`package:${p.name}`);
  }
  const chosen = resolved.options.filter((o) => !o.auto);
  const ids = (pick: (o: ResolvedOption) => boolean): OptionId[] => resolved.options.filter(pick).map((o) => o.option.id);

  const stepOf = new Map(resolved.catalog.options.map((o) => [o.id, o.step]));
  const overloads: StepOverload[] = [];
  for (const step of resolved.catalog.steps) {
    if (step.overloadAt === undefined) continue;
    // An add-on (it requires another option of the same step) extends that option and does not count.
    const standalone = chosen.filter(
      ({ option }) =>
        option.step === step.id &&
        !(option.constraints ?? []).some((c) => c.type === 'requiresAnyOf' && c.options.some((id) => stepOf.get(id) === step.id)),
    );
    if (standalone.length >= step.overloadAt) overloads.push({ stepId: step.id, count: standalone.length, limit: step.overloadAt });
  }

  const score = resolved.options.length + dependencies.size;
  const limits = COMPLEXITY_LIMITS_BY_LANGUAGE[resolved.language] ?? COMPLEXITY_LIMITS;
  const level: ComplexityLevel = score <= limits.lean ? 'lean' : score <= limits.moderate ? 'moderate' : 'heavy';
  return {
    chosen: chosen.length,
    auto: resolved.options.length - chosen.length,
    dependencies: dependencies.size,
    plugins: plugins.size,
    modules: countModules(resolved.modules),
    deprecated: ids((o) => o.option.status === 'deprecated'),
    restrictive: ids((o) => o.option.license.restrictive === true),
    paid: ids((o) => o.option.pricing.model !== 'free'),
    score,
    level,
    overloads,
  };
}
