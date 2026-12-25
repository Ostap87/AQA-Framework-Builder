import { validateSelection } from '@fb/engine';
import type { Catalog, Option, Selection } from '@fb/engine';
import { describe, expect, it } from 'vitest';
import { bundledCatalogs } from '../../src/data/catalog-bundle.ts';
import { blockersInStep, replacementFor } from '../../src/model/replace.ts';
import { createReducer, initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';

// Plan w1 (R-U206): "Replace A with B" for a conflict inside one step.
const text = (en: string) => ({ en, uk: `${en} (uk)` });
const base = fixtureCatalog.options.find((o) => o.id === 'assertj')!;
const tool = (id: string, constraints: Option['constraints'] = []): Option => ({ ...base, id, name: id, step: 'reports', default: false, constraints });
const conflicts = (...options: string[]) => ({ type: 'conflictsWith' as const, options, reason: text(`not with ${options.join()}`), fixStep: 'reports' });
const requires = (fixStep: string, ...options: string[]) => ({ type: 'requiresAnyOf' as const, options, reason: text(`needs ${options.join()}`), fixStep });
const catalog: Catalog = {
  ...fixtureCatalog,
  options: [
    ...fixtureCatalog.options.filter((o) => o.step !== 'reports'),
    tool('one'),
    tool('one-addon', [requires('reports', 'one')]),
    tool('two', [conflicts('one')]),
    tool('three', [conflicts('one'), requires('runner', 'testng')]),
    tool('needy', [requires('reports', 'one', 'two')]),
    // Only `four` says that it does not go with `one` and `two`; both sides are not always declared.
    tool('four', [conflicts('one', 'two')]),
    tool('broken', [requires('runner', 'testng')]),
    { ...tool('other-step', [conflicts('two')]), step: 'assertions' },
    { ...tool('was-broken', [conflicts('one')]), step: 'assertions' },
  ],
};
const select = (...reports: string[]): Selection => {
  const { selection } = initialState(catalog);
  return { ...selection, choices: { ...selection.choices, reports } };
};

describe('replacementFor', () => {
  it('names the chosen options of the step that the option conflicts with', () => {
    expect(replacementFor(catalog, select('one'), 'two')).toEqual(['one']);
  });

  it('also takes out what only works with a replaced option', () => {
    expect(replacementFor(catalog, select('one', 'one-addon'), 'two')).toEqual(['one', 'one-addon']);
  });

  it('also takes out an option that itself does not go with the new one, unavailable before or not', () => {
    expect(replacementFor(catalog, select('one', 'four'), 'two')).toEqual(['one', 'four']);
  });

  it('leaves an option alone whose problem is another one', () => {
    expect(replacementFor(catalog, select('one', 'broken'), 'two')).toEqual(['one']);
  });

  it('offers nothing when the replacement would break a choice of another step, even if it repairs one', () => {
    const { choices, ...rest } = select('one');
    const selection = { ...rest, choices: { ...choices, assertions: ['other-step', 'was-broken'] } };
    expect(replacementFor(catalog, selection, 'two')).toBeNull();
  });

  it('offers nothing when the option would still be unavailable, is available, or needs an addition instead', () => {
    expect(replacementFor(catalog, select('one'), 'three')).toBeNull();
    expect(replacementFor(catalog, select(), 'two')).toBeNull();
    expect(replacementFor(catalog, select(), 'needy')).toBeNull();
    expect(replacementFor(catalog, select('one'), 'unknown')).toBeNull();
  });

  it('every offered replacement in the catalogs makes the option chosen and the selection no less valid', () => {
    let offered = 0;
    for (const real of bundledCatalogs) {
      const state = initialState(real);
      const reduce = createReducer(real);
      for (const a of real.options.filter((o) => o.status !== 'hidden')) {
        const chosen = (state.selection.choices[a.step] ?? []).includes(a.id) ? state : reduce(state, { type: 'toggleOption', stepId: a.step, optionId: a.id });
        for (const b of real.options.filter((o) => o.step === a.step && o.id !== a.id && o.status !== 'hidden')) {
          const remove = replacementFor(real, chosen.selection, b.id);
          if (remove === null) continue;
          offered++;
          const after = reduce(chosen, { type: 'replaceOptions', stepId: b.step, remove, add: b.id });
          expect(after.selection.choices[b.step], `${real.language} ${b.id}`).toContain(b.id);
          for (const id of remove) expect(after.selection.choices[b.step]).not.toContain(id);
          expect(validateSelection(real, after.selection).length).toBeLessThanOrEqual(validateSelection(real, chosen.selection).length);
        }
      }
    }
    expect(offered).toBeGreaterThan(20);
  }, 60_000);
});

describe('blockersInStep', () => {
  it('gives the options of the same step to change: the conflicting chosen ones, else the ones that are needed', () => {
    expect(blockersInStep(catalog, select('one'), 'three')).toEqual(['one']);
    expect(blockersInStep(catalog, select(), 'needy')).toEqual(['one', 'two']);
    expect(blockersInStep(catalog, select(), 'two')).toEqual([]);
  });
});

describe('the replaceOptions action', () => {
  it('swaps the options in one change; both are the choice of the user from then on', () => {
    const state = { ...initialState(catalog), selection: select('one', 'one-addon'), presetAdded: ['one', 'assertj'] };
    const next = createReducer(catalog)(state, { type: 'replaceOptions', stepId: 'reports', remove: ['one', 'one-addon'], add: 'two' });
    expect(next.selection.choices['reports']).toEqual(['two']);
    expect(next.presetAdded).toEqual(['assertj']);
  });
});
