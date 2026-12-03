import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { defaultSelection, resolve } from '@fb/engine';
import type { ProjectInfo } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { toZip } from '../src/zip.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev'],
  includeExamples: true,
};

let tree: FileTree;
beforeAll(async () => {
  const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
  const resolved = resolve(catalog, defaultSelection(catalog, project));
  tree = generate(resolved, fsTemplateSource(join(ROOT, 'templates', 'java')), { generatorVersion: '0.0.0' });
});

describe('toZip', () => {
  it('puts entries under the root dir with unix permissions and CRLF in mvnw.cmd', async () => {
    const zip = await JSZip.loadAsync(await toZip(tree, 'demo-tests'));
    const mvnw = zip.file('demo-tests/mvnw');
    expect(mvnw).not.toBeNull();
    expect((mvnw!.unixPermissions as number) & 0o777).toBe(0o755);
    const pom = zip.file('demo-tests/pom.xml');
    expect((pom!.unixPermissions as number) & 0o777).toBe(0o644);
    const cmd = await zip.file('demo-tests/mvnw.cmd')!.async('string');
    expect(cmd).toContain('\r\n');
    const files = Object.values(zip.files).filter((f) => !f.dir);
    expect(files.every((f) => f.name.startsWith('demo-tests/'))).toBe(true);
  });

  it('is deterministic: two runs give identical bytes', async () => {
    const [a, b] = [await toZip(tree, 'demo-tests'), await toZip(tree, 'demo-tests')];
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it('stores binary content unchanged', async () => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    const zip = await JSZip.loadAsync(await toZip(new Map([['a/b.bin', { content: bytes }]]), 'root'));
    expect(new Uint8Array(await zip.file('root/a/b.bin')!.async('uint8array'))).toEqual(bytes);
  });
});
