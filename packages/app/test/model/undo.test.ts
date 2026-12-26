import { describe, expect, it } from 'vitest';
import type { Selection } from '@fb/engine';
import { withCatalogLanguage } from '../../src/model/languages.ts';
import { canonicalJson, initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { bringBack, keepOffered, keepReplaced, leaveApplied, MAX_UNDO } from '../../src/model/undo.ts';
import type { UndoRecord } from '../../src/model/undo.ts';
import { smallCatalog } from './fixtures.ts';

type Lang = 'java' | 'typescript' | 'python';
/** A state of `language` whose project is called `name`. */
function named(name: string, language: Lang = 'java'): AppState {
  const state = initialState(smallCatalog);
  const selection = withCatalogLanguage({ ...smallCatalog, language }, state.selection);
  return { ...state, selection: { ...selection, project: { ...selection.project, name } } };
}
const now = (state: AppState) => ({ stored: state, state });
/** Saved entries by language; no entry: `null`. */
const entries = (saved: Partial<Record<Lang, AppState>> = {}) => (language: string) => saved[language as Lang] ?? null;
const push = (records: readonly UndoRecord[], current: AppState, next: Selection, saved: Partial<Record<Lang, AppState>> = {}) =>
  keepReplaced(records, now(current), next, entries(saved));

/** The stack after the newest record is brought back. */
const bringBackTop = (records: readonly UndoRecord[], replaced: ReturnType<typeof now>, entryOf: ReturnType<typeof entries>) =>
  bringBack(records, records.length - 1, replaced, entryOf).records;
const nameOf = (r: UndoRecord) => r.state.selection.project.name;

/** Without the ids, which are random. */
const plain = (records: readonly UndoRecord[]) => records.map(({ id: _id, ...record }) => record);

const mine = named('Mine');
const link = named('Link');
const ts0 = named('TS0', 'typescript');
const tsLink = named('TS link', 'typescript');
const pyLink = named('PY link', 'python');

describe('keepReplaced: a link or an import (plan z2a)', () => {
  it('pushes the replaced state, the overwritten entry of another language and what was produced', () => {
    expect(plain(push([], mine, link.selection))).toEqual([{ state: mine, languages: {}, applied: canonicalJson(link.selection) }]);
    expect(push([], mine, tsLink.selection, { typescript: ts0 })[0]!.languages).toEqual({ typescript: ts0 });
    expect(push([], mine, tsLink.selection)[0]!.languages).toEqual({ typescript: null });
  });

  it('keeps the state as it was stored, not as it was read', () => {
    const stored = { ...mine, selection: { ...mine.selection, choices: { build: ['gone'] } } };
    expect(keepReplaced([], { stored, state: mine }, link.selection, entries())[0]!.state).toBe(stored);
  });

  it('an empty step and an absent one are the same selection', () => {
    const empty = { ...link, selection: { ...link.selection, choices: { ...link.selection.choices, web: [] } } };
    const records = push([], mine, empty.selection);
    expect(push(records, link, empty.selection)).toBe(records);
    expect(bringBackTop(records, now(link), entries())).toEqual([]);
  });

  it('pushes nothing for the same selection', () => {
    const records = push([], mine, link.selection);
    expect(push(records, link, link.selection)).toBe(records);
  });

  it('pushes nothing over an untouched replacement, but still keeps the entry of a further language (the earliest wins)', () => {
    const first = push([], mine, tsLink.selection, { typescript: ts0 });
    const second = push(first, tsLink, named('TS link 2', 'typescript').selection, { typescript: tsLink });
    expect(second, 'the same record, by its id').toEqual([{ ...first[0]!, applied: canonicalJson(named('TS link 2', 'typescript').selection) }]);
    const third = push(first, tsLink, pyLink.selection);
    expect(plain(third)).toEqual([{ state: mine, languages: { typescript: ts0, python: null }, applied: canonicalJson(pyLink.selection) }]);
  });

  it('pushes a second record after an edit, and after a language switch without an edit', () => {
    const first = push([], mine, tsLink.selection, { typescript: ts0 });
    const edited = named('TS link, edited', 'typescript');
    const pushed = push(first, edited, link.selection, { java: mine });
    expect(new Set(pushed.map((r) => r.id)).size).toBe(2);
    expect(plain(pushed)).toEqual([
      plain(first)[0],
      { state: edited, languages: { java: mine }, applied: canonicalJson(link.selection) },
    ]);
    const left = leaveApplied(first);
    expect(left).toEqual([{ ...first[0]!, applied: null }]);
    expect(push(left, tsLink, link.selection, { java: mine })).toHaveLength(2);
    expect(leaveApplied(left)).toBe(left);
  });

  it('keeps the newest records up to the limit', () => {
    let records: readonly UndoRecord[] = [];
    for (let i = 0; i <= MAX_UNDO; i++) records = push(records, named(`Work ${i}`), named(`Link ${i}`).selection);
    expect(MAX_UNDO).toBe(5);
    expect(records.map((r) => r.state.selection.project.name)).toEqual(['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Work 5']);
  });
});

describe('the untouched result of any replacement on the stack is not pushed (plan z2a)', () => {
  // Mine -> link -> tried something else, went back to the untouched link.
  const records = [...push([], mine, link.selection), { id: 'tried', state: named('Tried'), languages: {}, applied: null }];

  it('by a link: the record of that replacement gains the new one', () => {
    expect(push(records, link, tsLink.selection, { typescript: ts0 })).toEqual([
      { id: records[0]!.id, state: mine, languages: { typescript: ts0 }, applied: canonicalJson(tsLink.selection) },
      records[1],
    ]);
  });

  it('by bringing back another record', () => {
    expect(bringBack(records, 1, now(link), entries())).toEqual({ records: [records[0]], pushed: null });
  });

  it('but a saved entry that nothing else holds is kept', () => {
    const older = { id: 'older', state: named('Older'), languages: { typescript: ts0 }, applied: null };
    const top = push([], mine, link.selection)[0]!;
    const tsWork = named('TS work', 'typescript');
    const { records: next, pushed } = bringBack([older, top], 0, now(link), entries({ typescript: tsWork }));
    expect(pushed).toEqual({ id: expect.any(String) as string, state: link, languages: { typescript: tsWork }, applied: null });
    expect(next).toEqual([top, pushed]);
    // Held as the state of another record: nothing to keep.
    const holder = { id: 'holder', state: tsWork, languages: {}, applied: null };
    expect(bringBack([older, holder, top], 0, now(link), entries({ typescript: tsWork })).records).toEqual([holder, top]);
    // The same for a link over the untouched result of an older replacement.
    const covered = { ...top, languages: { typescript: ts0 } };
    expect(push([covered, older], link, tsLink.selection, { typescript: tsWork })).toHaveLength(3);
  });

  it('a language switch clears what every replacement produced', () => {
    const two = push(push([], mine, link.selection), named('Edited'), tsLink.selection);
    expect(leaveApplied(two).map((r) => r.applied)).toEqual([null, null]);
  });
});

describe('bringBack: the stack once a record is brought back (plan z2a)', () => {
  it('takes any record out and puts the replaced state on top', () => {
    let records: readonly UndoRecord[] = [];
    for (let i = 0; i < MAX_UNDO; i++) records = push(records, named(`Work ${i}`), named(`Link ${i}`).selection);
    const oldest = bringBack(records, 0, now(named('Edited')), entries());
    expect(oldest.records.map(nameOf)).toEqual(['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Edited']);
    expect(oldest.pushed).toBe(oldest.records.at(-1));
    expect(bringBack(records, 2, now(named('Edited')), entries()).records.map(nameOf)).toEqual(['Work 0', 'Work 1', 'Work 3', 'Work 4', 'Edited']);
  });

  it('an untouched link leaves nothing behind', () => {
    const records = push(push([], named('Older'), named('Link 0').selection), mine, link.selection);
    expect(bringBackTop(records, now(link), entries())).toEqual([records[0]]);
  });

  it('work done since takes the place of the record, with every entry the restore overwrites', () => {
    const records = push([], mine, tsLink.selection, { typescript: ts0 });
    const py = named('My Python', 'python');
    const tsNew = named('TS new', 'typescript');
    const mineNew = named('Mine, newer');
    // Python is current; TypeScript and Java were edited too.
    expect(plain(bringBackTop(leaveApplied(records), now(py), entries({ java: mineNew, typescript: tsNew })))).toEqual([
      { state: py, languages: { java: mineNew, typescript: tsNew }, applied: null },
    ]);
  });

  it('the same current selection still keeps a changed entry of another language', () => {
    const records = leaveApplied(push([], mine, tsLink.selection, { typescript: ts0 }));
    const tsNew = named('TS new', 'typescript');
    expect(plain(bringBackTop(records, now(mine), entries({ typescript: tsNew })))).toEqual([{ state: mine, languages: { typescript: tsNew }, applied: null }]);
    expect(bringBackTop(records, now(mine), entries({ typescript: ts0 }))).toEqual([]);
  });

  it('what a restore produced is own work: the next link or restore pushes it', () => {
    const edited = named('Link, edited');
    const swapped = bringBackTop(push([], mine, link.selection), now(edited), entries());
    expect(plain(swapped)).toEqual([{ state: edited, languages: {}, applied: null }]);
    expect(push(swapped, mine, link.selection).map((r) => r.state)).toEqual([edited, mine]);
    expect(bringBackTop(swapped, now(mine), entries()).map((r) => r.state)).toEqual([mine]);
  });

  it('stays within the limit for a restore outside the stack (a starter or a domain)', () => {
    let records: readonly UndoRecord[] = [];
    for (let i = 0; i < MAX_UNDO; i++) records = push(records, named(`Work ${i}`), named(`Link ${i}`).selection);
    const starter = { id: 'starter', state: mine, languages: {}, applied: canonicalJson(link.selection) };
    const names = bringBackTop([...records, starter], now(named('Edited')), entries()).map((r) => r.state.selection.project.name);
    expect(names).toEqual(['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Edited']);
  });
});

describe('an offer that a delayed task takes away (plan w1, R-U214)', () => {
  const record = (id: string): UndoRecord => ({ id, state: initialState(smallCatalog), languages: {}, applied: null });
  const ids = (records: readonly UndoRecord[]) => records.map((r) => r.id).join('');

  it('goes on top; a full stack drops the oldest, but not the record that is being brought back', () => {
    const full = ['a', 'b', 'c', 'd', 'e'].map(record);
    expect(full).toHaveLength(MAX_UNDO);
    expect(ids(keepOffered(full.slice(0, 2), record('x')))).toBe('abx');
    expect(ids(keepOffered(full, record('x')))).toBe('bcdex');
    expect(ids(keepOffered(full, record('x'), 'a'))).toBe('acdex');
    expect(ids(keepOffered(full, record('x'), 'c'))).toBe('bcdex');
  });
});
