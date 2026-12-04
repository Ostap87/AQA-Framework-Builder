import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT } from '../../src/model/state.ts';
import { sanitize } from '../../src/model/sanitize.ts';
import { smallCatalog } from './fixtures.ts';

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
    expect(r.selection.choices).toEqual({ logging: ['slf4j'] });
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
});
