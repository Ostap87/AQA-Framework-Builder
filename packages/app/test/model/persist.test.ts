import { describe, expect, it } from 'vitest';
import { choosePreset, createReducer, initialState } from '../../src/model/state.ts';
import {
  hasStoredState,
  LANGUAGES_KEY,
  LEARNING_KEY,
  load,
  loadLearning,
  loadState,
  loadUndo,
  openRecord,
  restoreStored,
  save,
  saveLearning,
  saveUndo,
  STORAGE_KEY,
  storedLanguageEntry,
  UNDO_KEY,
  undoText,
} from '../../src/model/persist.ts';
import { presetCatalog, smallCatalog } from './fixtures.ts';

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(initial));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('persist', () => {
  it('uses the key fb.state.v1', () => {
    expect(STORAGE_KEY).toBe('fb.state.v1');
  });

  it('round-trips state', () => {
    const storage = fakeStorage();
    const state = createReducer(smallCatalog)({ ...initialState(smallCatalog), lang: 'en' }, { type: 'goToStep', index: 2 });
    save(state, storage);
    expect(load(smallCatalog, storage)).toEqual(state);
  });

  it('returns null for nothing stored, invalid JSON or a wrong shape', () => {
    expect(load(smallCatalog, fakeStorage())).toBeNull();
    expect(load(smallCatalog, fakeStorage({ [STORAGE_KEY]: '{oops' }))).toBeNull();
    expect(load(smallCatalog, fakeStorage({ [STORAGE_KEY]: '42' }))).toBeNull();
    expect(load(smallCatalog, fakeStorage({ [STORAGE_KEY]: '{"selection":null}' }))).toBeNull();
  });

  it('loads stale state and reports dropped ids', () => {
    const state = initialState(smallCatalog);
    const stale = {
      ...state,
      stepIndex: 99,
      selection: { ...state.selection, choices: { build: ['maven'], web: ['removed-option'], gone: ['x'] } },
    };
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(stale) });
    const loaded = loadState(smallCatalog, storage);
    expect(loaded?.dropped).toEqual(['web/removed-option', 'gone/x']);
    expect(loaded?.state.selection.choices).toEqual({ build: ['maven'] });
    expect(loaded?.state.stepIndex).toBe(smallCatalog.steps.length);
  });

  it('repairs invalid lang, touched and stepIndex', () => {
    const state = initialState(smallCatalog);
    const raw = { ...state, lang: 'de', stepIndex: 'x', touched: { artifactId: 1 } };
    const loaded = load(smallCatalog, fakeStorage({ [STORAGE_KEY]: JSON.stringify(raw) }));
    expect(loaded?.lang).toBe('uk');
    expect(loaded?.stepIndex).toBe(0);
    expect(loaded?.touched).toEqual({ artifactId: false, basePackage: false });
  });

  it('uses the given fallback language when the saved one is missing or invalid', () => {
    const { lang: _lang, ...state } = initialState(smallCatalog);
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    expect(loadState(smallCatalog, storage, 'en')?.state.lang).toBe('en');
    expect(loadState(smallCatalog, storage, 'uk')?.state.lang).toBe('uk');
    const saved = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...state, lang: 'uk' }) });
    expect(loadState(smallCatalog, saved, 'en')?.state.lang).toBe('uk');
  });

  it('does not throw when storage is unavailable or full', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    expect(() => save(initialState(smallCatalog), broken)).not.toThrow();
    expect(load(smallCatalog, broken)).toBeNull();
  });

  it('applies the default of a required step missing from the saved selection, without a dropped notice', () => {
    const state = initialState(smallCatalog);
    const { build: _build, ...choices } = state.selection.choices;
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...state, selection: { ...state.selection, choices } }) });
    const loaded = loadState(smallCatalog, storage);
    expect(loaded?.state.selection.choices['build']).toEqual(['maven']);
    expect(loaded?.dropped).toEqual([]);
  });
});

describe('persist: domain preset (plan 3l)', () => {
  it('round-trips the domain and the options it added', () => {
    const storage = fakeStorage();
    const state = choosePreset(presetCatalog, initialState(presetCatalog), 'shop').state;
    save(state, storage);
    expect(load(presetCatalog, storage)).toEqual(state);
  });

  it('keeps only preset-added ids that are still selected, and none without a domain', () => {
    const state = choosePreset(presetCatalog, initialState(presetCatalog), 'shop').state;
    const tampered = { ...state, presetAdded: ['slf4j', 'log4j', 3] };
    expect(load(presetCatalog, fakeStorage({ [STORAGE_KEY]: JSON.stringify(tampered) }))?.presetAdded).toEqual(['slf4j']);
    const generic = { ...tampered, selection: { ...state.selection, preset: undefined } };
    expect(load(presetCatalog, fakeStorage({ [STORAGE_KEY]: JSON.stringify(generic) }))?.presetAdded).toEqual([]);
  });

  it('state saved before plan 3l (no presetAdded) loads as Generic', () => {
    const { presetAdded: _p, ...old } = initialState(presetCatalog);
    expect(load(presetCatalog, fakeStorage({ [STORAGE_KEY]: JSON.stringify(old) }))?.presetAdded).toEqual([]);
  });
});

describe('persist: visited steps (plan y4a)', () => {
  const stored = (extra: object) => fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...initialState(smallCatalog), ...extra }) });

  it('keeps only known steps and always the current one', () => {
    expect(load(smallCatalog, stored({ stepIndex: 1, visited: ['project', 'gone', 7, 'project'] }))?.visited).toEqual(['web', 'project']);
  });

  it('state without a usable list (an older version) counts the steps up to the saved one', () => {
    expect(load(smallCatalog, stored({ stepIndex: 2, visited: undefined }))?.visited).toEqual(['build', 'web', 'logging']);
    expect(load(smallCatalog, stored({ stepIndex: 99, visited: 'all' }))?.visited).toEqual(['build', 'web', 'logging', 'project']);
  });
});

describe('persist: learning mode (plans 5d, y4a)', () => {
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };

  it('round-trips on and off under its own key; nothing stored is no preference', () => {
    const storage = fakeStorage();
    expect(loadLearning(storage)).toBeNull();
    saveLearning(true, storage);
    expect(storage.getItem(LEARNING_KEY)).toBe('on');
    expect(loadLearning(storage)).toBe(true);
    saveLearning(false, storage);
    expect(loadLearning(storage)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('has no preference for anything unexpected and survives blocked storage', () => {
    expect(loadLearning(fakeStorage({ [LEARNING_KEY]: 'true' }))).toBeNull();
    expect(loadLearning(blocked)).toBeNull();
    expect(() => saveLearning(true, blocked)).not.toThrow();
  });

  it('hasStoredState looks at the raw entry, readable or not; blocked storage has none', () => {
    expect(hasStoredState(fakeStorage())).toBe(false);
    expect(hasStoredState(fakeStorage({ [LEARNING_KEY]: 'on' }))).toBe(false);
    expect(hasStoredState(fakeStorage({ [STORAGE_KEY]: '{oops' }))).toBe(true);
    expect(hasStoredState(fakeStorage({ [STORAGE_KEY]: '' }))).toBe(true);
    expect(hasStoredState(blocked)).toBe(false);
  });
});

describe('persist: the undo stack (plan z2a)', () => {
  const tsCatalog = { ...smallCatalog, language: 'typescript' as const };
  const catalogs = [smallCatalog, tsCatalog];
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  /** Storage whose undo entry takes at most `limit` characters. */
  const limited = (limit: number, initial: Record<string, string> = {}): Storage => {
    const storage = fakeStorage(initial);
    return {
      ...storage,
      setItem: (k, v) => {
        if (k === UNDO_KEY && v.length > limit) throw new Error('quota');
        storage.setItem(k, v);
      },
    };
  };
  const named = (name: string, catalog = smallCatalog) => {
    const state = initialState(catalog);
    return { ...state, selection: { ...state.selection, project: { ...state.selection.project, name } } };
  };
  const record = (name = 'Mine') => ({ id: `id ${name}`, state: named(name), languages: { typescript: named('TS', tsCatalog) }, applied: '{"a":1}' });
  const stored = (value: unknown) => fakeStorage({ [UNDO_KEY]: JSON.stringify(value) });

  it('round-trips an array under its own key; an empty stack removes the key; the other keys are not touched', () => {
    const storage = fakeStorage();
    expect(UNDO_KEY).toBe('fb.undo.v1');
    expect(loadUndo(catalogs, storage)).toEqual({ records: [], text: null, volatile: false });
    const records = [record('A'), { ...record('B'), languages: { typescript: null }, applied: null }];
    const text = JSON.stringify(records);
    expect(saveUndo(records, storage)).toEqual({ records, text, volatile: false });
    expect(undoText(storage)).toBe(text);
    expect(loadUndo(catalogs, storage)).toEqual({ records, text, volatile: false });
    expect(storage.length).toBe(1);
    expect(hasStoredState(storage)).toBe(false);
    expect(loadLearning(storage)).toBeNull();
    expect(saveUndo([], storage)).toEqual({ records: [], text: null, volatile: false });
    expect(storage.length).toBe(0);
  });

  it.each([
    ['invalid JSON', '{oops'],
    ['null', 'null'],
    ['a string', '"x"'],
    ['the shape of another build', JSON.stringify({ version: 2, records: [record()] })],
  ])('a value that cannot be read at all is no stack and is left alone: %s', (_name, text) => {
    const storage = fakeStorage({ [UNDO_KEY]: text });
    expect(loadUndo(catalogs, storage)).toEqual({ records: [], text, volatile: false });
    expect(storage.getItem(UNDO_KEY)).toBe(text);
  });

  it.each([
    ['not an object', 7],
    ['no state', { ...record(), state: undefined }],
    ['a state without a selection', { ...record(), state: { lang: 'en' } }],
    ['a state of an unknown language', { ...record(), state: { selection: { language: 'cobol' } } }],
    ['languages that is not an object', { ...record(), languages: ['typescript'] }],
    ['no languages', { ...record(), languages: undefined }],
    ['a string as an entry', { ...record(), languages: { typescript: 'junk' } }],
    ['a list as an entry', { ...record(), languages: { typescript: [1] } }],
    ['an entry that is not a state', { ...record(), languages: { typescript: { odd: 1 } } }],
    ['an entry of another language', { ...record(), languages: { typescript: named('Java') } }],
    ['applied of a wrong type', { ...record(), applied: 7 }],
  ])('a malformed record is left out, the others stay: %s', (_name, bad) => {
    expect(loadUndo(catalogs, stored([record('A'), bad, record('B')])).records).toEqual([record('A'), record('B')]);
  });

  it('ignores entries of languages without a catalog', () => {
    const hostile = { ...record(), languages: { cobol: 'junk', toString: 1, ...record().languages } };
    expect(loadUndo(catalogs, stored([hostile])).records).toEqual([record()]);
  });

  it('reads at most the five newest records', () => {
    const names = ['1', '2', '3', '4', '5', '6', '7'];
    expect(loadUndo(catalogs, stored(names.map((n) => record(n)))).records.map((r) => r.state.selection.project.name)).toEqual(names.slice(2));
  });

  it('opening a record sanitizes the state and the entries, and reports what was dropped from both', () => {
    const { state, languages } = record();
    const stale = {
      state: { ...state, stepIndex: 99, selection: { ...state.selection, choices: { build: ['maven'], gone: ['x'] } } },
      languages: { typescript: { ...languages.typescript, evil: 1, selection: { ...languages.typescript.selection, choices: { build: ['old'] } } } },
      applied: null,
    };
    const [kept] = loadUndo(catalogs, stored([stale])).records;
    const opened = openRecord(catalogs, kept);
    expect(opened?.state.selection.choices).toEqual({ build: ['maven'] });
    expect(opened?.state.stepIndex).toBe(smallCatalog.steps.length);
    expect(opened?.languages['typescript']).not.toHaveProperty('evil');
    expect(opened?.dropped).toEqual(['gone/x', 'build/old']);
  });

  it('a stack that does not fit is saved without its oldest records', () => {
    const records = [record('A'), record('B'), record('C')];
    const storage = limited(JSON.stringify(records.slice(1)).length);
    expect(saveUndo(records, storage)).toEqual({ records, text: JSON.stringify(records.slice(1)), volatile: true });
    expect(loadUndo(catalogs, storage).records).toEqual(records.slice(1));
  });

  it('a stack that cannot be written at all leaves the stored one as it is and stays in memory', () => {
    const text = JSON.stringify([record('Old')]);
    const storage = limited(10, { [UNDO_KEY]: text });
    expect(saveUndo([record('Old'), record()], storage)).toEqual({ records: [record('Old'), record()], text, volatile: true });
    expect(storage.getItem(UNDO_KEY)).toBe(text);
  });

  it('a record without a usable id gets the same one on every read; the ids of a stack are distinct', () => {
    const { id: _id, ...plain } = record();
    const ids = (records: unknown[]) => loadUndo(catalogs, stored(records)).records.map((r) => r.id);
    const first = ids([{ ...plain, id: '' }, { ...plain, id: 7 }, record('B'), record('B')]);
    expect(new Set(first).size).toBe(4);
    expect(first[2]).toBe('id B');
    expect(ids([plain, plain, record('B'), record('B'), record('Added')]).slice(0, 4)).toEqual(first);
    // A language switch clears `applied`: still the same record.
    expect(ids([{ ...plain, applied: null }])).toEqual([first[0]]);
  });

  it('never throws when storage is blocked; there is nothing to write to', () => {
    expect(loadUndo(catalogs, blocked)).toEqual({ records: [], text: null, volatile: false });
    expect(storedLanguageEntry(tsCatalog, blocked)).toBeNull();
    expect(saveUndo([record()], blocked)).toEqual({ records: [record()], text: null, volatile: true });
    expect(restoreStored(named('A'), { typescript: null }, [], [], blocked)).toBe('blocked');
    expect(save(named('A'), blocked)).toBe(false);
  });

  it('reads a language entry as stored; one the wizard could not open counts as none', () => {
    const entry = { ...named('TS', tsCatalog), extra: 1 };
    const storage = fakeStorage({ [LANGUAGES_KEY]: JSON.stringify({ typescript: entry, java: { odd: 1 } }) });
    expect(storedLanguageEntry(tsCatalog, storage)).toEqual(entry);
    expect(storedLanguageEntry(smallCatalog, storage)).toBeNull();
    expect(storedLanguageEntry(smallCatalog, fakeStorage())).toBeNull();
  });

  it('writes a state and entries back: null removes the entry, the others stay', () => {
    const storage = fakeStorage({ [LANGUAGES_KEY]: JSON.stringify({ python: 'p', typescript: 'link' }) });
    const state = named('Mine');
    expect(restoreStored(state, { typescript: null }, [], [], storage)).toBe('written');
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual(state);
    expect(JSON.parse(storage.getItem(LANGUAGES_KEY)!)).toEqual({ python: 'p', java: state });
  });

  it.each([STORAGE_KEY, LANGUAGES_KEY])('puts everything back when %s cannot be written', (key) => {
    const before = { [STORAGE_KEY]: '"old state"', [LANGUAGES_KEY]: '{"typescript":"old"}', [UNDO_KEY]: '"old stack"' };
    const inner = fakeStorage(before);
    const storage = {
      ...inner,
      setItem: (k: string, v: string) => {
        if (k === key && v !== before[key as keyof typeof before]) throw new Error('quota');
        inner.setItem(k, v);
      },
    };
    expect(restoreStored(named('Mine'), { typescript: null }, [record('Old')], [record('New')], storage)).toBe('failed');
    expect(inner.getItem(STORAGE_KEY)).toBe(before[STORAGE_KEY]);
    expect(inner.getItem(LANGUAGES_KEY)).toBe(before[LANGUAGES_KEY]);
    expect(inner.getItem(UNDO_KEY)).toBe(before[UNDO_KEY]);
  });

  /** Storage with a quota on the size of all keys and values. */
  const sized = (initial: Record<string, string>, quota: number) => {
    const inner = fakeStorage(initial);
    const all = () => Object.fromEntries(Array.from({ length: inner.length }, (_, i) => inner.key(i)!).map((key) => [key, inner.getItem(key)!]));
    const size = (values: Record<string, string>) => Object.entries(values).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
    const storage = {
      ...inner,
      setItem: (key: string, value: string) => {
        if (size({ ...all(), [key]: value }) > quota) throw new Error('quota');
        inner.setItem(key, value);
      },
    };
    return { storage, all, size };
  };

  it('a restore writes everything or leaves every key as it was, whatever room is left', () => {
    const padded = (name: string, length: number) => {
      const state = named(name);
      return { ...state, selection: { ...state.selection, project: { ...state.selection.project, description: 'x'.repeat(length) } } };
    };
    const [oldest, chosen, replaced] = [
      { ...record('Oldest'), state: padded('Oldest', 900) },
      { ...record('Chosen'), state: padded('Chosen', 700) },
      record('Replaced'),
    ];
    const now = JSON.stringify(replaced.state);
    const before = {
      [UNDO_KEY]: JSON.stringify([oldest, chosen]),
      [STORAGE_KEY]: now,
      [LANGUAGES_KEY]: `{"java":${now}}`,
    };
    const used = sized(before, 0).size(before);
    const results: string[] = [];
    for (let room = 0; room <= 5000; room += 20) {
      const { storage, all } = sized(before, used + room);
      const result = restoreStored(chosen.state, { typescript: null }, [oldest, chosen], [chosen, replaced], storage);
      if (results.at(-1) !== result) results.push(result);
      if (result === 'failed') expect(all(), `room ${room}`).toEqual(before);
      else {
        expect(JSON.parse(all()[UNDO_KEY]!), `room ${room}`).toEqual([oldest, chosen, replaced]);
        expect(JSON.parse(all()[STORAGE_KEY]!)).toEqual(chosen.state);
      }
    }
    expect(results).toEqual(['failed', 'written']);
  });

  it('records that were in memory only are not needed in storage, except the chosen one', () => {
    const [unstored, chosen, kept, replaced] = [record('Unstored'), record('Chosen'), record('Kept'), record('Replaced')];
    const storage = stored([kept]);
    expect(restoreStored(chosen.state, {}, [unstored, chosen, kept], [chosen, replaced], storage)).toBe('written');
    expect(JSON.parse(storage.getItem(UNDO_KEY)!)).toEqual([chosen, kept, replaced]);
  });

  it('storage that can be read but accepts nothing counts as blocked', () => {
    const inner = fakeStorage({ [STORAGE_KEY]: '"old"' });
    const storage = {
      ...inner,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(restoreStored(named('A'), {}, [], [], storage)).toBe('blocked');
    expect(restoreStored(named('A'), {}, [], [record()], storage)).toBe('blocked');
    expect(inner.getItem(STORAGE_KEY)).toBe('"old"');
  });
});
