import { parse as parseYaml } from 'yaml';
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
  /** The content of a file; an error says which one it is. */
  const read = (path: string): unknown => {
    try {
      return path.endsWith('.json') ? JSON.parse(files[path]!) : parseYaml(files[path]!);
    } catch (error) {
      throw new Error(`${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  };
  if (files['catalog.json'] === undefined) throw new Error('catalog.json: the file is missing.');
  const meta = read('catalog.json') as Pick<Catalog, 'catalogVersion' | 'language' | 'title' | 'order' | 'structures'>;
  const steps = yamlPaths(files, 'steps', false).map((path) => read(path) as Step);
  const options = yamlPaths(files, 'options', true).map((path) => read(path) as Option);
  const starters = yamlPaths(files, 'starters', false, '.json').map((path) => read(path) as Starter);
  const presets = yamlPaths(files, 'presets', false).map((path) => read(path) as Preset);
  steps.sort((a, b) => a.order - b.order);
  starters.sort((a, b) => a.order - b.order);
  presets.sort((a, b) => a.order - b.order);
  const catalog: Catalog = { catalogVersion: meta.catalogVersion, language: meta.language, steps, options, starters, presets };
  // Plan 7a: the language picker's title and position, and the structures the language supports (all optional).
  if (meta.title !== undefined) catalog.title = meta.title;
  if (meta.order !== undefined) catalog.order = meta.order;
  if (meta.structures !== undefined) catalog.structures = meta.structures;
  if (files['metrics.json'] !== undefined) catalog.metrics = read('metrics.json') as CatalogMetrics;
  if (files['build-time.json'] !== undefined) catalog.buildTime = read('build-time.json') as CatalogBuildTime;
  if (files['changelog.yaml'] !== undefined) catalog.changelog = read('changelog.yaml') as CatalogChangelog;
  return catalog;
}
