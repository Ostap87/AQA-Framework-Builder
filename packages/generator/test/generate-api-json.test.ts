import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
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

function resolveWith(
  structure: 'single' | 'multi',
  choices: Record<string, string[]> = {},
  info: ProjectInfo = project,
): ResolvedProject {
  const base = defaultSelection(catalog, info);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return resolve(catalog, selection);
}

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const MAIN = 'src/main/java/com/example/demo';
const USER = `${MAIN}/api/models/User.java`;
const JSON_FILE = `${MAIN}/api/Json.java`;
const CLIENT = `${MAIN}/api/ApiClient.java`;
const TARGET = `${MAIN}/api/ApiTarget.java`;
const STUBS = `${MAIN}/core/ApiStubs.java`;

function build(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): FileTree {
  return generate(resolveWith(structure, choices), templates, META);
}

describe('shared API layer (api-common) with REST Assured only', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = build({ api: ['rest-assured'] });
  });

  it('keeps the output paths of the former REST Assured layout and adds ApiTarget and Json', () => {
    for (const path of [CLIENT, USER, TARGET, JSON_FILE, STUBS, `${MAIN}/api/services/UserService.java`]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(tree.has('src/test/java/com/example/demo/tests/api/UserSmokeTest.java')).toBe(true);
  });

  it('ApiTarget picks the stubs or api.base.url; ApiClient.create() delegates to it', () => {
    const target = text(tree, TARGET);
    expect(target).toContain('public static String baseUrl()');
    expect(target).toContain('Config.demoSutEnabled() ? ApiStubs.shared().baseUrl() : Config.apiBaseUrl()');
    const client = text(tree, CLIENT);
    expect(client).toContain('new ApiClient(ApiTarget.baseUrl())');
    expect(client).not.toContain('ApiStubs');
    expect(client).not.toContain('core.config.Config');
  });

  it('defaults to Jackson 2 with an explicit mapper type', () => {
    expect(text(tree, CLIENT)).toContain('ObjectMapperType.JACKSON_2');
    expect(text(tree, CLIENT)).not.toMatch(/JACKSON_3|ObjectMapperType\.GSON/);
    const json = text(tree, JSON_FILE);
    expect(json).toContain('import com.fasterxml.jackson.databind.ObjectMapper;');
    expect(json).toContain('public static String toJson(Object value)');
    expect(json).toContain('public static <T> T fromJson(String json, Class<T> type)');
    expect(text(tree, USER)).toContain('@JsonIgnoreProperties(ignoreUnknown = true)');
  });

  it('imports rest-assured-bom in the root POM', () => {
    const pom = text(tree, 'pom.xml');
    expect(pom).toMatch(/<artifactId>rest-assured-bom<\/artifactId>[\s\S]*?<scope>import<\/scope>/);
  });
});

describe('Gson', () => {
  const tree = () => build({ api: ['rest-assured', 'gson'] });

  it('uses Gson in Json, ApiClient and the POM and no Jackson anywhere', () => {
    const t = tree();
    const json = text(t, JSON_FILE);
    expect(json).toContain('import com.google.gson.GsonBuilder;');
    expect(json).toContain('new GsonBuilder().create()');
    expect(text(t, CLIENT)).toContain('ObjectMapperType.GSON');
    expect(text(t, CLIENT)).not.toMatch(/JACKSON_/);
    const pom = text(t, 'pom.xml');
    expect(pom).toContain('<artifactId>gson</artifactId>');
    expect(pom).not.toContain('jackson-databind');
    for (const [path, { content }] of t) {
      if (path.endsWith('.java')) expect(content as string, path).not.toContain('com.fasterxml');
    }
  });

  it('User is a plain record', () => {
    const user = text(tree(), USER);
    expect(user).toContain('public record User(long id, String username, String displayName, boolean active)');
    expect(user).not.toMatch(/^@/m);
    expect(user).not.toContain('import');
  });

  it('documents the JSON library in the README', () => {
    expect(text(tree(), 'README.md')).toContain('JSON library: Gson (currently in maintenance mode)');
  });
});

describe('Jackson 3', () => {
  const tree = () => build({ api: ['rest-assured', 'jackson3'] });

  it('uses JsonMapper from tools.jackson and the explicit JACKSON_3 mapper type', () => {
    const t = tree();
    expect(text(t, JSON_FILE)).toContain('import tools.jackson.databind.json.JsonMapper;');
    expect(text(t, JSON_FILE)).not.toContain('com.fasterxml.jackson.databind');
    expect(text(t, CLIENT)).toContain('ObjectMapperType.JACKSON_3');
    expect(text(t, CLIENT)).not.toMatch(/JACKSON_2|ObjectMapperType\.GSON/);
    const pom = text(t, 'pom.xml');
    expect(pom).toContain('<groupId>tools.jackson.core</groupId>');
    expect(pom).not.toContain('<groupId>com.fasterxml.jackson.core</groupId>');
  });

  it('User keeps the Jackson annotation (annotations stay in com.fasterxml.jackson.annotation)', () => {
    expect(text(tree(), USER)).toContain('import com.fasterxml.jackson.annotation.JsonIgnoreProperties;');
  });
});

describe('no JSON library selected', () => {
  // REST Assured always auto-includes one; a later client without JSON support (e.g. Karate) selects none.
  const withoutJson = (): ResolvedProject => {
    const r = resolveWith('single', { api: ['rest-assured'] });
    return { ...r, options: r.options.filter(({ option }) => !['jackson2', 'jackson3', 'gson'].includes(option.id)) };
  };

  it('renders Json empty (not emitted) and User as a plain record', () => {
    const t = generate(withoutJson(), templates, META);
    expect(t.has(JSON_FILE)).toBe(false);
    const user = text(t, USER);
    expect(user).toContain('public record User(');
    expect(user).not.toMatch(/^@/m);
    expect(user).not.toContain('import');
    expect(text(t, CLIENT)).not.toContain('ObjectMapperType');
    expect(text(t, 'README.md')).not.toContain('JSON library:');
  });
});

describe('no JSON library selected (real catalog: Karate only)', () => {
  // Karate has its own JSON, so it auto-includes no JSON library (ruling R5).
  const karate = (): FileTree =>
    build({ build: ['java-21'], runner: ['junit6'], approach: ['classic'], api: ['karate'], data: [] });

  it('emits no Json.java, and User is a plain record without any com.fasterxml import', () => {
    const t = karate();
    expect(t.has(JSON_FILE)).toBe(false);
    const user = text(t, USER);
    expect(user).toContain('public record User(');
    expect(user).not.toContain('com.fasterxml');
    expect(user).not.toMatch(/^@/m);
    expect(text(t, TARGET)).toContain('public static String baseUrl()');
    expect(text(t, 'README.md')).not.toContain('JSON library:');
    expect(text(t, 'pom.xml')).not.toContain('jackson');
  });
});

describe('Karate with the wizard default data-json (Jackson 2 for the test data)', () => {
  const tree = (): FileTree => build({ build: ['java-21'], runner: ['junit6'], approach: ['classic'], api: ['karate'], data: ['datafaker', 'data-json'] });

  it('resolves jackson2 through data-json', () => {
    const r = resolveWith('single', { build: ['java-21'], runner: ['junit6'], approach: ['classic'], api: ['karate'], data: ['datafaker', 'data-json'] });
    const ids = r.options.map((o) => o.option.id);
    expect(ids).toContain('jackson2');
    expect(r.options.find((o) => o.option.id === 'jackson2')?.auto).toBe(true);
  });

  it('generates the Karate files, the Jackson Json class, the loader and the data test side by side', () => {
    const t = tree();
    expect(t.has(JSON_FILE)).toBe(true);
    expect(t.has('src/test/resources/karate/users.feature')).toBe(true);
    expect(t.has('src/main/java/com/example/demo/core/data/TestDataLoader.java')).toBe(true);
    expect(t.has('src/test/java/com/example/demo/tests/data/UsersDataDrivenTest.java')).toBe(true);
    expect(text(t, 'pom.xml')).toContain('jackson-databind');
    expect(text(t, 'pom.xml')).toContain('karate');
  });
});

describe('without example tests', () => {
  it('ApiTarget reads api.base.url only; no stubs, no User', () => {
    const r = resolveWith('single', { api: ['rest-assured'] }, { ...project, includeExamples: false });
    const t = generate(r, templates, META);
    expect(text(t, TARGET)).toContain('return Config.apiBaseUrl();');
    expect(text(t, TARGET)).not.toContain('ApiStubs');
    expect(t.has(STUBS)).toBe(false);
    expect(t.has(USER)).toBe(false);
    expect(t.has(JSON_FILE)).toBe(true);
  });
});

describe('multi-module', () => {
  it('puts the shared API layer in framework-api', () => {
    const t = build({ api: ['rest-assured', 'gson'] }, 'multi');
    for (const file of ['api/ApiTarget', 'api/Json', 'api/models/User', 'core/ApiStubs']) {
      expect(t.has(`framework/framework-api/${MAIN}/${file}.java`), file).toBe(true);
    }
  });
});
