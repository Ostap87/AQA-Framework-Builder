import { describe, expect, it } from 'vitest';
import { deriveArtifactId } from '@fb/engine';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { choosePreset, createReducer, DEFAULT_PROJECT, initialState, visitedSteps } from '../../src/model/state.ts';
import { presetCatalog, smallCatalog } from './fixtures.ts';

const reduce = createReducer(smallCatalog);

describe('initialState', () => {
  it('uses the default project and catalog defaults, single structure', () => {
    const s = initialState(smallCatalog);
    expect(s.selection.project).toEqual(DEFAULT_PROJECT);
    expect(s.selection.choices).toEqual({ build: ['maven'] });
    expect(s.selection.structure).toBe('single');
    expect(s.stepIndex).toBe(0);
    expect(s.touched).toEqual({ artifactId: false, basePackage: false });
  });

  it('picks multi only when defaults include both web and api', () => {
    const both = {
      ...smallCatalog,
      steps: [...smallCatalog.steps, { ...smallCatalog.steps[1]!, id: 'api', order: 4 }],
      options: [
        ...smallCatalog.options.map((o) => (o.id === 'selenide' ? { ...o, default: true } : o)),
        { ...smallCatalog.options[2]!, id: 'rest', step: 'api', default: true },
      ],
    };
    expect(initialState(both).selection.structure).toBe('multi');
    const webOnly = { ...both, options: both.options.filter((o) => o.id !== 'rest') };
    expect(initialState(webOnly).selection.structure).toBe('single');
  });

  it('works with the bundled catalog', () => {
    const s = initialState(bundledCatalog);
    expect(['single', 'multi']).toContain(s.selection.structure);
  });
});

describe('toggleOption', () => {
  const toggle = (state: ReturnType<typeof initialState>, stepId: string, optionId: string) =>
    reduce(state, { type: 'toggleOption', stepId, optionId });

  it('single-select replaces the choice', () => {
    const s = toggle(initialState(smallCatalog), 'build', 'gradle');
    expect(s.selection.choices.build).toEqual(['gradle']);
  });

  it('re-selecting the choice of a required single step keeps it', () => {
    const s = toggle(initialState(smallCatalog), 'build', 'maven');
    expect(s.selection.choices.build).toEqual(['maven']);
  });

  it('re-selecting the choice of a non-required single step clears it', () => {
    let s = toggle(initialState(smallCatalog), 'web', 'selenide');
    expect(s.selection.choices.web).toEqual(['selenide']);
    s = toggle(s, 'web', 'selenide');
    expect(s.selection.choices.web ?? []).toEqual([]);
  });

  it('multi-select toggles', () => {
    let s = toggle(initialState(smallCatalog), 'logging', 'slf4j');
    s = toggle(s, 'logging', 'log4j');
    expect(s.selection.choices.logging).toEqual(['slf4j', 'log4j']);
    s = toggle(s, 'logging', 'slf4j');
    expect(s.selection.choices.logging).toEqual(['log4j']);
  });

  it('ignores unknown steps', () => {
    const before = initialState(smallCatalog);
    expect(toggle(before, 'nope', 'x')).toBe(before);
  });
});

describe('setProjectField', () => {
  const setName = (s: ReturnType<typeof initialState>, value: string) =>
    reduce(s, { type: 'setProjectField', field: 'name', value });

  it('derives artifactId and basePackage from the name until edited manually', () => {
    let s = setName(initialState(smallCatalog), 'Мій фреймворк');
    const id = deriveArtifactId('Мій фреймворк');
    expect(s.selection.project.artifactId).toBe(id);
    expect(s.selection.project.basePackage).toBe(`com.example.${id.replace(/-/g, '')}`);

    s = reduce(s, { type: 'setProjectField', field: 'artifactId', value: 'custom-id' });
    expect(s.touched.artifactId).toBe(true);
    s = setName(s, 'Another Name');
    expect(s.selection.project.artifactId).toBe('custom-id');
    expect(s.selection.project.basePackage).toBe('com.example.customid');
  });

  it('stops re-deriving basePackage after a manual edit', () => {
    let s = reduce(initialState(smallCatalog), { type: 'setProjectField', field: 'basePackage', value: 'org.my.pkg' });
    expect(s.touched.basePackage).toBe(true);
    s = setName(s, 'Other');
    expect(s.selection.project.basePackage).toBe('org.my.pkg');
    expect(s.selection.project.artifactId).toBe('other');
  });

  it('sets non-derived fields directly', () => {
    const s = reduce(initialState(smallCatalog), { type: 'setProjectField', field: 'environments', value: ['qa'] });
    expect(s.selection.project.environments).toEqual(['qa']);
    const e = reduce(s, { type: 'setProjectField', field: 'includeExamples', value: false });
    expect(e.selection.project.includeExamples).toBe(false);
  });
});

describe('other actions', () => {
  it('goToStep, setLang, setStructure', () => {
    const s0 = initialState(smallCatalog);
    expect(reduce(s0, { type: 'goToStep', index: 2 }).stepIndex).toBe(2);
    expect(reduce(s0, { type: 'setLang', lang: 'en' }).lang).toBe('en');
    expect(reduce(s0, { type: 'setStructure', structure: 'multi' }).selection.structure).toBe('multi');
  });

  it('goToStep clamps to 0..steps.length (the final project step)', () => {
    const s0 = initialState(smallCatalog);
    expect(reduce(s0, { type: 'goToStep', index: 99 }).stepIndex).toBe(smallCatalog.steps.length);
    expect(reduce(s0, { type: 'goToStep', index: -4 }).stepIndex).toBe(0);
  });

  it('goToStep records every opened step once, in catalog order (plan y4a)', () => {
    const s0 = initialState(smallCatalog);
    expect(s0.visited).toEqual(['build']);
    let s = reduce(s0, { type: 'goToStep', index: 99 });
    expect(s.visited).toEqual(['build', 'project']);
    s = reduce(s, { type: 'goToStep', index: 1 });
    s = reduce(s, { type: 'goToStep', index: 1 });
    expect(s.visited).toEqual(['build', 'web', 'project']);
  });

  it('a new selection of the same language and a domain keep the visited steps (plan y4a)', () => {
    const s = reduce(initialState(smallCatalog), { type: 'goToStep', index: 2 });
    expect(reduce(s, { type: 'replaceSelection', selection: s.selection }).visited).toEqual(s.visited);
    const p = createReducer(presetCatalog)(initialState(presetCatalog), { type: 'goToStep', index: 2 });
    expect(choosePreset(presetCatalog, p, 'shop').state.visited).toEqual(p.visited);
  });

  it('visitedSteps keeps known ids once, in catalog order, and always the current step', () => {
    expect(visitedSteps(smallCatalog, ['project', 'web', 'gone', 'web', 3, null, '__proto__'], 0)).toEqual(['build', 'web', 'project']);
    expect(visitedSteps(smallCatalog, [], 3)).toEqual(['project']);
  });

  it('renameModule sets and clears renames', () => {
    let s = reduce(initialState(smallCatalog), { type: 'renameModule', from: 'core', to: 'engine' });
    expect(s.selection.moduleRenames).toEqual({ core: 'engine' });
    s = reduce(s, { type: 'renameModule', from: 'core', to: '' });
    expect(s.selection.moduleRenames).toBeUndefined();
  });

  it('replaceState replaces the whole state', () => {
    const s0 = initialState(smallCatalog);
    const next = { ...s0, lang: 'en' as const, stepIndex: 2, touched: { artifactId: true, basePackage: false } };
    expect(reduce(s0, { type: 'replaceState', state: next })).toBe(next);
  });

  it('replaceSelection swaps the selection and marks diverging derived fields as touched', () => {
    const s0 = initialState(smallCatalog);
    const selection = {
      ...s0.selection,
      project: { ...DEFAULT_PROJECT, name: 'X', artifactId: 'weird-id', basePackage: 'a.b' },
    };
    const s = reduce(s0, { type: 'replaceSelection', selection });
    expect(s.selection).toBe(selection);
    expect(s.touched).toEqual({ artifactId: true, basePackage: true });
  });
});

describe('domain presets (plan 3l, R-P4)', () => {
  const reducePresets = createReducer(presetCatalog);
  const toggle = (state: ReturnType<typeof initialState>, stepId: string, optionId: string) =>
    reducePresets(state, { type: 'toggleOption', stepId, optionId });

  it('starts as Generic with nothing preset-added', () => {
    expect(initialState(presetCatalog).presetAdded).toEqual([]);
    expect('preset' in initialState(presetCatalog).selection).toBe(false);
  });

  it('choosing a domain adds its recommendations and remembers them as preset-added', () => {
    const r = choosePreset(presetCatalog, initialState(presetCatalog), 'shop');
    expect(r.added).toEqual(['playwright', 'slf4j']);
    expect(r.state.selection.preset).toBe('shop');
    expect(r.state.selection.choices).toEqual({ build: ['maven'], web: ['playwright'], logging: ['slf4j'] });
    expect(r.state.presetAdded).toEqual(['playwright', 'slf4j']);
  });

  it('switching domains withdraws untouched preset options and keeps the ones the user toggled', () => {
    let s = choosePreset(presetCatalog, initialState(presetCatalog), 'shop').state;
    s = toggle(toggle(s, 'web', 'playwright'), 'web', 'playwright');
    expect(s.presetAdded).toEqual(['slf4j']);

    const r = choosePreset(presetCatalog, s, 'bank');
    expect(r.withdrawn).toEqual(['slf4j']);
    expect(r.state.selection.choices).toEqual({ build: ['maven'], web: ['playwright'], logging: ['log4j'] });
    expect(r.state.selection.preset).toBe('bank');
    expect(r.state.presetAdded).toEqual(['log4j']);
  });

  it('Generic withdraws the preset options and gives back the original selection', () => {
    const start = initialState(presetCatalog);
    const shop = choosePreset(presetCatalog, start, 'shop').state;
    const generic = choosePreset(presetCatalog, shop, null);
    expect(generic.state.selection).toEqual(start.selection);
    expect(generic.state.presetAdded).toEqual([]);
  });

  it('replaceSelection forgets what the preset added unless it is given', () => {
    const shop = choosePreset(presetCatalog, initialState(presetCatalog), 'shop').state;
    expect(reducePresets(shop, { type: 'replaceSelection', selection: shop.selection }).presetAdded).toEqual([]);
    expect(
      reducePresets(shop, { type: 'replaceSelection', selection: shop.selection, presetAdded: ['slf4j'] }).presetAdded,
    ).toEqual(['slf4j']);
  });
});