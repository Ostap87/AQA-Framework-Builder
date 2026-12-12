import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { parse } from 'yaml';
import type { Catalog, CatalogBuildTime, CatalogChangelog, CatalogMetrics, CatalogSchemas, Option, Preset, Starter, Step } from '@fb/engine';

/** Lists `*.yaml` files under `dir` (recursively if asked), sorted by relative path for stable output. */
async function listYaml(dir: string, recursive: boolean): Promise<string[]> {
  const names = await readdir(dir, { recursive });
  return names
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => name.split(sep).join('/'))
    .sort()
    .map((name) => join(dir, name));
}

async function readYaml<T>(file: string): Promise<T> {
  return parse(await readFile(file, 'utf8')) as T;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

/** Lists `*.json` files directly in `dir`, sorted by name; none when the folder does not exist. */
async function listJson(dir: string): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => join(dir, name));
}

/** Lists `*.yaml` files directly in `dir`, sorted by name; none when the folder does not exist. */
async function listPresetYaml(dir: string): Promise<string[]> {
  try {
    return await listYaml(dir, false);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** Reads a YAML file, or returns `undefined` when it does not exist. */
async function readOptionalYaml<T>(file: string): Promise<T | undefined> {
  try {
    return await readYaml<T>(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Reads a JSON file, or returns `undefined` when it does not exist. */
async function readOptionalJson<T>(file: string): Promise<T | undefined> {
  try {
    return await readJson<T>(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * Reads the option, step, starter, preset, metrics, build-time and changelog JSON Schemas from `<dir>/schema/`, and
 * `catalog.schema.json` when present (plan 5c).
 */
export async function loadSchemas(dir: string): Promise<CatalogSchemas> {
  const [option, step, starter, preset, metrics, buildTime, changelog, catalog] = await Promise.all([
    readJson<object>(join(dir, 'schema', 'option.schema.json')),
    readJson<object>(join(dir, 'schema', 'step.schema.json')),
    readJson<object>(join(dir, 'schema', 'starter.schema.json')),
    readJson<object>(join(dir, 'schema', 'preset.schema.json')),
    readJson<object>(join(dir, 'schema', 'metrics.schema.json')),
    readJson<object>(join(dir, 'schema', 'build-time.schema.json')),
    readJson<object>(join(dir, 'schema', 'changelog.schema.json')),
    readOptionalJson<object>(join(dir, 'schema', 'catalog.schema.json')),
  ]);
  const schemas: CatalogSchemas = { option, step, starter, preset, metrics, buildTime, changelog };
  if (catalog !== undefined) schemas.catalog = catalog;
  return schemas;
}

/**
 * Reads every option file under `<dir>/options/` with its text, for tools that edit the catalog in place (the
 * freshness bot); `path` is relative to `dir` with `/` separators, files are sorted by path.
 */
export async function loadOptionFiles(dir: string): Promise<{ path: string; text: string; option: Option }[]> {
  const files = await listYaml(join(dir, 'options'), true);
  return Promise.all(
    files.map(async (file) => {
      const text = await readFile(file, 'utf8');
      return { path: relative(dir, file).split(sep).join('/'), text, option: parse(text) as Option };
    }),
  );
}

/**
 * Loads a language catalog from disk: `catalog.json` (with the optional `title`, `order`, `structures` of plan 7a), `steps/*.yaml`, `options/**\/*.yaml`, `starters/*.json`,
 * `presets/*.yaml` (plan 3l) and the optional `metrics.json`, `build-time.json` and `changelog.yaml` (plan 5b). Steps, starters and presets are
 * returned in `order`; no validation happens here
 * (use `validateCatalog`).
 */
export async function loadCatalogFromDir(dir: string): Promise<Catalog> {
  const meta = await readJson<Pick<Catalog, 'catalogVersion' | 'language' | 'title' | 'order' | 'structures'>>(join(dir, 'catalog.json'));
  const stepFiles = await listYaml(join(dir, 'steps'), false);
  const optionFiles = await listYaml(join(dir, 'options'), true);
  const steps = await Promise.all(stepFiles.map((f) => readYaml<Step>(f)));
  const options = await Promise.all(optionFiles.map((f) => readYaml<Option>(f)));
  const starters = await Promise.all((await listJson(join(dir, 'starters'))).map((f) => readJson<Starter>(f)));
  const presets = await Promise.all((await listPresetYaml(join(dir, 'presets'))).map((f) => readYaml<Preset>(f)));
  steps.sort((a, b) => a.order - b.order);
  starters.sort((a, b) => a.order - b.order);
  presets.sort((a, b) => a.order - b.order);
  const catalog: Catalog = { catalogVersion: meta.catalogVersion, language: meta.language, steps, options, starters, presets };
  // Plan 7a: the language picker's title and position, and the structures the language supports (all optional).
  if (meta.title !== undefined) catalog.title = meta.title;
  if (meta.order !== undefined) catalog.order = meta.order;
  if (meta.structures !== undefined) catalog.structures = meta.structures;
  const metrics = await readOptionalJson<CatalogMetrics>(join(dir, 'metrics.json'));
  const buildTime = await readOptionalJson<CatalogBuildTime>(join(dir, 'build-time.json'));
  if (metrics !== undefined) catalog.metrics = metrics;
  if (buildTime !== undefined) catalog.buildTime = buildTime;
  const changelog = await readOptionalYaml<CatalogChangelog>(join(dir, 'changelog.yaml'));
  if (changelog !== undefined) catalog.changelog = changelog;
  return catalog;
}
