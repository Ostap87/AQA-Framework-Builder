import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import type { Catalog, Option } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const catalogDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');
const schemaDir = join(catalogDir, 'schema');
const schemaFiles = readdirSync(schemaDir).filter((f) => f.endsWith('.schema.json')).sort();
const readSchema = (file: string) => JSON.parse(readFileSync(join(schemaDir, file), 'utf8')) as Record<string, unknown>;

/** Paths of `properties` entries without a description, walking every nested schema except `if` conditions. */
function undocumented(node: unknown, path = ''): string[] {
  if (Array.isArray(node)) return node.flatMap((x, i) => undocumented(x, `${path}/${i}`));
  if (typeof node !== 'object' || node === null) return [];
  const own = Object.entries(node as Record<string, unknown>).filter(([k]) => k !== 'if');
  const props = (node as { properties?: Record<string, Record<string, unknown>> }).properties ?? {};
  const missing = Object.entries(props)
    .filter(([, schema]) => typeof schema['description'] !== 'string')
    .map(([name]) => `${path}/properties/${name}`);
  return [...missing, ...own.flatMap(([k, v]) => undocumented(v, `${path}/${k}`))];
}

describe('catalog JSON Schemas (plan 5c)', () => {
  it('describes every schema, and every property of the hand-edited ones (editor hover)', () => {
    for (const file of schemaFiles) expect(readSchema(file)['description'], file).toEqual(expect.any(String));
    for (const file of ['catalog', 'option', 'step', 'starter', 'preset'].map((n) => `${n}.schema.json`)) {
      expect(undocumented(readSchema(file)), file).toEqual([]);
    }
  });

  it('rejects ids that are not kebab case and source URLs that are not https', async () => {
    const real = await loadCatalogFromDir(catalogDir);
    const schemas = await loadSchemas(catalogDir);
    const first = real.options[0]!;
    const broken: Option = { ...first, id: 'Bad_Id', sourceUrls: ['http://repo1.maven.org/x'], docsUrl: 'ftp://x' };
    const catalog: Catalog = { ...real, options: [broken, ...real.options.slice(1)] };
    delete catalog.changelog;
    const issues = validateCatalog(catalog, schemas).filter((i) => i.entityId === 'Bad_Id');
    expect(issues.map((i) => i.pointer).sort()).toEqual(['/docsUrl', '/id', '/sourceUrls/0']);
  });
});
