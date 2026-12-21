import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Language } from '@fb/engine';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { bundledCatalog, bundledCatalogFor, bundledCatalogs } from '../src/data/catalog-bundle.ts';
import { bundledLanguages, bundledTemplates, bundledTemplatesFor } from '../src/data/template-bundle.ts';

// Plan 9i (integration review I-4, R-P643): loading every catalog and template tree from disk took longer than the
// 5 s default under a full parallel run.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const ROOT = join(import.meta.dirname, '..', '..', '..');
/** Every language folder under catalog/ (plan 7a: java, typescript; plan 9a: python). */
const LANGUAGES = readdirSync(join(ROOT, 'catalog'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name as Language)
  .sort();
const EXPECTED_LANGUAGES: Language[] = ['java', 'typescript', 'python', 'csharp'];

describe('bundled catalog', () => {
  it('deep-equals the catalog loaded from disk', async () => {
    const fromDisk = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
    expect(bundledCatalog).toEqual(fromDisk);
  });

  it('bundles every language catalog, each deep-equal to the disk one, Java first then by catalog order', async () => {
    expect(LANGUAGES).toEqual([...EXPECTED_LANGUAGES].sort());
    for (const language of LANGUAGES) {
      expect(bundledCatalogFor(language), language).toEqual(await loadCatalogFromDir(join(ROOT, 'catalog', language)));
    }
    expect(bundledCatalogs.map((c) => c.language)).toEqual(EXPECTED_LANGUAGES);
    expect(bundledCatalogFor('java')).toBe(bundledCatalog);
  });
});

describe('bundled templates', () => {
  const fsSource = fsTemplateSource(join(ROOT, 'templates', 'java'));

  it('lists the same paths as the disk source', () => {
    const paths = fsSource.list('');
    expect(paths.length).toBeGreaterThan(0);
    expect(bundledTemplates.list('')).toEqual(paths);
  });

  it('lists the same paths for every top-level template folder, and none for a missing one', () => {
    const folders = [...new Set(fsSource.list('').map((p) => p.split('/')[1]!))];
    for (const folder of folders) expect(bundledTemplates.list(folder)).toEqual(fsSource.list(folder));
    expect(bundledTemplates.list('does-not-exist')).toEqual([]);
    expect(bundledTemplates.list('cor')).toEqual([]);
  });

  it('reads every file with the same content as the disk source', () => {
    for (const path of fsSource.list('')) expect(bundledTemplates.read(path), path).toBe(fsSource.read(path));
  });

  it('includes dotfiles', () => {
    expect(bundledTemplates.list('core')).toContain('core/.editorconfig');
    expect(bundledTemplates.list('core')).toContain('core/.gitignore.hbs');
  });

  it('bundles the templates of every language with the same paths and contents as the disk source', () => {
    for (const language of LANGUAGES) {
      const disk = fsTemplateSource(join(ROOT, 'templates', language));
      const bundled = bundledTemplatesFor(language);
      expect(bundled.list(''), language).toEqual(disk.list(''));
      for (const path of disk.list('')) expect(bundled.read(path), `${language}: ${path}`).toBe(disk.read(path));
    }
    expect(bundledTemplatesFor('java')).toBe(bundledTemplates);
    expect(bundledTemplatesFor('typescript').list('core')).toContain('core/.env.{{env}}.hbs');
  });

  it('pairs each bundled catalog with its templates, in the catalog order', () => {
    expect([...bundledLanguages.keys()]).toEqual(EXPECTED_LANGUAGES);
    for (const [language, bundle] of bundledLanguages) {
      expect(bundle.catalog).toBe(bundledCatalogFor(language));
      expect(bundle.templates).toBe(bundledTemplatesFor(language));
    }
  });
});
