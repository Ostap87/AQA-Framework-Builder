import { selectionLanguage } from '@fb/engine';
import type { Catalog, Lang, Language } from '@fb/engine';
import { catalogForSelection, catalogList } from './languages.ts';
import type { Catalogs } from './languages.ts';
import { sanitize } from './sanitize.ts';
import { DEFAULT_LANG, visitedSteps } from './state.ts';
import type { AppState } from './state.ts';
import type { UndoRecord } from './undo.ts';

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
 * Plan z2a: what a share link or an import replaced (`UndoRecord`), present only while it can be brought back. A key of
 * its own, because the two entries above are rewritten by the very replacement it undoes.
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
 * must not break the app.
 */
export function save(state: AppState, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    const text = JSON.stringify(state);
    storage?.setItem(STORAGE_KEY, text);
    const languages = readLanguages(storage);
    languages[selectionLanguage(state.selection)] = state;
    storage?.setItem(LANGUAGES_KEY, JSON.stringify(languages));
  } catch {
    // ignore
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
  // State saved before plan y4a has no list: the steps up to the saved one count as opened.
  const rawVisited: unknown = parsed['visited'];
  const visited = visitedSteps(
    catalog,
    Array.isArray(rawVisited) ? rawVisited : catalog.steps.slice(0, stepIndex).map((s) => s.id),
    stepIndex,
  );
  return { state: { selection, lang, stepIndex, touched, presetAdded, visited }, dropped };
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
  let parsed: unknown;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text === null || text === undefined) return null;
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed['selection'])) return null;
  const picked = catalogForSelection(catalogList(catalogs), parsed['selection']);
  return picked.ok ? restore(picked.catalog, parsed, fallbackLang) : null;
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
  const language: Language = catalog.language;
  const entry = readLanguages(storage)[language];
  if (!isRecord(entry) || !isRecord(entry['selection'])) return null;
  const picked = catalogForSelection(catalog, entry['selection']);
  return picked.ok ? (restore(catalog, entry, fallbackLang)?.state ?? null) : null;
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

/** The saved entry of `language`, exactly as stored (not sanitized); `null` when there is none. */
export function storedLanguageEntry(language: Language, storage: StorageLike | undefined = defaultStorage()): unknown {
  return readLanguages(storage)[language] ?? null;
}

/** Writes entries read by `storedLanguageEntry` back; `null` removes the language's entry. Best effort, like `save`. */
export function restoreLanguageEntries(
  entries: Readonly<Record<string, unknown>>,
  storage: StorageLike | undefined = defaultStorage(),
): void {
  if (Object.keys(entries).length === 0) return;
  try {
    const languages = readLanguages(storage);
    for (const [language, entry] of Object.entries(entries)) {
      if (entry === null) delete languages[language];
      else languages[language] = entry;
    }
    storage?.setItem(LANGUAGES_KEY, JSON.stringify(languages));
  } catch {
    // ignore
  }
}

/** The stored undo record, its state made safe like any stored state; anything malformed is no record. Never throws. */
export function loadUndo(
  catalogs: Catalogs,
  storage: StorageLike | undefined = defaultStorage(),
  fallbackLang: Lang = DEFAULT_LANG,
): UndoRecord | null {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(UNDO_KEY) ?? 'null');
    if (!isRecord(parsed) || !isRecord(parsed['state']) || !isRecord(parsed['languages'])) return null;
    if (typeof parsed['applied'] !== 'string') return null;
    const picked = catalogForSelection(catalogList(catalogs), parsed['state']['selection']);
    const state = picked.ok ? restore(picked.catalog, parsed['state'], fallbackLang)?.state : undefined;
    return state === undefined ? null : { state, languages: parsed['languages'], applied: parsed['applied'] };
  } catch {
    return null;
  }
}

/** Best effort, like `save`. */
export function saveUndo(record: UndoRecord, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.setItem(UNDO_KEY, JSON.stringify(record));
  } catch {
    // ignore
  }
}

/** Best effort, like `save`. */
export function clearUndo(storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.removeItem(UNDO_KEY);
  } catch {
    // ignore
  }
}
