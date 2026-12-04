import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION } from '@fb/generator';
import { bundledTemplates } from '../data/template-bundle.ts';

/**
 * Paths of the files Build would produce. Loaded with `import()` together with the generator and the
 * template bundle, so they stay out of the initial chunk. Throws what `resolve`/`generate` throw.
 */
export function previewPaths(catalog: Catalog, selection: Selection): string[] {
  return [...generate(resolve(catalog, selection), bundledTemplates, { generatorVersion: GENERATOR_VERSION }).keys()];
}
