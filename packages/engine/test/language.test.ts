import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Option, ProjectInfo, Selection, Step } from '../src/types.ts';
import { selectionLanguage } from '../src/types.ts';
import { defaultSelection, validateSelection } from '../src/evaluate.ts';
import { ResolveError, resolve } from '../src/resolve.ts';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';

// Plan 7a, Task 1: the selection names its language (absent = Java) and the catalog lists the structures it supports.

const i18n = (s: string) => ({ en: s, uk: s });

const project: ProjectInfo = {
  name: 'Demo',
  artifactId: 'demo',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'demo',
  environments: ['dev'],
  includeExamples: true,
};

function opt(id: string, stepId: string, version: string): Option {
  return {
    id,
    step: stepId,
    name: id,
    summary: i18n('s'),
    details: i18n('d'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    default: true,
    depth: 'full',
    module: 'root',
    versions: [{ label: 'current', version, artifacts: [], packages: [{ name: id, version, dev: true }] }],
    verifiedAt: '2026-12-12',
    sourceUrls: ['https://www.npmjs.com/'],
  };
}

const steps: Step[] = [
  { id: 'build', order: 1, title: i18n('Build'), select: 'single', required: true },
  { id: 'runner', order: 2, title: i18n('Runner'), select: 'single', required: true },
];

/** A minimal TypeScript catalog: Node.js 24 and Playwright Test, single-module projects only. */
const tsCatalog: Catalog = {
  catalogVersion: '2026.12.1',
  language: 'typescript',
  title: i18n('TypeScript'),
  order: 2,
  structures: ['single'],
  steps,
  options: [opt('node-24', 'build', '24'), opt('playwright-test', 'runner', '1.65.2')],
};

const tsSelection = (over: Partial<Selection> = {}): Selection => ({
  language: 'typescript',
  project,
  structure: 'single',
  choices: { build: ['node-24'], runner: ['playwright-test'] },
  ...over,
});

let java: Catalog;
beforeAll(async () => {
  java = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
});

describe('selectionLanguage', () => {
  it('is java when the selection has no language', () => {
    const bare: Selection = { project, structure: 'single', choices: {} };
    expect(selectionLanguage(bare)).toBe('java');
    expect(selectionLanguage(tsSelection())).toBe('typescript');
    expect(selectionLanguage({ ...tsSelection(), language: 'java' })).toBe('java');
  });
});

describe('selection language and catalog language', () => {
  it('selection without language is java', () => {
    const selection = defaultSelection(java, project);
    expect(selection).not.toHaveProperty('language');
    expect(validateSelection(java, selection)).toEqual([]);
    const resolved = resolve(java, selection);
    expect(resolved.language).toBe('java');
    expect(resolved.runtimeVersion).toBe(resolved.javaVersion);
    expect(resolved.runtimeVersion).toBe(21);
  });

  it('an explicit java selection is valid against the Java catalog', () => {
    expect(validateSelection(java, { ...defaultSelection(java, project), language: 'java' })).toEqual([]);
  });

  it('typescript selection against the Java catalog is LANGUAGE_MISMATCH', () => {
    const selection: Selection = { ...defaultSelection(java, project), language: 'typescript' };
    const issues = validateSelection(java, selection);
    expect(issues).toEqual([
      expect.objectContaining({ code: 'LANGUAGE_MISMATCH', stepId: 'language', reasons: [expect.objectContaining({ en: expect.stringContaining('typescript') })] }),
    ]);
    const reason = issues[0]!.reasons![0]!;
    expect(reason.uk).not.toBe(reason.en);
    expect(() => resolve(java, selection)).toThrow(ResolveError);
  });

  it('a selection without language against the TypeScript catalog is LANGUAGE_MISMATCH', () => {
    const { language: _language, ...selection } = tsSelection();
    expect(validateSelection(tsCatalog, selection).map((i) => i.code)).toEqual(['LANGUAGE_MISMATCH']);
  });

  it('typescript rejects multi: a structure the catalog does not list is UNSUPPORTED_STRUCTURE', () => {
    const issues = validateSelection(tsCatalog, tsSelection({ structure: 'multi' }));
    expect(issues).toEqual([
      expect.objectContaining({ code: 'UNSUPPORTED_STRUCTURE', stepId: 'structure', reasons: [expect.objectContaining({ en: expect.stringContaining('multi') })] }),
    ]);
    expect(issues[0]!.reasons![0]!.uk).not.toBe(issues[0]!.reasons![0]!.en);
    expect(() => resolve(tsCatalog, tsSelection({ structure: 'multi' }))).toThrow(ResolveError);
  });

  it('a structure that is neither single nor multi is UNSUPPORTED_STRUCTURE, also without a structures list', () => {
    const { structures: _structures, ...open } = tsCatalog;
    for (const structure of ['Single', 'multi-module', '', null, undefined, 1]) {
      for (const [catalog, selection] of [[java, defaultSelection(java, project)], [open, tsSelection()]] as const) {
        const issues = validateSelection(catalog, { ...selection, structure } as unknown as Selection);
        expect(issues.map((i) => i.code), String(structure)).toEqual(['UNSUPPORTED_STRUCTURE']);
        expect(issues[0]!.reasons![0]!.en).toContain('"single" or "multi"');
        expect(issues[0]!.reasons![0]!.uk).toContain('"single" або "multi"');
      }
    }
    const { structure: _structure, ...without } = defaultSelection(java, project);
    expect(validateSelection(java, without as Selection)[0]!.reasons![0]!.en).toBe('The project structure is missing; choose "single" or "multi".');
  });

  it('a catalog without structures accepts single and multi', () => {
    const { structures: _structures, ...open } = tsCatalog;
    expect(validateSelection(open, tsSelection({ structure: 'multi' }))).toEqual([]);
    expect(validateSelection(java, { ...defaultSelection(java, project), structure: 'multi' })).toEqual([]);
  });

  it('resolve reports the language and the runtime major of the build option', () => {
    const resolved = resolve(tsCatalog, tsSelection());
    expect(resolved.language).toBe('typescript');
    expect(resolved.runtimeVersion).toBe(24);
    expect(resolved.runner).toBe('playwright-test');
    expect(resolved.options.map((o) => o.variant.packages)).toEqual([
      [{ name: 'node-24', version: '24', dev: true }],
      [{ name: 'playwright-test', version: '1.65.2', dev: true }],
    ]);
  });
});
