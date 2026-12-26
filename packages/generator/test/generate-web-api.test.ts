import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { parse as parseYaml } from 'yaml';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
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

/** Catalog defaults (playwright, rest-assured, allure, github-actions, JUnit 6, Java 21) plus `choices` overrides. */
function resolveWith(structure: 'single' | 'multi', choices: Record<string, string[]> = {}): ResolvedProject {
  const base = defaultSelection(catalog, project);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return resolve(catalog, selection);
}

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};
const paths = (tree: FileTree): string[] => [...tree.keys()];

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const UI = 'framework/framework-ui';
const API = 'framework/framework-api';
const UI_TESTS = 'tests/ui-tests';
const API_TESTS = 'tests/api-tests';
const E2E_TESTS = 'tests/e2e-tests';

/** Every generated Java file declares the package of its directory. */
function expectPackagesMatchDirectories(tree: FileTree): void {
  let count = 0;
  for (const [path, { content }] of tree) {
    if (!path.endsWith('.java')) continue;
    count++;
    const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
    expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
  }
  expect(count).toBeGreaterThan(0);
}

function expectNoSecretsOrTodos(tree: FileTree): void {
  for (const [path, { content }] of tree) {
    expect(content, path).not.toMatch(/TODO/);
    expect(content, path).not.toMatch(/password=(?!\s*$|''|"")/im);
  }
}

const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

// The ADRs quote the catalog descriptions of every considered option, including the code it can generate.
const isAdr = (path: string): boolean => path.includes('docs/adr/');

describe('defaults, multi-module (playwright + rest-assured + allure + github-actions, JUnit 6)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(resolveWith('multi'), templates, META);
  });

  it('puts the Playwright library in framework-ui and its tests in ui-tests', () => {
    for (const path of [
      `${UI}/${MAIN}/ui/playwright/PlaywrightFactory.java`,
      `${UI}/${MAIN}/ui/playwright/pages/BasePage.java`,
      `${UI}/${MAIN}/ui/playwright/pages/LoginPage.java`,
      `${UI_TESTS}/${TEST}/tests/ui/playwright/PlaywrightTest.java`,
      `${UI_TESTS}/${TEST}/tests/ui/playwright/ScreenshotOnFailure.java`,
      `${UI_TESTS}/${TEST}/tests/ui/playwright/LoginSmokeTest.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
  });

  it('puts the REST Assured library in framework-api and its tests in api-tests', () => {
    for (const path of [
      `${API}/${MAIN}/api/ApiClient.java`,
      `${API}/${MAIN}/api/services/UserService.java`,
      `${API}/${MAIN}/api/models/User.java`,
      `${API}/${MAIN}/core/ApiStubs.java`,
      `${API_TESTS}/${TEST}/tests/api/UserSmokeTest.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
  });

  it('routes UI tests only to ui-tests and API tests only to api-tests', () => {
    const all = paths(tree);
    expect(all.filter((p) => p.includes('/tests/ui/')).every((p) => p.startsWith(`${UI_TESTS}/`))).toBe(true);
    expect(all.filter((p) => p.includes('/tests/api/')).every((p) => p.startsWith(`${API_TESTS}/`))).toBe(true);
    // Runner-wide files still reach every tests module.
    for (const module of [UI_TESTS, API_TESTS, E2E_TESTS]) {
      expect(tree.has(`${module}/${TEST}/tests/BaseTest.java`), module).toBe(true);
      expect(tree.has(`${module}/src/test/resources/allure.properties`), module).toBe(true);
    }
  });

  it('prefixes module artifactIds with the project artifactId; reactor dependencies use them', () => {
    expect(pomXml(text(tree, 'framework/framework-core/pom.xml')).artifactId).toBe('demo-tests-framework-core');
    const reactor = pomXml(text(tree, `${UI_TESTS}/pom.xml`))
      .dependencies.dependency.filter((d: { groupId: string }) => d.groupId === '${project.groupId}')
      .map((d: { artifactId: string }) => d.artifactId);
    expect(reactor).toEqual(['demo-tests-framework-ui']);
  });

  it('writes the GitHub Actions workflow at the project root', () => {
    expect(tree.has('.github/workflows/tests.yml')).toBe(true);
    expect(paths(tree).filter((p) => p.endsWith('tests.yml'))).toHaveLength(1);
  });

  it('declares WireMock (standalone) and allure-rest-assured in framework-api, versions only in the root POM', () => {
    const api = pomXml(text(tree, `${API}/pom.xml`));
    const deps = api.dependencies.dependency.map((d: { artifactId: string }) => d.artifactId);
    expect(deps).toEqual(expect.arrayContaining(['rest-assured', 'wiremock-standalone', 'allure-rest-assured']));
    for (const d of api.dependencies.dependency) {
      if (d.groupId !== '${project.groupId}') expect(d.version, d.artifactId).toBeUndefined();
    }
    const root = pomXml(text(tree, 'pom.xml'));
    expect(root.properties['wiremock-standalone.version']).toBe('3.13.2');
    const managed = root.dependencyManagement.dependencies.dependency.find(
      (d: { artifactId: string }) => d.artifactId === 'wiremock-standalone',
    );
    expect(managed).toMatchObject({ groupId: 'org.wiremock', version: '${wiremock-standalone.version}' });
    expect(text(tree, `${UI_TESTS}/pom.xml`)).not.toContain('wiremock');
  });

  it('collects Allure results of every module in the root target/allure-results', () => {
    const root = pomXml(text(tree, 'pom.xml'));
    const surefire = root.build.pluginManagement.plugins.plugin.find(
      (p: { artifactId: string }) => p.artifactId === 'maven-surefire-plugin',
    );
    expect(surefire.configuration.systemPropertyVariables['allure.results.directory']).toBe(
      '${maven.multiModuleProjectDirectory}/target/allure-results',
    );
    expect(text(tree, 'pom.xml')).toContain('<artifactId>allure-maven</artifactId>');
  });

  it('attaches the failure screenshot and HTTP traffic to Allure', () => {
    expect(text(tree, `${UI_TESTS}/${TEST}/tests/ui/playwright/ScreenshotOnFailure.java`)).toContain('Allure.attachment(');
    // The Allure filter of REST Assured is wrapped: HttpRedaction masks the credential headers first (plan z1).
    expect(text(tree, `${API}/${MAIN}/api/ApiClient.java`)).toContain('spec.addFilter(HttpRedaction.allureFilter());');
    expect(text(tree, `${API}/${MAIN}/api/HttpRedaction.java`)).toContain('new AllureRestAssured()');
  });

  it('attaches the screenshot with the Allure 2.x API (no AttachmentOptions) when JUnit 5 is selected', () => {
    for (const web of ['playwright', 'selenium']) {
      const t = generate(resolveWith('single', { runner: ['junit5'], web: [web] }), templates, META);
      const shot = text(t, `src/test/java/com/example/demo/tests/ui/${web}/ScreenshotOnFailure.java`);
      expect(shot, web).toContain('Allure.addAttachment(');
      expect(shot, web).not.toContain('AttachmentOptions');
    }
  });

  it('uses Playwright assertions, the smoke tag and fake demo credentials in the login test', () => {
    const test = text(tree, `${UI_TESTS}/${TEST}/tests/ui/playwright/LoginSmokeTest.java`);
    expect(test).toContain('@Tag("smoke")');
    expect(test).toContain('PlaywrightAssertions.assertThat');
    expect(test).toMatch(/DEMO_USERNAME = "demo-user"/);
    expect(test).not.toContain('UsePlaywright');
  });

  it('reads browser.headless (default true) in PlaywrightFactory', () => {
    expect(text(tree, `${UI}/${MAIN}/ui/playwright/PlaywrightFactory.java`)).toContain('Config.browserHeadless()');
  });

  it('honours demo.sut.enabled for the UI and API targets', () => {
    expect(text(tree, `${UI}/${MAIN}/ui/playwright/pages/BasePage.java`)).toMatch(/Config\.demoSutEnabled\(\)/);
    expect(text(tree, `${API}/${MAIN}/api/ApiTarget.java`)).toMatch(/Config\.demoSutEnabled\(\)/);
  });

  it('documents Allure and CI in the README the way the project actually works', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('./mvnw -N allure:serve');
    expect(readme).toContain('target/allure-results');
    expect(readme).toContain('pull request');
    expect(readme).toContain('02:00 UTC');
    expect(readme).toMatch(/demo\.sut\.enabled/);
    // e2e-tests ships no UI + API example, only the framework smoke checks.
    expect(readme).not.toContain('end-to-end tests (UI + API)');
    expect(readme).toMatch(/e2e-tests\/\s+tests that combine UI and API; ships with the framework smoke checks/);
  });

  it('declares packages matching directories, without secrets or TODOs', () => {
    expectPackagesMatchDirectories(tree);
    expectNoSecretsOrTodos(tree);
  });
});

describe('GitHub Actions workflow', () => {
  let workflow: Record<string, any>;
  let raw: string;
  beforeAll(() => {
    raw = text(generate(resolveWith('multi'), templates, META), '.github/workflows/tests.yml');
    workflow = parseYaml(raw);
  });

  it('parses as YAML and runs on Temurin 21 with the Maven cache', () => {
    expect(raw).toContain("java-version: '21'");
    const steps = workflow.jobs.tests.steps as { uses?: string; with?: Record<string, unknown> }[];
    const java = steps.find((s) => s.uses?.startsWith('actions/setup-java@'));
    expect(java?.with).toMatchObject({ distribution: 'temurin', 'java-version': '21', cache: 'maven' });
  });

  it('triggers smoke on pull requests, regression nightly at 02:00 UTC and a manual run with an env input', () => {
    expect(Object.keys(workflow.on)).toEqual(['pull_request', 'schedule', 'workflow_dispatch']);
    expect(workflow.on.schedule).toEqual([{ cron: '0 2 * * *' }]);
    const env = workflow.on.workflow_dispatch.inputs.env;
    expect(env).toMatchObject({ type: 'choice', default: 'dev', options: ['dev', 'stage'] });
    expect(raw).toContain("github.event_name == 'schedule' && 'regression' || inputs.suite || 'smoke'");
  });

  it('runs the wrapper with the selected profile and environment', () => {
    const run = (workflow.jobs.tests.steps as { run?: string }[]).map((s) => s.run ?? '').join('\n');
    expect(run).toContain('chmod +x mvnw');
    expect(run).toContain('./mvnw -B test -P${{ env.SUITE }} -Denv=${{ inputs.env || \'dev\' }}');
  });

  it('uploads Allure results and logs as artifacts, even when tests fail', () => {
    const uploads = (workflow.jobs.tests.steps as { uses?: string; if?: string; with?: { path: string } }[]).filter((s) =>
      s.uses?.startsWith('actions/upload-artifact@'),
    );
    expect(uploads.map((u) => u.with?.path)).toEqual([
      'target/allure-results',
      expect.stringContaining('**/target/logs/'),
    ]);
    for (const u of uploads) expect(u.if).toBe('always()');
  });

  it('installs the OS libraries for Playwright of the same minor version before the tests', () => {
    const [major, minor] = catalog.options.find((o) => o.id === 'playwright')!.versions[0]!.version.split('.');
    const steps = workflow.jobs.tests.steps as { run?: string }[];
    const deps = steps.findIndex((s) => s.run === `npx --yes playwright@${major}.${minor} install-deps chromium`);
    expect(deps).toBeGreaterThan(-1);
    expect(deps).toBeLessThan(steps.findIndex((s) => s.run?.startsWith('./mvnw')));
  });

  it('installs no Playwright libraries without Playwright', () => {
    for (const web of [['selenium'], []]) {
      const yml = text(generate(resolveWith('single', { web }), templates, META), '.github/workflows/tests.yml');
      expect(yml).not.toContain('install-deps');
    }
  });

  it('uses Java 17 when Java 17 is selected and drops the Allure upload without Allure', () => {
    const tree = generate(resolveWith('single', { build: ['java-17'], reports: [] }), templates, META);
    const yml = text(tree, '.github/workflows/tests.yml');
    expect(yml).toContain("java-version: '17'");
    expect(yml).not.toContain('allure');
  });
});

describe('TestNG + Selenium, Java 17, single module', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(
      resolveWith('single', { runner: ['testng'], web: ['selenium'], build: ['java-17'] }),
      templates,
      META,
    );
  });

  it('generates Selenium code and no Playwright files', () => {
    for (const path of [
      `${MAIN}/ui/selenium/DriverFactory.java`,
      `${MAIN}/ui/selenium/pages/BasePage.java`,
      `${MAIN}/ui/selenium/pages/LoginPage.java`,
      `${TEST}/tests/ui/selenium/SeleniumTest.java`,
      `${TEST}/tests/ui/selenium/ScreenshotOnFailure.java`,
      `${TEST}/tests/ui/selenium/LoginSmokeTest.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(paths(tree).filter((p) => /playwright/i.test(p))).toEqual([]);
    for (const [path, { content }] of tree) expect(content, path).not.toMatch(/com\.microsoft\.playwright/);
    expect(text(tree, 'pom.xml')).not.toContain('playwright');
  });

  it('runs Chrome headless through Selenium Manager', () => {
    const factory = text(tree, `${MAIN}/ui/selenium/DriverFactory.java`);
    expect(factory).toContain('--headless=new');
    expect(factory).toContain('new ChromeDriver(');
    expect(factory).not.toMatch(/WebDriverManager|webdriver\.chrome\.driver/);
  });

  it('uses TestNG groups and a listener that captures the screenshot before @AfterMethod', () => {
    expect(text(tree, `${TEST}/tests/ui/selenium/LoginSmokeTest.java`)).toContain('groups = "smoke"');
    expect(text(tree, `${TEST}/tests/ui/selenium/ScreenshotOnFailure.java`)).toContain('implements IInvokedMethodListener');
    expect(text(tree, `${TEST}/tests/ui/selenium/SeleniumTest.java`)).toContain('@Listeners(ScreenshotOnFailure.class)');
    expect(text(tree, `${TEST}/tests/api/UserSmokeTest.java`)).toContain('groups = "smoke"');
  });

  it('declares packages matching directories, without secrets or TODOs', () => {
    expectPackagesMatchDirectories(tree);
    expectNoSecretsOrTodos(tree);
  });
});

describe('includeExamples: true', () => {
  // The snapshot was recorded before includeExamples was honoured: with examples the file tree must not change.
  it.each([
    ['defaults, multi', 'multi', {}],
    ['defaults, single', 'single', {}],
    ['TestNG + Selenium, Java 17, single', 'single', { runner: ['testng'], web: ['selenium'], build: ['java-17'] }],
    ['TestNG + Selenium, multi', 'multi', { runner: ['testng'], web: ['selenium'] }],
    ['API only, multi', 'multi', { web: [] }],
    ['core only, single', 'single', { web: [], api: [], reports: [], ci: [] }],
    ['core only, multi', 'multi', { web: [], api: [], reports: [], ci: [] }],
  ] as [string, 'single' | 'multi', Record<string, string[]>][])('keeps the file list of %s', (_name, structure, choices) => {
    expect(paths(generate(resolveWith(structure, choices), templates, META)).sort()).toMatchSnapshot();
  });
});

describe('includeExamples: false', () => {
  const withoutExamples = (structure: 'single' | 'multi', choices: Record<string, string[]> = {}): FileTree => {
    const base = defaultSelection(catalog, { ...project, includeExamples: false });
    return generate(
      resolve(catalog, { ...base, structure, choices: { ...base.choices, ...choices } }),
      templates,
      META,
    );
  };
  /**
   * Names of the example layer: none may appear in a path or in the content of a kept file. (The README stack
   * table quotes the catalog summary of REST Assured, which mentions "local API stubs"; it describes the option.)
   */
  const EXAMPLES = /DemoSut|demoSut|demo-sut|demo\.sut|demo SUT|demo application|ApiStubs|LoginPage|LoginSmokeTest|UserService|UserSmokeTest|models\.User|\/models\//;

  describe('TestNG + Selenium + REST Assured, Java 17, single module', () => {
    let tree: FileTree;
    beforeAll(() => {
      tree = withoutExamples('single', { runner: ['testng'], web: ['selenium'], build: ['java-17'] });
    });

    it('omits the example layer', () => {
      expect(paths(tree).filter((p) => EXAMPLES.test(p))).toEqual([]);
      for (const path of [
        `${MAIN}/core/DemoSut.java`,
        'src/main/resources/demo-sut/index.html',
        'src/main/resources/demo-sut/login.html',
        `${MAIN}/ui/selenium/pages/LoginPage.java`,
        `${TEST}/tests/ui/selenium/LoginSmokeTest.java`,
        `${MAIN}/api/services/UserService.java`,
        `${MAIN}/api/models/User.java`,
        `${MAIN}/core/ApiStubs.java`,
        `${TEST}/tests/api/UserSmokeTest.java`,
      ]) {
        expect(tree.has(path), path).toBe(false);
      }
    });

    it('keeps the framework layer', () => {
      for (const path of [
        'pom.xml', 'README.md', 'framework-builder.json', '.github/workflows/tests.yml',
        'src/main/resources/config/dev.properties',
        `${MAIN}/core/config/Config.java`,
        `${MAIN}/core/config/ConfigLoader.java`,
        `${MAIN}/ui/selenium/DriverFactory.java`,
        `${MAIN}/ui/selenium/pages/BasePage.java`,
        `${MAIN}/api/ApiClient.java`,
        `${TEST}/tests/BaseTest.java`,
        `${TEST}/tests/FrameworkSmokeTest.java`,
        `${TEST}/tests/config/ConfigPrecedenceTest.java`,
        `${TEST}/tests/ui/selenium/SeleniumTest.java`,
        `${TEST}/tests/ui/selenium/ScreenshotOnFailure.java`,
        'src/test/resources/logback-test.xml',
        'src/test/resources/allure.properties',
        'src/test/resources/testng-smoke.xml',
      ]) {
        expect(tree.has(path), path).toBe(true);
      }
    });

    it('kept code and the README do not reference the omitted examples', () => {
      for (const [path, { content }] of tree) if (!isAdr(path)) expect(content, path).not.toMatch(EXAMPLES);
      expect(text(tree, `${MAIN}/ui/selenium/pages/BasePage.java`)).toContain('String url = Config.baseUrl();');
      expect(text(tree, `${MAIN}/api/ApiTarget.java`)).toContain('return Config.apiBaseUrl();');
      expectPackagesMatchDirectories(tree);
      expectNoSecretsOrTodos(tree);
    });

    it('leaves WireMock in the POM (unused without examples, harmless)', () => {
      expect(text(tree, 'pom.xml')).toContain('<artifactId>wiremock-standalone</artifactId>');
    });
  });

  describe('defaults, multi-module', () => {
    let tree: FileTree;
    beforeAll(() => {
      tree = withoutExamples('multi');
    });

    it('omits the example layer and keeps the framework layer', () => {
      expect(paths(tree).filter((p) => EXAMPLES.test(p))).toEqual([]);
      for (const path of [
        `${UI}/${MAIN}/ui/playwright/PlaywrightFactory.java`,
        `${UI}/${MAIN}/ui/playwright/pages/BasePage.java`,
        `${UI_TESTS}/${TEST}/tests/ui/playwright/PlaywrightTest.java`,
        `${UI_TESTS}/${TEST}/tests/ui/playwright/ScreenshotOnFailure.java`,
        `${API}/${MAIN}/api/ApiClient.java`,
        `framework/framework-core/${MAIN}/core/config/ConfigLoader.java`,
        `framework/framework-core/src/main/resources/config/dev.properties`,
        `${E2E_TESTS}/${TEST}/tests/FrameworkSmokeTest.java`,
        `${API_TESTS}/${TEST}/tests/BaseTest.java`,
        '.github/workflows/tests.yml',
      ]) {
        expect(tree.has(path), path).toBe(true);
      }
      for (const [path, { content }] of tree) if (!isAdr(path)) expect(content, path).not.toMatch(EXAMPLES);
      expectPackagesMatchDirectories(tree);
    });
  });
});

describe('option combinations', () => {
  it('Playwright and Selenium together are a valid selection: the web step is multi-select', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, choices: { ...base.choices, web: ['playwright', 'selenium'] } };
    expect(validateSelection(catalog, selection)).toEqual([]);
  });

  it('API only, multi-module: no UI code, api-tests promoted to the root', () => {
    const tree = generate(resolveWith('multi', { web: [] }), templates, META);
    expect(tree.has(`api-tests/${TEST}/tests/api/UserSmokeTest.java`)).toBe(true);
    expect(paths(tree).some((p) => p.includes('/ui/'))).toBe(false);
    expectPackagesMatchDirectories(tree);
  });

  it('without Allure: no Allure code, the screenshot is only written to a file', () => {
    const tree = generate(resolveWith('single', { reports: [] }), templates, META);
    for (const [path, { content }] of tree) if (!isAdr(path)) expect(content, path).not.toMatch(/io\.qameta|AllureRestAssured/);
    expect(tree.has('src/test/resources/allure.properties')).toBe(false);
    expect(text(tree, `${TEST}/tests/ui/playwright/ScreenshotOnFailure.java`)).toContain('target/screenshots');
  });
});

describe('generate — Allure adapter for Cucumber', () => {
  const pomText = (choices: Record<string, string[]>): string => {
    const tree = generate(resolveWith('single', { web: [], api: [], ci: [], ...choices }), templates, META);
    return text(tree, 'pom.xml');
  };

  it('Cucumber 8 (JUnit 6 and TestNG) with Allure pulls allure-cucumber8-jvm', () => {
    for (const runner of ['junit6', 'testng']) {
      const xml = pomText({ runner: [runner], approach: ['cucumber'], reports: ['allure'] });
      expect(xml, runner).toContain('<artifactId>allure-cucumber8-jvm</artifactId>');
      expect(xml, runner).not.toContain('allure-cucumber7-jvm');
    }
  });

  it('Cucumber 7 (JUnit 5) with Allure 2.35 pulls allure-cucumber7-jvm', () => {
    const xml = pomText({ runner: ['junit5'], approach: ['cucumber'], reports: ['allure'] });
    expect(xml).toContain('<artifactId>allure-cucumber7-jvm</artifactId>');
    expect(xml).not.toContain('allure-cucumber8-jvm');
  });

  it('adds no Allure adapter without Allure, and no Cucumber adapter without Cucumber', () => {
    expect(pomText({ approach: ['cucumber'], reports: [] })).not.toContain('allure-cucumber');
    expect(pomText({ approach: ['classic'], reports: ['allure'] })).not.toContain('allure-cucumber');
  });
});

describe('web extras: WebDriverManager, Selenium-Jupiter, stagehand', () => {
  const factory = (tree: FileTree) => text(tree, `${MAIN}/ui/selenium/DriverFactory.java`);
  const build = (web: string[]) => generate(resolveWith('single', { web }), templates, META);

  it('wires WebDriverManager into the Selenium DriverFactory before the driver is created', () => {
    const tree = build(['selenium', 'webdrivermanager']);
    const source = factory(tree);
    expect(source).toContain('WebDriverManager.chromedriver().setup();');
    expect(source.indexOf('WebDriverManager.chromedriver().setup();')).toBeLessThan(source.indexOf('new ChromeDriver('));
    expect(source).toContain('import io.github.bonigarcia.wdm.WebDriverManager;');
    expect(text(tree, 'pom.xml')).toContain('<artifactId>webdrivermanager</artifactId>');
  });

  it('leaves the DriverFactory without WebDriverManager when it is not selected', () => {
    const tree = build(['selenium']);
    expect(factory(tree)).not.toContain('WebDriverManager');
    expect(text(tree, 'pom.xml')).not.toContain('webdrivermanager');
  });

  it('Selenium-Jupiter is a test dependency and adds no template file', () => {
    const tree = build(['selenium', 'selenium-jupiter']);
    expect(text(tree, 'pom.xml')).toMatch(/<artifactId>selenium-jupiter<\/artifactId>\s*<scope>test<\/scope>/);
    expect(paths(tree)).toEqual(paths(build(['selenium'])));
  });

  it('stagehand is a dependency and adds no template file', () => {
    const tree = build(['playwright', 'stagehand']);
    expect(text(tree, 'pom.xml')).toContain('<artifactId>stagehand</artifactId>');
    expect(paths(tree)).toEqual(paths(build(['playwright'])));
  });
});

describe('Playwright LoginPage locators are role-first', () => {
  const PW_LOGIN = `${MAIN}/ui/playwright/pages/LoginPage.java`;

  it('locates fields by label, the button and the status by role', () => {
    const tree = generate(resolveWith('single'), templates, META);
    const source = text(tree, PW_LOGIN);
    const form = text(tree, PW_LOGIN.replace('/LoginPage.java', '/components/LoginForm.java'));
    expect(form).toContain('root.getByLabel("Username")');
    expect(form).toContain('root.getByLabel("Password")');
    expect(form).toContain('root.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Log in"))');
    expect(form).not.toContain('locator("#');
    expect(source).toContain('page.getByRole(AriaRole.FORM, new Page.GetByRoleOptions().setName("Login form"))');
    expect(source).toContain('page.getByRole(AriaRole.STATUS)');
    expect(source).toContain('import com.microsoft.playwright.options.AriaRole;');
    expect(source).not.toContain('page.locator("#');
  });
});
