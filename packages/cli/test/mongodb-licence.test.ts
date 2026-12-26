import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import { generate } from '@fb/generator';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { fsTemplateSource } from '../src/fs-templates.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');

/** R-C263 for the other languages: the driver is Apache-2.0, but the server and its mongo:8.0 image are not open source. */
describe.each(['java', 'typescript', 'python'] as const)('the licence of the MongoDB server, %s', (language) => {
  it('is marked in the wizard and named in the README', async () => {
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', language));
    const { license } = catalog.options.find((o) => o.id === 'mongodb')!;
    expect(license.spdx).toBe('Apache-2.0');
    expect(license.restrictive).toBe(true);
    for (const text of [license.note?.en, license.note?.uk]) {
      expect(text).toContain('SSPL-1.0');
      expect(text).toContain('mongo:8.0');
    }

    const base = defaultSelection(catalog, {
      name: 'Demo', artifactId: 'demo', groupId: 'com.example', basePackage: 'com.example.demo', version: '0.1.0', description: 'd',
      environments: ['dev'], includeExamples: true,
    });
    const files = generate(
      resolve(catalog, { ...base, language, choices: { ...base.choices, db: ['mongodb'] } }),
      fsTemplateSource(join(REPO, 'templates', language)),
      { generatorVersion: '0.1.0' },
    );
    expect(String(files.get('README.md')?.content)).toContain('Server Side Public License v1 (SSPL-1.0)');
  });
});
