import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve, selectionLanguage } from '@fb/engine';
import type { Catalog, Language, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { bundledCatalogFor } from './bundled-catalogs.ts';
import { buildZip } from '../src/model/build.ts';
import { readCombo } from '../../../harness/combo.mjs';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');
// Every harness combo: the Java ones, since plan 7a the TypeScript ones (`ts-*.json`, `"language": "typescript"`) and,
// since plan 9a, the Python ones (`py-*.json`, `"language": "python"`).
const combos = readdirSync(COMBOS)
  .filter((name) => name.endsWith('.json'))
  .sort();

/** The disk catalog of each language, read once. */
const diskCatalogs = new Map<Language, Promise<Catalog>>();
function diskCatalog(language: Language): Promise<Catalog> {
  let catalog = diskCatalogs.get(language);
  if (catalog === undefined) diskCatalogs.set(language, (catalog = loadCatalogFromDir(join(ROOT, 'catalog', language))));
  return catalog;
}

/** The selection of every combo (without the harness-only `expect` block), read once: reading them per test was slow under load. */
const selections = new Map<string, Selection>();

describe('buildZip', () => {
  beforeAll(() => {
    for (const name of combos) selections.set(name, readCombo(join(COMBOS, name)).selection as Selection);
  }, 60_000);

  it('has harness combos to compare, Java, TypeScript and Python', () => {
    const languages = combos.map((name) => selectionLanguage(selections.get(name)!));
    expect(languages.filter((l) => l === 'java').length).toBeGreaterThan(0);
    expect(languages.filter((l) => l === 'typescript').length).toBeGreaterThan(0);
    expect(languages.filter((l) => l === 'python').length).toBeGreaterThan(0);
  });

  it.each(combos)('produces the same bytes as the disk sources for %s', async (name) => {
    // Without the harness-only `expect` block: the selection the harness generates from.
    const selection = selections.get(name)!;
    // The CLI's sources for the selection's language (absent: Java); `buildZip` gets the catalog file of the app.
    const language = selectionLanguage(selection);
    const catalog = await diskCatalog(language);
    const templates = fsTemplateSource(join(ROOT, 'templates', language));
    const tree = generate(resolve(catalog, selection), templates, { generatorVersion: GENERATOR_VERSION });
    // The recorded selection is the user's, never the harness expectations.
    expect(String(tree.get('framework-builder.json')?.content)).not.toContain('"expect"');
    const expected = await toZip(tree, selection.project.artifactId);
    const actual = await buildZip(selection, bundledCatalogFor(language)!);
    expect(Buffer.from(actual).equals(Buffer.from(expected))).toBe(true);
    // Generating and zipping a large combo twice takes seconds when the whole suite runs in parallel.
  }, 30_000);
});
