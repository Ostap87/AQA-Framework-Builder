import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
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
  const selection: Selection = { ...base, structure, choices: { ...base.choices, web: [], ...choices } };
  return resolve(catalog, selection);
}

const build = (choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single', info = project): FileTree =>
  generate(resolveWith(structure, choices, info), templates, META);

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const STEPS = `${TEST}/tests/steps/UserSteps.java`;
const FEATURE = 'src/test/resources/features/users/users.feature';

const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

describe('OkHttp only', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = build({ api: ['okhttp'] });
  });

  it('generates the OkHttp service, its smoke test and the stubs, but no REST Assured ApiClient', () => {
    for (const path of [
      `${MAIN}/api/okhttp/OkHttpUserService.java`,
      `${TEST}/tests/api/okhttp/OkHttpUserSmokeTest.java`,
      `${MAIN}/core/ApiStubs.java`,
      `${MAIN}/api/ApiTarget.java`,
      `${MAIN}/api/Json.java`,
      `${MAIN}/api/models/User.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(tree.has(`${MAIN}/api/ApiClient.java`)).toBe(false);
    expect(tree.has(`${MAIN}/api/services/UserService.java`)).toBe(false);
    expect(tree.has(`${TEST}/tests/api/UserSmokeTest.java`)).toBe(false);
  });

  it('the service uses ApiTarget, one OkHttpClient and Json, and fails unless the status is 200', () => {
    const service = text(tree, `${MAIN}/api/okhttp/OkHttpUserService.java`);
    expect(service).toContain('public static OkHttpUserService create()');
    expect(service).toContain('ApiTarget.baseUrl()');
    expect(service).toContain('new OkHttpClient()');
    expect(service).toContain('public User getUser(long id)');
    expect(service).toContain('Json.fromJson(');
    expect(service).toContain('!= 200');
  });

  it('the smoke test is tagged smoke, extends BaseTest and asserts the stub user', () => {
    const t = text(tree, `${TEST}/tests/api/okhttp/OkHttpUserSmokeTest.java`);
    expect(t).toContain('package com.example.demo.tests.api.okhttp;');
    expect(t).toContain('@Tag("smoke")');
    expect(t).toContain('class OkHttpUserSmokeTest extends BaseTest');
    expect(t).toContain('OkHttpUserService.create()');
    expect(t).toContain('"demo-user"');
  });

  it('the POM has okhttp 4.12.0 and WireMock', () => {
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>okhttp</artifactId>');
    expect(pom).toMatch(/<okhttp\.version>4\.12\.0<\/okhttp\.version>/);
    expect(pom).toContain('<artifactId>wiremock-standalone</artifactId>');
  });

  it('the README names the client and does not mention ApiClient', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('OkHttpUserService');
    expect(readme).not.toContain('ApiClient');
    expect(readme).toContain('local API stubs (WireMock)');
  });
});

describe('Java HttpClient only', () => {
  it('generates the service with the JDK client and no version property for it', () => {
    const tree = build({ api: ['java-httpclient'] });
    const service = text(tree, `${MAIN}/api/httpclient/HttpClientUserService.java`);
    expect(service).toContain('HttpClient.newHttpClient()');
    expect(service).toContain('Json.fromJson(');
    expect(tree.has(`${TEST}/tests/api/httpclient/HttpClientUserSmokeTest.java`)).toBe(true);
    const pom = text(tree, 'pom.xml');
    expect(pom).not.toMatch(/<java-httpclient\.version>/);
    expect(pom).not.toMatch(/<[\w.-]+\.version><\/[\w.-]+\.version>/);
    expect(pom).toContain('<artifactId>wiremock-standalone</artifactId>');
  });
});

describe('Retrofit', () => {
  it('uses the Jackson converter with Jackson 2 and a base URL ending in a slash', () => {
    const tree = build({ api: ['retrofit'] });
    const service = text(tree, `${MAIN}/api/retrofit/RetrofitUserService.java`);
    expect(service).toContain('JacksonConverterFactory.create()');
    expect(service).not.toContain('GsonConverterFactory');
    expect(service).toContain('endsWith("/")');
    const api = text(tree, `${MAIN}/api/retrofit/UsersApi.java`);
    expect(api).toContain('@GET("users/{id}")');
    expect(api).toContain('Call<User> getUser(@Path("id") long id)');
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>converter-jackson</artifactId>');
    expect(pom).not.toContain('converter-gson');
  });

  it('uses the Gson converter with Gson', () => {
    const tree = build({ api: ['retrofit', 'gson'] });
    expect(text(tree, `${MAIN}/api/retrofit/RetrofitUserService.java`)).toContain('GsonConverterFactory.create()');
    expect(text(tree, `${MAIN}/api/retrofit/RetrofitUserService.java`)).not.toContain('Jackson');
    expect(text(tree, 'pom.xml')).toContain('<artifactId>converter-gson</artifactId>');
    expect(text(tree, 'pom.xml')).not.toContain('converter-jackson');
  });

  it('with OkHttp the POM declares one okhttp dependency at 4.12.0', () => {
    const tree = build({ api: ['retrofit', 'okhttp'] });
    const pom = pomXml(text(tree, 'pom.xml'));
    const direct = pom.dependencies.dependency.filter((d: { artifactId: string }) => d.artifactId === 'okhttp');
    expect(direct).toHaveLength(1);
    expect(pom.properties['okhttp.version']).toBe('4.12.0');
    const managed = pom.dependencyManagement.dependencies.dependency.filter(
      (d: { artifactId: string }) => d.artifactId === 'okhttp',
    );
    expect(managed).toHaveLength(1);
  });
});

describe('all four clients', () => {
  const tree = () => build({ api: ['rest-assured', 'okhttp', 'java-httpclient', 'retrofit'] });

  it('generates four smoke tests and one wiremock-standalone dependency', () => {
    const t = tree();
    const smoke = [...t.keys()].filter((p) => /^src\/test\/java\/.*\/tests\/api\/.*UserSmokeTest\.java$/.test(p));
    expect(smoke.sort()).toEqual([
      `${TEST}/tests/api/UserSmokeTest.java`,
      `${TEST}/tests/api/httpclient/HttpClientUserSmokeTest.java`,
      `${TEST}/tests/api/okhttp/OkHttpUserSmokeTest.java`,
      `${TEST}/tests/api/retrofit/RetrofitUserSmokeTest.java`,
    ]);
    expect(text(t, 'pom.xml').match(/<artifactId>wiremock-standalone<\/artifactId>/g)).toHaveLength(2); // managed + direct
    const pom = pomXml(text(t, 'pom.xml'));
    expect(
      pom.dependencies.dependency.filter((d: { artifactId: string }) => d.artifactId === 'wiremock-standalone'),
    ).toHaveLength(1);
  });

  it('the README lists each selected client', () => {
    const readme = text(tree(), 'README.md');
    for (const name of ['ApiClient', 'HttpClientUserService', 'OkHttpUserService', 'RetrofitUserService']) {
      expect(readme, name).toContain(name);
    }
    expect(readme).toMatch(/^JSON library: Jackson 2/m);
  });

  it('every generated Java file declares the package of its directory', () => {
    for (const [path, { content }] of tree()) {
      if (!path.endsWith('.java')) continue;
      const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
      expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
    }
  });
});

describe('multi-module', () => {
  it('puts the services in framework-api and the smoke tests in api-tests (the tests group collapses with one tests module)', () => {
    const t = build({ api: ['rest-assured', 'retrofit', 'okhttp', 'java-httpclient'] }, 'multi');
    for (const file of ['api/retrofit/RetrofitUserService', 'api/retrofit/UsersApi', 'api/okhttp/OkHttpUserService', 'api/httpclient/HttpClientUserService']) {
      expect(t.has(`framework/framework-api/${MAIN}/${file}.java`), file).toBe(true);
    }
    for (const file of ['retrofit/RetrofitUserSmokeTest', 'okhttp/OkHttpUserSmokeTest', 'httpclient/HttpClientUserSmokeTest']) {
      expect(t.has(`api-tests/${TEST}/tests/api/${file}.java`), file).toBe(true);
    }
  });
});

describe('Cucumber with an HTTP client', () => {
  const cucumber = (api: string[], structure: 'single' | 'multi' = 'single'): FileTree =>
    build({ approach: ['cucumber'], api }, structure);

  it('OkHttp: UserSteps call OkHttpUserService and users.feature exists; no classic smoke test', () => {
    const t = cucumber(['okhttp']);
    const steps = text(t, STEPS);
    expect(steps).toContain('OkHttpUserService');
    expect(steps).toContain('OkHttpUserService.create()');
    expect(steps).not.toContain('ApiClient');
    expect(t.has(FEATURE)).toBe(true);
    expect(t.has(`${TEST}/tests/api/okhttp/OkHttpUserSmokeTest.java`)).toBe(false);
  });

  it('the steps use the first selected client: rest-assured, retrofit, okhttp, java-httpclient', () => {
    expect(text(cucumber(['rest-assured', 'retrofit', 'okhttp', 'java-httpclient']), STEPS)).toContain('new UserService(ApiClient.create())');
    expect(text(cucumber(['retrofit', 'okhttp', 'java-httpclient']), STEPS)).toContain('RetrofitUserService.create()');
    expect(text(cucumber(['okhttp', 'java-httpclient']), STEPS)).toContain('OkHttpUserService.create()');
    expect(text(cucumber(['java-httpclient']), STEPS)).toContain('HttpClientUserService.create()');
  });

  it('multi-module: the steps and the feature are in the API tests module', () => {
    const t = cucumber(['java-httpclient'], 'multi');
    expect(text(t, `api-tests/${STEPS}`)).toContain('HttpClientUserService');
    expect(t.has(`api-tests/${FEATURE}`)).toBe(true);
  });

  it('no HTTP client: no UserSteps and no users.feature', () => {
    const t = cucumber([]);
    expect(t.has(STEPS)).toBe(false);
    expect(t.has(FEATURE)).toBe(false);
  });
});

describe('without example tests', () => {
  it('a client adds only the dependency: no service, no smoke test', () => {
    const t = build({ api: ['okhttp'] }, 'single', { ...project, includeExamples: false });
    expect(t.has(`${MAIN}/api/okhttp/OkHttpUserService.java`)).toBe(false);
    expect(t.has(`${TEST}/tests/api/okhttp/OkHttpUserSmokeTest.java`)).toBe(false);
    expect(text(t, 'pom.xml')).toContain('<artifactId>okhttp</artifactId>');
  });
});

describe('README', () => {
  it('puts the JSON library line in its own paragraph', () => {
    const readme = text(build({ api: ['rest-assured'] }), 'README.md');
    expect(readme).toMatch(/\n\nJSON library: Jackson 2/);
    const noExamples = text(build({ api: ['rest-assured'] }, 'single', { ...project, includeExamples: false }), 'README.md');
    expect(noExamples).toMatch(/\n\nJSON library: Jackson 2/);
  });
});
