import type { ComplexityLevel } from './complexity.ts';
import type { BuildTimeLevel, CatalogBuildTime } from './types.ts';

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
  const own = packageManager === undefined ? undefined : buildTime?.packageManagers?.[packageManager as 'npm' | 'pnpm' | 'yarn']?.[level];
  return own ?? buildTime?.levels[level];
}
