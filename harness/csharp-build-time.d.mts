import type { Catalog, CatalogBuildTime, Selection } from '@fb/engine';

/** One timings.json of a harness run (run-harness.mjs `writeTimings`): its host and the `csharp` entries. */
export interface CsharpTimingsFile {
  host: { os: string; cpus: number; node: string };
  /** `buildSeconds` is missing in the files of a harness older than plan 10i, which are refused. */
  csharp?: Record<string, { restoreSeconds: number; buildSeconds?: number; smokeSeconds: number }>;
}
/** The C# build-time.json object from the `csharp` entries of every timings file (plan 10i); throws on bad input. */
export function csharpBuildTime(input: {
  catalog: Catalog;
  files: CsharpTimingsFile[];
  selectionOf: (combo: string) => Selection;
  measuredAt: string;
}): CatalogBuildTime;
