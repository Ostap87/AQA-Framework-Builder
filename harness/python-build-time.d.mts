import type { Catalog, CatalogBuildTime, PackageManagerFactor, Selection } from '@fb/engine';

/** One timings.json of a harness run (run-harness.mjs `writeTimings`): its host and the `python` entries. */
export interface PythonTimingsFile {
  host: { os: string; cpus: number; node: string };
  python?: Record<string, { packageManager: 'uv' | 'poetry' | 'pip'; installSeconds: number; smokeSeconds: number }>;
}
/** The package managers the Python buildtool options pin (`poetry@…`, `pip@…`), sorted; each needs a factor against uv. */
export function pinnedPackageManagers(catalog: Pick<Catalog, 'options'>): string[];
/** The Python build-time.json object from the `python` entries of every timings file (plan 9i, N4); throws on bad input. */
export function pythonBuildTime(input: {
  catalog: Catalog;
  files: PythonTimingsFile[];
  selectionOf: (combo: string) => Selection;
  measuredAt: string;
  allowUnpaired?: boolean;
}): { buildTime: CatalogBuildTime; factors: Partial<Record<string, PackageManagerFactor>> };
