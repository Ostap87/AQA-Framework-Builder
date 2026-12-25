import {
  parseSelectionDocument,
  parseSelectionValue,
  SELECTION_FILE_ERRORS,
  SELECTION_FORMAT,
  SELECTION_FORMAT_VERSION,
  selectionLanguage,
} from '@fb/engine';
import type { I18n, Language, Selection, SelectionDocumentResult } from '@fb/engine';
import { catalogUpdate } from './catalog-update.ts';
import type { CatalogUpdate } from './catalog-update.ts';
import { catalogForSelection } from './languages.ts';
import type { Catalogs } from './languages.ts';
import { sanitize } from './sanitize.ts';

export const EXPORT_FORMAT = SELECTION_FORMAT;
export const EXPORT_FORMAT_VERSION = SELECTION_FORMAT_VERSION;

export type ImportResult =
  /** `selection` was sanitized against the catalog of its language (plan 7a): `selection.language`, absent = Java. */
  | { ok: true; selection: Selection; dropped: string[]; catalogUpdate?: CatalogUpdate }
  | { ok: false; error: I18n };

/** The export envelope; `selection.language` is there only for a non-Java selection (plan 7a R-T2). */
export function exportJson(selection: Selection, catalogVersion: string): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, formatVersion: EXPORT_FORMAT_VERSION, catalogVersion, selection },
    null,
    2,
  );
}

/**
 * Sanitizes a shape-checked selection against the catalog of its language (absent: Java); a language the app has no
 * catalog for is an error. Never throws.
 */
function sanitized(parsed: SelectionDocumentResult, catalogs: Catalogs): ImportResult {
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    const picked = catalogForSelection(catalogs, parsed.selection);
    if (!picked.ok) return picked;
    const { catalog } = picked;
    const { selection, dropped } = sanitize(catalog, parsed.selection);
    // An older file's catalog version tells what changed since (plan 5b R-C7); share links ignore it.
    const update = catalogUpdate(catalog, parsed.catalogVersion, parsed.selection);
    return { ok: true, selection, dropped, ...(update === undefined ? {} : { catalogUpdate: update }) };
  } catch {
    return { ok: false, error: SELECTION_FILE_ERRORS.NOT_SELECTION };
  }
}

/**
 * Turns an already parsed value (envelope, bare selection or `framework-builder.json` stamp) into a
 * sanitized selection. Used by share links; never throws.
 */
export function selectionFromValue(value: unknown, catalogs: Catalogs): ImportResult {
  return sanitized(parseSelectionValue(value), catalogs);
}

/** The programming language a parsed selection is for (absent: Java); `null` when it is no selection. */
function languageOf(parsed: SelectionDocumentResult): Language | null {
  return parsed.ok ? selectionLanguage(parsed.selection) : null;
}

/** The language of an imported file, known before its catalog is loaded (plan w1). */
export function documentLanguage(text: string): Language | null {
  return languageOf(parseSelectionDocument(text));
}

/** The same for an already parsed value (a share link). */
export function valueLanguage(value: unknown): Language | null {
  return languageOf(parseSelectionValue(value));
}

/**
 * Reads an imported file with the same parser as the CLI (`parseSelectionDocument`: envelope, bare
 * selection or `framework-builder.json`; a leading UTF-8 BOM is ignored), then sanitizes it. Never throws.
 */
export function importJson(text: string, catalogs: Catalogs): ImportResult {
  return sanitized(parseSelectionDocument(text), catalogs);
}
