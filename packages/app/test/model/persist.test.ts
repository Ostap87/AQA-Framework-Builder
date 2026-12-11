import { describe, expect, it } from 'vitest';
import { choosePreset, initialState } from '../../src/model/state.ts';
import { LEARNING_KEY, load, loadLearning, loadState, save, saveLearning, STORAGE_KEY } from '../../src/model/persist.ts';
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
    const state = { ...initialState(smallCatalog), lang: 'en' as const, stepIndex: 2 };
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

describe('persist: learning mode (plan 5d)', () => {
  it('round-trips on and off under its own key', () => {
    const storage = fakeStorage();
    expect(loadLearning(storage)).toBe(false);
    saveLearning(true, storage);
    expect(storage.getItem(LEARNING_KEY)).toBe('on');
    expect(loadLearning(storage)).toBe(true);
    saveLearning(false, storage);
    expect(loadLearning(storage)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('is off for anything unexpected and survives blocked storage', () => {
    expect(loadLearning(fakeStorage({ [LEARNING_KEY]: 'true' }))).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadLearning(blocked)).toBe(false);
    expect(() => saveLearning(true, blocked)).not.toThrow();
  });
});
