import { readdir, readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { parse } from 'yaml';
import type { Catalog, CatalogSchemas, Option, Step } from '@fb/engine';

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

/** Reads the option and step JSON Schemas from `<dir>/schema/`. */
export async function loadSchemas(dir: string): Promise<CatalogSchemas> {
  const [option, step] = await Promise.all([
    readJson<object>(join(dir, 'schema', 'option.schema.json')),
    readJson<object>(join(dir, 'schema', 'step.schema.json')),
  ]);
  return { option, step };
}

/**
 * Loads a language catalog from disk: `catalog.json`, `steps/*.yaml` and `options/**\/*.yaml`.
 * Steps are returned in `order`; no validation happens here (use `validateCatalog`).
 */
export async function loadCatalogFromDir(dir: string): Promise<Catalog> {
  const meta = await readJson<Pick<Catalog, 'catalogVersion' | 'language'>>(join(dir, 'catalog.json'));
  const stepFiles = await listYaml(join(dir, 'steps'), false);
  const optionFiles = await listYaml(join(dir, 'options'), true);
  const steps = await Promise.all(stepFiles.map((f) => readYaml<Step>(f)));
  const options = await Promise.all(optionFiles.map((f) => readYaml<Option>(f)));
  steps.sort((a, b) => a.order - b.order);
  return { catalogVersion: meta.catalogVersion, language: meta.language, steps, options };
}
