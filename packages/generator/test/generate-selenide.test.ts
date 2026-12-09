import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { parse as parseYaml } from 'yaml';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const CATALOG = join(import.meta.dirname, '../../../catalog/java');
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
  catalog = await loadCatalogFromDir(CATALOG);
  templates = fsSource(TEMPLATES);
});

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

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';

const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

describe('Selenide, classic JUnit 6, single module', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(resolveWith('single', { web: ['selenide'] }), templates, META);
  });

  it('generates the Selenide classes and no Selenium or Playwright code', () => {
    for (const path of [
      `${MAIN}/ui/selenide/SelenideFactory.java`,
      `${MAIN}/ui/selenide/pages/BasePage.java`,
      `${MAIN}/ui/selenide/pages/LoginPage.java`,
      `${TEST}/tests/ui/selenide/SelenideTest.java`,
      `${TEST}/tests/ui/selenide/ScreenshotOnFailure.java`,
      `${TEST}/tests/ui/selenide/LoginSmokeTest.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect([...tree.keys()].filter((p) => /playwright|selenium/i.test(p))).toEqual([]);
  });

  it('tags the login test smoke and configures Selenide from Config', () => {
    expect(text(tree, `${TEST}/tests/ui/selenide/LoginSmokeTest.java`)).toContain('@Tag("smoke")');
    const factory = text(tree, `${MAIN}/ui/selenide/SelenideFactory.java`);
    for (const part of [
      'Configuration.browser = browser;',
      'Configuration.headless = Config.browserHeadless()',
      'Configuration.browserSize = "1280x800"',
      'Configuration.timeout = Config.timeoutSeconds() * 1000L',
      'Configuration.reportsFolder = "target/selenide"',
      'WebDriverRunner.hasWebDriverStarted()',
      'Selenide.closeWebDriver()',
    ]) {
      expect(factory).toContain(part);
    }
  });

  it('POM: Selenide dependency and the selenium-bom import at 4.54.0', () => {
    const xml = text(tree, 'pom.xml');
    expect(xml).toContain('<artifactId>selenide</artifactId>');
    const pom = pomXml(xml);
    const managed = pom.dependencyManagement.dependencies.dependency as Record<string, string>[];
    const boms = managed.filter((d) => d.artifactId === 'selenium-bom');
    expect(boms).toHaveLength(1);
    expect(boms[0]).toMatchObject({ scope: 'import', type: 'pom' });
    const version = String(boms[0]!.version);
    const property = /^\$\{(.+)\}$/.exec(version)?.[1];
    expect(property ? pom.properties[property] : version).toBe('4.54.0');
  });

  it('POM: the Selenide convergence pins are managed, not declared as dependencies', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const declared = (pom.dependencies.dependency as Record<string, string>[]).map((d) => d.artifactId);
    const managed = (pom.dependencyManagement.dependencies.dependency as Record<string, string>[]).map((d) => d.artifactId);
    // Commons Lang3 is a default utility and so a direct dependency as well; the Selenide pin only manages its version.
    expect(declared).not.toContain('error_prone_annotations');
    for (const id of ['commons-lang3', 'error_prone_annotations']) expect(managed, id).toContain(id);
  });

  it('attaches the screenshot to Allure with the 3.x API (JUnit 6)', () => {
    const shot = text(tree, `${TEST}/tests/ui/selenide/ScreenshotOnFailure.java`);
    expect(shot).toContain('Allure.attachment(');
    expect(shot).toContain('"screenshots"');
  });

  it('uses JUnit lifecycle annotations and the screenshot extension', () => {
    const base = text(tree, `${TEST}/tests/ui/selenide/SelenideTest.java`);
    expect(base).toContain('@BeforeEach');
    expect(base).toContain('@AfterEach');
    expect(base).toContain('@ExtendWith(ScreenshotOnFailure.class)');
  });

  it('every Java file declares the package of its directory', () => {
    for (const [path, { content }] of tree) {
      if (!path.endsWith('.java')) continue;
      const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
      expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
    }
  });
});

describe('Selenide with JUnit 5 and with TestNG', () => {
  it('JUnit 5 attaches the screenshot with the Allure 2.x API', () => {
    const t = generate(resolveWith('single', { runner: ['junit5'], web: ['selenide'] }), templates, META);
    const shot = text(t, `${TEST}/tests/ui/selenide/ScreenshotOnFailure.java`);
    expect(shot).toContain('Allure.addAttachment(');
    expect(shot).not.toContain('AttachmentOptions');
  });

  it('TestNG: alwaysRun lifecycle methods, a listener and groups', () => {
    const t = generate(resolveWith('single', { runner: ['testng'], web: ['selenide'] }), templates, META);
    const base = text(t, `${TEST}/tests/ui/selenide/SelenideTest.java`);
    expect(base).toContain('@BeforeMethod(alwaysRun = true)');
    expect(base).toContain('@AfterMethod(alwaysRun = true)');
    expect(base).toContain('@Listeners(ScreenshotOnFailure.class)');
    expect(text(t, `${TEST}/tests/ui/selenide/ScreenshotOnFailure.java`)).toContain('implements IInvokedMethodListener');
    expect(text(t, `${TEST}/tests/ui/selenide/LoginSmokeTest.java`)).toContain('groups = "smoke"');
  });
});

describe('Selenide with Cucumber (single engine)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(
      resolveWith('single', { runner: ['testng'], approach: ['cucumber'], web: ['selenide'] }),
      templates,
      META,
    );
  });

  it('steps use the Selenide LoginPage; hooks start and quit SelenideFactory for @ui', () => {
    const steps = text(tree, `${TEST}/tests/steps/LoginSteps.java`);
    expect(steps).toContain('import com.example.demo.ui.selenide.pages.LoginPage;');
    const hooks = text(tree, `${TEST}/tests/hooks/Hooks.java`);
    expect(hooks).toContain('import com.example.demo.ui.selenide.SelenideFactory;');
    expect(hooks).toMatch(/@Before\("@ui"\)[\s\S]*SelenideFactory\.start\(\)/);
    expect(hooks).toMatch(/@After\("@ui"\)[\s\S]*SelenideFactory::screenshot[\s\S]*SelenideFactory\.quit\(\)/);
    for (const content of [steps, hooks]) expect(content).not.toMatch(/DriverFactory|PlaywrightFactory/);
  });

  it('does not generate the classic smoke test next to the feature', () => {
    expect(tree.has(`${TEST}/tests/ui/selenide/LoginSmokeTest.java`)).toBe(false);
    expect(tree.has('src/test/resources/features/login/login.feature')).toBe(true);
  });
});

describe('Selenium + Selenide in one project', () => {
  it('writes exactly one selenium-bom import, on 4.54.0, and every version property is used', () => {
    const tree = generate(resolveWith('single', { web: ['selenium', 'selenide'] }), templates, META);
    const xml = text(tree, 'pom.xml');
    const pom = pomXml(xml);
    const managed = pom.dependencyManagement.dependencies.dependency as Record<string, string>[];
    const boms = managed.filter((d) => d.artifactId === 'selenium-bom');
    expect(boms).toHaveLength(1);
    const property = /^\$\{(.+)\}$/.exec(String(boms[0]!.version))?.[1];
    expect(pom.properties[property!]).toBe('4.54.0');
    expect(pom.properties['selenium.version']).toBe('4.54.0');
    for (const name of Object.keys(pom.properties)) {
      if (name.endsWith('.version')) expect(xml, name).toContain('${' + name + '}');
    }
  });

  it('every catalog option that imports selenium-bom uses one version (the Selenium line)', () => {
    const versions = new Set<string>();
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const file of walk(join(CATALOG, 'options')).filter((f) => f.endsWith('.yaml'))) {
      const option = parseYaml(readFileSync(file, 'utf8')) as {
        versions: { version: string; artifacts: { artifactId: string; version?: string }[] }[];
      };
      for (const v of option.versions) {
        for (const a of v.artifacts) if (a.artifactId === 'selenium-bom') versions.add(a.version ?? v.version);
      }
    }
    expect([...versions]).toEqual(['4.54.0']);
  });
});

describe('Cucumber with Selenium and Selenide together', () => {
  it('Hooks declares every hook method once and starts one browser, through the shared session', () => {
    const tree = generate(
      resolveWith('single', { approach: ['cucumber'], web: ['selenium', 'selenide'] }),
      templates,
      META,
    );
    const hooks = text(tree, `${TEST}/tests/hooks/Hooks.java`);
    const names = [...hooks.matchAll(/^    public (?:static )?\w+ (\w+)\(/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(2);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['startBrowser', 'stopBrowser']));
    expect(names).not.toContain('startSelenide');
    expect(hooks.match(/@Before\("@ui"\)/g)).toHaveLength(1);
  });
});

describe('Selenide with WebDriverManager', () => {
  it('sets up the Chrome driver in SelenideFactory only when WebDriverManager is selected', () => {
    const plain = generate(resolveWith('single', { web: ['selenide'] }), templates, META);
    expect(text(plain, `${MAIN}/ui/selenide/SelenideFactory.java`)).not.toContain('WebDriverManager');
    const wired = generate(resolveWith('single', { web: ['selenide', 'webdrivermanager'] }), templates, META);
    expect(text(wired, `${MAIN}/ui/selenide/SelenideFactory.java`)).toContain('WebDriverManager.chromedriver().setup();');
    expect(text(wired, 'pom.xml')).toContain('<artifactId>webdrivermanager</artifactId>');
  });
});

describe('Selenide, multi-module', () => {
  it('puts the main classes in the ui module and the tests in ui-tests', () => {
    const tree = generate(resolveWith('multi', { web: ['selenide'] }), templates, META);
    const UI = 'framework/framework-ui';
    const UI_TESTS = 'tests/ui-tests';
    for (const path of [
      `${UI}/${MAIN}/ui/selenide/SelenideFactory.java`,
      `${UI}/${MAIN}/ui/selenide/pages/BasePage.java`,
      `${UI}/${MAIN}/ui/selenide/pages/LoginPage.java`,
      `${UI_TESTS}/${TEST}/tests/ui/selenide/SelenideTest.java`,
      `${UI_TESTS}/${TEST}/tests/ui/selenide/LoginSmokeTest.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
  });
});
