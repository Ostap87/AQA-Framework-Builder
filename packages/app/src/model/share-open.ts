import type { I18n } from '@fb/engine';
import { catalogList, catalogOf } from './languages.ts';
import type { Catalogs } from './languages.ts';
import { fromShareHash } from './share.ts';
import { canonicalJson, createReducer } from './state.ts';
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

/**
 * Applies a `#cfg=` share link to `current`. `current` counts as a previous state only when
 * `hasPrevious` is set (saved progress or an open session, not fresh defaults). The link's language (absent: Java)
 * picks the catalog, so a TypeScript link switches a Java wizard to TypeScript (plan 7a). Never throws.
 */
export function openShareLink(catalogs: Catalogs, current: AppState, hash: string, hasPrevious: boolean): ShareOpenResult {
  const shared = fromShareHash(hash, catalogs);
  if (!shared.ok) return { ok: false, error: shared.error };
  const catalog = catalogOf(catalogList(catalogs), shared.selection);
  const replaced = createReducer(catalog)(current, { type: 'replaceSelection', selection: shared.selection, explicit: true });
  const state = { ...replaced, stepIndex: catalog.steps.length };
  const differs = canonicalJson(current.selection) !== canonicalJson(state.selection);
  return { ok: true, state, dropped: shared.dropped, previous: hasPrevious && differs ? current : null };
}
