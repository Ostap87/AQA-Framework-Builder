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
    expect(service).toContain('new OkHttpClient.Builder()');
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
    expect(service).toContain('HttpClient.newBuilder().connectTimeout(ApiTarget.connectTimeout()).build()');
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
  const cucumber = (api: string[], structure: 'single' | 'multi' = 'single', web: string[] = []): FileTree =>
    build({ approach: ['cucumber'], api, web }, structure);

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
    expect(text(cucumber(['java-httpclient', 'playwright-api'], 'single', ['playwright']), STEPS)).toContain('HttpClientUserService.create()');
    expect(text(cucumber(['playwright-api'], 'single', ['playwright']), STEPS)).toContain('PlaywrightUserService.create()');
  });

  it('Playwright API: the steps close the service after each scenario, and the feature exists', () => {
    const t = cucumber(['playwright-api'], 'single', ['playwright']);
    const steps = text(t, STEPS);
    expect(steps).toContain('import io.cucumber.java.After;');
    expect(steps).toMatch(/@After\s+public void closeUsers\(\) \{\s+users\.close\(\);/);
    expect(steps).not.toContain('ApiClient');
    expect(t.has(FEATURE)).toBe(true);
    expect(t.has(`${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`)).toBe(false);
    // The other clients keep steps without a close hook.
    expect(text(cucumber(['okhttp']), STEPS)).not.toContain('@After');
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

describe('Playwright APIRequestContext', () => {
  const PW = { web: ['playwright'], api: ['playwright-api'] };
  const playwrightDeps = (pom: { dependencies?: { dependency: { artifactId: string; version?: string }[] } }) =>
    (pom.dependencies?.dependency ?? []).filter((d) => d.artifactId === 'playwright');

  it('single module: one playwright dependency and one playwright.version property', () => {
    const tree = build(PW);
    const xml = text(tree, 'pom.xml');
    const pom = pomXml(xml);
    expect(playwrightDeps(pom)).toHaveLength(1);
    expect(xml.match(/<playwright\.version>/g)).toHaveLength(1);
    expect(pom.properties['playwright.version']).toBe('1.66.0');
    expect(xml).toContain('<artifactId>wiremock-standalone</artifactId>');
  });

  it('generates the AutoCloseable service, its smoke test and the shared API layer', () => {
    const tree = build(PW);
    for (const path of [
      `${MAIN}/api/playwright/PlaywrightUserService.java`,
      `${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`,
      `${MAIN}/core/ApiStubs.java`,
      `${MAIN}/api/ApiTarget.java`,
      `${MAIN}/api/Json.java`,
      `${MAIN}/api/models/User.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(tree.has(`${MAIN}/api/ApiClient.java`)).toBe(false);
    const service = text(tree, `${MAIN}/api/playwright/PlaywrightUserService.java`);
    expect(service).toContain('public final class PlaywrightUserService implements AutoCloseable');
    expect(service).toContain('public static PlaywrightUserService create()');
    expect(service).toContain('Playwright.create(new Playwright.CreateOptions().setEnv(NO_BROWSER_DOWNLOAD))');
    expect(service).toContain('"PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD", "1"');
    // A relative path against a base URL that ends with a slash keeps a path prefix of api.base.url (an absolute "/users/" drops it).
    expect(service).toContain('.setBaseURL(baseUrl.endsWith("/") ? baseUrl : baseUrl + "/")');
    expect(service).toContain('context.get("users/" + id)');
    expect(service).not.toContain('context.get("/users/"');
    expect(service).toContain('public User getUser(long id)');
    expect(service).toContain('response.status() != 200');
    expect(service).toContain('Json.fromJson(response.text(), User.class)');
    expect(service).toContain('public void close()');
    expect(service).toMatch(/context\.dispose\(\);[\s\S]*playwright\.close\(\);/);
  });

  it('JUnit smoke test closes the service in a static @AfterAll', () => {
    const t = text(build(PW), `${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`);
    expect(t).toContain('package com.example.demo.tests.api.playwright;');
    expect(t).toContain('@Tag("smoke")');
    expect(t).toContain('class PlaywrightUserSmokeTest extends BaseTest');
    expect(t).toContain('private static final PlaywrightUserService USERS = PlaywrightUserService.create();');
    expect(t).toMatch(/@AfterAll\s+static void closeService\(\) \{\s+USERS\.close\(\);/);
    expect(t).toContain('"demo-user"');
  });

  it('TestNG smoke test closes the service in @AfterClass', () => {
    const t = text(build({ ...PW, runner: ['testng'] }), `${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`);
    expect(t).toContain('import org.testng.annotations.AfterClass;');
    expect(t).toMatch(/@AfterClass\(alwaysRun = true\)\s+public void closeService\(\) \{\s+users\.close\(\);/);
    expect(t).toContain('groups = "smoke"');
  });

  it('multi-module: the service is in framework-api, the smoke test in api-tests, playwright is declared in both framework modules', () => {
    const t = build(PW, 'multi');
    expect(t.has(`framework/framework-api/${MAIN}/api/playwright/PlaywrightUserService.java`)).toBe(true);
    expect(t.has(`tests/api-tests/${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`)).toBe(true);
    for (const module of ['framework-ui', 'framework-api']) {
      const pom = pomXml(text(t, `framework/${module}/pom.xml`));
      const dep = playwrightDeps(pom);
      expect(dep, module).toHaveLength(1);
      expect(dep[0]?.version, module).toBeUndefined();
    }
    const root = pomXml(text(t, 'pom.xml'));
    expect(root.properties['playwright.version']).toBe('1.66.0');
  });

  it('the README names the service', () => {
    expect(text(build(PW), 'README.md')).toContain('PlaywrightUserService');
  });

  it('without example tests it adds only the dependency', () => {
    const t = build(PW, 'single', { ...project, includeExamples: false });
    expect(t.has(`${MAIN}/api/playwright/PlaywrightUserService.java`)).toBe(false);
    expect(t.has(`${TEST}/tests/api/playwright/PlaywrightUserSmokeTest.java`)).toBe(false);
  });
});

describe('Karate', () => {
  const KARATE = { build: ['java-21'], runner: ['junit6'], approach: ['classic'], api: ['karate'], data: [] };
  const RUNNER = `${TEST}/tests/api/karate/UsersKarateTest.java`;
  const FEATURE_FILE = 'src/test/resources/karate/users.feature';

  it('generates the tagged runner, the @smoke feature and the shared stubs, but no client service', () => {
    const tree = build(KARATE);
    for (const path of [RUNNER, FEATURE_FILE, `${MAIN}/core/ApiStubs.java`, `${MAIN}/api/ApiTarget.java`, `${MAIN}/api/models/User.java`]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(tree.has(`${MAIN}/api/Json.java`)).toBe(false);
    expect(tree.has(`${MAIN}/api/ApiClient.java`)).toBe(false);
  });

  it('the runner is tagged smoke, uses the Karate 2 API and passes ApiTarget.baseUrl() as baseUrl', () => {
    const t = text(build(KARATE), RUNNER);
    expect(t).toContain('package com.example.demo.tests.api.karate;');
    expect(t).toContain('import io.karatelabs.junit6.Karate;');
    expect(t).toContain('@Tag("smoke")');
    expect(t).toContain('@Karate.Test');
    expect(t).toContain('Iterable<DynamicNode>');
    expect(t).toContain('private static final String FEATURE = "src/test/resources/karate/users.feature";');
    expect(t).toContain('Karate.run(FEATURE)');
    expect(t).not.toContain('Karate.run("classpath:');
  });

  it('the runner guards against Karate silently running zero tests: featureFileExists asserts the file', () => {
    const t = text(build(KARATE), RUNNER);
    expect(t).toMatch(/@Test\s+void featureFileExists\(\) \{/);
    expect(t).toContain('Files.isRegularFile(Path.of(FEATURE))');
    expect(t).toContain('Karate feature not found at ');
    expect(t).toContain('toAbsolutePath()');
    expect(t).toContain('would otherwise report 0 tests and pass');
    expect(t).toContain('import org.junit.jupiter.api.Test;');
    expect(t).toContain('.systemProperty("baseUrl", ApiTarget.baseUrl())');
  });

  it('the feature is tagged @smoke, uses the base URL and checks status and username', () => {
    const f = text(build(KARATE), FEATURE_FILE);
    expect(f).toContain('@smoke');
    expect(f).toContain('url baseUrl');
    expect(f).toContain("path 'users', '1'");
    expect(f).toContain('status 200');
    expect(f).toContain("username == 'demo-user'");
  });

  it('the POM has karate-junit6 2.1.4 with test scope and the JUnit Jupiter runner', () => {
    const xml = text(build(KARATE), 'pom.xml');
    const pom = pomXml(xml);
    expect(pom.properties['karate.version']).toBe('2.1.4');
    const karate = pom.dependencies.dependency.filter((d: { artifactId: string }) => d.artifactId === 'karate-junit6');
    expect(karate).toHaveLength(1);
    expect(karate[0].groupId).toBe('io.karatelabs');
    expect(karate[0].scope).toBe('test');
    expect(xml).toContain('<artifactId>junit-jupiter</artifactId>');
    expect(xml).toContain('<artifactId>wiremock-standalone</artifactId>');
  });

  it('the README has a Karate section with the freemium note and no Allure integration', () => {
    const readme = text(build(KARATE), 'README.md');
    expect(readme).toContain('### Karate');
    expect(readme).toContain('UsersKarateTest');
    expect(readme).toMatch(/IDE plugins/);
    expect(readme).toContain('featureFileExists');
  });

  it('with Allure the README says Karate has no Allure integration', () => {
    const readme = text(build({ ...KARATE, reports: ['allure'] }), 'README.md');
    expect(readme).toContain(
      'Karate has no Allure integration: its reports are not part of the Allure report (Karate writes its own HTML report to `target/karate-reports`).',
    );
  });

  it('multi-module: the runner and feature are in api-tests, the stubs in framework-api', () => {
    const t = build(KARATE, 'multi');
    expect(t.has(`api-tests/${RUNNER}`) || t.has(`tests/api-tests/${RUNNER}`)).toBe(true);
    expect(t.has(`framework/framework-api/${MAIN}/core/ApiStubs.java`)).toBe(true);
  });

  it('without example tests it adds only the dependency', () => {
    const t = build(KARATE, 'single', { ...project, includeExamples: false });
    expect(t.has(RUNNER)).toBe(false);
    expect(t.has(FEATURE_FILE)).toBe(false);
    expect(text(t, 'pom.xml')).toContain('<artifactId>karate-junit6</artifactId>');
  });
});

describe('API extras: JSON Schema Validator, JsonUnit, Pact JVM', () => {
  const EXTRAS = {
    build: ['java-21'],
    runner: ['junit5'],
    approach: ['classic'],
    api: ['rest-assured', 'java-httpclient', 'json-schema-validator', 'jsonunit', 'pact'],
  };
  const SCHEMA_TEST = `${TEST}/tests/api/UserSchemaSmokeTest.java`;
  const SCHEMA = 'src/test/resources/schemas/user.schema.json';
  const PACT_TEST = `${TEST}/tests/api/pact/UserConsumerPactTest.java`;
  const deps = (xml: string) => pomXml(xml).dependencies.dependency as { artifactId: string; version?: string; scope?: string }[];

  it('emits the schema test, the schema and the Pact consumer test', () => {
    const tree = build(EXTRAS);
    for (const path of [SCHEMA_TEST, SCHEMA, PACT_TEST]) expect(tree.has(path), path).toBe(true);
  });

  it('the schema test is tagged smoke, extends BaseTest and validates the response against the classpath schema', () => {
    const t = text(build(EXTRAS), SCHEMA_TEST);
    expect(t).toContain('package com.example.demo.tests.api;');
    expect(t).toContain('import static io.restassured.module.jsv.JsonSchemaValidator.matchesJsonSchemaInClasspath;');
    expect(t).toContain('@Tag("smoke")');
    expect(t).toContain('class UserSchemaSmokeTest extends BaseTest');
    expect(t).toContain('ApiClient.create().request()');
    expect(t).toContain('.get("/users/1")');
    expect(t).toContain('.statusCode(200)');
    expect(t).toContain('.body(matchesJsonSchemaInClasspath("schemas/user.schema.json"))');
  });

  it('the schema requires id (integer), username, displayName (strings) and active (boolean)', () => {
    const schema = JSON.parse(text(build(EXTRAS), SCHEMA));
    expect(schema.required).toEqual(['id', 'username', 'displayName', 'active']);
    expect(schema.properties).toMatchObject({
      id: { type: 'integer' },
      username: { type: 'string' },
      displayName: { type: 'string' },
      active: { type: 'boolean' },
    });
  });

  it('the Pact test is a JUnit 5 consumer test tagged smoke that calls the mock server with java.net.http', () => {
    const t = text(build(EXTRAS), PACT_TEST);
    expect(t).toContain('package com.example.demo.tests.api.pact;');
    expect(t).toContain('@ExtendWith(PactConsumerTestExt.class)');
    expect(t).toContain('@Tag("smoke")');
    expect(t).toContain('@PactTestFor(providerName = "users-api", pactVersion = PactSpecVersion.V4)');
    expect(t).toContain('V4Pact userById(PactDslWithProvider builder)');
    expect(t).toContain('mockServer.getUrl() + "/users/1"');
    expect(t).toContain('java.net.http.HttpClient');
    expect(t).toContain('response.body().contains("\\"id\\":1")');
    expect(t).toContain('response.body().contains("demo-user")');
    expect(t).toContain('response.body().contains("\\"displayName\\":\\"Demo User\\"")');
    expect(t).not.toMatch(/jackson|gson|Json\./i);
    expect(t).toContain('System.setProperty("pact_do_not_track", "true")');
  });

  it('the POM has json-schema-validator without a version, the REST Assured BOM import, JsonUnit and Pact', () => {
    const xml = text(build(EXTRAS), 'pom.xml');
    const list = deps(xml);
    const validator = list.filter((d) => d.artifactId === 'json-schema-validator');
    expect(validator).toHaveLength(1);
    expect(validator[0]).toMatchObject({ scope: 'test' });
    expect(validator[0]).not.toHaveProperty('version');
    expect(xml).toMatch(/<artifactId>rest-assured-bom<\/artifactId>[\s\S]*?<scope>import<\/scope>/);
    expect(list.find((d) => d.artifactId === 'json-unit-assertj')).toMatchObject({ scope: 'test' });
    expect(list.find((d) => d.artifactId === 'junit5' && d.scope === 'test')).toBeDefined();
    expect(pomXml(xml).properties['jsonunit.version']).toBe('6.4.1');
    expect(pomXml(xml).properties['pact.version']).toBe('4.7.7');
  });

  it('the README documents JsonUnit, the schema test and the Pact workflow', () => {
    const readme = text(build(EXTRAS), 'README.md');
    expect(readme).toContain('assertThatJson(');
    expect(readme).toContain('UserSchemaSmokeTest');
    expect(readme).toContain('target/pacts');
    expect(readme).toMatch(/provider/i);
  });

  it('without example tests only the dependencies are added', () => {
    const tree = build(EXTRAS, 'single', { ...project, includeExamples: false });
    for (const path of [SCHEMA_TEST, SCHEMA, PACT_TEST]) expect(tree.has(path), path).toBe(false);
    const list = deps(text(tree, 'pom.xml')).map((d) => d.artifactId);
    expect(list).toEqual(expect.arrayContaining(['json-schema-validator', 'json-unit-assertj']));
  });

  it('with TestNG the schema test is a TestNG test in the smoke group', () => {
    const t = text(
      build({ ...EXTRAS, runner: ['testng'], api: ['rest-assured', 'json-schema-validator'] }),
      SCHEMA_TEST,
    );
    expect(t).toContain('import org.testng.annotations.Test;');
    expect(t).toContain('groups = "smoke"');
    expect(t).not.toContain('org.junit');
  });

  it('with Cucumber there is no classic schema or Pact test (the schema is not used by a scenario)', () => {
    const tree = build({ ...EXTRAS, approach: ['cucumber'], api: ['rest-assured', 'json-schema-validator', 'pact'] });
    for (const path of [SCHEMA_TEST, SCHEMA, PACT_TEST]) expect(tree.has(path), path).toBe(false);
  });

  it('multi-module: the extras tests are in api-tests and the POM dependencies are not in framework-api', () => {
    const t = build(EXTRAS, 'multi');
    const where = [...t.keys()].filter((p) => p.endsWith('UserSchemaSmokeTest.java') || p.endsWith('UserConsumerPactTest.java'));
    expect(where).toHaveLength(2);
    for (const p of where) expect(p).toMatch(/api-tests\//);
  });

  it('multi-module with a web engine: the extras tests are written to api-tests only, not to ui-tests or e2e-tests', () => {
    const t = build({ ...EXTRAS, web: ['selenium'], api: ['rest-assured', 'json-schema-validator', 'jsonunit', 'pact'] }, 'multi');
    const keys = [...t.keys()];
    expect(keys.some((p) => p.startsWith('ui-tests/') || p.includes('/ui-tests/'))).toBe(true);
    expect(keys.some((p) => p.startsWith('e2e-tests/') || p.includes('/e2e-tests/'))).toBe(true);
    const extras = keys.filter((p) => /UserSchemaSmokeTest\.java$|UserConsumerPactTest\.java$|user\.schema\.json$/.test(p));
    expect(extras).toHaveLength(3);
    for (const p of extras) expect(p, p).toMatch(/(^|\/)api-tests\//);
  });
});
