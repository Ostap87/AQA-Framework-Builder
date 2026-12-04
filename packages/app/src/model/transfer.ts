import {
  parseSelectionDocument,
  parseSelectionValue,
  SELECTION_FILE_ERRORS,
  SELECTION_FORMAT,
  SELECTION_FORMAT_VERSION,
} from '@fb/engine';
import type { Catalog, I18n, Selection, SelectionDocumentResult } from '@fb/engine';
import { sanitize } from './sanitize.ts';

export const EXPORT_FORMAT = SELECTION_FORMAT;
export const EXPORT_FORMAT_VERSION = SELECTION_FORMAT_VERSION;

export type ImportResult =
  | { ok: true; selection: Selection; dropped: string[] }
  | { ok: false; error: I18n };

export function exportJson(selection: Selection, catalogVersion: string): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, formatVersion: EXPORT_FORMAT_VERSION, catalogVersion, selection },
    null,
    2,
  );
}

/** Sanitizes a shape-checked selection against the catalog; never throws. */
function sanitized(parsed: SelectionDocumentResult, catalog: Catalog): ImportResult {
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    const { selection, dropped } = sanitize(catalog, parsed.selection);
    return { ok: true, selection, dropped };
  } catch {
    return { ok: false, error: SELECTION_FILE_ERRORS.NOT_SELECTION };
  }
}

/**
 * Turns an already parsed value (envelope, bare selection or `framework-builder.json` stamp) into a
 * sanitized selection. Used by share links; never throws.
 */
export function selectionFromValue(value: unknown, catalog: Catalog): ImportResult {
  return sanitized(parseSelectionValue(value), catalog);
}

/**
 * Reads an imported file with the same parser as the CLI (`parseSelectionDocument`: envelope, bare
 * selection or `framework-builder.json`; a leading UTF-8 BOM is ignored), then sanitizes it. Never throws.
 */
export function importJson(text: string, catalog: Catalog): ImportResult {
  return sanitized(parseSelectionDocument(text), catalog);
}
