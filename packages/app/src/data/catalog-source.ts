import entries from 'virtual:catalogs';
import { fetchSource } from '../model/catalog-source.ts';

/** The catalogs of this build, one file per language. */
export const catalogSource = fetchSource(entries);
