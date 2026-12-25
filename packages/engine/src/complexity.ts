import { variantDependencies } from './dependencies.ts';
import type { ModuleNode } from './modules.ts';
import type { ResolvedProject } from './resolve.ts';
import type { Language, OptionId, ResolvedOption, StepId } from './types.ts';

export type ComplexityLevel = 'lean' | 'moderate' | 'heavy';

/**
 * Highest score of each level; above `moderate` the selection is `heavy`. One rule for every catalog language (plan 3f
 * R-P8, revised by the audit P1-3/P1-4 review), on the scores counted as below (December 2026):
 * - `lean` ends at half of the wizard's default selection: a starter that drops most steps.
 * - `moderate` ends at the median score of the domain presets applied to the default selection. The defaults keep a
 *   margin of about a quarter or more for the user's own additions, the lighter half of the presets stays moderate,
 *   and a heavy level means a selection beyond the typical domain project: protocols, several engines or many tools.
 * Npm and PyPI packages are coarser units than Maven artifacts (one package often replaces a BOM and several
 * artifacts), so TypeScript and Python score lower and get their own numbers from the same rule:
 * - Java: defaults 41 → lean ≤ 20; presets 48–59, median 51 → moderate ≤ 51 (defaults + 24 %; 8 of 14 presets moderate).
 * - TypeScript: defaults 26 → lean ≤ 13; presets 29–42, median 35 → moderate ≤ 35 (+35 %; 8 of 14 moderate; recounted in
 *   R-YR7, when the presets got their non-functional checks).
 * - Python: defaults 21 → lean ≤ 10; presets 23–39, median 30 → moderate ≤ 30 (+43 %; 8 of 14 moderate).
 * - C# (plans 10a/10b, temporary): defaults 38 (10b adds Dependabot and Gitleaks to them) → lean ≤ 19. The catalog has
 *   no domain presets yet, so `moderate` ends at the defaults plus a quarter, the headroom of the Java and (then)
 *   TypeScript defaults (+24 %, +23 %): ≤ 47. The fullest 10a selection (45) stays moderate, the fullest 10b one (several
 *   CI systems, retries; 52) is heavy. The API clients, protocols and resilience of plan 10c add no defaults: the web-api
 *   starter with one more API client (HttpClient, 41) stays moderate, the defaults with every protocol (57) and every
 *   option (109) go beyond the typical project (heavy). Recount with the median of the presets once the C# catalog has
 *   them (R-T621).
 * The approximate build time of each level (`catalog/<language>/build-time.json`) is measured with these limits,
 * except TypeScript: its times were grouped with the former limit 32 and need a new measurement (R-YR7).
 */
export const COMPLEXITY_LIMITS_BY_LANGUAGE: Readonly<Record<Language, { lean: number; moderate: number }>> = {
  java: { lean: 20, moderate: 51 },
  typescript: { lean: 13, moderate: 35 },
  python: { lean: 10, moderate: 30 },
  csharp: { lean: 19, moderate: 47 },
};

/** The Java limits (plan 3f R-P8), the first catalog's. */
export const COMPLEXITY_LIMITS = COMPLEXITY_LIMITS_BY_LANGUAGE.java;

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
   * Distinct direct dependencies: Maven artifacts (version pins and build plugins excluded) or npm / PyPI / NuGet
   * packages (dev packages included: a test framework's tools are its dependencies).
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
    for (const d of variantDependencies(variant, resolved.language)) {
      if (d.role === 'plugin') plugins.add(d.key);
      else if (d.role === 'dependency') dependencies.add(d.key);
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
  const limits = COMPLEXITY_LIMITS_BY_LANGUAGE[resolved.language];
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
