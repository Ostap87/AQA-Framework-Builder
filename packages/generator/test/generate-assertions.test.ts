import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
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

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

function treeOf(choices: Record<string, string[]> = {}, includeExamples = true): FileTree {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, ...choices } };
  return generate(resolve(catalog, selection), templates, META);
}

const TESTS = 'src/test/java/com/example/demo/tests';
const BASE = `${TESTS}/BaseTest.java`;
const SOFT = `${TESTS}/assertions/SoftAssertionsExampleTest.java`;
const TRUTH = `${TESTS}/assertions/TruthExampleTest.java`;

describe('Google Truth option', () => {
  it('truth alone resolves to com.google.truth:truth 1.4.5 at scope test, with managedOnly guava and error_prone pins', () => {
    const base = defaultSelection(catalog, project);
    const r = resolve(catalog, { ...base, structure: 'single', choices: { ...base.choices, assertions: ['truth'] } });
    const truth = r.options.find((o) => o.option.id === 'truth');
    expect(truth?.variant.version).toBe('1.4.5');
    expect(truth?.variant.artifacts).toContainEqual(
      expect.objectContaining({ groupId: 'com.google.truth', artifactId: 'truth', scope: 'test' }),
    );
    expect(truth?.variant.artifacts).toContainEqual(
      expect.objectContaining({ artifactId: 'guava', version: '33.8.0-jre', managedOnly: true }),
    );
    expect(truth?.variant.artifacts).toContainEqual(
      expect.objectContaining({ artifactId: 'error_prone_annotations', version: '2.53.0', managedOnly: true }),
    );
  });
});

describe('softly in BaseTest', () => {
  it('with assertj it calls SoftAssertions.assertSoftly (JUnit and TestNG)', () => {
    for (const runner of ['junit6', 'junit5', 'testng']) {
      const src = text(treeOf({ runner: [runner], assertions: ['assertj'] }), BASE);
      expect(src).toContain('protected static void softly(Consumer<SoftAssertions> checks)');
      expect(src).toContain('SoftAssertions.assertSoftly(checks)');
    }
  });

  it('JUnit with truth only uses Assertions.assertAll', () => {
    const src = text(treeOf({ runner: ['junit6'], assertions: ['truth'] }), BASE);
    expect(src).toContain('protected static void softly(Executable... checks)');
    expect(src).toContain('assertAll(checks)');
    expect(src).not.toContain('SoftAssertions');
  });

  it('TestNG with truth only uses SoftAssert', () => {
    const src = text(treeOf({ runner: ['testng'], assertions: ['truth'] }), BASE);
    expect(src).toContain('protected static void softly(Consumer<SoftAssert> checks)');
    expect(src).toContain('softAssert.assertAll()');
    expect(src).not.toContain('SoftAssertions');
  });
});

describe('assertion example tests', () => {
  it('SoftAssertionsExampleTest is generated for every runner and assertion choice with examples', () => {
    for (const runner of ['junit6', 'testng']) {
      for (const assertions of [['assertj'], ['truth'], ['assertj', 'truth']]) {
        const src = text(treeOf({ runner: [runner], assertions }), SOFT);
        expect(src).toContain('collectsEveryFailureBeforeReporting');
        expect(src).toContain('reportsAllFailedChecksTogether');
        expect(src).toContain('Config.timeoutSeconds()');
      }
    }
  });

  it('TruthExampleTest exists only with truth', () => {
    expect(treeOf({ assertions: ['assertj'] }).has(TRUTH)).toBe(false);
    const src = text(treeOf({ assertions: ['assertj', 'truth'] }), TRUTH);
    expect(src).toContain('assertThat(Config.env())');
    expect(src).toContain('containsExactly');
    expect(text(treeOf({ runner: ['testng'], assertions: ['truth'] }), TRUTH)).toContain('groups = "smoke"');
  });

  it('neither example is generated without examples or with BDD', () => {
    const noExamples = treeOf({ assertions: ['assertj', 'truth'] }, false);
    expect(noExamples.has(SOFT)).toBe(false);
    expect(noExamples.has(TRUTH)).toBe(false);
    const bdd = treeOf({ approach: ['cucumber'], assertions: ['assertj', 'truth'] });
    expect([...bdd.keys()].some((p) => p.includes('/tests/assertions/'))).toBe(false);
  });
});
