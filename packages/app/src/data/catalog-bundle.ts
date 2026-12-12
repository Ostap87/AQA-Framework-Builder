import { parse } from 'yaml';
import type { Catalog, CatalogBuildTime, CatalogChangelog, CatalogMetrics, Option, Preset, Starter, Step } from '@fb/engine';

/** Paths in `files` whose key matches, sorted by path (the order `loadCatalogFromDir` reads them in). */
function yamlPaths(files: Record<string, string>, folder: string, recursive: boolean, extension = '.yaml'): string[] {
  const prefix = `${folder}/`;
  return Object.keys(files)
    .filter((path) => path.startsWith(prefix) && path.endsWith(extension))
    .filter((path) => recursive || !path.slice(prefix.length).includes('/'))
    .sort();
}

/**
 * Assembles a catalog from file contents keyed by POSIX path relative to the language catalog root
 * (`catalog.json`, `steps/*.yaml`, `options/**\/*.yaml`, `starters/*.json`, `presets/*.yaml`, optional `metrics.json`, `build-time.json` and `changelog.yaml`). Same rules as `loadCatalogFromDir` in
 * `@fb/cli`: files are read in path order and steps, starters and presets are then sorted by `order`. No validation happens here.
 */
export function catalogFromFiles(files: Record<string, string>): Catalog {
  const metaSource = files['catalog.json'];
  if (metaSource === undefined) throw new Error('Catalog bundle has no catalog.json.');
  const meta = JSON.parse(metaSource) as Pick<Catalog, 'catalogVersion' | 'language' | 'title' | 'order' | 'structures'>;
  const steps = yamlPaths(files, 'steps', false).map((path) => parse(files[path]!) as Step);
  const options = yamlPaths(files, 'options', true).map((path) => parse(files[path]!) as Option);
  const starters = yamlPaths(files, 'starters', false, '.json').map((path) => JSON.parse(files[path]!) as Starter);
  const presets = yamlPaths(files, 'presets', false).map((path) => parse(files[path]!) as Preset);
  steps.sort((a, b) => a.order - b.order);
  starters.sort((a, b) => a.order - b.order);
  presets.sort((a, b) => a.order - b.order);
  const catalog: Catalog = { catalogVersion: meta.catalogVersion, language: meta.language, steps, options, starters, presets };
  // Plan 7a: the language picker's title and position, and the structures the language supports (all optional).
  if (meta.title !== undefined) catalog.title = meta.title;
  if (meta.order !== undefined) catalog.order = meta.order;
  if (meta.structures !== undefined) catalog.structures = meta.structures;
  const metrics = files['metrics.json'];
  const buildTime = files['build-time.json'];
  if (metrics !== undefined) catalog.metrics = JSON.parse(metrics) as CatalogMetrics;
  if (buildTime !== undefined) catalog.buildTime = JSON.parse(buildTime) as CatalogBuildTime;
  const changelog = files['changelog.yaml'];
  if (changelog !== undefined) catalog.changelog = parse(changelog) as CatalogChangelog;
  return catalog;
}

const CATALOG_ROOT = '../../../../catalog/java/';

const rawFiles = import.meta.glob<string>('../../../../catalog/java/**/*.{yaml,json}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The Java catalog bundled into the app at build time. */
export const bundledCatalog: Catalog = catalogFromFiles(
  Object.fromEntries(Object.entries(rawFiles).map(([path, content]) => [path.slice(CATALOG_ROOT.length), content])),
);
