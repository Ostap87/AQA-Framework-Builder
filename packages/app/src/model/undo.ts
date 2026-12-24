import { selectionLanguage } from '@fb/engine';
import type { Selection } from '@fb/engine';
import { canonicalJson } from './state.ts';
import type { AppState } from './state.ts';

/** What a share link or an import replaced (plan z2a), kept until the user brings it back or discards it. */
export interface UndoRecord {
  /** The state that was current before the replacement. */
  state: AppState;
  /**
   * The saved entries of other languages that the replacement overwrote, exactly as stored; `null`: there was none.
   * The language of `state` needs no entry: bringing `state` back saves it.
   */
  languages: Readonly<Record<string, unknown>>;
  /** `canonicalJson` of the selection the replacement produced. */
  applied: string;
}

/**
 * The record after `next` replaces `current`; `overwritten` is the saved entry of `next`'s language, read before it is
 * overwritten. While the wizard still shows exactly what the last replacement produced, the user has done nothing worth
 * keeping since: the first replaced state and the earliest entries stay. Otherwise the new record replaces the old one.
 */
export function keepReplaced(existing: UndoRecord | null, current: AppState, next: Selection, overwritten: unknown): UndoRecord {
  const untouched = existing !== null && canonicalJson(current.selection) === existing.applied;
  const { state, languages } = untouched ? existing : { state: current, languages: {} };
  const language = selectionLanguage(next);
  const covered = language === selectionLanguage(state.selection) || Object.hasOwn(languages, language);
  return { state, languages: covered ? languages : { ...languages, [language]: overwritten }, applied: canonicalJson(next) };
}
