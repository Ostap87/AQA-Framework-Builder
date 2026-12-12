import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fsTemplateSource, loadCatalogFromDir } from '@fb/cli';
import { bundledCatalog } from '../src/data/catalog-bundle.ts';
import { bundledTemplates } from '../src/data/template-bundle.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');

describe('bundled catalog', () => {
  it('deep-equals the catalog loaded from disk', async () => {
    const fromDisk = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
    expect(bundledCatalog).toEqual(fromDisk);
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
});
