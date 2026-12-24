import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';

// Plan z1, finding 6: the TestNG suite files must not recommend parallel="methods". The UI base classes keep the page
// or the driver in an instance field, and TestNG runs every method of a class on one instance.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const SUITES = ['src/test/resources/testng-smoke.xml', 'src/test/resources/testng-regression.xml'];

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
});

describe('TestNG suite files: the parallel mode they recommend (plan z1, finding 6)', () => {
  it.each(['api-gson-testng-single', 'playwright-testng-single', 'gradle-testng-selenium-java17-single'])('%s recommends classes, warns against methods', (combo) => {
    const selection = readCombo(join(ROOT, 'harness', 'combos', `${combo}.json`)).selection as Selection;
    const tree = generate(
      resolve(catalog, applyRequiredDefaults(catalog, selection)),
      fsTemplateSource(join(ROOT, 'templates', 'java')),
      { generatorVersion: '0.1.0' },
    );
    for (const path of SUITES) {
      const suite = String(tree.get(path)?.content);
      const comment = suite.slice(suite.indexOf('<!--'), suite.indexOf('-->'));
      expect(comment, path).toContain('add parallel="classes" thread-count="4" to the suite element');
      expect(comment, path).toContain('Do not use parallel="methods"');
      expect(comment.replace(/Do not use parallel="methods"/, ''), path).not.toContain('parallel="methods"');
      // An XML comment must not hold a double hyphen, and the suite itself stays sequential.
      expect(comment.slice(4), path).not.toContain('--');
      expect(suite.slice(suite.indexOf('-->')), path).not.toContain('parallel=');
      expect(suite.split('\n').filter((line) => line.length > 120), path).toEqual([]);
    }
  });
});
