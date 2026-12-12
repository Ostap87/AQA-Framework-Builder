import { resolve, selectionLanguage } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { bundledCatalogFor } from '../data/catalog-bundle.ts';
import { bundledTemplatesFor } from '../data/template-bundle.ts';

/**
 * Generates the project for `selection` from the catalog (by default the bundled catalog of the selection's language,
 * Java when it has none) and the bundled templates of that catalog's language, and packs it as a ZIP.
 */
export async function buildZip(selection: Selection, catalog?: Catalog): Promise<Uint8Array> {
  catalog ??= bundledCatalogFor(selectionLanguage(selection));
  if (catalog === undefined) throw new Error(`No catalog is bundled for the language "${selectionLanguage(selection)}".`);
  const tree = generate(resolve(catalog, selection), bundledTemplatesFor(catalog.language), { generatorVersion: GENERATOR_VERSION });
  return toZip(tree, selection.project.artifactId);
}
