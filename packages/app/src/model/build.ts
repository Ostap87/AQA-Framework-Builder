import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { bundledCatalog } from '../data/catalog-bundle.ts';
import { bundledTemplates } from '../data/template-bundle.ts';

/** Generates the project for `selection` from the catalog (bundled by default) and the bundled templates and packs it as a ZIP. */
export async function buildZip(selection: Selection, catalog: Catalog = bundledCatalog): Promise<Uint8Array> {
  const tree = generate(resolve(catalog, selection), bundledTemplates, { generatorVersion: GENERATOR_VERSION });
  return toZip(tree, selection.project.artifactId);
}
