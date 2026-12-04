import { describe, expect, it } from 'vitest';
import { deriveArtifactId } from '@fb/engine';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { createReducer, DEFAULT_PROJECT, initialState } from '../../src/model/state.ts';
import { smallCatalog } from './fixtures.ts';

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
