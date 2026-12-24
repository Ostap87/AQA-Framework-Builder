import { selectionLanguage } from '@fb/engine';
import type { Selection } from '@fb/engine';
import { canonicalJson } from './state.ts';
import type { AppState } from './state.ts';

/**
 * What one replacement (a share link, an import, or bringing an earlier selection back) replaced (plan z2a). States are
 * kept as they were stored; they are made safe against the catalog when the record is brought back.
 */
export interface UndoRecord {
  /** The state that was current before the replacement. */
  state: AppState;
  /**
   * The saved entries of other languages that the replacement overwrote; `null`: there was none. The language of
   * `state` needs no entry: bringing `state` back saves it.
   */
  languages: Readonly<Record<string, AppState | null>>;
  /**
   * `selectionKey` of the selection a link or an import produced; `null` once the user switched the language, and for
   * a replacement by a selection of the user's own (bringing one back).
   */
  applied: string | null;
}

/** How many replaced selections are kept; the oldest is dropped first. */
export const MAX_UNDO = 5;

/** The state being replaced: as it was stored, and as the wizard reads it. */
export interface ReplacedState {
  stored: AppState;
  state: AppState;
}

/** Reads the saved entry of a language, `null` when there is none; called before the entry is overwritten. */
export type EntryOf = (language: string) => AppState | null;

/**
 * Equal for selections that mean the same: a starter may write an empty list for a step, a stored state has no key for
 * it. Also takes a selection as stored, whose shape is not checked yet.
 */
export const selectionKey = (selection: Selection): string =>
  canonicalJson({ ...selection, choices: Object.fromEntries(Object.entries(selection.choices ?? {}).filter(([, ids]) => !Array.isArray(ids) || ids.length > 0)) });

/** The record of a replacement, not on the stack: what a starter or a domain replaced, for the button of its notice. */
export const ownRecord = (state: AppState, produced: Selection): UndoRecord => ({ state, languages: {}, applied: selectionKey(produced) });

const sameSelection = (a: AppState, b: AppState) => selectionKey(a.selection) === selectionKey(b.selection);

/** `replaced` is exactly what the replacement of `record` produced, and was never left: it holds no work of the user. */
const isUntouched = (record: UndoRecord, replaced: ReplacedState): boolean =>
  record.applied !== null && record.applied === selectionKey(replaced.state.selection);

/**
 * The stack (newest last) after a link or an import puts `next` in place of `replaced`. Over an untouched replacement
 * nothing is pushed: its record stays and only gains the entry of a further language (the earliest one wins).
 */
export function keepReplaced(records: readonly UndoRecord[], replaced: ReplacedState, next: Selection, entryOf: EntryOf): readonly UndoRecord[] {
  const applied = selectionKey(next);
  if (applied === selectionKey(replaced.state.selection)) return records;
  const top = records.at(-1);
  const untouched = top !== undefined && isUntouched(top, replaced);
  const { state, languages }: Pick<UndoRecord, 'state' | 'languages'> = untouched ? top : { state: replaced.stored, languages: {} };
  const language = selectionLanguage(next);
  const covered = language === selectionLanguage(state.selection) || Object.hasOwn(languages, language);
  const record = { state, languages: covered ? languages : { ...languages, [language]: entryOf(language) }, applied };
  return [...(untouched ? records.slice(0, -1) : records), record].slice(-MAX_UNDO);
}

/**
 * The stack after its newest record is brought back in place of `replaced`: that record leaves it, and what the restore
 * overwrites (the current state, saved entries of other languages) is pushed instead, unless nothing of the user's is
 * lost.
 */
export function bringBackTop(records: readonly UndoRecord[], replaced: ReplacedState, entryOf: EntryOf): readonly UndoRecord[] {
  const top = records.at(-1);
  const rest = records.slice(0, -1);
  if (top === undefined || isUntouched(top, replaced)) return rest;
  const written: Record<string, AppState | null> = { ...top.languages, [selectionLanguage(top.state.selection)]: top.state };
  const current = selectionLanguage(replaced.state.selection);
  const languages = Object.fromEntries(
    Object.keys(written)
      .filter((language) => language !== current)
      .map((language) => [language, entryOf(language)]),
  );
  const lost =
    !sameSelection(replaced.state, top.state) ||
    Object.entries(languages).some(([language, entry]) => {
      const next = written[language];
      return entry !== null && (next === null || next === undefined || !sameSelection(entry, next));
    });
  return lost ? [...rest, { state: replaced.stored, languages, applied: null }].slice(-MAX_UNDO) : rest;
}

/** The stack after the user switches the language: what the last replacement produced no longer counts as untouched. */
export function leaveApplied(records: readonly UndoRecord[]): readonly UndoRecord[] {
  const top = records.at(-1);
  return top === undefined || top.applied === null ? records : [...records.slice(0, -1), { ...top, applied: null }];
}
