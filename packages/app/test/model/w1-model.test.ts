import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { bundledCatalogs } from '../../src/data/catalog-bundle.ts';
import { UI } from '../../src/i18n/ui.ts';
import { catalogSize } from '../../src/model/languages.ts';
import { LoadError, loadPart } from '../../src/model/load-part.ts';
import { fromShareHash, shareLearning, toShareHash } from '../../src/model/share.ts';
import { initialState, switchLanguage, TUTORIAL_STEP } from '../../src/model/state.ts';
import { keepStartedOver, selectionKey } from '../../src/model/undo.ts';
import type { UndoRecord } from '../../src/model/undo.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';

// Plan w1: the model behind the flow and text changes.
describe('learning mode in a share link (R-U208)', () => {
  const { selection } = initialState(fixtureCatalog);

  it('is carried only when it is on; a link without it stays exactly as before', () => {
    expect(toShareHash(selection, true)).toBe(`${toShareHash(selection)}&learning=on`);
    expect(toShareHash(selection, false)).toBe(toShareHash(selection));
    expect(shareLearning(toShareHash(selection, true))).toBe(true);
    expect(shareLearning(toShareHash(selection))).toBe(false);
  });

  it('does not change how the selection is read', () => {
    expect(fromShareHash(toShareHash(selection, true), fixtureCatalog)).toEqual(fromShareHash(toShareHash(selection), fixtureCatalog));
  });
});

describe('the first switch to a language keeps the tutorial (R-U207)', () => {
  const byLanguage = (language: string) => bundledCatalogs.find((c) => c.language === language)!;
  const withTutorial = (catalog: Catalog, id: string) => {
    const state = initialState(catalog);
    return { ...state, selection: { ...state.selection, choices: { ...state.selection.choices, [TUTORIAL_STEP]: [id] } } };
  };

  it('for every pair of languages', () => {
    for (const from of bundledCatalogs) {
      for (const to of bundledCatalogs) {
        if (from === to) continue;
        const next = switchLanguage(to, withTutorial(from, 'tutorial-uk'), null);
        expect(next.selection.choices[TUTORIAL_STEP], `${from.language} to ${to.language}`).toEqual(['tutorial-uk']);
      }
    }
  });

  it('not over the saved choices of the language, and not an option it does not have', () => {
    const java = withTutorial(byLanguage('java'), 'tutorial-uk');
    const ts = byLanguage('typescript');
    expect(switchLanguage(ts, java, initialState(ts)).selection.choices[TUTORIAL_STEP]).toBeUndefined();
    expect(switchLanguage(ts, withTutorial(byLanguage('java'), 'unknown'), null).selection.choices[TUTORIAL_STEP]).toBeUndefined();
    expect(switchLanguage(fixtureCatalog, java, null).selection.choices[TUTORIAL_STEP]).toBeUndefined();
  });
});

describe('start over and the undo stack (R-U205)', () => {
  const defaults = initialState(fixtureCatalog);
  const named = (name: string) => ({ ...defaults, selection: { ...defaults.selection, project: { ...defaults.selection.project, name } } });
  const none = () => null;

  it('keeps the replaced selection, also the untouched one of a link', () => {
    const linked = named('From a link');
    const mine = named('Mine');
    const afterLink: UndoRecord = { id: 'a', state: mine, languages: {}, applied: selectionKey(linked.selection) };
    const next = keepStartedOver([afterLink], { stored: linked, state: linked }, defaults.selection, none);
    expect(next.map((r) => r.state.selection.project.name)).toEqual(['Mine', 'From a link']);
  });

  it('keeps nothing when the selection is the default one already', () => {
    const records: UndoRecord[] = [];
    expect(keepStartedOver(records, { stored: defaults, state: defaults }, defaults.selection, none)).toBe(records);
  });
});

describe('the size of a language catalog (R-U212)', () => {
  it('counts what the user can choose', () => {
    expect(catalogSize(fixtureCatalog)).toEqual({ options: 11, steps: 5 });
  });
});

describe('loading a part of the app on demand (R-U202)', () => {
  it('reports a failed import() as a LoadError, whatever its text', async () => {
    await expect(loadPart(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))).rejects.toBeInstanceOf(LoadError);
    await expect(loadPart(() => Promise.resolve(1))).resolves.toBe(1);
  });
});

describe('Ukrainian terms (R-U211)', () => {
  it('the interface says "варіант" and "галузь", never "опція" or "домен"', () => {
    for (const [key, value] of Object.entries(UI.uk)) expect(value, key).not.toMatch(/опці|домен|стартер|пресет/i);
  });
});
