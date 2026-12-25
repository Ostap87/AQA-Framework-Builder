import { join } from 'node:path';
import type { Catalog, Language } from '@fb/engine';
import { readCatalogs } from '../vite/catalogs.ts';

/** Every catalog as the app gets it (the JSON files of the build), in the language picker's order. */
export const bundledCatalogs: readonly Catalog[] = readCatalogs(join(import.meta.dirname, '..', '..', '..', 'catalog')).map(
  ({ json }) => JSON.parse(json) as Catalog,
);

/** The catalog of `language`, or `undefined` when the app has none. */
export function bundledCatalogFor(language: Language): Catalog | undefined {
  return bundledCatalogs.find((c) => c.language === language);
}

/** The Java catalog (the default language). */
export const bundledCatalog: Catalog = bundledCatalogFor('java')!;
