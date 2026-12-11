import type { I18n, Selection } from './types.ts';

/** `format` of the JSON file the wizard exports. */
export const SELECTION_FORMAT = 'aqa-framework-builder/selection';
/** The only `formatVersion` this build reads and writes. */
export const SELECTION_FORMAT_VERSION = 1;

export type SelectionDocumentError = 'INVALID_JSON' | 'UNSUPPORTED_FORMAT' | 'NOT_SELECTION';

/** Which kind of document the selection came from. */
export type SelectionDocumentKind = 'envelope' | 'bare' | 'stamp';

/**
 * `selection` is only shape-checked (an object with `project` and an object `choices`); its content
 * is not validated here. Callers validate it (`resolve`) or repair it (the app's `sanitize`).
 */
export type SelectionDocumentResult =
  | { ok: true; kind: SelectionDocumentKind; selection: Selection; catalogVersion?: string }
  | { ok: false; code: SelectionDocumentError; error: I18n };

/** Bilingual message for each error code. */
export const SELECTION_FILE_ERRORS: Readonly<Record<SelectionDocumentError, I18n>> = {
  INVALID_JSON: {
    en: 'The file is not valid JSON.',
    uk: 'Файл не є коректним JSON.',
  },
  UNSUPPORTED_FORMAT: {
    en: `The file has an unsupported format or format version (expected "${SELECTION_FORMAT}", version ${SELECTION_FORMAT_VERSION}).`,
    uk: `Файл має непідтримуваний формат або версію формату (очікується "${SELECTION_FORMAT}", версія ${SELECTION_FORMAT_VERSION}).`,
  },
  NOT_SELECTION: {
    en: 'The file does not contain a framework selection (expected an object with "project" and "choices").',
    uk: 'У файлі немає вибору фреймворку (очікується об’єкт із полями "project" і "choices").',
  },
};

const fail = (code: SelectionDocumentError): SelectionDocumentResult => ({ ok: false, code, error: SELECTION_FILE_ERRORS[code] });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isBareSelection = (v: unknown): v is Record<string, unknown> =>
  isRecord(v) && 'project' in v && isRecord(v['choices']);

/**
 * Reads the already parsed content of a selection file. Accepted shapes:
 * - the export envelope `{ format, formatVersion: 1, catalogVersion, selection }`;
 * - a bare `Selection` (an object with `project` and `choices`);
 * - a generated project's `framework-builder.json` stamp `{ generatorVersion, catalogVersion, selection }`.
 * Never throws.
 */
export function parseSelectionValue(value: unknown): SelectionDocumentResult {
  if (!isRecord(value)) return fail('NOT_SELECTION');
  let candidate: unknown;
  let kind: SelectionDocumentKind;
  if ('format' in value) {
    if (value['format'] !== SELECTION_FORMAT || value['formatVersion'] !== SELECTION_FORMAT_VERSION) {
      return fail('UNSUPPORTED_FORMAT');
    }
    candidate = value['selection'];
    kind = 'envelope';
  } else if (typeof value['generatorVersion'] === 'string' && 'selection' in value) {
    candidate = value['selection'];
    kind = 'stamp';
  } else {
    candidate = value;
    kind = 'bare';
  }
  if (!isBareSelection(candidate)) return fail('NOT_SELECTION');
  // The catalog the envelope or stamp was made with (plan 5b): the app tells what changed since.
  const catalogVersion = kind !== 'bare' && typeof value['catalogVersion'] === 'string' ? value['catalogVersion'] : undefined;
  return { ok: true, kind, selection: candidate as unknown as Selection, ...(catalogVersion === undefined ? {} : { catalogVersion }) };
}

/** Parses the text of a selection document (see `parseSelectionValue`); a leading UTF-8 BOM is ignored. Never throws. */
export function parseSelectionDocument(text: string): SelectionDocumentResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return fail('INVALID_JSON');
  }
  return parseSelectionValue(parsed);
}
