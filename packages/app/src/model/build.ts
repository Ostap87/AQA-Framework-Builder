import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';

import { bundledTemplatesFor } from '../data/template-bundle.ts';

/**
 * Generates the project for `selection` from the catalog and the bundled templates of that catalog's language, and packs
 * it as a ZIP.
 */
export async function buildZip(selection: Selection, catalog: Catalog): Promise<Uint8Array> {
  const tree = generate(resolve(catalog, selection), bundledTemplatesFor(catalog.language), { generatorVersion: GENERATOR_VERSION });
  return toZip(tree, selection.project.artifactId);
}
