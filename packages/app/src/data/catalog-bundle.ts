import { parse } from 'yaml';
import type { Catalog, CatalogBuildTime, CatalogChangelog, CatalogMetrics, Language, Option, Preset, Starter, Step } from '@fb/engine';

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

const CATALOG_ROOT = '../../../../catalog/';

// Every language catalog (`catalog/<language>/`, plan 7a); `schema/*.json` is matched too and ignored by `catalogFromFiles`.
const rawFiles = import.meta.glob<string>('../../../../catalog/*/**/*.{yaml,json}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** File contents per catalog folder, keyed by the path relative to that folder (what `catalogFromFiles` takes). */
function filesByFolder(files: Record<string, string>): Map<string, Record<string, string>> {
  const byFolder = new Map<string, Record<string, string>>();
  for (const [path, content] of Object.entries(files)) {
    const relative = path.slice(CATALOG_ROOT.length);
    const slash = relative.indexOf('/');
    const folder = relative.slice(0, slash);
    let entry = byFolder.get(folder);
    if (entry === undefined) byFolder.set(folder, (entry = {}));
    entry[relative.slice(slash + 1)] = content;
  }
  return byFolder;
}

/**
 * Every catalog bundled into the app at build time, in the language picker's order (`catalog.json` `order`, then the
 * language id). One catalog per language folder.
 */
export const bundledCatalogs: readonly Catalog[] = [...filesByFolder(rawFiles).values()]
  .map((files) => catalogFromFiles(files))
  .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.language.localeCompare(b.language));

/** The bundled catalog of `language`, or `undefined` when the app has none. */
export function bundledCatalogFor(language: Language): Catalog | undefined {
  return bundledCatalogs.find((c) => c.language === language);
}

/** The Java catalog bundled into the app at build time (the default language; Java ZIPs are generated from it). */
export const bundledCatalog: Catalog = bundledCatalogFor('java')!;
