import type { BuildTimePackageManager, Catalog, CatalogBuildTime, PackageManagerModel, Selection } from '@fb/engine';

/** One timings.json of a harness run (run-harness.mjs `writeTimings`): its host and the `python` entries. */
export interface PythonTimingsFile {
  host: { os: string; cpus: number; node: string };
  python?: Record<string, { packageManager: 'uv' | 'poetry' | 'pip'; installSeconds: number; smokeSeconds: number }>;
}
/** How each Python package manager is estimated from uv (plan 9i): Poetry by an offset, pip by a factor. */
export const PYTHON_MODELS: Partial<Record<BuildTimePackageManager, PackageManagerModel>>;
/** The package managers the Python buildtool options pin (`poetry@…`, `pip@…`), sorted; each needs an estimate from uv. */
export function pinnedPackageManagers(catalog: Pick<Catalog, 'options'>): string[];
/** The Python build-time.json object from the `python` entries of every timings file (plan 9i, N4); throws on bad input. */
export function pythonBuildTime(input: {
  catalog: Catalog;
  files: PythonTimingsFile[];
  selectionOf: (combo: string) => Selection;
  measuredAt: string;
  allowUnpaired?: boolean;
}): { buildTime: CatalogBuildTime; estimates: NonNullable<CatalogBuildTime['estimates']> };
