import type { Catalog, CatalogMetrics, Option, OptionId, PackageMetrics, Step } from '@fb/engine';

export interface Popularity {
  /** The source of the number: npm or PyPI downloads of 7 days, all NuGet downloads (plan 10i), else GitHub stars. */
  measure: 'npm' | 'pypi' | 'nuget' | 'stars';
  count: number;
  /** How many options of the step have the same number to compare. */
  compared: number;
  collectedAt: string;
}

/** Whether the downloads are NuGet totals (plan 10i), not weekly numbers. */
export function isNuget(metrics: CatalogMetrics): boolean {
  return Object.values(metrics.packages ?? {}).some((p) => p.totalDownloads !== undefined);
}

/** The metrics of a NuGet package: ids are case-insensitive. */
export function packageMetrics(metrics: CatalogMetrics, id: string): PackageMetrics | undefined {
  const key = Object.keys(metrics.packages ?? {}).find((k) => k.toLowerCase() === id.toLowerCase());
  return key === undefined ? undefined : metrics.packages![key];
}

/** The number an option is compared by: the downloads of its first package with metrics, or the stars of its repository. */
function measured(option: Option, metrics: CatalogMetrics): number | undefined {
  if (metrics.packages === undefined) return option.githubRepo === undefined ? undefined : metrics.repositories[option.githubRepo]?.stars;
  const variant = option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
  if (isNuget(metrics)) return (variant?.nuget ?? []).map((p) => packageMetrics(metrics, p.id)?.totalDownloads).find((n) => n !== undefined);
  return (variant?.packages ?? []).map((p) => metrics.packages?.[p.name]?.weeklyDownloads).find((n) => n !== undefined);
}

/**
 * The most popular options of a step whose options are comparable (`Step.popularity`, plan v5, R-U292): one, or several
 * with the same number (two versions of one library). Empty when fewer than two options have a number or all are equal.
 * One measure for the whole step: downloads and stars are never compared with each other.
 */
export function mostPopular(catalog: Catalog, step: Step): Map<OptionId, Popularity> {
  const { metrics } = catalog;
  const leaders = new Map<OptionId, Popularity>();
  if (step.popularity !== true || metrics === undefined) return leaders;
  const counts = catalog.options
    .filter((o) => o.step === step.id && o.status !== 'hidden')
    .flatMap((o) => {
      const count = measured(o, metrics);
      return count === undefined ? [] : [{ id: o.id, count }];
    });
  const most = Math.max(...counts.map((c) => c.count));
  const best = counts.filter((c) => c.count === most);
  if (counts.length === best.length) return leaders;
  const measure = metrics.packages === undefined ? 'stars' : isNuget(metrics) ? 'nuget' : metrics.downloadsSource?.startsWith('https://pypistats.org/') === true ? 'pypi' : 'npm';
  for (const { id, count } of best) leaders.set(id, { measure, count, compared: counts.length, collectedAt: metrics.collectedAt });
  return leaders;
}
