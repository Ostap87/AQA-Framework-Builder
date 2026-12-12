import { describe, expect, it } from 'vitest';
import { parseSelectionDocument, SELECTION_FORMAT, SELECTION_FORMAT_VERSION } from '../src/index.ts';
import type { Selection } from '../src/index.ts';

const selection = {
  project: { name: 'Demo', artifactId: 'demo' },
  structure: 'single',
  choices: { build: ['maven'] },
} as unknown as Selection;

const envelope = { format: SELECTION_FORMAT, formatVersion: SELECTION_FORMAT_VERSION, catalogVersion: 'c1', selection };
const stamp = { generatorVersion: '0.1.0', catalogVersion: 'c1', selection };

function expectError(text: string, code: string): void {
  const r = parseSelectionDocument(text);
  expect(r.ok, text).toBe(false);
  if (r.ok) return;
  expect(r.code, text).toBe(code);
  expect(r.error.en).not.toBe('');
  expect(r.error.uk).not.toBe('');
  expect(r.error.uk).not.toBe(r.error.en);
}

describe('parseSelectionDocument', () => {
  it('uses the export envelope format of the wizard', () => {
    expect(SELECTION_FORMAT).toBe('aqa-framework-builder/selection');
    expect(SELECTION_FORMAT_VERSION).toBe(1);
  });

  it('accepts the export envelope and reports its catalog version', () => {
    expect(parseSelectionDocument(JSON.stringify(envelope, null, 2))).toEqual({ ok: true, kind: 'envelope', selection, catalogVersion: 'c1' });
  });

  it('accepts a bare selection', () => {
    expect(parseSelectionDocument(JSON.stringify(selection))).toEqual({ ok: true, kind: 'bare', selection });
    expect(parseSelectionDocument(JSON.stringify({ ...selection, catalogVersion: 'c1' }))).not.toHaveProperty('catalogVersion');
  });

  it('accepts a framework-builder.json stamp and reports its catalog version', () => {
    expect(parseSelectionDocument(JSON.stringify(stamp))).toEqual({ ok: true, kind: 'stamp', selection, catalogVersion: 'c1' });
    expect(parseSelectionDocument(JSON.stringify({ ...stamp, catalogVersion: 7 }))).toEqual({ ok: true, kind: 'stamp', selection });
  });

  it('ignores a leading UTF-8 BOM', () => {
    expect(parseSelectionDocument('\uFEFF' + JSON.stringify(envelope))).toMatchObject({ ok: true, kind: 'envelope' });
    expect(parseSelectionDocument('\uFEFF' + JSON.stringify(selection))).toMatchObject({ ok: true, kind: 'bare' });
  });

  it('reports invalid JSON', () => {
    for (const text of ['', '{not json', '\uFEFF', '\uFEFF\uFEFF{}']) expectError(text, 'INVALID_JSON');
  });

  it('reports an unsupported format or format version', () => {
    expectError(JSON.stringify({ ...envelope, format: 'something-else' }), 'UNSUPPORTED_FORMAT');
    for (const formatVersion of [2, 0, '1', null, undefined]) {
      expectError(JSON.stringify({ ...envelope, formatVersion }), 'UNSUPPORTED_FORMAT');
    }
  });

  it('reports an unknown shape', () => {
    for (const value of [
      null,
      42,
      'x',
      [],
      {},
      { project: {} },
      { choices: {} },
      { project: {}, choices: [] },
      { project: {}, choices: null },
      { selection },
      { generatorVersion: 1, selection },
      { ...envelope, selection: { project: {} } },
      { ...stamp, selection: [] },
    ]) {
      expectError(JSON.stringify(value), 'NOT_SELECTION');
    }
  });
});

describe('parseSelectionDocument and the selection language (plan 7a)', () => {
  it('keeps language when the document has one, in every shape', () => {
    const ts = { ...selection, language: 'typescript' };
    for (const value of [ts, { ...envelope, selection: ts }, { ...stamp, selection: ts }]) {
      const r = parseSelectionDocument(JSON.stringify(value));
      expect(r.ok && r.selection.language).toBe('typescript');
    }
  });

  it('omits language when the document has none (an old Java selection stays Java)', () => {
    for (const value of [selection, envelope, stamp]) {
      const r = parseSelectionDocument(JSON.stringify(value));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.selection).not.toHaveProperty('language');
    }
  });
});
