import type { Catalog, I18n, Selection } from '@fb/engine';
import { uiMessage } from '../i18n/ui.ts';
import type { UiKey } from '../i18n/ui.ts';
import { sanitize } from './sanitize.ts';

export const EXPORT_FORMAT = 'aqa-framework-builder/selection';
export const EXPORT_FORMAT_VERSION = 1;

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

const fail = (key: UiKey): ImportResult => ({ ok: false, error: uiMessage(key) });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Turns an already parsed value (envelope or bare selection) into a sanitized selection.
 * Shared by JSON import and share links; never throws.
 */
export function selectionFromValue(value: unknown, catalog: Catalog): ImportResult {
  if (!isRecord(value)) return fail('error.import.notSelection');
  let candidate: unknown = value;
  const isEnvelope = 'format' in value || ('selection' in value && !('choices' in value));
  if (isEnvelope) {
    if (value['format'] !== EXPORT_FORMAT) return fail('error.import.unsupportedFormat');
    const version = value['formatVersion'];
    if (typeof version !== 'number' || version > EXPORT_FORMAT_VERSION) return fail('error.import.unsupportedFormat');
    candidate = value['selection'];
  }
  if (!isRecord(candidate) || !isRecord(candidate['choices'])) return fail('error.import.notSelection');
  try {
    const { selection, dropped } = sanitize(catalog, candidate as unknown as Selection);
    return { ok: true, selection, dropped };
  } catch {
    return fail('error.import.notSelection');
  }
}

/** Accepts the export envelope or a bare `Selection`; a leading UTF-8 BOM is ignored. */
export function importJson(text: string, catalog: Catalog): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return fail('error.import.invalidJson');
  }
  return selectionFromValue(parsed, catalog);
}
