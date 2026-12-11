import type { Catalog, Lang } from '@fb/engine';
import { sanitize } from './sanitize.ts';
import { DEFAULT_LANG } from './state.ts';
import type { AppState } from './state.ts';

export const STORAGE_KEY = 'fb.state.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStorage = (): StorageLike | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // access can throw when storage is blocked
  }
};

/** Best effort: private mode or a full quota must not break the app. */
export function save(state: AppState, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Like `load`, but also reports what had to be dropped from stale state. `fallbackLang` is used when
 * the saved state has no valid language (the app passes the browser-derived one).
 */
export function loadState(
  catalog: Catalog,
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
  return { state: { selection, lang, stepIndex, touched, presetAdded }, dropped };
}

/** The saved state, or `null` when nothing usable is stored (missing, invalid JSON, wrong shape). */
export function load(catalog: Catalog, storage?: StorageLike): AppState | null {
  return (storage === undefined ? loadState(catalog) : loadState(catalog, storage))?.state ?? null;
}

/**
 * The learning-mode preference (plan 5d) is stored on its own, outside `AppState`: it changes how the wizard explains
 * the steps, not the selection, so share links, export and restore never carry it.
 */
export const LEARNING_KEY = 'fb.learning.v1';

/** Whether learning mode was switched on; off when nothing (or anything else) is stored. */
export function loadLearning(storage: StorageLike | undefined = defaultStorage()): boolean {
  try {
    return storage?.getItem(LEARNING_KEY) === 'on';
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
