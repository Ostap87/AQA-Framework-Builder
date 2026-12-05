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

function treeOf(structure: 'single' | 'multi', runner: string, config: string[], extra: Record<string, string[]> = {}): FileTree {
  const base = defaultSelection(catalog, project);
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, runner: [runner], config: [...(base.choices['config'] ?? []), ...config], ...extra },
  };
  return generate(resolve(catalog, selection), templates, META);
}

const MAIN = 'src/main/java/com/example/demo/core/di';
const TEST = 'src/test/java/com/example/demo/tests/di';

describe('Spring dependency injection (classic)', () => {
  it('single-module: TestContext is a @Configuration with the factory and a prototype registry', () => {
    const src = text(treeOf('single', 'junit6', ['spring-di']), `${MAIN}/TestContext.java`);
    expect(src).toContain('package com.example.demo.core.di;');
    expect(src).toContain('@Configuration');
    expect(src).toContain('TestDataFactory testDataFactory()');
    expect(src).toContain('@Scope(ConfigurableBeanFactory.SCOPE_PROTOTYPE)');
    expect(src).toContain('TeardownRegistry teardownRegistry()');
    expect(src).toContain('new TeardownRegistry()');
  });

  it('JUnit 6: @SpringJUnitConfig(TestContext.class) with @Autowired, tagged smoke', () => {
    const src = text(treeOf('single', 'junit6', ['spring-di']), `${TEST}/SpringInjectionTest.java`);
    expect(src).toContain('@SpringJUnitConfig(TestContext.class)');
    expect(src).toContain('@Autowired');
    expect(src).toContain('@Tag("smoke")');
    expect(src).toContain('TestDataFactory');
    expect(src).toContain('TeardownRegistry');
    expect(src).not.toContain('testng');
  });

  it('TestNG: extends AbstractTestNGSpringContextTests with @ContextConfiguration, group smoke', () => {
    const src = text(treeOf('single', 'testng', ['spring-di']), `${TEST}/SpringInjectionTest.java`);
    expect(src).toContain('extends AbstractTestNGSpringContextTests');
    expect(src).toContain('@ContextConfiguration(classes = TestContext.class)');
    expect(src).toContain('groups = "smoke"');
    expect(src).not.toContain('org.junit');
  });

  it('multi-module: TestContext in framework-core, the example in every tests module, no Guice file', () => {
    const tree = treeOf('multi', 'junit6', ['spring-di']);
    expect(tree.has(`framework/framework-core/${MAIN}/TestContext.java`)).toBe(true);
    const tests = [...tree.keys()].filter((p) => p.endsWith('/tests/di/SpringInjectionTest.java'));
    expect(tests.length).toBeGreaterThanOrEqual(1);
    expect(tests.every((p) => p.includes('-tests/'))).toBe(true);
    expect([...tree.keys()].some((p) => p.endsWith('TestModule.java'))).toBe(false);
  });

  it('spring-context is a compile dependency of the core module, spring-test a test one', () => {
    const tree = treeOf('multi', 'junit6', ['spring-di']);
    const core = text(tree, 'framework/framework-core/pom.xml');
    expect(core).toContain('<artifactId>spring-context</artifactId>');
    expect(core).not.toContain('<artifactId>spring-test</artifactId>');
    const testPoms = [...tree.keys()].filter((p) => p.includes('-tests/') && p.endsWith('pom.xml'));
    expect(testPoms.length).toBeGreaterThan(0);
    for (const p of testPoms) expect(text(tree, p), p).toMatch(/<artifactId>spring-test<\/artifactId>\s*<scope>test<\/scope>/);
  });

  it('without a DI option nothing of the di folder is generated', () => {
    const tree = treeOf('single', 'junit6', []);
    expect([...tree.keys()].filter((p) => p.includes('/di/'))).toEqual([]);
  });
});

describe('Guice dependency injection (classic)', () => {
  it('TestModule binds the factory instance and leaves the registry unscoped (a new one per injection)', () => {
    const src = text(treeOf('single', 'junit5', ['guice']), `${MAIN}/TestModule.java`);
    expect(src).toContain('extends AbstractModule');
    expect(src).toContain('bind(TestDataFactory.class).toInstance(new TestDataFactory())');
    expect(src).toContain('bind(TeardownRegistry.class)');
  });

  it('JUnit: Guice.createInjector(new TestModule()) in @BeforeEach, tagged smoke', () => {
    for (const runner of ['junit5', 'junit6']) {
      const src = text(treeOf('single', runner, ['guice']), `${TEST}/GuiceInjectionTest.java`);
      expect(src, runner).toContain('Guice.createInjector(new TestModule())');
      expect(src, runner).toContain('@BeforeEach');
      expect(src, runner).toContain('@Tag("smoke")');
    }
  });

  it('TestNG: the injector is created in @BeforeClass, group smoke', () => {
    const src = text(treeOf('single', 'testng', ['guice']), `${TEST}/GuiceInjectionTest.java`);
    expect(src).toContain('Guice.createInjector(new TestModule())');
    // Without alwaysRun the hook would be skipped by the smoke group filter and every field would stay null.
    expect(src).toContain('@BeforeClass(alwaysRun = true)');
    expect(src).toContain('groups = "smoke"');
    expect(src).not.toContain('org.junit');
  });

  it('guice is a compile dependency of the core module in a multi-module project', () => {
    const tree = treeOf('multi', 'junit6', ['guice']);
    expect(text(tree, 'framework/framework-core/pom.xml')).toContain('<artifactId>guice</artifactId>');
    expect(tree.has(`framework/framework-core/${MAIN}/TestModule.java`)).toBe(true);
  });
});

describe('TestDataFactory can be injected', () => {
  it('has a public no-arg constructor that stays stateless', () => {
    const src = text(treeOf('single', 'junit6', []), 'src/main/java/com/example/demo/core/data/TestDataFactory.java');
    expect(src).toContain('public TestDataFactory()');
    expect(src).not.toContain('private TestDataFactory()');
  });
});

describe('ConfigLoader module-name pattern (Task 5 fold-in)', () => {
  it('uses the regex whitespace class \\s in the Java string, not the Java 15 space escape', () => {
    const src = text(treeOf('single', 'junit6', []), 'src/main/java/com/example/demo/core/config/ConfigLoader.java');
    expect(src).toContain('"<module>\\\\s*(?:[^<]*/)?"');
    expect(src).toContain('"\\\\s*</module>"');
  });
});
