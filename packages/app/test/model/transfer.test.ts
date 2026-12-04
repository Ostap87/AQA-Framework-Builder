import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT } from '../../src/model/state.ts';
import { exportJson, importJson } from '../../src/model/transfer.ts';
import { smallCatalog } from './fixtures.ts';

const selection = {
  project: DEFAULT_PROJECT,
  structure: 'single' as const,
  choices: { build: ['maven'], logging: ['slf4j'] },
};

describe('exportJson / importJson', () => {
  it('exports the documented envelope', () => {
    expect(JSON.parse(exportJson(selection, 'test-1'))).toEqual({
      format: 'aqa-framework-builder/selection',
      formatVersion: 1,
      catalogVersion: 'test-1',
      selection,
    });
  });

  it('round-trips an envelope', () => {
    const r = importJson(exportJson(selection, 'test-1'), smallCatalog);
    expect(r).toEqual({ ok: true, selection, dropped: [] });
  });

  it('accepts a bare selection (harness combo format)', () => {
    const r = importJson(JSON.stringify(selection), smallCatalog);
    expect(r).toEqual({ ok: true, selection, dropped: [] });
  });

  it('strips a leading UTF-8 BOM (Windows PowerShell 5.1)', () => {
    const r = importJson('\uFEFF' + exportJson(selection, 'test-1'), smallCatalog);
    expect(r.ok).toBe(true);
  });

  it('reports dropped ids for stale content', () => {
    const stale = { ...selection, choices: { build: ['maven', 'ant'] } };
    const r = importJson(JSON.stringify(stale), smallCatalog);
    expect(r).toMatchObject({ ok: true, dropped: ['build/ant'] });
  });

  const errorFor = (text: string) => {
    const r = importJson(text, smallCatalog);
    expect(r.ok, text).toBe(false);
    if (r.ok) throw new Error('unreachable');
    expect(r.error.en.length).toBeGreaterThan(0);
    expect(r.error.uk.length).toBeGreaterThan(0);
    expect(r.error.uk).not.toBe(r.error.en);
  };

  it('returns a bilingual error for invalid JSON', () => {
    errorFor('{not json');
    errorFor('');
  });

  it('returns an error for an object without choices', () => {
    errorFor('{"project":{}}');
    errorFor(JSON.stringify({ format: 'aqa-framework-builder/selection', formatVersion: 1, selection: { project: {} } }));
  });

  it('returns an error (never throws) for non-object JSON and bad choices', () => {
    for (const text of ['null', '42', '"x"', '[]', '{"choices":5}', '{"choices":[]}', '{"choices":null}']) errorFor(text);
  });

  it('rejects a foreign format or a newer formatVersion', () => {
    errorFor(JSON.stringify({ format: 'something-else', selection }));
    errorFor(JSON.stringify({ format: 'aqa-framework-builder/selection', formatVersion: 2, selection }));
  });

  it('survives a wrong-typed project without crashing later code', () => {
    const r = importJson(JSON.stringify({ choices: {}, project: 'oops' }), smallCatalog);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.selection.project).toEqual(DEFAULT_PROJECT);
  });
});
