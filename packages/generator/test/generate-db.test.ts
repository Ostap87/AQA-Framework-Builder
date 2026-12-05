import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, Option, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

function withFiles(base: TemplateSource, files: Record<string, string>): TemplateSource {
  return {
    list: (folder) => [...base.list(folder), ...Object.keys(files).filter((p) => p.startsWith(`${folder}/`))].sort(),
    read: (path) => files[path] ?? base.read(path),
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

const SYNTH: Option = {
  id: 'synth-db',
  step: 'db',
  name: 'Synthetic DB',
  summary: { en: 'Synthetic.', uk: 'Синтетична.' },
  details: { en: 'Synthetic.', uk: 'Синтетична.' },
  status: 'active',
  pricing: { model: 'free' },
  license: { spdx: 'Apache-2.0' },
  depth: 'dependency',
  module: 'db',
  versions: [{ label: 'current', version: '1.0.0', artifacts: [] }],
  templates: ['synth-db'],
  verifiedAt: '2026-12-05',
  sourceUrls: ['https://example.com'],
};

const SYNTH_FILES = {
  'synth-db/src/main/java/{{packagePath}}/db/Repo.java': 'package x;\nclass Repo {}\n',
  'synth-db/src/test/java/{{packagePath}}/db/RepoTest.java': 'package x;\nclass RepoTest {}\n',
};

function synthetic(structure: 'single' | 'multi'): { resolved: ResolvedProject; tree: FileTree } {
  const withSynth: Catalog = { ...catalog, options: [...catalog.options, SYNTH] };
  const base = defaultSelection(withSynth, project);
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: [], reports: [], ci: [], db: ['synth-db'] },
  };
  const resolved = resolve(withSynth, selection);
  return { resolved, tree: generate(resolved, withFiles(templates, SYNTH_FILES), META) };
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';

describe('Database step: module placement', () => {
  it('multi-module: main code goes to framework-db, tests only to db-tests', () => {
    const { tree } = synthetic('multi');
    expect(tree.has(`framework/framework-db/${MAIN}/db/Repo.java`)).toBe(true);
    expect(tree.has(`db-tests/${TEST}/db/RepoTest.java`)).toBe(true);
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.endsWith('RepoTest.java'))).toEqual([`db-tests/${TEST}/db/RepoTest.java`]);
    expect(paths.filter((p) => p.endsWith('/Repo.java'))).toEqual([`framework/framework-db/${MAIN}/db/Repo.java`]);
    expect(tree.has('framework/framework-db/pom.xml')).toBe(true);
    expect(tree.has('db-tests/pom.xml')).toBe(true);
  });

  it('single-module: both land in the one module', () => {
    const { tree } = synthetic('single');
    expect(tree.has(`${MAIN}/db/Repo.java`)).toBe(true);
    expect(tree.has(`${TEST}/db/RepoTest.java`)).toBe(true);
  });

  it('README lists the DB modules', () => {
    const { tree } = synthetic('multi');
    const readme = tree.get('README.md')!.content as string;
    expect(readme).toContain('DB library: connection pool, repositories, schema');
    expect(readme).toContain('database tests');
  });
});

describe('Database step: defaults stay database-free', () => {
  it('the multi-module default selection generates no framework-db and no db files', () => {
    const base = defaultSelection(catalog, project);
    const resolved = resolve(catalog, { ...base, structure: 'multi' });
    const tree = generate(resolved, templates, META);
    const paths = [...tree.keys()];
    expect(paths.some((p) => p.includes('framework-db') || p.includes('db-tests'))).toBe(false);
    expect(paths.some((p) => /\/db\//.test(p))).toBe(false);
    expect(base.choices['db'] ?? []).toEqual([]);
  });

  it('db step is the sixth step; later steps are shifted by one', () => {
    const order = Object.fromEntries(catalog.steps.map((s) => [s.id, s.order]));
    expect(order).toMatchObject({ db: 6, assertions: 7, logging: 8, reports: 9, ci: 10 });
  });
});
