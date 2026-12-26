import { selectionLanguage } from '@fb/engine';
import type { Catalog, Lang, Language } from '@fb/engine';
import { catalogForSelection, catalogList } from './languages.ts';
import type { Catalogs } from './languages.ts';
import { sanitize } from './sanitize.ts';
import { DEFAULT_LANG, visitedSteps } from './state.ts';
import type { AppState } from './state.ts';
import { MAX_UNDO } from './undo.ts';
import type { ReplacedState, UndoRecord } from './undo.ts';

/**
 * The wizard state of the current language (as before plan 7a: a state without `selection.language` is Java, so
 * progress saved by an older version opens unchanged).
 */
export const STORAGE_KEY = 'fb.state.v1';
/**
 * Plan 7a (R-T12): the last state of every language the user worked in, `{ "<language>": AppState }`, so switching the
 * language back brings that language's selection back.
 */
export const LANGUAGES_KEY = 'fb.languages.v1';

/**
 * Plan z2a: what share links, imports and restores replaced: a list of at most `MAX_UNDO` `UndoRecord`s, newest last,
 * present only while something can be brought back. A key of its own, because the two entries above are rewritten by the
 * very replacement it undoes.
 */
export const UNDO_KEY = 'fb.undo.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStorage = (): StorageLike | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // access can throw when storage is blocked
  }
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The per-language map as stored, or an empty one when nothing usable is there. */
function readLanguages(storage: StorageLike | undefined): Record<string, unknown> {
  try {
    const text = storage?.getItem(LANGUAGES_KEY);
    if (text === null || text === undefined) return {};
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Saves `state` as the current state and as the last state of its language. Best effort: private mode or a full quota
 * must not break the app. Returns whether both entries were written.
 */
export function save(state: AppState, storage: StorageLike | undefined = defaultStorage()): boolean {
  if (storage === undefined) return false;
  try {
    const text = JSON.stringify(state);
    storage.setItem(STORAGE_KEY, text);
    const languages = readLanguages(storage);
    languages[selectionLanguage(state.selection)] = state;
    storage.setItem(LANGUAGES_KEY, JSON.stringify(languages));
    return true;
  } catch {
    return false;
  }
}

/** A stored state (already parsed) made safe against `catalog`; `null` when its shape is wrong. */
function restore(catalog: Catalog, parsed: unknown, fallbackLang: Lang): { state: AppState; dropped: string[] } | null {
  if (!isRecord(parsed) || !isRecord(parsed['selection'])) return null;

  const { selection, dropped } = sanitize(catalog, parsed['selection'] as never);
  const lang: Lang = parsed['lang'] === 'en' || parsed['lang'] === 'uk' ? parsed['lang'] : fallbackLang;
  const idx = parsed['stepIndex'];
  const stepIndex = typeof idx === 'number' && Number.isFinite(idx) ? Math.min(Math.max(Math.trunc(idx), 0), catalog.steps.length) : 0;
  const t = isRecord(parsed['touched']) ? parsed['touched'] : {};
  const touched = { artifactId: t['artifactId'] === true, basePackage: t['basePackage'] === true };
  // Only ids still selected under a domain count as preset-added; state saved before plan 3l has none.
  const chosen = new Set(Object.values(selection.choices).flat());
  const rawAdded = selection.preset !== undefined && Array.isArray(parsed['presetAdded']) ? parsed['presetAdded'] : [];
  const presetAdded = rawAdded.filter((id): id is string => typeof id === 'string' && chosen.has(id));
  const known = new Set(catalog.options.map((o) => o.id));
  const rawToggled = Array.isArray(parsed['userToggled']) ? parsed['userToggled'] : [];
  const userToggled = rawToggled.filter((id): id is string => typeof id === 'string' && known.has(id));
  // State saved before plan y4a has no list: the steps up to the saved one count as opened.
  const rawVisited: unknown = parsed['visited'];
  const visited = visitedSteps(
    catalog,
    Array.isArray(rawVisited) ? rawVisited : catalog.steps.slice(0, stepIndex).map((s) => s.id),
    stepIndex,
  );
  return { state: { selection, lang, stepIndex, touched, presetAdded, visited, ...(userToggled.length > 0 ? { userToggled } : {}) }, dropped };
}

/** The parsed value stored under `key`; `null` when there is none, it is not JSON or storage is blocked. */
function readJson(key: string, storage: StorageLike | undefined): unknown {
  try {
    return JSON.parse(storage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** The programming language of the stored state (absent: Java), known before its catalog is loaded; `null`: none (plan w1). */
export function storedLanguage(storage: StorageLike | undefined = defaultStorage()): string | null {
  return stateLanguage(readJson(STORAGE_KEY, storage));
}

/** The UI language of the stored state; `null` when there is none. */
export function storedLang(storage: StorageLike | undefined = defaultStorage()): Lang | null {
  const raw = readJson(STORAGE_KEY, storage);
  return isRecord(raw) && (raw['lang'] === 'en' || raw['lang'] === 'uk') ? raw['lang'] : null;
}

/** The programming language a stored state (already parsed) says it is of; `null` when it is no state. */
function stateLanguage(raw: unknown): string | null {
  if (!isRecord(raw) || !isRecord(raw['selection'])) return null;
  const language = raw['selection']['language'] ?? 'java';
  return typeof language === 'string' ? language : null;
}

/** A stored state made safe against the catalog of its language; `null` when it is no state or has no catalog. */
function readState(catalogs: Catalogs, raw: unknown, fallbackLang: Lang): { state: AppState; dropped: string[] } | null {
  if (!isRecord(raw) || !isRecord(raw['selection'])) return null;
  const picked = catalogForSelection(catalogList(catalogs), raw['selection']);
  return picked.ok ? restore(picked.catalog, raw, fallbackLang) : null;
}

/**
 * Like `load`, but also reports what had to be dropped from stale state. `fallbackLang` is used when
 * the saved state has no valid language (the app passes the browser-derived one). The saved selection's programming
 * language picks the catalog (absent: Java, as in state saved before plan 7a, with nothing reported); a language with
 * no catalog among `catalogs` counts as nothing stored.
 */
export function loadState(
  catalogs: Catalogs,
  storage: StorageLike | undefined = defaultStorage(),
  fallbackLang: Lang = DEFAULT_LANG,
): { state: AppState; dropped: string[] } | null {
  return readState(catalogs, readJson(STORAGE_KEY, storage), fallbackLang);
}

/** The saved state, or `null` when nothing usable is stored (missing, invalid JSON, wrong shape). */
export function load(catalogs: Catalogs, storage?: StorageLike): AppState | null {
  return (storage === undefined ? loadState(catalogs) : loadState(catalogs, storage))?.state ?? null;
}

/**
 * The last state saved for `catalog`'s language (plan 7a), sanitized against it, or `null` when there is none usable
 * (a stored entry whose selection belongs to another language is ignored).
 */
export function loadLanguageState(
  catalog: Catalog,
  storage: StorageLike | undefined = defaultStorage(),
  fallbackLang: Lang = DEFAULT_LANG,
): AppState | null {
  return readState(catalog, readLanguages(storage)[catalog.language], fallbackLang)?.state ?? null;
}

/**
 * The learning-mode preference (plan 5d) is stored on its own, outside `AppState`: it changes how the wizard explains
 * the steps, not the selection, so share links, export and restore never carry it.
 */
export const LEARNING_KEY = 'fb.learning.v1';

/** Whether learning mode was switched on or off; `null` when neither (or anything else) is stored. */
export function loadLearning(storage: StorageLike | undefined = defaultStorage()): boolean | null {
  try {
    const stored = storage?.getItem(LEARNING_KEY);
    return stored === 'on' ? true : stored === 'off' ? false : null;
  } catch {
    return null;
  }
}

/**
 * Whether anything is stored as the current state, readable or not: the user has been here before (plan y4a). False
 * when storage is blocked.
 */
export function hasStoredState(storage: StorageLike | undefined = defaultStorage()): boolean {
  try {
    return typeof storage?.getItem(STORAGE_KEY) === 'string';
  } catch {
    return false;
  }
}

/** Best effort, like `save`. */
export function saveLearning(on: boolean, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.setItem(LEARNING_KEY, on ? 'on' : 'off');
  } catch {
    // ignore
  }
}

/** The simple-mode preference (plan v5, R-U290): like learning mode, stored on its own and never in links or exports. */
export const SIMPLE_KEY = 'fb.simple.v1';

/** Off unless it was switched on. */
export function loadSimple(storage: StorageLike | undefined = defaultStorage()): boolean {
  try {
    return storage?.getItem(SIMPLE_KEY) === 'on';
  } catch {
    return false;
  }
}

/** Best effort, like `save`. */
export function saveSimple(on: boolean, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.setItem(SIMPLE_KEY, on ? 'on' : 'off');
  } catch {
    // ignore
  }
}

/** The current state as stored, with what the wizard reads from it (plan z2a); `null` when nothing usable is stored. */
export function storedState(
  catalogs: Catalogs,
  storage: StorageLike | undefined = defaultStorage(),
  fallbackLang: Lang = DEFAULT_LANG,
): ReplacedState | null {
  const raw = readJson(STORAGE_KEY, storage);
  const read = readState(catalogs, raw, fallbackLang);
  return read === null ? null : { stored: raw as AppState, state: read.state };
}

/** The saved entry of `catalog`'s language as stored; `null` when there is none the wizard could open. */
export function storedLanguageEntry(catalog: Catalog, storage: StorageLike | undefined = defaultStorage()): AppState | null {
  const raw = readLanguages(storage)[catalog.language];
  return readState(catalog, raw, DEFAULT_LANG) === null ? null : (raw as AppState);
}

/** An undo record made safe against the catalogs: what bringing it back writes, and what had to be dropped. */
export interface OpenedRecord {
  state: AppState;
  languages: Record<string, AppState | null>;
  dropped: string[];
}

/** Reads one stored record: entries of languages without a catalog are ignored; `null` for any other malformed part. */
export function openRecord(catalogs: Catalogs, raw: unknown, fallbackLang: Lang = DEFAULT_LANG): OpenedRecord | null {
  if (!isRecord(raw) || !isRecord(raw['languages'])) return null;
  if (raw['applied'] !== null && typeof raw['applied'] !== 'string') return null;
  const read = readState(catalogs, raw['state'], fallbackLang);
  if (read === null) return null;
  const opened: OpenedRecord = { state: read.state, languages: {}, dropped: [...read.dropped] };
  for (const catalog of catalogList(catalogs)) {
    if (!Object.hasOwn(raw['languages'], catalog.language)) continue;
    const entry = raw['languages'][catalog.language];
    if (entry === null) {
      opened.languages[catalog.language] = null;
      continue;
    }
    const readEntry = readState(catalog, entry, fallbackLang);
    if (readEntry === null) return null;
    opened.languages[catalog.language] = readEntry.state;
    opened.dropped.push(...readEntry.dropped);
  }
  return opened;
}

/** The languages a record holds selections of: the ones whose catalogs bringing it back needs (plan w1). */
export function recordLanguages(record: UndoRecord): string[] {
  return [...new Set([stateLanguage(record.state) ?? 'java', ...Object.keys(record.languages)])];
}

/**
 * A stored record of a language whose catalog is not loaded: only its shape can be checked now, the rest when it is
 * brought back. `null` when it is malformed; `languages` keeps the entries of `known` languages.
 */
function unopened(raw: unknown, known: readonly string[]): Pick<OpenedRecord, 'languages'> | null {
  if (!isRecord(raw) || !isRecord(raw['languages'])) return null;
  if (raw['applied'] !== null && typeof raw['applied'] !== 'string') return null;
  if (!known.includes(stateLanguage(raw['state']) ?? '')) return null;
  const entries = Object.entries(raw['languages']).filter(([language]) => known.includes(language));
  if (entries.some(([language, entry]) => entry !== null && stateLanguage(entry) !== language)) return null;
  return { languages: Object.fromEntries(entries) as OpenedRecord['languages'] };
}

/** The undo stack of this tab. */
export interface UndoStack {
  /** Newest last. */
  records: readonly UndoRecord[];
  /** The text under `UNDO_KEY` when the stack was read or written: another text means another tab changed it. */
  text: string | null;
  /** Not every record could be written: the oldest ones, or all, live in this tab's memory only. */
  volatile: boolean;
}

/** The raw text under `UNDO_KEY`; `null` when there is none or storage is blocked. */
export function undoText(storage: StorageLike | undefined = defaultStorage()): string | null {
  try {
    return storage?.getItem(UNDO_KEY) ?? null;
  } catch {
    return null;
  }
}

/** A short text for `text`, not unique by itself. */
const hash = (text: string): string => {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return `h${(h >>> 0).toString(36)}`;
};

/**
 * The ids of the stored records, by position. A record without a usable one gets an id derived from its state and
 * entries, so every tab and every read gives it the same; a repeated id is made distinct in the order of the stack.
 */
function storedIds(raw: unknown): string[] {
  const seen = new Set<string>();
  for (const value of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const { id: stored, state, languages } = isRecord(value) ? value : {};
    let id = typeof stored === 'string' && stored !== '' ? stored : hash(JSON.stringify([state, languages]));
    while (seen.has(id)) id += '+';
    seen.add(id);
  }
  return [...seen];
}

/**
 * The stored undo stack without its malformed records. Writes nothing: an unreadable value may be a newer build's.
 * `known`: every language the app offers; a record of one whose catalog is not loaded yet stays on the stack (plan w1).
 */
export function loadUndo(
  catalogs: Catalogs,
  storage: StorageLike | undefined = defaultStorage(),
  known: readonly Language[] = [],
): UndoStack {
  const loaded = catalogList(catalogs).map((c) => c.language as string);
  const waits = (value: unknown) =>
    isRecord(value) &&
    isRecord(value['languages']) &&
    recordLanguages(value as unknown as UndoRecord).some((l) => !loaded.includes(l) && known.includes(l as Language));
  const raw = readJson(UNDO_KEY, storage);
  const records: UndoRecord[] = [];
  const ids = storedIds(raw);
  for (const [i, value] of (Array.isArray(raw) ? (raw as unknown[]) : []).entries()) {
    const opened = waits(value) ? unopened(value, known) : openRecord(catalogs, value);
    if (opened === null) continue;
    const { state, languages, applied } = value as UndoRecord;
    const entries = Object.keys(opened.languages).map((language) => [language, languages[language]!] as const);
    records.push({ id: ids[i]!, state, languages: Object.fromEntries(entries), applied });
  }
  return { records: records.slice(-MAX_UNDO), text: undoText(storage), volatile: false };
}

/**
 * Saves the stack (an empty one removes the key). When it does not fit, the oldest records are left out of storage one
 * by one; when nothing can be written, what is stored stays as it is. The returned stack keeps every record; it is
 * `volatile` when some are not stored.
 */
export function saveUndo(records: readonly UndoRecord[], storage: StorageLike | undefined = defaultStorage()): UndoStack {
  if (records.length === 0) {
    try {
      storage?.removeItem(UNDO_KEY);
    } catch {
      // ignore
    }
  }
  for (let from = 0; storage !== undefined && from < records.length; from++) {
    const text = JSON.stringify(records.slice(from));
    try {
      storage.setItem(UNDO_KEY, text);
      return { records, text, volatile: from > 0 };
    } catch {
      // try without the oldest record
    }
  }
  return { records, text: undoText(storage), volatile: records.length > 0 };
}

/** Whether storage takes writes at all: rewriting a value it holds needs no room. No other key is tried. */
function acceptsWrites(storage: StorageLike): boolean {
  return [STORAGE_KEY, LANGUAGES_KEY, UNDO_KEY, LEARNING_KEY].some((key) => {
    try {
      const text = storage.getItem(key);
      if (text === null) return false;
      storage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Writes a restored state and the entries of other languages (`null` removes one): everything or, when a write fails,
 * nothing (`failed`). `needed` (the record being restored and the one of what it replaces) is stored first, next to every
 * stored one of `records`: no record leaves storage to make room, and the replaced work is never in memory only. The
 * caller saves the new, smaller stack afterwards. With `blocked` storage (also one that accepts no write at all) nothing
 * is written either, and the caller keeps the state in memory.
 */
export function restoreStored(
  state: AppState,
  entries: Readonly<Record<string, AppState | null>>,
  records: readonly UndoRecord[],
  needed: readonly UndoRecord[],
  storage: StorageLike | undefined = defaultStorage(),
): 'written' | 'blocked' | 'failed' {
  if (storage === undefined) return 'blocked';
  const undone: (() => void)[] = [];
  const write = (key: string, text: string) => {
    const before = storage.getItem(key);
    storage.setItem(key, text);
    undone.push(() => (before === null ? storage.removeItem(key) : storage.setItem(key, before)));
  };
  try {
    if (needed.length > 0) {
      const ids = new Set(storedIds(readJson(UNDO_KEY, storage)));
      const kept = records.filter((record) => ids.has(record.id) || needed.includes(record));
      write(UNDO_KEY, JSON.stringify([...kept, ...needed.filter((record) => !kept.includes(record))]));
    }
    const languages = readLanguages(storage);
    for (const [language, entry] of Object.entries(entries)) {
      if (entry === null) delete languages[language];
      else languages[language] = entry;
    }
    languages[selectionLanguage(state.selection)] = state;
    write(LANGUAGES_KEY, JSON.stringify(languages));
    write(STORAGE_KEY, JSON.stringify(state));
    return 'written';
  } catch {
    // In reverse order storage passes through the same contents as before, which all fitted.
    for (const undo of undone.reverse()) {
      try {
        undo();
      } catch {
        // Another tab took the room: the stack that stays holds at least the records it held before.
        break;
      }
    }
    return acceptsWrites(storage) ? 'failed' : 'blocked';
  }
}
