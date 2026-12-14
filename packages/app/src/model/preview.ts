import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION } from '@fb/generator';
import { bundledTemplatesFor } from '../data/template-bundle.ts';

/**
 * Paths of the files Build would produce, from the templates of the catalog's language. Loaded with `import()` together
 * with the generator and the template bundle, so they stay out of the initial chunk. Throws what `resolve`/`generate` throw.
 */
export function previewPaths(catalog: Catalog, selection: Selection): string[] {
  return [...generate(resolve(catalog, selection), bundledTemplatesFor(catalog.language), { generatorVersion: GENERATOR_VERSION }).keys()];
}
