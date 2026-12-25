import { decompressFromEncodedURIComponent } from 'lz-string';
import { describe, expect, it } from 'vitest';
import { validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { bundledCatalogFor, bundledCatalogs } from '../../src/data/catalog-bundle.ts';
import { uiMessage } from '../../src/i18n/ui.ts';
import { catalogForSelection, withCatalogLanguage } from '../../src/model/languages.ts';
import { LANGUAGES_KEY, loadLanguageState, loadState, save, STORAGE_KEY } from '../../src/model/persist.ts';
import { sanitize } from '../../src/model/sanitize.ts';
import { openShareLink } from '../../src/model/share-open.ts';
import { fromShareHash, toShareHash } from '../../src/model/share.ts';
import {
  createReducer,
  differsFromDefaults,
  initialState,
  supportedStructures,
  switchLanguage,
  TUTORIAL_STEP,
} from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { exportJson, importJson } from '../../src/model/transfer.ts';
import { pythonCatalog as py } from '../fixtures/python-catalog.ts';

const java = bundledCatalogFor('java')!;
const ts = bundledCatalogFor('typescript')!;
/** Plan 9a: the three languages, Python as a small in-memory catalog. */
const three: readonly Catalog[] = [java, ts, py];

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

/** Every chosen id is an option of `catalog` under the step it is chosen in. */
function onlyIdsOf(catalog: Catalog, selection: Selection): void {
  for (const [stepId, ids] of Object.entries(selection.choices)) {
    expect(catalog.steps.some((s) => s.id === stepId), `${catalog.language} step ${stepId}`).toBe(true);
    for (const id of ids) {
      expect(
        catalog.options.some((o) => o.id === id && o.step === stepId),
        `${catalog.language} option ${stepId}/${id}`,
      ).toBe(true);
    }
  }
}

/** A Java state the user has changed: another runner, extra options, a renamed module. */
function changedJavaState(): AppState {
  const reduce = createReducer(java);
  let state: AppState = reduce({ ...initialState(java), lang: 'en' }, { type: 'goToStep', index: 5 });
  state = reduce(state, { type: 'toggleOption', stepId: 'logging', optionId: java.options.find((o) => o.step === 'logging')!.id });
  state = reduce(state, { type: 'setProjectField', field: 'name', value: 'Shop Checks' });
  state = reduce(state, { type: 'setStructure', structure: 'multi' });
  return state;
}

describe('bundled languages', () => {
  it('offers Java first, then TypeScript, Python and C# (plans 9a, 10a)', () => {
    expect(bundledCatalogs.map((c) => c.language)).toEqual(['java', 'typescript', 'python', 'csharp']);
    expect(ts.structures).toEqual(['single', 'multi']);
    expect(supportedStructures(java)).toEqual(['single', 'multi']);
    expect(supportedStructures(ts)).toEqual(['single', 'multi']);
  });
});

describe('initial state per language', () => {
  it('Java defaults carry no `language` key (the shape every older selection has)', () => {
    const state = initialState(java);
    expect('language' in state.selection).toBe(false);
    onlyIdsOf(java, state.selection);
    expect(validateSelection(java, state.selection)).toEqual([]);
  });

  it('TypeScript defaults carry `language: typescript`, are single-module and valid', () => {
    const state = initialState(ts);
    expect(state.selection.language).toBe('typescript');
    // Web and API tools are both defaults, yet the catalog lists `single` first, and the first structure wins (plan 7b2).
    expect(state.selection.structure).toBe('single');
    onlyIdsOf(ts, state.selection);
    expect(validateSelection(ts, state.selection)).toEqual([]);
  });

  it('TypeScript may switch to multi-module, a valid selection', () => {
    const state = createReducer(ts)(initialState(ts), { type: 'setStructure', structure: 'multi' });
    expect(state.selection.structure).toBe('multi');
    expect(validateSelection(ts, state.selection)).toEqual([]);
  });

  it('the reducer never sets a structure the language does not support', () => {
    const singleOnly = { ...ts, structures: ['single' as const] };
    const state = initialState(singleOnly);
    expect(createReducer(singleOnly)(state, { type: 'setStructure', structure: 'multi' })).toBe(state);
  });
});

describe('switching the language (Review Focus 3: never mixed ids)', () => {
  it('a changed Java selection differs from the Java defaults; the defaults do not', () => {
    expect(differsFromDefaults(java, initialState(java).selection)).toBe(false);
    expect(differsFromDefaults(ts, initialState(ts).selection)).toBe(false);
    expect(differsFromDefaults(java, changedJavaState().selection)).toBe(true);
    // A switch takes the tutorial along (plan w1), so it is not left behind.
    const { selection } = initialState(java);
    expect(differsFromDefaults(java, { ...selection, choices: { ...selection.choices, [TUTORIAL_STEP]: ['tutorial-uk'] } })).toBe(false);
    // Project fields alone do not count: a switch keeps them.
    const renamed = createReducer(java)(initialState(java), { type: 'setProjectField', field: 'name', value: 'X' });
    expect(differsFromDefaults(java, renamed.selection)).toBe(false);
  });

  it('Java to TypeScript (nothing saved): TypeScript defaults, the project fields kept, only TypeScript ids', () => {
    const from = changedJavaState();
    const to = switchLanguage(ts, from, null);
    expect(to.selection.language).toBe('typescript');
    expect(to.selection.structure).toBe('single');
    expect(to.selection.moduleRenames).toBeUndefined();
    expect(to.selection.project).toEqual(from.selection.project);
    expect(to.selection.project).not.toBe(from.selection.project);
    expect(to.selection.choices).toEqual(initialState(ts).selection.choices);
    expect(to.lang).toBe('en');
    expect(to.stepIndex).toBe(0);
    onlyIdsOf(ts, to.selection);
    expect(validateSelection(ts, to.selection)).toEqual([]);
  });

  it('TypeScript back to Java restores the saved Java state, with only Java ids and no `language`', () => {
    const javaState = changedJavaState();
    const tsState = switchLanguage(ts, javaState, null);
    const back = switchLanguage(java, tsState, javaState);
    expect(back.selection).toEqual(javaState.selection);
    expect('language' in back.selection).toBe(false);
    expect(back.stepIndex).toBe(0);
    // Plan y4a: every language has its own visited steps.
    expect(tsState.visited).toEqual([ts.steps[0]!.id]);
    expect(back.visited).toEqual(javaState.visited);
    onlyIdsOf(java, back.selection);
  });

  it('a selection with ids of both catalogs keeps only the ids of the catalog it is read against', () => {
    const javaIds = initialState(java).selection.choices;
    const tsIds = initialState(ts).selection.choices;
    const mixed: Selection = {
      language: 'typescript',
      project: initialState(ts).selection.project,
      structure: 'single',
      choices: { ...javaIds, ...Object.fromEntries(Object.entries(tsIds).map(([s, ids]) => [s, [...ids, ...(javaIds[s] ?? [])]])) },
    };
    const forTs = sanitize(ts, mixed);
    onlyIdsOf(ts, forTs.selection);
    expect(forTs.selection.language).toBe('typescript');
    expect(forTs.dropped.length).toBeGreaterThan(0);
    const forJava = sanitize(java, { ...mixed, language: undefined } as Selection);
    onlyIdsOf(java, forJava.selection);
    expect('language' in forJava.selection).toBe(false);
  });

  it('a TypeScript multi selection is kept; a single-only catalog reads it as single, reported as dropped', () => {
    expect(sanitize(ts, { ...initialState(ts).selection, structure: 'multi' }).selection.structure).toBe('multi');
    const singleOnly = { ...ts, structures: ['single' as const] };
    const result = sanitize(singleOnly, { ...initialState(singleOnly).selection, structure: 'multi' });
    expect(result.selection.structure).toBe('single');
    expect(result.dropped).toEqual(['structure']);
  });
});

describe('catalogForSelection', () => {
  it('absent language is Java; typescript is TypeScript; anything else is an error', () => {
    const pick = (raw: unknown) => {
      const r = catalogForSelection(bundledCatalogs, raw);
      return r.ok ? r.catalog.language : r.error;
    };
    expect(pick({ project: {}, choices: {} })).toBe('java');
    expect(pick({ language: 'typescript' })).toBe('typescript');
    expect(pick({ language: 'cobol' })).toEqual(uiMessage('error.language.unsupported'));
    expect(pick({ language: 7 })).toEqual(uiMessage('error.language.unsupported'));
    // A one-language app (tests, a single catalog) has no TypeScript.
    expect(catalogForSelection(java, { language: 'typescript' }).ok).toBe(false);
  });

  it('withCatalogLanguage sets the key only for a non-Java catalog', () => {
    const s = initialState(java).selection;
    expect(withCatalogLanguage(ts, s).language).toBe('typescript');
    expect('language' in withCatalogLanguage(java, { ...s, language: 'typescript' })).toBe(false);
  });
});

describe('persistence per language (Review Focus 1)', () => {
  it('state saved before plan 7a (no language, no per-language map) loads as Java with nothing dropped', () => {
    const { visited: _visited, ...fresh } = initialState(java);
    const old = { ...fresh, lang: 'en', stepIndex: 3 };
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(old) });
    const loaded = loadState(bundledCatalogs, storage, 'uk');
    expect(loaded?.dropped).toEqual([]);
    // Plan y4a: such a state has no visited steps; the ones up to the saved step count as visited.
    expect(loaded?.state).toEqual({ ...old, visited: java.steps.slice(0, 4).map((s) => s.id) });
    expect('language' in loaded!.state.selection).toBe(false);
  });

  it('keeps one state per language plus the current one', () => {
    const storage = fakeStorage();
    const javaState = changedJavaState();
    save(javaState, storage);
    const tsState = switchLanguage(ts, javaState, loadLanguageState(ts, storage));
    save(tsState, storage);

    const current = loadState(bundledCatalogs, storage);
    expect(current?.state.selection.language).toBe('typescript');
    expect(current?.state).toEqual(tsState);
    const map = JSON.parse(storage.getItem(LANGUAGES_KEY)!) as Record<string, AppState>;
    expect(Object.keys(map).sort()).toEqual(['java', 'typescript']);
    expect(loadLanguageState(java, storage)).toEqual(javaState);
    expect(loadLanguageState(ts, storage)).toEqual(tsState);
  });

  it('a stored state of a language the app does not offer counts as nothing stored', () => {
    const state = { ...initialState(ts), selection: { ...initialState(ts).selection, language: 'cobol' } };
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    expect(loadState(bundledCatalogs, storage)).toBeNull();
    // A one-language (Java) app does not read a TypeScript state as Java.
    const tsStorage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(initialState(ts)) });
    expect(loadState(java, tsStorage)).toBeNull();
  });

  it('a per-language entry holding another language is ignored', () => {
    const storage = fakeStorage({ [LANGUAGES_KEY]: JSON.stringify({ typescript: initialState(java) }) });
    expect(loadLanguageState(ts, storage)).toBeNull();
    expect(loadLanguageState(java, fakeStorage({ [LANGUAGES_KEY]: '{oops' }))).toBeNull();
  });
});

describe('share links and export/import carry the language only for non-Java (R-T2)', () => {
  it('a Java link has no language and opens Java, exactly as before plan 7a', () => {
    const selection = changedJavaState().selection;
    const hash = toShareHash(selection);
    expect(decompressFromEncodedURIComponent(hash.slice('#cfg='.length))).not.toContain('language');
    expect(fromShareHash(hash, bundledCatalogs)).toEqual({ ok: true, selection, dropped: [] });
  });

  it('a TypeScript link round-trips with its language', () => {
    const selection = initialState(ts).selection;
    const hash = toShareHash(selection);
    expect(decompressFromEncodedURIComponent(hash.slice('#cfg='.length))).toContain('"language":"typescript"');
    expect(fromShareHash(hash, bundledCatalogs)).toEqual({ ok: true, selection, dropped: [] });
    // A Java-only app cannot open it (and does not read it as Java).
    expect(fromShareHash(hash, java)).toEqual({ ok: false, error: uiMessage('error.language.unsupported') });
  });

  it('opening a TypeScript link in a Java wizard switches to TypeScript on the Project step; the Java state can come back', () => {
    const javaState = changedJavaState();
    const opened = openShareLink(bundledCatalogs, javaState, toShareHash(initialState(ts).selection), true);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.state.selection.language).toBe('typescript');
    expect(opened.state.stepIndex).toBe(ts.steps.length);
    onlyIdsOf(ts, opened.state.selection);
    expect(opened.previous).toEqual(javaState);
    // Plan y4a: Java's visited steps do not carry over; TypeScript's own saved list does.
    expect(opened.state.visited).toEqual(['project']);
    const saved = openShareLink(bundledCatalogs, javaState, toShareHash(initialState(ts).selection), true, () => ['web', 'gone']);
    expect(saved.ok && saved.state.visited).toEqual(['web', 'project']);
  });

  it('the export envelope carries `language` only for TypeScript; import round-trips both', () => {
    const javaSelection = changedJavaState().selection;
    const javaText = exportJson(javaSelection, java.catalogVersion);
    expect(javaText).not.toContain('"language"');
    expect(importJson(javaText, bundledCatalogs)).toEqual({ ok: true, selection: javaSelection, dropped: [] });

    const tsSelection = initialState(ts).selection;
    const tsText = exportJson(tsSelection, ts.catalogVersion);
    expect((JSON.parse(tsText) as { selection: Selection }).selection.language).toBe('typescript');
    expect(importJson(tsText, bundledCatalogs)).toEqual({ ok: true, selection: tsSelection, dropped: [] });
    expect(importJson(tsText, java)).toEqual({ ok: false, error: uiMessage('error.language.unsupported') });
  });
});

describe('Python, the third language (plan 9a, in-memory catalog)', () => {
  it('Python defaults carry `language: python`, are single-module, valid and hold only Python ids', () => {
    const state = initialState(py);
    expect(state.selection.language).toBe('python');
    expect(state.selection.structure).toBe('single');
    expect(supportedStructures(py)).toEqual(['single']);
    expect(state.selection.choices).toEqual({ build: ['python-314'], runner: ['pytest'], web: ['playwright-web'] });
    onlyIdsOf(py, state.selection);
    expect(validateSelection(py, state.selection)).toEqual([]);
    expect(createReducer(py)(state, { type: 'setStructure', structure: 'multi' })).toBe(state);
  });

  it('Java to Python and back: Python defaults with the project kept, then the changed Java state again', () => {
    const javaState = changedJavaState();
    const pyState = switchLanguage(py, javaState, null);
    expect(pyState.selection.language).toBe('python');
    expect(pyState.selection.structure).toBe('single');
    expect(pyState.selection.moduleRenames).toBeUndefined();
    expect(pyState.selection.project).toEqual(javaState.selection.project);
    onlyIdsOf(py, pyState.selection);
    expect(switchLanguage(java, pyState, javaState).selection).toEqual(javaState.selection);
  });

  it('picks the Python catalog for `language: python` only when the app has one', () => {
    expect(catalogForSelection(three, { language: 'python' })).toEqual({ ok: true, catalog: py });
    expect(catalogForSelection([java, ts], { language: 'python' }).ok).toBe(false);
    expect(withCatalogLanguage(py, initialState(java).selection).language).toBe('python');
  });

  it('sanitize keeps only Python ids and reads a multi selection as single', () => {
    const mixed: Selection = {
      ...initialState(py).selection,
      structure: 'multi',
      choices: { build: ['node-24', 'python-312'], runner: ['playwright-test', 'pytest'], web: ['playwright-web'] },
    };
    const result = sanitize(py, mixed);
    expect(result.selection.structure).toBe('single');
    expect(result.selection.choices).toEqual({ build: ['python-312'], runner: ['pytest'], web: ['playwright-web'] });
    expect(result.selection.language).toBe('python');
    expect(result.dropped).toContain('structure');
    onlyIdsOf(py, result.selection);
  });

  it('keeps one state per language for all three', () => {
    const storage = fakeStorage();
    const javaState = changedJavaState();
    save(javaState, storage);
    const tsState = switchLanguage(ts, javaState, loadLanguageState(ts, storage));
    save(tsState, storage);
    const pyState = createReducer(py)(switchLanguage(py, tsState, loadLanguageState(py, storage)), {
      type: 'toggleOption',
      stepId: 'build',
      optionId: 'python-312',
    });
    save(pyState, storage);

    expect(loadState(three, storage)?.state).toEqual(pyState);
    const map = JSON.parse(storage.getItem(LANGUAGES_KEY)!) as Record<string, AppState>;
    expect(Object.keys(map).sort()).toEqual(['java', 'python', 'typescript']);
    expect(loadLanguageState(java, storage)).toEqual(javaState);
    expect(loadLanguageState(ts, storage)).toEqual(tsState);
    expect(loadLanguageState(py, storage)).toEqual(pyState);
    // An app without Python does not read the current Python state.
    expect(loadState([java, ts], storage)).toBeNull();
  });

  it('a Python link round-trips with its language and switches a Java wizard to Python', () => {
    const selection = initialState(py).selection;
    const hash = toShareHash(selection);
    expect(decompressFromEncodedURIComponent(hash.slice('#cfg='.length))).toContain('"language":"python"');
    expect(fromShareHash(hash, three)).toEqual({ ok: true, selection, dropped: [] });
    expect(fromShareHash(hash, [java, ts])).toEqual({ ok: false, error: uiMessage('error.language.unsupported') });

    const javaState = changedJavaState();
    const opened = openShareLink(three, javaState, hash, true);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.state.selection.language).toBe('python');
    expect(opened.state.stepIndex).toBe(py.steps.length);
    onlyIdsOf(py, opened.state.selection);
    expect(opened.previous).toEqual(javaState);
  });

  it('the export envelope carries `language: python`; import round-trips it', () => {
    const selection = initialState(py).selection;
    const text = exportJson(selection, py.catalogVersion);
    expect((JSON.parse(text) as { selection: Selection }).selection.language).toBe('python');
    expect(importJson(text, three)).toEqual({ ok: true, selection, dropped: [] });
    expect(importJson(text, [java, ts])).toEqual({ ok: false, error: uiMessage('error.language.unsupported') });
  });
});