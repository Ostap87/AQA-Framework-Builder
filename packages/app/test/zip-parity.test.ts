import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { buildZip } from '../src/model/build.ts';
import { readCombo } from '../../../harness/combo.mjs';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');
// Java combos only until the wizard bundles the TypeScript catalog (plan 7a Task 7 adds the ts-*.json combos here).
const combos = readdirSync(COMBOS)
  .filter((name) => name.endsWith('.json') && readCombo(join(COMBOS, name)).selection.language === undefined)
  .sort();

describe('buildZip', () => {
  it('has harness combos to compare', () => {
    expect(combos.length).toBeGreaterThan(0);
  });

  it.each(combos)('produces the same bytes as the disk sources for %s', async (name) => {
    // Without the harness-only `expect` block: the selection the harness generates from.
    const { selection } = readCombo(join(COMBOS, name));
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
    const templates = fsTemplateSource(join(ROOT, 'templates', 'java'));
    const tree = generate(resolve(catalog, selection), templates, { generatorVersion: GENERATOR_VERSION });
    // The recorded selection is the user's, never the harness expectations.
    expect(String(tree.get('framework-builder.json')?.content)).not.toContain('"expect"');
    const expected = await toZip(tree, selection.project.artifactId);
    const actual = await buildZip(selection);
    expect(Buffer.from(actual).equals(Buffer.from(expected))).toBe(true);
  });
});
