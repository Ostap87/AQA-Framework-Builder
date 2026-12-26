import { selectionLanguage } from '@fb/engine';
import type { Selection } from '@fb/engine';
import { canonicalJson } from './state.ts';
import type { AppState } from './state.ts';

/**
 * What one replacement (a share link, an import, or bringing an earlier selection back) replaced (plan z2a). States are
 * kept as they were stored; they are made safe against the catalog when the record is brought back.
 */
export interface UndoRecord {
  /** Tells the records of a stack apart, also in other tabs; not shown. */
  id: string;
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

/** Not `crypto.randomUUID`: a page served over plain http has none. */
const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2);

/** The record of a replacement, not on the stack: what a starter or a domain replaced, for the button of its notice. */
export const ownRecord = (state: AppState, produced: Selection): UndoRecord => ({
  id: newId(),
  state,
  languages: {},
  applied: selectionKey(produced),
});

const sameSelection = (a: AppState, b: AppState) => selectionKey(a.selection) === selectionKey(b.selection);

/** The index of the newest record whose replacement produced exactly `replaced`, never left since; -1: it is work of the user. */
const producedBy = (records: readonly UndoRecord[], replaced: ReplacedState): number => {
  const current = selectionKey(replaced.state.selection);
  return records.findLastIndex((record) => record.applied === current);
};

/** Whether a record holds the selection of `entry`, or its replacement produced it: nothing is lost with the entry. */
const isHeld = (records: readonly UndoRecord[], entry: AppState): boolean =>
  records.some((record) => sameSelection(record.state, entry) || record.applied === selectionKey(entry.selection));

/**
 * The stack (newest last) after a link or an import puts `next` in place of `replaced`. Over the untouched result of a
 * replacement nothing is pushed: its record stays and only gains the entry of a further language (the earliest wins).
 */
export function keepReplaced(records: readonly UndoRecord[], replaced: ReplacedState, next: Selection, entryOf: EntryOf): readonly UndoRecord[] {
  const applied = selectionKey(next);
  if (applied === selectionKey(replaced.state.selection)) return records;
  const language = selectionLanguage(next);
  const covers = ({ state, languages }: Pick<UndoRecord, 'state' | 'languages'>) =>
    language === selectionLanguage(state.selection) || Object.hasOwn(languages, language);
  const index = producedBy(records, replaced);
  const record = records[index];
  if (record !== undefined) {
    const entry = entryOf(language);
    // Below the top, the user may have worked in that language since: such an entry needs a record of its own.
    const lost = index < records.length - 1 && covers(record) && language !== selectionLanguage(replaced.state.selection) && entry !== null && !isHeld(records, entry);
    if (!lost) {
      const languages = covers(record) ? record.languages : { ...record.languages, [language]: entry };
      return records.map((other, i) => (i === index ? { ...record, languages, applied } : other));
    }
  }
  const languages = language === selectionLanguage(replaced.state.selection) ? {} : { [language]: entryOf(language) };
  return [...records, { id: newId(), state: replaced.stored, languages, applied }].slice(-MAX_UNDO);
}

/**
 * The stack after the record at `index` is brought back in place of `replaced`: that record leaves it, and what the
 * restore overwrites (the current state, saved entries of other languages) is pushed, unless nothing of the user's is
 * lost. `pushed` is that new record.
 */
export function bringBack(
  records: readonly UndoRecord[],
  index: number,
  replaced: ReplacedState,
  entryOf: EntryOf,
): { records: readonly UndoRecord[]; pushed: UndoRecord | null } {
  const chosen = records[index];
  if (chosen === undefined) return { records, pushed: null };
  const rest = records.filter((_, i) => i !== index);
  const origin = producedBy(records, replaced);
  if (origin === index) return { records: rest, pushed: null };
  const written: Record<string, AppState | null> = { ...chosen.languages, [selectionLanguage(chosen.state.selection)]: chosen.state };
  const current = selectionLanguage(replaced.state.selection);
  const languages = Object.fromEntries(
    Object.keys(written)
      .filter((language) => language !== current)
      .map((language) => [language, entryOf(language)]),
  );
  const untouched = origin !== -1;
  const lost =
    (!untouched && !sameSelection(replaced.state, chosen.state)) ||
    Object.entries(languages).some(([language, entry]) => {
      const next = written[language];
      if (entry === null || (untouched && isHeld(rest, entry))) return false;
      return next === null || next === undefined || !sameSelection(entry, next);
    });
  if (!lost) return { records: rest, pushed: null };
  const pushed: UndoRecord = { id: newId(), state: replaced.stored, languages, applied: null };
  return { records: [...rest, pushed].slice(-MAX_UNDO), pushed };
}

/**
 * The stack after "Start over" puts the defaults, `next`, in place of `replaced` (plan w1, R-U205). The user asked for it, so
 * the replaced selection is always kept, also the untouched one of a link; nothing changes when it already is `next`.
 */
export function keepStartedOver(records: readonly UndoRecord[], replaced: ReplacedState, next: Selection, entryOf: EntryOf): readonly UndoRecord[] {
  if (selectionKey(replaced.state.selection) === selectionKey(next)) return records;
  return keepReplaced(leaveApplied(records), replaced, next, entryOf);
}

/** The stack with `record` on top. A full one drops the oldest, but not `needed`, the id of the one being brought back. */
export function keepOffered(records: readonly UndoRecord[], record: UndoRecord, needed?: string): readonly UndoRecord[] {
  const oldest = records.length < MAX_UNDO ? undefined : records.find(({ id }) => id !== needed);
  return [...records.filter((r) => r !== oldest), record];
}

/** The stack after the user switches the language: what a replacement produced no longer counts as untouched. */
export function leaveApplied(records: readonly UndoRecord[]): readonly UndoRecord[] {
  return records.every((record) => record.applied === null) ? records : records.map((record) => ({ ...record, applied: null }));
}
