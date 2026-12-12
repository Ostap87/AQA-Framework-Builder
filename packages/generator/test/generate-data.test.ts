import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, Option, ProjectInfo, Selection } from '@fb/engine';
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

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

function treeOf(structure: 'single' | 'multi', choices: Record<string, string[]> = {}): FileTree {
  const base = defaultSelection(catalog, project);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return generate(resolve(catalog, selection), templates, META);
}

const CORE_MULTI = 'framework/framework-core/src/main/java/com/example/demo/core/data';
const CORE_SINGLE = 'src/main/java/com/example/demo/core/data';

describe('Test data and Configuration steps', () => {
  it('the step order is build, buildtool, runner, approach, web, browsers, mobile, api, protocols, db, hardware, assertions, data, config, logging, reports, utilities, tms, nonfunctional, patterns, vcs, ci, quality, infrastructure, learning', () => {
    const ordered = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(ordered).toEqual([
      'build', 'buildtool', 'runner', 'approach', 'web', 'browsers', 'mobile', 'api', 'protocols', 'db', 'hardware', 'assertions', 'data', 'config', 'logging', 'reports',
      'utilities', 'tms', 'nonfunctional', 'patterns', 'vcs', 'ci', 'quality', 'infrastructure', 'learning',
    ]);
    const order = Object.fromEntries(catalog.steps.map((s) => [s.id, s.order]));
    expect(order).toMatchObject({ protocols: 9, db: 10, hardware: 11, assertions: 12, data: 13, config: 14, logging: 15, reports: 16, utilities: 17, tms: 18, nonfunctional: 19, patterns: 20, vcs: 21, ci: 22, quality: 23 });
  });

  it('both steps are optional multi-select steps with en and uk titles', () => {
    const data = catalog.steps.find((s) => s.id === 'data');
    const config = catalog.steps.find((s) => s.id === 'config');
    expect(data).toMatchObject({ select: 'multi', required: false, title: { en: 'Test data', uk: 'Тестові дані' } });
    expect(config).toMatchObject({
      select: 'multi',
      required: false,
      title: { en: 'Configuration & DI', uk: 'Конфігурація та DI' },
    });
  });

  it('the catalog version is 2026.12.24', () => {
    expect(catalog.catalogVersion).toBe('2026.12.24');
  });
});

describe('core test-data classes (R-P7: generated for every project)', () => {
  it('defaults-multi: core/data classes in framework-core, the two data tests in every tests module', () => {
    const tree = treeOf('multi');
    for (const name of ['RunId', 'TestDataFactory', 'TeardownRegistry']) {
      expect(tree.has(`${CORE_MULTI}/${name}.java`), name).toBe(true);
    }
    const tests = [...tree.keys()].filter((p) => /\/tests\/data\/(TestDataFactoryTest|TeardownRegistryTest)\.java$/.test(p));
    expect(tests.length).toBeGreaterThanOrEqual(2);
    expect(tests.every((p) => p.includes('-tests/'))).toBe(true);
    expect(tests.some((p) => p.endsWith('TestDataFactoryTest.java'))).toBe(true);
    expect(tests.some((p) => p.endsWith('TeardownRegistryTest.java'))).toBe(true);
  });

  it('single-module: main classes and the tests land in the one module', () => {
    const tree = treeOf('single');
    for (const name of ['RunId', 'TestDataFactory', 'TeardownRegistry']) expect(tree.has(`${CORE_SINGLE}/${name}.java`)).toBe(true);
    for (const name of ['TestDataFactoryTest', 'TeardownRegistryTest']) {
      expect(tree.has(`src/test/java/com/example/demo/tests/data/${name}.java`), name).toBe(true);
    }
  });

  it('exposes the agreed API', () => {
    const tree = treeOf('single');
    const runId = text(tree, `${CORE_SINGLE}/RunId.java`);
    expect(runId).toContain('package com.example.demo.core.data;');
    expect(runId).toContain('public static String value()');
    expect(runId).toContain('static String compute(');
    expect(runId).toContain('"run.id"');
    const factory = text(tree, `${CORE_SINGLE}/TestDataFactory.java`);
    expect(factory).toContain('public static String uniqueId(String entity)');
    expect(factory).toContain('public static DemoUser user()');
    expect(factory).toContain('record DemoUser(String id, String name, String email)');
    expect(factory).toContain('AtomicLong');
    const registry = text(tree, `${CORE_SINGLE}/TeardownRegistry.java`);
    expect(registry).toContain('void register(String description, ThrowingRunnable action)');
    expect(registry).toContain('void cleanup()');
    expect(registry).toContain('public static TeardownRegistry forCurrentThread()');
    expect(registry).toContain('void run() throws Exception');
  });

  it('the data tests are tagged smoke: JUnit @Tag, TestNG groups', () => {
    const junit = treeOf('single');
    for (const name of ['TestDataFactoryTest', 'TeardownRegistryTest']) {
      const src = text(junit, `src/test/java/com/example/demo/tests/data/${name}.java`);
      expect(src).toContain('@Tag("smoke")');
      expect(src).toContain('org.junit.jupiter');
    }
    const testng = treeOf('single', { runner: ['testng'] });
    for (const name of ['TestDataFactoryTest', 'TeardownRegistryTest']) {
      const src = text(testng, `src/test/java/com/example/demo/tests/data/${name}.java`);
      expect(src).toContain('groups = "smoke"');
      expect(src).toContain('org.testng');
      expect(src).not.toContain('org.junit');
    }
  });

  it('the README has a "Test data rules" section', () => {
    const readme = text(treeOf('single'), 'README.md');
    expect(readme).toContain('## Test data rules');
    expect(readme).toContain('TestDataFactory.uniqueId');
    expect(readme).toContain('TeardownRegistry');
    expect(readme).toContain('-Drun.id=');
  });
});

describe('Review Focus 1: a selection without data and config keys', () => {
  it('generates the old file set plus only the new data files', () => {
    // The catalog defaults now select datafaker, so build the selection by removing the two keys.
    const base = defaultSelection(catalog, project);
    const choices = { ...base.choices };
    delete choices['data'];
    delete choices['config'];
    const withoutKeys = generate(resolve(catalog, { ...base, structure: 'multi', choices }), templates, META);
    const explicitEmpty = treeOf('multi', { data: [], config: [] });
    expect([...withoutKeys.keys()].sort()).toEqual([...explicitEmpty.keys()].sort());
    const added = [...withoutKeys.keys()].filter((p) => /\/core\/data\/|\/tests\/data\//.test(p));
    expect(added.length).toBeGreaterThan(0);
    // The new files are exactly the main classes (incl. the 3d4 UserBuilder) and the two tests (per tests module).
    for (const p of added) expect(p).toMatch(/(RunId|TestDataFactory|TeardownRegistry|UserBuilder|TestDataFactoryTest|TeardownRegistryTest)\.java$/);
  });

  it('a saved selection with no data / config keys still resolves', () => {
    const base = defaultSelection(catalog, project);
    const choices = { ...base.choices };
    delete choices['data'];
    delete choices['config'];
    expect(() => resolve(catalog, { ...base, choices })).not.toThrow();
  });
});

describe('flags testData and dataSources', () => {
  const synth = (id: string, step: string): Option => ({
    id,
    step,
    name: id,
    summary: { en: 'Synthetic.', uk: 'Синтетична.' },
    details: { en: 'Synthetic.', uk: 'Синтетична.' },
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'Apache-2.0' },
    depth: 'dependency',
    module: 'core',
    versions: [{ label: 'current', version: '1.0.0', artifacts: [] }],
    verifiedAt: '2026-12-05',
    sourceUrls: ['https://example.com'],
  });

  /** A tree whose option `id` is selected, with a probe template that prints the two flags. */
  function probe(id: string, step: string): string {
    const withOption: Catalog = { ...catalog, options: [...catalog.options, { ...synth(id, step), templates: ['probe'] }] };
    const base = defaultSelection(withOption, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, data: [], [step]: [id] } };
    const files = { 'probe/PROBE.txt.hbs': 'testData={{#if has.testData}}yes{{else}}no{{/if}} dataSources={{#if has.dataSources}}yes{{else}}no{{/if}}' };
    const tree = generate(resolve(withOption, selection), withFiles(templates, files), META);
    return text(tree, 'PROBE.txt');
  }

  it.each(['datafaker', 'instancio', 'easy-random'])('%s sets testData only', (id) => {
    expect(probe(id, 'data')).toBe('testData=yes dataSources=no');
  });

  it.each(['data-json', 'data-yaml', 'data-csv', 'data-excel'])('%s sets dataSources only', (id) => {
    expect(probe(id, 'data')).toBe('testData=no dataSources=yes');
  });

  it('no data option sets neither flag', () => {
    expect(probe('dotenv', 'config')).toBe('testData=no dataSources=no');
  });
});

describe('data generators: Datafaker, Instancio, EasyRandom', () => {
  const variantOf = (runner: string, id: string, extra: string[] = []): { version: string; artifacts: string[] } | undefined => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = {
      ...base,
      structure: 'single',
      choices: { ...base.choices, runner: [runner], data: [id, ...extra] },
    };
    const found = resolve(catalog, selection).options.find((o) => o.option.id === id);
    return found && { version: found.variant.version, artifacts: found.variant.artifacts.map((a) => a.artifactId) };
  };

  it('instancio: 6.2.2 + instancio-junit for junit6, 6.2.2 core only for testng, 5.6.0 + instancio-junit for junit5', () => {
    expect(variantOf('junit6', 'instancio')).toEqual({ version: '6.2.2', artifacts: ['instancio-core', 'instancio-junit', 'slf4j-api'] });
    expect(variantOf('testng', 'instancio')).toEqual({ version: '6.2.2', artifacts: ['instancio-core', 'slf4j-api'] });
    expect(variantOf('junit5', 'instancio')).toEqual({ version: '5.6.0', artifacts: ['instancio-core', 'instancio-junit', 'slf4j-api'] });
  });

  it('datafaker 2.7.0 current, 3.0.0 newer; easy-random 6.0.1 pins datafaker 2.7.0 and slf4j-api 2.0.20', () => {
    const datafaker = catalog.options.find((o) => o.id === 'datafaker');
    expect(datafaker?.default).toBe(true);
    expect(datafaker?.versions.map((v) => [v.label, v.version])).toEqual([['current', '2.7.0'], ['newer', '3.0.0']]);
    const easy = catalog.options.find((o) => o.id === 'easy-random')!;
    expect(easy.versions[0]!.version).toBe('6.0.1');
    const pins = easy.versions[0]!.artifacts.filter((a) => a.managedOnly).map((a) => `${a.artifactId}:${a.version}`);
    expect(pins.sort()).toEqual(['datafaker:2.7.0', 'slf4j-api:2.0.20']);
  });

  const factory = (choices: Record<string, string[]>, runner = 'junit6'): string =>
    text(treeOf('single', { runner: [runner], data: [], ...choices }), `${CORE_SINGLE}/TestDataFactory.java`);

  it('TestDataFactory uses Faker only when datafaker is selected', () => {
    expect(factory({})).not.toContain('Faker');
    expect(factory({ data: ['datafaker'] })).toContain('Faker');
    expect(factory({ data: ['instancio'] })).not.toContain('Faker');
    expect(factory({ data: ['datafaker'] })).toContain('internet().emailAddress()');
  });

  it('with a generator the email is still derived from the unique id', () => {
    expect(factory({ data: ['datafaker'] })).toContain('id + "." + mailbox + "@example.test"');
  });

  it('TestDataFactory.random: Instancio first, else EasyRandom, else absent', () => {
    expect(factory({})).not.toContain('random(');
    expect(factory({ data: ['datafaker'] })).not.toContain('random(');
    expect(factory({ data: ['instancio'] })).toContain('Instancio.create(type)');
    expect(factory({ data: ['easy-random'] })).toContain('new EasyRandom().nextObject(type)');
    const both = factory({ data: ['instancio', 'easy-random'] });
    expect(both).toContain('Instancio.create(type)');
    expect(both).not.toContain('EasyRandom');
  });

  it('one smoke example per generator, tagged smoke', () => {
    const tests = (choices: string[], runner: string): string[] =>
      [...treeOf('single', { runner: [runner], data: choices }).keys()].filter((p) => p.includes('/tests/data/') && p.endsWith('ExampleTest.java'));
    expect(tests([], 'junit6')).toEqual([]);
    expect(tests(['datafaker', 'instancio', 'easy-random'], 'junit6').sort()).toEqual([
      'src/test/java/com/example/demo/tests/data/DatafakerExampleTest.java',
      'src/test/java/com/example/demo/tests/data/EasyRandomExampleTest.java',
      'src/test/java/com/example/demo/tests/data/InstancioExampleTest.java',
    ]);
    const junit = treeOf('single', { runner: ['junit6'], data: ['instancio'] });
    const src = text(junit, 'src/test/java/com/example/demo/tests/data/InstancioExampleTest.java');
    expect(src).toContain('@ExtendWith(InstancioExtension.class)');
    expect(src).toContain('@Seed(');
    expect(src).toContain('@Tag("smoke")');
    const ng = text(treeOf('single', { runner: ['testng'], data: ['instancio'] }), 'src/test/java/com/example/demo/tests/data/InstancioExampleTest.java');
    expect(ng).toContain('.withSeed(');
    expect(ng).toContain('groups = "smoke"');
    expect(ng).not.toContain('InstancioExtension');
    expect(ng).not.toContain('org.junit');
  });
});

describe('data sources: JSON, YAML, CSV, Excel', () => {
  const ids = (choices: Record<string, string[]>): string[] => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, data: [], ...choices } };
    return resolve(catalog, selection).options.map((o) => o.option.id);
  };
  const LOADER = `${CORE_SINGLE}/TestDataLoader.java`;
  const TESTDATA = 'src/test/resources/testdata';
  const TEST = 'src/test/java/com/example/demo/tests/data/UsersDataDrivenTest.java';
  const loader = (data: string[], extra: Record<string, string[]> = {}, runner = 'junit6'): string =>
    text(treeOf('single', { runner: [runner], data, ...extra }), LOADER);

  it('data-yaml with jackson3 resolves to jackson3-yaml and no jackson2', () => {
    const resolved = ids({ data: ['data-yaml'], api: ['jackson3'] });
    expect(resolved).toContain('jackson3-yaml');
    expect(resolved).toContain('jackson3');
    expect(resolved).not.toContain('jackson2');
    expect(resolved).not.toContain('jackson2-yaml');
  });

  it('data-yaml without a Jackson option auto-includes jackson2 and jackson2-yaml', () => {
    const resolved = ids({ data: ['data-yaml'] });
    expect(resolved).toEqual(expect.arrayContaining(['jackson2', 'jackson2-yaml']));
    expect(resolved).not.toContain('jackson3-yaml');
  });

  it('data-json with neither Jackson auto-includes jackson2; with jackson3 or gson it does not', () => {
    expect(ids({ data: ['data-json'] })).toContain('jackson2');
    expect(ids({ data: ['data-json'], api: ['jackson3'] })).not.toContain('jackson2');
    expect(ids({ data: ['data-json'], api: ['gson'] })).not.toContain('jackson2');
  });

  it('data-json is a default; data-yaml cannot be combined with Gson', () => {
    expect(catalog.options.find((o) => o.id === 'data-json')!.default).toBe(true);
    const yaml = catalog.options.find((o) => o.id === 'data-yaml')!;
    expect(yaml.constraints?.some((c) => c.type === 'conflictsWith' && c.options.includes('gson'))).toBe(true);
  });

  it('the hidden YAML options mirror the labels and versions of jackson2 and jackson3', () => {
    const find = (id: string) => catalog.options.find((o) => o.id === id)!;
    for (const [hidden, parent] of [['jackson2-yaml', 'jackson2'], ['jackson3-yaml', 'jackson3']] as const) {
      expect(find(hidden).status).toBe('hidden');
      expect(find(hidden).versions.map((v) => [v.label, v.version])).toEqual(find(parent).versions.map((v) => [v.label, v.version]));
    }
  });

  it('testdata/<env>/users.<ext> exists only for the selected formats, once per environment', () => {
    const none = treeOf('single', { data: ['datafaker'] });
    expect([...none.keys()].filter((p) => p.startsWith(TESTDATA))).toEqual([]);
    expect(none.has(LOADER)).toBe(false);
    const csv = treeOf('single', { data: ['data-csv'] });
    expect([...csv.keys()].filter((p) => p.startsWith(TESTDATA)).sort()).toEqual([
      `${TESTDATA}/dev/users.csv`,
      `${TESTDATA}/stage/users.csv`,
    ]);
    const all = treeOf('single', { data: ['data-json', 'data-yaml', 'data-csv', 'data-excel'] });
    expect([...all.keys()].filter((p) => p.startsWith(TESTDATA)).sort()).toEqual([
      `${TESTDATA}/dev/users.csv`,
      `${TESTDATA}/dev/users.json`,
      `${TESTDATA}/dev/users.yaml`,
      `${TESTDATA}/stage/users.csv`,
      `${TESTDATA}/stage/users.json`,
      `${TESTDATA}/stage/users.yaml`,
    ]);
    expect(text(csv, `${TESTDATA}/dev/users.csv`)).toContain('id,name,email');
    expect(text(csv, `${TESTDATA}/dev/users.csv`)).toContain('dev');
    expect(text(csv, `${TESTDATA}/stage/users.csv`)).toContain('stage');
  });

  it('TestDataLoader has a method only for each selected format', () => {
    expect(loader(['data-json'])).toContain('List<DemoUser> usersFromJson(String name)');
    expect(loader(['data-json'])).not.toContain('usersFromYaml');
    expect(loader(['data-json'])).not.toContain('usersFromCsv');
    expect(loader(['data-csv'])).toContain('List<DemoUser> usersFromCsv(String name)');
    expect(loader(['data-csv'])).not.toContain('usersFromJson');
    expect(loader(['data-excel'])).toContain('List<DemoUser> usersFromExcel(String name)');
    expect(loader(['data-yaml'])).toContain('List<DemoUser> usersFromYaml(String name)');
    expect(loader(['data-json'])).toContain('"testdata/" + Config.env() + "/" + name');
  });

  it('the Jackson line decides the imports: Jackson 3 has no .fasterxml.', () => {
    const j2 = loader(['data-json', 'data-yaml']);
    expect(j2).toContain('com.fasterxml.jackson.databind.ObjectMapper');
    expect(j2).toContain('com.fasterxml.jackson.dataformat.yaml.YAMLFactory');
    const j3 = loader(['data-json', 'data-yaml'], { api: ['jackson3'] });
    expect(j3).toContain('tools.jackson.databind.json.JsonMapper');
    expect(j3).toContain('tools.jackson.dataformat.yaml.YAMLMapper');
    expect(j3).not.toContain('.fasterxml.');
    const gson = loader(['data-json'], { api: ['gson'] });
    expect(gson).toContain('com.google.gson.Gson');
    expect(gson).not.toContain('jackson');
  });

  it('data-driven example: tagged smoke, JUnit @MethodSource, TestNG @DataProvider, over every selected format', () => {
    const junit = text(treeOf('single', { data: ['data-json', 'data-csv', 'data-excel'] }), TEST);
    expect(junit).toContain('@Tag("smoke")');
    expect(junit).toContain('@ParameterizedTest');
    expect(junit).toContain('@MethodSource');
    expect(junit).toContain('usersFromJson("users.json")');
    expect(junit).toContain('usersFromCsv("users.csv")');
    expect(junit).toContain('usersFromExcel("users.xlsx")');
    expect(junit).not.toContain('usersFromYaml');
    expect(junit).not.toContain('org.testng');
    const ng = text(treeOf('single', { runner: ['testng'], data: ['data-yaml'] }), TEST);
    expect(ng).toContain('@DataProvider');
    expect(ng).toContain('groups = "smoke"');
    expect(ng).toContain('usersFromYaml("users.yaml")');
    expect(ng).not.toContain('org.junit');
    expect(treeOf('single', { data: ['datafaker'] }).has(TEST)).toBe(false);
  });

  it('the README says BDD projects get no data-driven scenario', () => {
    const bdd = text(treeOf('single', { data: ['data-json'], approach: ['cucumber'] }), 'README.md');
    expect(bdd).toContain('no data-driven scenario');
    const classic = text(treeOf('single', { data: ['data-json'] }), 'README.md');
    expect(classic).not.toContain('no data-driven scenario');
  });

  it('pins: snakeyaml 2.7 on jackson2-yaml; commons-io 2.22.0 and commons-codec 1.23.0 everywhere they are declared', () => {
    const pins = (id: string): string[] =>
      catalog.options.find((o) => o.id === id)!.versions.flatMap((v) => v.artifacts.filter((a) => a.managedOnly).map((a) => `${a.artifactId}:${a.version}`));
    expect(pins('jackson2-yaml')).toContain('snakeyaml:2.7');
    expect(pins('data-csv')).toEqual(expect.arrayContaining(['commons-io:2.22.0', 'commons-codec:1.23.0']));
    expect(pins('data-excel')).toEqual(expect.arrayContaining(['commons-io:2.22.0', 'commons-codec:1.23.0']));
    expect(pins('webdrivermanager')).toContain('commons-codec:1.23.0');
    expect(pins('webdrivermanager')).toContain('commons-io:2.22.0');
  });
});

describe('teardown demo: UserLifecycleTest (generated with an HTTP API option)', () => {
  const LIFECYCLE = 'src/test/java/com/example/demo/tests/api/UserLifecycleTest.java';

  it('rest-assured, JUnit: registers the DELETE in the TeardownRegistry and drains it in @AfterEach', () => {
    const src = text(treeOf('single', { api: ['rest-assured'] }), LIFECYCLE);
    expect(src).toContain('TeardownRegistry');
    expect(src).toContain('TestDataFactory.uniqueId("user")');
    expect(src).toContain('java.net.http.HttpClient');
    expect(src).toContain('@AfterEach');
    expect(src).toContain('@Tag("smoke")');
    expect(src).toContain('deleteRequestedFor');
    expect(src).not.toContain('org.testng');
  });

  it('TestNG: @AfterMethod(alwaysRun = true) and the smoke group', () => {
    const src = text(treeOf('single', { runner: ['testng'], api: ['rest-assured'] }), LIFECYCLE);
    expect(src).toContain('@AfterMethod(alwaysRun = true)');
    expect(src).toContain('groups = "smoke"');
    expect(src).not.toContain('org.junit');
  });

  it('is generated for Karate only, and the stubs serve POST and DELETE /api/users', () => {
    const tree = treeOf('single', { api: ['karate'] });
    expect(tree.has(LIFECYCLE)).toBe(true);
    const stubs = text(tree, 'src/main/java/com/example/demo/core/ApiStubs.java');
    expect(stubs).toContain('/api/users');
    expect(stubs).toContain('.withStatus(201)');
    expect(stubs).toContain('.withStatus(204)');
  });

  it('multi-module: lands in the API tests module only', () => {
    const paths = [...treeOf('multi', { api: ['rest-assured'] }).keys()].filter((p) => p.endsWith('/UserLifecycleTest.java'));
    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain('api-tests');
  });

  it('is not generated without an HTTP API option', () => {
    const tree = treeOf('single', { api: [] });
    expect([...tree.keys()].some((p) => p.endsWith('UserLifecycleTest.java'))).toBe(false);
  });
});
