import { changelogSince, compareCatalogVersions, optionsChangedSince } from '@fb/engine';
import type { Catalog, OptionId, Selection } from '@fb/engine';

/** What changed in the catalog since an imported file was made (plan 5b R-C7). */
export interface CatalogUpdate {
  /** The catalog version the file was made with. */
  from: string;
  /** The app's catalog version. */
  to: string;
  /** Catalog releases after `from`. */
  releases: number;
  /** The file's chosen options that those releases changed or removed. */
  options: { id: OptionId; name: string; removed: boolean }[];
}

const VERSION = /^\d+(\.\d+)*$/;

/** Every option id the (not yet sanitized) selection chooses, in step order of the file. */
function chosenIds(selection: Selection): OptionId[] {
  const choices: unknown = selection.choices;
  if (typeof choices !== 'object' || choices === null) return [];
  return Object.values(choices).flatMap((ids: unknown) => (Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []));
}

/**
 * The update notice for a file made with catalog `fileVersion`; `undefined` when the version is missing, not a catalog
 * version, not older than the app's catalog or the catalog has no changelog.
 */
export function catalogUpdate(catalog: Catalog, fileVersion: string | undefined, selection: Selection): CatalogUpdate | undefined {
  if (catalog.changelog === undefined || fileVersion === undefined || !VERSION.test(fileVersion)) return undefined;
  if (compareCatalogVersions(fileVersion, catalog.catalogVersion) >= 0) return undefined;
  return {
    from: fileVersion,
    to: catalog.catalogVersion,
    releases: changelogSince(catalog.changelog, fileVersion).length,
    options: optionsChangedSince(catalog.changelog, fileVersion, chosenIds(selection)),
  };
}
