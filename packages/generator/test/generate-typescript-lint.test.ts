import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan 7f1d2: strict type-checked ESLint rules, Biome, Knip and Husky + lint-staged for TypeScript projects.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection;
});

const withChoices = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): Selection => ({
  ...defaults,
  structure,
  choices: { ...defaults.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): FileTree =>
  generate(resolve(catalog, withChoices(choices, structure)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const state = (choices: Record<string, string[]>, id: string): string | undefined =>
  evaluate(catalog, withChoices(choices))[id]?.state;

describe('strict type-checked ESLint rules (plan 7f1d2)', () => {
  it('needs ESLint and adds no package or script of its own', () => {
    expect(state({ quality: [] }, 'eslint-strict')).toBe('disabled');
    expect(state({ quality: ['eslint'] }, 'eslint-strict')).not.toBe('disabled');
    expect(text(gen({ quality: ['eslint', 'eslint-strict'] }), 'package.json')).toBe(
      text(gen({ quality: ['eslint'] }), 'package.json'),
    );
  });

  it('switches typescript-eslint to strictTypeChecked through the project service; JavaScript files stay untyped', () => {
    const strict = text(gen({ quality: ['eslint', 'eslint-strict'] }), 'eslint.config.mjs');
    expect(strict).toContain('tseslint.configs.strictTypeChecked,');
    expect(strict).not.toContain('tseslint.configs.recommended');
    expect(strict).toContain('parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }');
    expect(strict).toContain("'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }]");
    expect(strict).toMatch(/files: \['\*\*\/\*\.mjs', '\*\*\/\*\.js', '\*\*\/\*\.cjs'\], extends: \[tseslint\.configs\.disableTypeChecked\]/);
    // The rule tuning comes before the block that switches the type-aware rules off for JavaScript.
    expect(strict.indexOf('restrict-template-expressions')).toBeLessThan(strict.indexOf('disableTypeChecked'));
    expect(text(gen({ quality: ['eslint', 'eslint-strict'] }), 'README.md')).toContain('strict type-checked rules');

    const plain = gen({ quality: ['eslint'] });
    expect(text(plain, 'eslint.config.mjs')).toContain('tseslint.configs.recommended,');
    expect(text(plain, 'eslint.config.mjs')).not.toMatch(/strictTypeChecked|projectService/);
    expect(text(plain, 'README.md')).not.toContain('strict type-checked');
  });
});
