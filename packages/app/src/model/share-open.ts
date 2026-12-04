import type { Catalog, I18n } from '@fb/engine';
import { fromShareHash } from './share.ts';
import { createReducer } from './state.ts';
import type { AppState } from './state.ts';

export type ShareOpenResult =
  | {
      ok: true;
      /** The state with the shared selection, on the Project step. */
      state: AppState;
      dropped: string[];
      /** The state the link replaced, kept so it can be restored; `null` if there was none or it is the same selection. */
      previous: AppState | null;
    }
  | { ok: false; error: I18n };

/** JSON with object keys sorted, so two selections compare equal regardless of key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/**
 * Applies a `#cfg=` share link to `current`. `current` counts as a previous state only when
 * `hasPrevious` is set (saved progress or an open session, not fresh defaults). Never throws.
 */
export function openShareLink(catalog: Catalog, current: AppState, hash: string, hasPrevious: boolean): ShareOpenResult {
  const shared = fromShareHash(hash, catalog);
  if (!shared.ok) return { ok: false, error: shared.error };
  const replaced = createReducer(catalog)(current, { type: 'replaceSelection', selection: shared.selection });
  const state = { ...replaced, stepIndex: catalog.steps.length };
  const differs = canonical(current.selection) !== canonical(state.selection);
  return { ok: true, state, dropped: shared.dropped, previous: hasPrevious && differs ? current : null };
}
