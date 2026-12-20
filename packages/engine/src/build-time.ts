import type { ComplexityLevel } from './complexity.ts';
import type { BuildTimeLevel, BuildTimePackageManager, CatalogBuildTime, PackageManagerEstimate } from './types.ts';

/** One harness measurement: the complexity level of a combo and its smoke-run duration in seconds. */
export interface BuildTimeSample {
  level: ComplexityLevel;
  seconds: number;
}

const LEVELS: ComplexityLevel[] = ['lean', 'moderate', 'heavy'];

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Min, median and max smoke-run seconds per complexity level (plan 3f2 R-P4), rounded to whole seconds: the numbers are
 * approximate by nature (one machine, warm Maven cache). Levels without samples are left out.
 */
export function summarizeBuildTimes(samples: BuildTimeSample[]): CatalogBuildTime['levels'] {
  const levels: CatalogBuildTime['levels'] = {};
  for (const level of LEVELS) {
    const seconds = samples
      .filter((s) => s.level === level && Number.isFinite(s.seconds))
      .map((s) => s.seconds)
      .sort((a, b) => a - b);
    if (seconds.length === 0) continue;
    levels[level] = {
      combos: seconds.length,
      minSeconds: Math.round(seconds[0]!),
      medianSeconds: Math.round(median(seconds)),
      maxSeconds: Math.round(seconds[seconds.length - 1]!),
    };
  }
  return levels;
}

/**
 * The measured time of a complexity level, or `undefined` when the catalog has no measurement for it. With a
 * `packageManager` (plan 7i2), its own measurement when the catalog has one, else the level over every package manager.
 */
export function buildTimeFor(buildTime: CatalogBuildTime | undefined, level: ComplexityLevel, packageManager?: string): BuildTimeLevel | undefined {
  const own = packageManager === undefined ? undefined : buildTime?.packageManagers?.[packageManager as BuildTimePackageManager]?.[level];
  return own ?? buildTime?.levels[level];
}

/** One timed harness run of a combo with a package manager (plan 9i): its level and install + smoke seconds. */
export interface PackageManagerSample extends BuildTimeSample {
  combo: string;
  packageManager: BuildTimePackageManager;
}

/** How `pairedBuildTimes` estimates a package manager from the base (plan 9i): an added offset or a multiplied factor. */
export type PackageManagerModel = PackageManagerEstimate['model'];

/**
 * Plan 9i (R-P562, R-P577): the levels of the `base` package manager (uv) over every combo timed with it, and an
 * estimate per other package manager of `models` timed on a sample of the same combos. Repeated runs of a combo with a
 * package manager count once, as their median. Over the combos timed with both, `offset` takes the median of the
 * package manager's seconds minus the base's, rounded to whole seconds, and its levels are the base's samples plus that
 * offset; `factor` takes the median of its seconds divided by the base's, rounded to two decimals, and its levels are
 * the base's samples times that factor (levels: the base's). A package manager without such a pair or without a model
 * is left out; so is everything without base samples. Throws on a model other than offset or factor.
 */
export function pairedBuildTimes(
  samples: PackageManagerSample[],
  base: BuildTimePackageManager,
  models: Partial<Record<BuildTimePackageManager, PackageManagerModel>>,
): {
  levels: CatalogBuildTime['levels'];
  packageManagers: NonNullable<CatalogBuildTime['packageManagers']>;
  estimates: NonNullable<CatalogBuildTime['estimates']>;
} {
  for (const [pm, model] of Object.entries(models)) {
    if (model !== 'offset' && model !== 'factor') throw new Error(`unknown model "${String(model)}" for ${pm} (offset or factor)`);
  }
  const runs = new Map<BuildTimePackageManager, Map<string, { level: ComplexityLevel; seconds: number[] }>>();
  for (const s of samples) {
    if (!Number.isFinite(s.seconds)) continue;
    const byCombo = runs.get(s.packageManager) ?? new Map<string, { level: ComplexityLevel; seconds: number[] }>();
    runs.set(s.packageManager, byCombo);
    const entry = byCombo.get(s.combo) ?? { level: s.level, seconds: [] };
    byCombo.set(s.combo, entry);
    entry.seconds.push(s.seconds);
  }
  const medians = (pm: BuildTimePackageManager) =>
    new Map([...(runs.get(pm) ?? new Map<string, { level: ComplexityLevel; seconds: number[] }>())].map(([combo, e]) => [
      combo,
      { level: e.level, seconds: median([...e.seconds].sort((a, b) => a - b)) },
    ]));
  const baseMedians = medians(base);
  if (baseMedians.size === 0) return { levels: {}, packageManagers: {}, estimates: {} };
  const baseSamples = [...baseMedians.values()];
  const levels = summarizeBuildTimes(baseSamples);
  const packageManagers: NonNullable<CatalogBuildTime['packageManagers']> = { [base]: levels };
  const estimates: NonNullable<CatalogBuildTime['estimates']> = {};
  for (const pm of [...runs.keys()].filter((p) => p !== base).sort()) {
    const model = models[pm];
    if (model === undefined) continue;
    const pairs = [...medians(pm)].flatMap(([combo, m]) => {
      const b = baseMedians.get(combo);
      return b === undefined || b.seconds <= 0 ? [] : [{ own: m.seconds, base: b.seconds }];
    });
    if (pairs.length === 0) continue;
    const sortedMedian = (values: number[]) => median(values.sort((a, b) => a - b));
    if (model === 'offset') {
      const seconds = Math.round(sortedMedian(pairs.map((p) => p.own - p.base)));
      estimates[pm] = { from: base, model, seconds, pairs: pairs.length };
      packageManagers[pm] = summarizeBuildTimes(baseSamples.map((s) => ({ level: s.level, seconds: s.seconds + seconds })));
    } else {
      const factor = Math.round(sortedMedian(pairs.map((p) => p.own / p.base)) * 100) / 100;
      estimates[pm] = { from: base, model, factor, pairs: pairs.length };
      packageManagers[pm] = summarizeBuildTimes(baseSamples.map((s) => ({ level: s.level, seconds: s.seconds * factor })));
    }
  }
  return { levels, packageManagers, estimates };
}
