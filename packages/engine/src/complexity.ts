import type { ModuleNode } from './modules.ts';
import type { ResolvedProject } from './resolve.ts';
import type { OptionId, ResolvedOption, StepId } from './types.ts';

export type ComplexityLevel = 'lean' | 'moderate' | 'heavy';

/** Highest score of each level; above `moderate` the selection is `heavy`. Calibrated on the harness combos (plan 3f R-P8). */
export const COMPLEXITY_LIMITS = { lean: 20, moderate: 45 } as const;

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
  /** Distinct direct Maven dependencies (version pins and build plugins excluded). */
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
  const level: ComplexityLevel =
    score <= COMPLEXITY_LIMITS.lean ? 'lean' : score <= COMPLEXITY_LIMITS.moderate ? 'moderate' : 'heavy';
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
