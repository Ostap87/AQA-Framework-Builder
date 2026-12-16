import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolve, selectionLanguage } from '@fb/engine';
import type { Catalog, Language } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { buildZip } from '../src/model/build.ts';
import { readCombo } from '../../../harness/combo.mjs';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');
// Every harness combo: the Java ones, since plan 7a the TypeScript ones (`ts-*.json`, `"language": "typescript"`) and,
// since plan 9a, the Python ones (`py-*.json`, `"language": "python"`).
const combos = readdirSync(COMBOS)
  .filter((name) => name.endsWith('.json'))
  .sort();
// Plan 9a: catalog/python and templates/python come with streams B and C; until the streams are merged the Python combos
// have nothing to compare and are skipped. Integration removes this guard.
const comparable = combos.filter((name) =>
  existsSync(join(ROOT, 'catalog', selectionLanguage(readCombo(join(COMBOS, name)).selection))),
);
const pending = combos.filter((name) => !comparable.includes(name));

/** The disk catalog of each language, read once. */
const diskCatalogs = new Map<Language, Promise<Catalog>>();
function diskCatalog(language: Language): Promise<Catalog> {
  let catalog = diskCatalogs.get(language);
  if (catalog === undefined) diskCatalogs.set(language, (catalog = loadCatalogFromDir(join(ROOT, 'catalog', language))));
  return catalog;
}

describe('buildZip', () => {
  it('has harness combos to compare, Java, TypeScript and Python', () => {
    const languages = combos.map((name) => selectionLanguage(readCombo(join(COMBOS, name)).selection));
    expect(languages.filter((l) => l === 'java').length).toBeGreaterThan(0);
    expect(languages.filter((l) => l === 'typescript').length).toBeGreaterThan(0);
    expect(languages.filter((l) => l === 'python').length).toBeGreaterThan(0);
  });

  it.skip.each(pending)('produces the same bytes as the disk sources for %s (no catalog in this branch yet)', () => {});

  it.each(comparable)('produces the same bytes as the disk sources for %s', async (name) => {
    // Without the harness-only `expect` block: the selection the harness generates from.
    const { selection } = readCombo(join(COMBOS, name));
    // The CLI's sources for the selection's language (absent: Java); `buildZip` picks the bundled ones the same way.
    const language = selectionLanguage(selection);
    const catalog = await diskCatalog(language);
    const templates = fsTemplateSource(join(ROOT, 'templates', language));
    const tree = generate(resolve(catalog, selection), templates, { generatorVersion: GENERATOR_VERSION });
    // The recorded selection is the user's, never the harness expectations.
    expect(String(tree.get('framework-builder.json')?.content)).not.toContain('"expect"');
    const expected = await toZip(tree, selection.project.artifactId);
    const actual = await buildZip(selection);
    expect(Buffer.from(actual).equals(Buffer.from(expected))).toBe(true);
  });
});
