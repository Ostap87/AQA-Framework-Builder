import { describe, expect, it } from 'vitest';
import { choosePreset, createReducer, initialState } from '../../src/model/state.ts';
import {
  clearUndo,
  hasStoredState,
  LANGUAGES_KEY,
  LEARNING_KEY,
  load,
  loadLearning,
  loadState,
  loadUndo,
  restoreLanguageEntries,
  save,
  saveLearning,
  saveUndo,
  STORAGE_KEY,
  storedLanguageEntry,
  UNDO_KEY,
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

describe('persist: the undo record (plan z2a)', () => {
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  const record = () => ({
    state: createReducer(smallCatalog)({ ...initialState(smallCatalog), lang: 'en' as const }, { type: 'goToStep', index: 2 }),
    languages: { typescript: { any: ['shape'] }, python: null },
    applied: '{"a":1}',
  });

  it('round-trips under its own key and is removed by clearUndo; the other keys are not touched', () => {
    const storage = fakeStorage();
    expect(UNDO_KEY).toBe('fb.undo.v1');
    expect(loadUndo(smallCatalog, storage)).toBeNull();
    saveUndo(record(), storage);
    expect(loadUndo(smallCatalog, storage)).toEqual(record());
    expect(storage.length).toBe(1);
    expect(hasStoredState(storage)).toBe(false);
    expect(loadLearning(storage)).toBeNull();
    clearUndo(storage);
    expect(storage.getItem(UNDO_KEY)).toBeNull();
    expect(loadUndo(smallCatalog, storage)).toBeNull();
  });

  it('sanitizes the kept state against the catalog, like a stored state', () => {
    const { state, ...rest } = record();
    const stale = { ...state, stepIndex: 99, selection: { ...state.selection, choices: { build: ['maven'], gone: ['x'] } } };
    const loaded = loadUndo(smallCatalog, fakeStorage({ [UNDO_KEY]: JSON.stringify({ ...rest, state: stale }) }));
    expect(loaded?.state.selection.choices).toEqual({ build: ['maven'] });
    expect(loaded?.state.stepIndex).toBe(smallCatalog.steps.length);
  });

  it.each([
    ['invalid JSON', '{oops'],
    ['not an object', '[1]'],
    ['null', 'null'],
    ['no state', JSON.stringify({ ...record(), state: undefined })],
    ['a state without a selection', JSON.stringify({ ...record(), state: { lang: 'en' } })],
    ['a state of an unknown language', JSON.stringify({ ...record(), state: { selection: { language: 'cobol' } } })],
    ['languages of a wrong shape', JSON.stringify({ ...record(), languages: ['typescript'] })],
    ['no languages', JSON.stringify({ ...record(), languages: undefined })],
    ['applied that is not a string', JSON.stringify({ ...record(), applied: 7 })],
  ])('a malformed record is no record: %s', (_name, text) => {
    expect(loadUndo(smallCatalog, fakeStorage({ [UNDO_KEY]: text }))).toBeNull();
  });

  it('never throws when storage is blocked or full', () => {
    expect(loadUndo(smallCatalog, blocked)).toBeNull();
    expect(storedLanguageEntry('typescript', blocked)).toBeNull();
    expect(() => saveUndo(record(), blocked)).not.toThrow();
    expect(() => clearUndo(blocked)).not.toThrow();
    expect(() => restoreLanguageEntries({ typescript: null }, blocked)).not.toThrow();
  });

  it('reads a language entry exactly as stored, null when there is none', () => {
    const storage = fakeStorage({ [LANGUAGES_KEY]: JSON.stringify({ typescript: { odd: 1 } }) });
    expect(storedLanguageEntry('typescript', storage)).toEqual({ odd: 1 });
    expect(storedLanguageEntry('python', storage)).toBeNull();
    expect(storedLanguageEntry('java', fakeStorage())).toBeNull();
  });

  it('writes kept language entries back: null removes the entry, the others stay', () => {
    const storage = fakeStorage({ [LANGUAGES_KEY]: JSON.stringify({ java: 'j', typescript: 'link', python: 'link' }) });
    restoreLanguageEntries({ typescript: { odd: 1 }, python: null }, storage);
    expect(JSON.parse(storage.getItem(LANGUAGES_KEY)!)).toEqual({ java: 'j', typescript: { odd: 1 } });
    const empty = fakeStorage();
    restoreLanguageEntries({}, empty);
    expect(empty.length).toBe(0);
  });
});
