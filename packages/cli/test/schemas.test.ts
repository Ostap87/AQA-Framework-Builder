import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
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

  it('every other language keeps byte-identical copies of the Java schemas (plan 7a, R-T1; except Python build-time, R-P566, the C# step, R-U113, and the C# metrics, plan 10i)', () => {
    const catalogsDir = join(catalogDir, '..');
    const others = readdirSync(catalogsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== 'java')
      .map((d) => d.name);
    expect(others).toContain('typescript');
    for (const language of others) {
      const copies = readdirSync(join(catalogsDir, language, 'schema')).filter((f) => f.endsWith('.schema.json')).sort();
      expect(copies, language).toEqual(schemaFiles);
      for (const file of schemaFiles) {
        if (language === 'python' && file === 'build-time.schema.json') continue;
        if (language === 'csharp' && file === 'step.schema.json') continue;
        if (language === 'csharp' && file === 'metrics.schema.json') continue;
        expect(readFileSync(join(catalogsDir, language, 'schema', file), 'utf8'), `${language}/${file}`).toBe(
          readFileSync(join(schemaDir, file), 'utf8'),
        );
      }
    }
  });

  it('the C# step schema differs from the Java one at most in implicitDefault, simple and popularity, which C# has not taken over yet (plan y4b, R-U113; plan v5, R-U290)', () => {
    type StepSchema = { properties: Record<string, unknown> };
    const csharp = JSON.parse(readFileSync(join(catalogDir, '..', 'csharp', 'schema', 'step.schema.json'), 'utf8')) as StepSchema;
    const { implicitDefault, simple, popularity, ...shared } = (readSchema('step.schema.json') as StepSchema).properties;
    const newer = { implicitDefault, simple, popularity };
    for (const [name, property] of Object.entries(newer)) expect(property, name).toBeDefined();
    const { implicitDefault: a = implicitDefault, simple: b = simple, popularity: c = popularity, ...csharpShared } = csharp.properties;
    expect({ implicitDefault: a, simple: b, popularity: c }).toEqual(newer);
    expect({ ...csharp, properties: csharpShared }).toEqual({ ...readSchema('step.schema.json'), properties: shared });
  });

  it('the C# metrics schema differs from the Java one only in its id, texts, the package ids and the total downloads (plan 10i)', () => {
    type Entry = { required: string[]; properties: Record<string, unknown> };
    type MetricsSchema = {
      $id: string;
      properties: {
        downloadsSource: { description: string };
        packages: { description: string; propertyNames: { pattern: string }; additionalProperties: Entry };
      };
    };
    const csharp = JSON.parse(readFileSync(join(catalogDir, '..', 'csharp', 'schema', 'metrics.schema.json'), 'utf8')) as MetricsSchema;
    const expected = structuredClone(readSchema('metrics.schema.json')) as MetricsSchema;
    expected.$id = expected.$id.replace('/java/', '/csharp/');
    expected.properties.downloadsSource.description = csharp.properties.downloadsSource.description;
    const { packages } = expected.properties;
    packages.description = csharp.properties.packages.description;
    packages.propertyNames.pattern = '^[A-Za-z0-9_][A-Za-z0-9_.-]*$';
    const { weeklyDownloads, ...rest } = packages.additionalProperties.properties;
    expect(weeklyDownloads).toBeDefined();
    packages.additionalProperties = { ...packages.additionalProperties, required: ['totalDownloads', 'repository'], properties: { totalDownloads: weeklyDownloads, ...rest } };
    expect(csharp).toEqual(expected);
  });

  it('the Python build-time schema differs from the Java one only in its id, texts, package managers and estimates (plan 9i, R-P566)', () => {
    type BuildTimeSchema = {
      $id: string;
      title: string;
      properties: {
        packageManagers: { description: string; propertyNames: { enum: string[] } };
        estimates?: { propertyNames: { enum: string[] } };
      };
    };
    const python = JSON.parse(
      readFileSync(join(catalogDir, '..', 'python', 'schema', 'build-time.schema.json'), 'utf8'),
    ) as BuildTimeSchema;
    const java = readSchema('build-time.schema.json') as BuildTimeSchema;
    expect(python.properties.packageManagers.propertyNames.enum).toEqual(['uv', 'poetry', 'pip']);
    expect(python.properties.estimates?.propertyNames.enum).toEqual(['poetry', 'pip']);
    expect(java.properties.estimates).toBeUndefined();
    const neutral = (schema: BuildTimeSchema) => {
      const copy = structuredClone(schema);
      copy.$id = copy.title = copy.properties.packageManagers.description = '';
      copy.properties.packageManagers.propertyNames.enum = [];
      delete copy.properties.estimates;
      return copy;
    };
    expect(neutral(python)).toEqual(neutral(java));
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

  it('rejects a preset source URL that is not https and a verifiedAt that is not a date (plan 3m)', async () => {
    const real = await loadCatalogFromDir(catalogDir);
    const schemas = await loadSchemas(catalogDir);
    const first = real.presets![0]!;
    const catalog: Catalog = { ...real, presets: [{ ...first, sourceUrls: ['http://x.example'], verifiedAt: '12.12.2026' }, ...real.presets!.slice(1)] };
    delete catalog.changelog;
    const issues = validateCatalog(catalog, schemas).filter((i) => i.entityId === first.id);
    expect(issues.map((i) => i.pointer).sort()).toEqual(['/sourceUrls/0', '/verifiedAt']);
  });
});

describe('editor schema mapping (plan 5c, .vscode/settings.json)', () => {
  const repoRoot = join(catalogDir, '..', '..');
  const settings = JSON.parse(readFileSync(join(repoRoot, '.vscode', 'settings.json'), 'utf8')) as {
    'yaml.schemas': Record<string, string | string[]>;
    'json.schemas': { fileMatch: string[]; url: string }[];
  };
  const mappings = [
    ...Object.entries(settings['yaml.schemas']).map(([url, globs]) => ({ url, globs: [globs].flat() })),
    ...settings['json.schemas'].map((s) => ({ url: s.url, globs: s.fileMatch })),
  ];
  const dataFiles = readdirSync(catalogDir, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.(ya?ml|json)$/.test(f) && !f.startsWith('schema/'))
    .map((f) => `catalog/java/${f}`);

  it('maps every catalog data file to exactly one schema', () => {
    expect(dataFiles.length).toBeGreaterThan(200);
    for (const file of dataFiles) {
      const hits = mappings.filter((m) => m.globs.some((g) => posix.matchesGlob(file, g)));
      expect(hits.map((m) => m.url), file).toHaveLength(1);
    }
  });

  it('maps every schema, by a path that exists', () => {
    const urls = mappings.map((m) => m.url.replace(/^\.\//, '')).sort();
    expect(urls).toEqual(schemaFiles.map((f) => `catalog/java/schema/${f}`));
    const extensions = JSON.parse(readFileSync(join(repoRoot, '.vscode', 'extensions.json'), 'utf8')) as { recommendations: string[] };
    expect(extensions.recommendations).toContain('redhat.vscode-yaml');
  });
});
