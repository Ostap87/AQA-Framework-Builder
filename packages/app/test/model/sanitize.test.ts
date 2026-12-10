import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT } from '../../src/model/state.ts';
import { sanitize } from '../../src/model/sanitize.ts';
import { validateSelection } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { option, presetCatalog, smallCatalog } from './fixtures.ts';

const sel = (over: Record<string, unknown>) => ({
  project: DEFAULT_PROJECT,
  structure: 'single',
  choices: { build: ['maven'] },
  ...over,
});

describe('sanitize', () => {
  it('keeps a valid selection untouched', () => {
    const r = sanitize(smallCatalog, sel({}) as never);
    expect(r.dropped).toEqual([]);
    expect(r.selection.choices).toEqual({ build: ['maven'] });
  });

  it('drops unknown steps and options as step/option', () => {
    const r = sanitize(smallCatalog, sel({ choices: { build: ['maven', 'ant'], ghost: ['a', 'b'], web: ['slf4j'] } }) as never);
    expect(r.selection.choices).toEqual({ build: ['maven'] });
    expect(r.dropped).toEqual(['build/ant', 'ghost/a', 'ghost/b', 'web/slf4j']);
  });

  it('coerces a non-array choices value to empty and reports it', () => {
    const r = sanitize(smallCatalog, sel({ choices: { build: 'maven', logging: ['slf4j'] } }) as never);
    expect(r.selection.choices).toEqual({ build: ['maven'], logging: ['slf4j'] });
    expect(r.dropped).toEqual(['build/(not a list)']);
  });

  it('keeps one option for a single-select step and de-duplicates', () => {
    const r = sanitize(smallCatalog, sel({ choices: { build: ['maven', 'gradle'], logging: ['slf4j', 'slf4j'] } }) as never);
    expect(r.selection.choices).toEqual({ build: ['maven'], logging: ['slf4j'] });
    expect(r.dropped).toEqual(['build/gradle', 'logging/slf4j']);
  });

  it('fills missing and wrong-typed project fields from the defaults', () => {
    const r = sanitize(
      smallCatalog,
      sel({ project: { name: 42, artifactId: 'ok-id', environments: 'dev', includeExamples: 'yes' } }) as never,
    );
    expect(r.selection.project).toEqual({ ...DEFAULT_PROJECT, artifactId: 'ok-id' });
    expect(r.dropped).toEqual(
      expect.arrayContaining(['project/name', 'project/groupId', 'project/environments', 'project/includeExamples']),
    );
    expect(r.dropped).not.toContain('project/artifactId');
  });

  it('handles a missing or non-object project', () => {
    const r = sanitize(smallCatalog, { structure: 'multi', choices: {} } as never);
    expect(r.selection.project).toEqual(DEFAULT_PROJECT);
    expect(r.selection.structure).toBe('multi');
    expect(sanitize(smallCatalog, sel({ project: null }) as never).selection.project).toEqual(DEFAULT_PROJECT);
  });

  it('does not share the default environments array', () => {
    const r = sanitize(smallCatalog, sel({ project: null }) as never);
    expect(r.selection.project.environments).not.toBe(DEFAULT_PROJECT.environments);
  });

  it('replaces environments containing non-strings with the default', () => {
    const r = sanitize(smallCatalog, sel({ project: { ...DEFAULT_PROJECT, environments: ['qa', 5] } }) as never);
    expect(r.selection.project.environments).toEqual(DEFAULT_PROJECT.environments);
    expect(r.dropped).toContain('project/environments');
  });

  it('falls back to single for a bad structure and filters moduleRenames', () => {
    const r = sanitize(smallCatalog, sel({ structure: 'weird', moduleRenames: { core: 'engine', ui: 7 } }) as never);
    expect(r.selection.structure).toBe('single');
    expect(r.selection.moduleRenames).toEqual({ core: 'engine' });
    expect(r.dropped).toEqual(['structure', 'moduleRenames/ui']);
  });

  it('survives prototype keys from hostile JSON without polluting Object.prototype', () => {
    const hostile = JSON.parse('{"choices":{"__proto__":["x"]},"moduleRenames":{"__proto__":"y"}}') as never;
    const r = sanitize(smallCatalog, hostile);
    expect(r.selection.choices).toEqual({ build: ['maven'] });
    expect(r.selection.moduleRenames).toBeUndefined();
    expect(r.dropped.filter((d) => !d.startsWith('project/'))).toEqual(['__proto__/x', 'moduleRenames/__proto__']);
    expect(({} as Record<string, unknown>)['x']).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, '0')).toBe(false);
  });

  it('drops constructor and prototype module renames', () => {
    const r = sanitize(smallCatalog, sel({ moduleRenames: { constructor: 'a', prototype: 'b', core: 'engine' } }) as never);
    expect(r.selection.moduleRenames).toEqual({ core: 'engine' });
    expect(r.dropped).toEqual(['moduleRenames/constructor', 'moduleRenames/prototype']);
  });

  describe('required steps missing from the selection', () => {
    const approachCatalog: Catalog = {
      ...smallCatalog,
      steps: [
        ...smallCatalog.steps,
        { id: 'approach', order: 4, title: { en: 'approach', uk: 'approach' }, select: 'single', required: true },
      ],
      options: [
        ...smallCatalog.options,
        option('plain', 'approach', { default: true }),
        option('bdd', 'approach'),
      ],
    };

    it('missing required step falls back to its default, with no dropped entry', () => {
      const r = sanitize(approachCatalog, sel({ choices: { build: ['maven'] } }) as never);
      expect(r.selection.choices).toEqual({ build: ['maven'], approach: ['plain'] });
      expect(r.dropped).toEqual([]);
      expect(validateSelection(approachCatalog, r.selection)).toEqual([]);
    });

    it('keeps an explicit choice for the step', () => {
      const r = sanitize(approachCatalog, sel({ choices: { build: ['maven'], approach: ['bdd'] } }) as never);
      expect(r.selection.choices).toEqual({ build: ['maven'], approach: ['bdd'] });
    });

    it('falls back to the default when the only choice was unknown, and still reports what was dropped', () => {
      const r = sanitize(approachCatalog, sel({ choices: { build: ['maven'], approach: ['gone'] } }) as never);
      expect(r.selection.choices).toEqual({ build: ['maven'], approach: ['plain'] });
      expect(r.dropped).toEqual(['approach/gone']);
    });

    it('does not add anything for an optional or multi-select step', () => {
      const r = sanitize(approachCatalog, sel({ choices: { build: ['maven'] } }) as never);
      expect(r.selection.choices['web']).toBeUndefined();
      expect(r.selection.choices['logging']).toBeUndefined();
    });
  });
});

describe('sanitize: domain preset (plan 3l)', () => {
  it('keeps a known preset as the domain label', () => {
    const r = sanitize(presetCatalog, sel({ preset: 'shop' }) as never);
    expect(r.selection.preset).toBe('shop');
    expect(r.dropped).toEqual([]);
  });

  it('drops an unknown or malformed preset (Generic) and reports it', () => {
    expect(sanitize(presetCatalog, sel({ preset: 'gone' }) as never)).toMatchObject({ dropped: ['preset/gone'] });
    expect('preset' in sanitize(presetCatalog, sel({ preset: 'gone' }) as never).selection).toBe(false);
    expect(sanitize(presetCatalog, sel({ preset: 7 }) as never).dropped).toEqual(['preset']);
  });

  it('a selection without a preset stays Generic', () => {
    expect('preset' in sanitize(presetCatalog, sel({}) as never).selection).toBe(false);
  });
});