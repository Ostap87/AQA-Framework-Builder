import { describe, expect, it } from 'vitest';
import { defaultSelection, parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { generate, GENERATOR_VERSION } from '@fb/generator';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { bundledTemplates } from '../../src/data/template-bundle.ts';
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

  it("imports a generated project's framework-builder.json (real generate() output)", () => {
    const original = defaultSelection(bundledCatalog, { ...DEFAULT_PROJECT, artifactId: 'stamped-tests' });
    const tree = generate(resolve(bundledCatalog, original), bundledTemplates, { generatorVersion: GENERATOR_VERSION });
    const file = tree.get('framework-builder.json');
    expect(file).toBeDefined();
    const content = file?.content ?? '';
    const stamp = typeof content === 'string' ? content : new TextDecoder().decode(content);
    expect(Object.keys(JSON.parse(stamp))).toEqual(['generatorVersion', 'catalogVersion', 'selection']);
    const r = importJson(stamp, bundledCatalog);
    expect(r).toEqual({ ok: true, selection: JSON.parse(stamp).selection, dropped: [] });
    if (r.ok) expect(r.selection.project.artifactId).toBe('stamped-tests');
  });

  it('reports the same errors as the CLI (shared parser)', () => {
    for (const text of ['{not json', JSON.stringify({ format: 'x', selection }), '{"hello":1}']) {
      const parsed = parseSelectionDocument(text);
      const r = importJson(text, smallCatalog);
      expect(r.ok).toBe(false);
      if (!r.ok && !parsed.ok) expect(r.error).toEqual(parsed.error);
    }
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

  it('rejects a foreign format or a formatVersion other than 1', () => {
    errorFor(JSON.stringify({ format: 'something-else', selection }));
    errorFor(JSON.stringify({ format: 'aqa-framework-builder/selection', formatVersion: 2, selection }));
    errorFor(JSON.stringify({ format: 'aqa-framework-builder/selection', formatVersion: 0, selection }));
  });

  it('survives a wrong-typed project without crashing later code', () => {
    const r = importJson(JSON.stringify({ choices: {}, project: 'oops' }), smallCatalog);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.selection.project).toEqual(DEFAULT_PROJECT);
  });

describe('importJson: missing required step', () => {
  const noBuild = { project: DEFAULT_PROJECT, structure: 'single' as const, choices: { logging: ['slf4j'] } };

  it('applies the default for the envelope, a bare selection and a framework-builder.json stamp', () => {
    const texts = [
      exportJson(noBuild, 'test-1'),
      JSON.stringify(noBuild),
      JSON.stringify({ generatorVersion: '0.1.0', catalogVersion: 'test-1', selection: noBuild }),
    ];
    for (const text of texts) {
      const r = importJson(text, smallCatalog);
      expect(r).toEqual({ ok: true, selection: { ...noBuild, choices: { build: ['maven'], logging: ['slf4j'] } }, dropped: [] });
    }
  });
});
});

describe('importJson: catalog update notice (plan 5b)', () => {
  const entry = (catalogVersion: string, changes: object) => ({
    catalogVersion,
    date: '2026-01-01',
    source: 'test',
    summary: { en: catalogVersion, uk: catalogVersion },
    changes,
  });
  const catalog: Catalog = {
    ...smallCatalog,
    catalogVersion: '2026.1.3',
    changelog: {
      entries: [
        entry('2026.1.3', { options: { removed: [{ id: 'ant', name: 'Apache Ant', step: 'build' }] } }),
        entry('2026.1.2', { options: { changed: [{ id: 'slf4j', name: 'SLF4J', versions: { from: ['1'], to: ['2'] } }] } }),
        entry('2026.1.1', { options: { changed: [{ id: 'log4j', name: 'Log4j', versions: { from: ['1'], to: ['2'] } }] } }),
      ],
    },
  };
  const file = { ...selection, choices: { build: ['ant'], logging: ['slf4j', 'log4j'] } };

  it('counts the releases since the file and lists its chosen options they changed or removed', () => {
    const r = importJson(exportJson(file, '2026.1.1'), catalog);
    expect(r).toMatchObject({
      ok: true,
      dropped: ['build/ant'],
      catalogUpdate: {
        from: '2026.1.1',
        to: '2026.1.3',
        releases: 2,
        options: [
          { id: 'ant', name: 'Apache Ant', removed: true },
          { id: 'slf4j', name: 'SLF4J', removed: false },
        ],
      },
    });
  });

  it('reads the version of a framework-builder.json stamp too', () => {
    const stamp = JSON.stringify({ generatorVersion: '0.1.0', catalogVersion: '2026.1.2', selection: file });
    const r = importJson(stamp, catalog);
    expect(r.ok && r.catalogUpdate?.releases).toBe(1);
  });

  it('says nothing for the same or a newer catalog, a bare selection, a non-version or a catalog without changelog', () => {
    for (const text of [
      exportJson(file, '2026.1.3'),
      exportJson(file, '2026.2.0'),
      exportJson(file, 'test-1'),
      JSON.stringify(file),
    ]) {
      const r = importJson(text, catalog);
      expect(r.ok && 'catalogUpdate' in r, text).toBe(false);
    }
    const r = importJson(exportJson(file, '2026.1.1'), { ...catalog, changelog: undefined });
    expect(r.ok && 'catalogUpdate' in r).toBe(false);
  });
});