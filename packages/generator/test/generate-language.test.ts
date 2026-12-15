import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { canonicalSelection, generate } from '../src/generate.ts';
import { generateTypeScript } from '../src/typescript/generate-ts.ts';

// Plan 7a, Task 1: generate() dispatches on the resolved language; the Java path is unchanged.

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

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

let catalog: Catalog;
let selection: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  selection = defaultSelection(catalog, project);
});

const text = (tree: ReturnType<typeof generate>, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};

describe('canonicalSelection (plan 7a)', () => {
  it('canonical selection omits java and keeps another language first', () => {
    const base: Selection = { project, structure: 'single', choices: { build: ['java-21'] } };
    expect(canonicalSelection(base)).toEqual(base);
    expect(Object.keys(canonicalSelection({ ...base, language: 'java' }))).toEqual(['project', 'structure', 'choices']);
    expect(Object.keys(canonicalSelection({ choices: base.choices, structure: 'single', language: 'typescript', project, preset: 'x' }))).toEqual([
      'language',
      'project',
      'structure',
      'choices',
      'preset',
    ]);
  });
});

describe('generate dispatch (plan 7a)', () => {
  it('a Java selection with an explicit language java writes the same files as one without', () => {
    const templates = fsTemplateSource(TEMPLATES);
    const without = generate(resolve(catalog, selection), templates, META);
    const explicit = generate(resolve(catalog, { ...selection, language: 'java' }), templates, META);
    expect([...explicit.keys()]).toEqual([...without.keys()]);
    for (const path of without.keys()) expect(text(explicit, path), path).toBe(text(without, path));
    expect(JSON.parse(text(without, 'framework-builder.json')).selection).not.toHaveProperty('language');
  });

  it('dispatches a TypeScript project to the TypeScript generator', () => {
    const java = resolve(catalog, selection);
    const ts: ResolvedProject = { ...java, language: 'typescript', runtimeVersion: 24 };
    // A Java selection has no option with a testRunner (plan 7g), which only the TypeScript generator requires: the
    // TypeScript generator is the one that runs.
    const templates = { list: () => [], read: () => '' };
    expect(() => generate(ts, templates, META)).toThrow('A TypeScript project needs exactly one option with a testRunner');
    expect(() => generateTypeScript(ts, templates, META)).toThrow('A TypeScript project needs exactly one option with a testRunner');
  });

  it('keeps the generator free of a Java default for the dispatch (no unknown language falls through to Java)', () => {
    const java = resolve(catalog, selection);
    const other = { ...java, language: 'cobol' } as unknown as ResolvedProject;
    expect(() => generate(other, fsTemplateSource(TEMPLATES), META)).toThrow(/cobol/);
  });
});
