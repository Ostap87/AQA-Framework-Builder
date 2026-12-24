import { describe, expect, it } from 'vitest';
import { withCatalogLanguage } from '../../src/model/languages.ts';
import { canonicalJson, initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { keepReplaced } from '../../src/model/undo.ts';
import { smallCatalog } from './fixtures.ts';

/** A state of `language` whose project is called `name`. */
function named(name: string, language: 'java' | 'typescript' | 'python' = 'java'): AppState {
  const state = initialState(smallCatalog);
  const selection = withCatalogLanguage({ ...smallCatalog, language }, state.selection);
  return { ...state, selection: { ...selection, project: { ...selection.project, name } } };
}

describe('keepReplaced: the undo record of a replacement (plan z2a)', () => {
  const mine = named('Mine');
  const link = named('Link');

  it('keeps the replaced state and what the replacement produced; the same language needs no entry', () => {
    expect(keepReplaced(null, mine, link.selection, { old: true })).toEqual({
      state: mine,
      languages: {},
      applied: canonicalJson(link.selection),
    });
  });

  it('keeps the overwritten entry of another language as stored, or null when there was none', () => {
    const ts = named('TS link', 'typescript');
    expect(keepReplaced(null, mine, ts.selection, { any: ['shape'] }).languages).toEqual({ typescript: { any: ['shape'] } });
    expect(keepReplaced(null, mine, ts.selection, null).languages).toEqual({ typescript: null });
  });

  it('a replacement of an untouched replacement keeps the first state and the earliest entries', () => {
    const ts = named('TS link', 'typescript');
    const ts2 = named('TS link 2', 'typescript');
    const py = named('PY link', 'python');
    const first = keepReplaced(null, mine, ts.selection, 'my ts');
    const second = keepReplaced(first, ts, ts2.selection, 'the first link');
    expect(second).toEqual({ state: mine, languages: { typescript: 'my ts' }, applied: canonicalJson(ts2.selection) });
    const third = keepReplaced(second, ts2, py.selection, null);
    expect(third).toEqual({ state: mine, languages: { typescript: 'my ts', python: null }, applied: canonicalJson(py.selection) });
    // Back in the language of the kept state: that state itself covers its entry.
    expect(keepReplaced(third, py, link.selection, 'java entry').languages).toEqual(third.languages);
  });

  it('a null entry counts as kept: a later one does not replace it', () => {
    const ts = named('TS link', 'typescript');
    const first = keepReplaced(null, mine, ts.selection, null);
    expect(keepReplaced(first, ts, named('TS link 2', 'typescript').selection, 'the first link').languages).toEqual({ typescript: null });
  });

  it('work done since the last replacement is the one kept: the new record replaces the old one', () => {
    const first = keepReplaced(null, mine, named('TS link', 'typescript').selection, 'my ts');
    const edited = named('TS link, edited', 'typescript');
    expect(keepReplaced(first, edited, link.selection, 'my java')).toEqual({
      state: edited,
      languages: { java: 'my java' },
      applied: canonicalJson(link.selection),
    });
  });
});
