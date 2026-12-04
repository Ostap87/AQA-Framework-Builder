import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { buildZip } from '../src/model/build.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');
const combos = readdirSync(COMBOS).filter((name) => name.endsWith('.json')).sort();

describe('buildZip', () => {
  it('has harness combos to compare', () => {
    expect(combos.length).toBeGreaterThan(0);
  });

  it.each(combos)('produces the same bytes as the disk sources for %s', async (name) => {
    const selection = JSON.parse(readFileSync(join(COMBOS, name), 'utf8')) as Selection;
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
    const templates = fsTemplateSource(join(ROOT, 'templates', 'java'));
    const expected = await toZip(
      generate(resolve(catalog, selection), templates, { generatorVersion: GENERATOR_VERSION }),
      selection.project.artifactId,
    );
    const actual = await buildZip(selection);
    expect(Buffer.from(actual).equals(Buffer.from(expected))).toBe(true);
  });
});
