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

/** `base` plus in-memory files (path → content). */
function withFiles(base: TemplateSource, files: Record<string, string>): TemplateSource {
  return {
    list(folder) {
      return [...base.list(folder), ...Object.keys(files).filter((p) => p.startsWith(`${folder}/`))].sort();
    },
    read(path) {
      return files[path] ?? base.read(path);
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

/** Catalog defaults (playwright, rest-assured, allure, logback, JUnit 6, Java 21) with Cucumber, plus overrides. */
function resolveBdd(
  structure: 'single' | 'multi',
  choices: Record<string, string[]> = {},
  info: Partial<ProjectInfo> = {},
): ResolvedProject {
  const base = defaultSelection(catalog, { ...project, ...info });
  const selection: Selection = { ...base, structure, choices: { ...base.choices, approach: ['cucumber'], ...choices } };
  return resolve(catalog, selection);
}
const bdd = (...args: Parameters<typeof resolveBdd>): FileTree => generate(resolveBdd(...args), templates, META);

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};
const paths = (tree: FileTree): string[] => [...tree.keys()];
const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

const TEST = 'src/test/java/com/example/demo';
const FEATURES = 'src/test/resources/features';
const UI_TESTS = 'tests/ui-tests';
const API_TESTS = 'tests/api-tests';
const E2E_TESTS = 'tests/e2e-tests';

function expectPackagesMatchDirectories(tree: FileTree): void {
  for (const [path, { content }] of tree) {
    if (!path.endsWith('.java')) continue;
    const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
    expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
  }
}

describe('Cucumber, JUnit 6, single module (Playwright + REST Assured + Allure)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = bdd('single');
  });

  it('generates features, steps, hooks and the JUnit Platform Suite runner', () => {
    for (const path of [
      `${FEATURES}/config/config.feature`,
      `${FEATURES}/login/login.feature`,
      `${FEATURES}/users/users.feature`,
      `${TEST}/tests/steps/ConfigSteps.java`,
      `${TEST}/tests/steps/LoginSteps.java`,
      `${TEST}/tests/steps/UserSteps.java`,
      `${TEST}/tests/hooks/Hooks.java`,
      `${TEST}/tests/CucumberTest.java`,
      'src/test/resources/junit-platform.properties',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    const runner = text(tree, `${TEST}/tests/CucumberTest.java`);
    expect(runner).toContain('@Suite');
    expect(runner).toContain('@IncludeEngines("cucumber")');
    // Cucumber warns that a classpath resource selector for a directory of features should be a package selector.
    expect(runner).toContain('@SelectPackages("features")');
    expect(runner).not.toContain('AbstractTestNGCucumberTests');
    expect(tree.has('src/test/resources/cucumber.properties')).toBe(false);
  });

  it('replaces the classic login and user examples by scenarios; framework checks stay', () => {
    expect(paths(tree).some((p) => p.endsWith('/LoginSmokeTest.java'))).toBe(false);
    expect(paths(tree).some((p) => p.endsWith('/UserSmokeTest.java'))).toBe(false);
    expect(tree.has(`${TEST}/tests/FrameworkSmokeTest.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/config/ConfigPrecedenceTest.java`)).toBe(true);
  });

  it('configures glue and the pretty, html, json and Allure plugins in junit-platform.properties', () => {
    const props = text(tree, 'src/test/resources/junit-platform.properties');
    expect(props).toContain('junit.jupiter.execution.parallel.enabled=false'); // the runner's settings stay
    expect(props).toMatch(/^cucumber\.glue=com\.example\.demo\.tests\.steps,com\.example\.demo\.tests\.hooks$/m);
    const plugin = /^cucumber\.plugin=(.*)$/m.exec(props)?.[1] ?? '';
    expect(plugin.split(',').map((p) => p.trim())).toEqual([
      'pretty',
      'html:target/cucumber-report.html',
      'json:target/cucumber.json',
      'io.qameta.allure.cucumber8jvm.AllureCucumber8Jvm',
    ]);
  });

  it('tags the example scenarios: each feature has a smoke scenario, config and login also a regression one', () => {
    const config = text(tree, `${FEATURES}/config/config.feature`);
    expect(config).toMatch(/@smoke/);
    expect(config).toMatch(/@regression/);
    const login = text(tree, `${FEATURES}/login/login.feature`);
    expect(login).toMatch(/@smoke/);
    expect(login).toMatch(/@regression/);
    expect(text(tree, `${FEATURES}/users/users.feature`)).toMatch(/@smoke/);
  });

  it('steps go through ConfigLoader, page objects and services; hooks attach failure screenshots', () => {
    expect(text(tree, `${TEST}/tests/steps/ConfigSteps.java`)).toContain('ConfigLoader');
    const login = text(tree, `${TEST}/tests/steps/LoginSteps.java`);
    expect(login).toContain('ui.playwright.pages.LoginPage');
    expect(text(tree, `${TEST}/tests/steps/UserSteps.java`)).toContain('UserService');
    const hooks = text(tree, `${TEST}/tests/hooks/Hooks.java`);
    expect(hooks).toContain('PlaywrightFactory');
    expect(hooks).toMatch(/isFailed\(\)/);
    // Attached to the scenario: the Cucumber HTML report shows it and the Allure Cucumber adapter turns it into an
    // Allure attachment (a direct Allure call would attach it twice).
    expect(hooks).toContain('scenario.attach(');
    expect(hooks).not.toContain('io.qameta.allure');
  });

  it('keeps the standard smoke profile (JUnit tags) and adds no Cucumber tag filter', () => {
    expect(text(tree, 'pom.xml')).not.toContain('cucumber.filter.tags');
    expectPackagesMatchDirectories(tree);
  });

  it('README explains the BDD layout and reports and does not point to the replaced classic examples', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## BDD with Cucumber');
    expect(readme).toContain('src/test/resources/features');
    expect(readme).toContain('CucumberTest');
    expect(readme).toContain('target/cucumber-report.html');
    expect(readme).toMatch(/scenarios tagged `@smoke`/);
    expect(readme).not.toContain('LoginSmokeTest');
    expect(readme).not.toMatch(/its tests in `tests\.ui\.playwright`/);
  });

  it('README says what the web steps do with the browser: only pass the page to page objects', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('only passes the page from `PlaywrightFactory.currentPage()` to a page object');
    expect(readme).not.toContain('never a browser driver');
  });
});

describe('classic approach', () => {
  it('README has no Cucumber section', () => {
    const tree = generate(resolveBdd('single', { approach: ['classic'] }), templates, META);
    expect(text(tree, 'README.md')).not.toContain('Cucumber');
  });
});

describe('Cucumber, other runners and engines', () => {
  it('TestNG: AbstractTestNGCucumberTests runner configured by @CucumberOptions, smoke profile filters by Cucumber tag', () => {
    const tree = bdd('single', { runner: ['testng'], web: [] });
    const runner = text(tree, `${TEST}/tests/CucumberTest.java`);
    expect(runner).toContain('extends AbstractTestNGCucumberTests');
    expect(runner).not.toContain('@Suite');
    // The TestNG runner's annotation defaults (features and glue from its package) override cucumber.properties,
    // so the annotation is the one place for the module's Cucumber configuration.
    expect(runner).toContain('features = "classpath:features"');
    expect(runner).toContain('glue = {"com.example.demo.tests.steps", "com.example.demo.tests.hooks"}');
    expect(runner).toContain('"io.qameta.allure.cucumber8jvm.AllureCucumber8Jvm"');
    expect(runner).toMatch(/groups = \{"smoke", "regression"\}/);
    expect(tree.has('src/test/resources/junit-platform.properties')).toBe(false);
    expect(tree.has('src/test/resources/cucumber.properties')).toBe(false);
    const smoke = pomXml(text(tree, 'pom.xml')).profiles.profile.find((p: { id: string }) => p.id === 'smoke');
    const surefire = smoke.build.pluginManagement.plugins.plugin[0];
    expect(surefire.configuration.groups).toBe('smoke');
    expect(surefire.configuration.systemPropertyVariables['cucumber.filter.tags']).toBe('@smoke');
    expect(paths(tree).some((p) => p.endsWith('/UserSmokeTest.java'))).toBe(false);
    expect(tree.has(`${TEST}/tests/steps/UserSteps.java`)).toBe(true);
    expect(tree.has(`${FEATURES}/login/login.feature`)).toBe(false);
    expectPackagesMatchDirectories(tree);
  });

  it('JUnit 5: the Allure Cucumber 7 adapter; Selenium steps and hooks', () => {
    const tree = bdd('single', { runner: ['junit5'], web: ['selenium'], build: ['java-17'] });
    expect(text(tree, 'src/test/resources/junit-platform.properties')).toContain(
      'io.qameta.allure.cucumber7jvm.AllureCucumber7Jvm',
    );
    expect(text(tree, `${TEST}/tests/steps/LoginSteps.java`)).toContain('ui.selenium.pages.LoginPage');
    const hooks = text(tree, `${TEST}/tests/hooks/Hooks.java`);
    expect(hooks).toContain('DriverFactory');
    expect(hooks).toContain('scenario.attach(');
    expect(paths(tree).some((p) => p.endsWith('/LoginSmokeTest.java'))).toBe(false);
  });

  it('without Allure no Allure plugin is configured', () => {
    const tree = bdd('single', { reports: [] });
    expect(text(tree, 'src/test/resources/junit-platform.properties')).not.toContain('allure');
    expect(text(tree, `${TEST}/tests/hooks/Hooks.java`)).not.toContain('Allure');
    expect(text(tree, `${TEST}/tests/hooks/Hooks.java`)).toContain('scenario.attach(');
  });
});

describe('Cucumber, multi module', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = bdd('multi');
  });

  const features = (module: string): string[] =>
    paths(tree)
      .filter((p) => p.startsWith(`${module}/${FEATURES}/`))
      .map((p) => p.slice(p.lastIndexOf('/') + 1))
      .sort();
  const steps = (module: string): string[] =>
    paths(tree)
      .filter((p) => p.startsWith(`${module}/${TEST}/tests/steps/`))
      .map((p) => p.slice(p.lastIndexOf('/') + 1))
      .sort();

  it('gives ui-tests the login scenarios and api-tests the users scenarios, never each other\'s', () => {
    expect(features(UI_TESTS)).toContain('login.feature');
    expect(features(UI_TESTS)).not.toContain('users.feature');
    expect(steps(UI_TESTS)).toContain('LoginSteps.java');
    expect(steps(UI_TESTS)).not.toContain('UserSteps.java');
    expect(features(API_TESTS)).toContain('users.feature');
    expect(features(API_TESTS)).not.toContain('login.feature');
    expect(steps(API_TESTS)).toContain('UserSteps.java');
    expect(steps(API_TESTS)).not.toContain('LoginSteps.java');
    expect(features(E2E_TESTS)).not.toContain('login.feature');
    expect(features(E2E_TESTS)).not.toContain('users.feature');
  });

  it('every tests module has features, their glue and its own runner', () => {
    for (const module of [UI_TESTS, API_TESTS, E2E_TESTS]) {
      expect(features(module).length, module).toBeGreaterThan(0);
      expect(steps(module).length, module).toBeGreaterThan(0);
      expect(tree.has(`${module}/${TEST}/tests/CucumberTest.java`), module).toBe(true);
      expect(text(tree, `${module}/src/test/resources/junit-platform.properties`), module).toContain('cucumber.glue=');
    }
    // Browser hooks only where the browser code is on the classpath.
    expect(text(tree, `${UI_TESTS}/${TEST}/tests/hooks/Hooks.java`)).toContain('PlaywrightFactory');
    for (const module of [API_TESTS, E2E_TESTS]) {
      const hooks = tree.get(`${module}/${TEST}/tests/hooks/Hooks.java`);
      expect(hooks === undefined || !String(hooks.content).includes('PlaywrightFactory'), module).toBe(true);
    }
    expectPackagesMatchDirectories(tree);
  });

  it('nothing Cucumber-specific lands in the framework library modules', () => {
    expect(paths(tree).filter((p) => p.startsWith('framework/') && /\.feature$|Steps\.java$|Cucumber/.test(p))).toEqual([]);
  });
});

describe('Cucumber, includeExamples: false', () => {
  it.each([
    ['single', 'single', {}],
    ['multi', 'multi', {}],
    ['TestNG, single', 'single', { runner: ['testng'] }],
  ] as [string, 'single' | 'multi', Record<string, string[]>][])('%s: no features or steps, the runner stays', (_n, structure, choices) => {
    const tree = bdd(structure, choices, { includeExamples: false });
    expect(paths(tree).filter((p) => p.endsWith('.feature') || p.endsWith('Steps.java'))).toEqual([]);
    // Kept files do not reference the example layer (README stack table aside, see generate-web-api.test.ts).
    const EXAMPLES = /DemoSut|demo-sut|demo\.sut|demo SUT|ApiStubs|LoginPage|LoginSteps|UserService|UserSteps|ConfigSteps|login\.feature|users\.feature/;
    for (const [path, { content }] of tree) {
      if (path.endsWith('README.md') || path.endsWith('framework-builder.json') || path.includes('docs/adr/')) continue;
      expect(EXAMPLES.test(String(content)), path).toBe(false);
    }
    expect(text(tree, 'README.md')).not.toMatch(/LoginSteps|UserSteps|login\.feature|users\.feature/);
    const runners = paths(tree).filter((p) => p.endsWith('/tests/CucumberTest.java'));
    expect(runners.length).toBeGreaterThan(0);
    expectPackagesMatchDirectories(tree);
  });
});

describe('smoke POM fragment', () => {
  it('adds pom/root/smoke.xml to the Surefire configuration of the root smoke profile', () => {
    const source = withFiles(templates, {
      'core/pom/root/smoke.xml': '<systemPropertyVariables>\n  <x.y>z</x.y>\n</systemPropertyVariables>\n',
    });
    const tree = generate(resolveBdd('multi', { approach: ['classic'] }), source, META);
    const smoke = pomXml(text(tree, 'pom.xml')).profiles.profile.find((p: { id: string }) => p.id === 'smoke');
    const surefire = smoke.build.pluginManagement.plugins.plugin[0];
    expect(surefire.configuration).toEqual({ groups: 'smoke', systemPropertyVariables: { 'x.y': 'z' } });
  });

  it('rejects a smoke fragment for library or tests modules', () => {
    const source = withFiles(templates, { 'core/pom/tests/smoke.xml': '<x/>' });
    expect(() => generate(resolveBdd('multi', { approach: ['classic'] }), source, META)).toThrow(/smoke/);
  });
});

// ---------------------------------------------------------------- Serenity BDD

/** Catalog defaults with Serenity BDD on Selenium (Serenity does not run with Playwright), without Allure. */
const serenity = (
  structure: 'single' | 'multi',
  choices: Record<string, string[]> = {},
  info: Partial<ProjectInfo> = {},
): FileTree => bdd(structure, { approach: ['serenity'], web: ['selenium'], reports: [], ...choices }, info);

/** Step definitions, hooks and runner classes with their content. */
const glueFiles = (tree: FileTree): [string, string][] =>
  [...tree]
    .filter(([p]) => /\/tests\/(steps|hooks)\/[^/]+\.java$|\/tests\/CucumberTest\.java$/.test(p))
    .map(([p, { content }]) => [p, String(content)]);

const serenityPlugin = (xml: string) =>
  ((pomXml(xml).build?.plugins?.plugin ?? []) as Record<string, unknown>[]).find(
    (p) => p.artifactId === 'serenity-maven-plugin',
  ) as { version: string; executions: { execution: { phase: string; goals: { goal: string } } } } | undefined;

describe('Serenity BDD, JUnit 6, single module (Selenium + REST Assured)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = serenity('single');
  });

  it('generates serenity.conf, the shared features and steps, and the JUnit Platform Suite runner', () => {
    for (const path of [
      'src/test/resources/serenity.conf',
      `${FEATURES}/config/config.feature`,
      `${FEATURES}/login/login.feature`,
      `${FEATURES}/users/users.feature`,
      `${TEST}/tests/steps/ConfigSteps.java`,
      `${TEST}/tests/steps/LoginSteps.java`,
      `${TEST}/tests/steps/UserSteps.java`,
      `${TEST}/tests/CucumberTest.java`,
      'src/test/resources/junit-platform.properties',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    // The scenarios are the same as with plain Cucumber.
    const cucumber = bdd('single', { web: ['selenium'], reports: [] });
    for (const path of [`${FEATURES}/config/config.feature`, `${FEATURES}/login/login.feature`, `${FEATURES}/users/users.feature`]) {
      expect(text(tree, path), path).toBe(text(cucumber, path));
    }
    const runner = text(tree, `${TEST}/tests/CucumberTest.java`);
    expect(runner).toContain('@Suite(failIfNoTests = false)');
    expect(runner).toContain('@IncludeEngines("cucumber")');
    expect(runner).toContain('@SelectPackages("features")');
    expectPackagesMatchDirectories(tree);
  });

  it('serenity.conf drives a headless Chrome', () => {
    const conf = text(tree, 'src/test/resources/serenity.conf');
    expect(conf).toMatch(/driver\s*=\s*chrome/);
    expect(conf).toContain('--headless=new');
    expect(conf).toContain('project.name = "Demo Tests"');
  });

  it('reports scenarios through the Serenity reporter of 5.4.2 instead of the Cucumber html and json reports', () => {
    const props = text(tree, 'src/test/resources/junit-platform.properties');
    expect(props).toMatch(/^cucumber\.glue=com\.example\.demo\.tests\.steps,com\.example\.demo\.tests\.hooks$/m);
    const plugin = /^cucumber\.plugin=(.*)$/m.exec(props)?.[1] ?? '';
    expect(plugin.split(',').map((p) => p.trim())).toEqual([
      'pretty',
      'net.serenitybdd.cucumber.core.plugin.SerenityReporterParallel',
    ]);
  });

  it('web steps use the Serenity-managed browser through the Selenium LoginPage; no DriverFactory anywhere', () => {
    const login = text(tree, `${TEST}/tests/steps/LoginSteps.java`);
    expect(login).toContain('ui.selenium.pages.LoginPage');
    expect(login).toContain('Serenity.getDriver()');
    for (const [path, content] of glueFiles(tree)) {
      expect(content, path).not.toMatch(/DriverFactory|PlaywrightFactory|new ChromeDriver/);
    }
    // Serenity owns the browser: the classic driver factory and its test base classes are not generated.
    for (const name of ['DriverFactory.java', 'SeleniumTest.java', 'ScreenshotOnFailure.java', 'LoginSmokeTest.java', 'UserSmokeTest.java']) {
      expect(paths(tree).some((p) => p.endsWith(`/${name}`)), name).toBe(false);
    }
    // The ADRs quote the catalog description of Selenium, which names the classic DriverFactory.
    expect([...tree].some(([path, { content }]) => !path.includes('docs/adr/') && String(content).includes('DriverFactory'))).toBe(false);
    expect(tree.has(`${TEST}/tests/FrameworkSmokeTest.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/config/ConfigPrecedenceTest.java`)).toBe(true);
  });

  it('POM: Serenity, Selenium, Groovy and the Cucumber line converge through BOMs; aggregate is not bound to test', () => {
    const xml = text(tree, 'pom.xml');
    const pom = pomXml(xml);
    const managed = pom.dependencyManagement.dependencies.dependency as Record<string, string>[];
    const imported = (artifactId: string) => managed.find((d) => d.artifactId === artifactId && d.scope === 'import');
    expect(pom.properties['serenity.version']).toBe('5.4.2');
    expect(imported('cucumber-bom')).toMatchObject({ version: '${cucumber-bom.version}' });
    expect(pom.properties['cucumber-bom.version']).toBe('8.0.4');
    expect(imported('selenium-bom')).toMatchObject({ version: '${selenium.version}' });
    // REST Assured 6 needs Groovy 5; Serenity declares Groovy 4.
    expect(imported('groovy-bom')).toMatchObject({ version: '${groovy-bom.version}' });
    expect(pom.properties['groovy-bom.version']).toBe('5.0.8');
    const deps = (pom.dependencies.dependency as Record<string, string>[]).map((d) => d.artifactId);
    expect(deps).toEqual(expect.arrayContaining(['cucumber-junit-platform-engine', 'junit-platform-suite', 'serenity-cucumber']));
    const plugin = serenityPlugin(xml);
    expect(plugin?.version).toBe('${serenity.version}');
    expect(plugin?.executions.execution.phase).toBe('post-integration-test');
    expect(plugin?.executions.execution.goals.goal).toBe('aggregate');
  });

  it('README explains the Serenity layout and reports', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## BDD with Serenity');
    expect(readme).toContain('serenity.conf');
    expect(readme).toContain('target/site/serenity');
    expect(readme).toMatch(/scenarios tagged `@smoke`/);
    expect(readme).not.toContain('## BDD with Cucumber');
    expect(readme).not.toMatch(/DriverFactory|SeleniumTest|LoginSmokeTest/);
    // The smoke row names no engine; headless is a serenity.conf setting, browser.headless is not read.
    expect(readme).not.toMatch(/Cucumber scenarios tagged/);
    expect(readme).toMatch(/`browser\.headless` is not read with Serenity BDD[^.]*src\/test\/resources\/serenity\.conf/);
  });

  it('CI uploads the Serenity results with the test logs', () => {
    expect(text(tree, '.github/workflows/tests.yml')).toContain('**/target/site/serenity/');
    expect(text(bdd('single'), '.github/workflows/tests.yml')).not.toContain('serenity');
  });
});

describe('Serenity BDD, other selections', () => {
  it('with Allure: no Allure Cucumber adapter next to the Serenity reporter; Allure gets the scenarios from the JUnit Platform', () => {
    const tree = serenity('single', { reports: ['allure'] });
    const props = text(tree, 'src/test/resources/junit-platform.properties');
    expect(props).not.toMatch(/allure/i);
    const deps = (pomXml(text(tree, 'pom.xml')).dependencies.dependency as Record<string, string>[]).map((d) => d.artifactId);
    expect(deps).toContain('allure-jupiter');
    expect(deps.filter((id) => id?.startsWith('allure-cucumber'))).toEqual([]);
    const readme = text(tree, 'README.md');
    expect(readme).toMatch(/Allure report lists each scenario/);
    expect(text(serenity('single'), 'README.md')).not.toMatch(/Allure report lists each scenario/);
  });

  it('API only: no browser settings, no login scenario', () => {
    const tree = serenity('single', { web: [] });
    expect(text(tree, 'src/test/resources/serenity.conf')).not.toContain('webdriver');
    expect(tree.has(`${FEATURES}/login/login.feature`)).toBe(false);
    expect(tree.has(`${FEATURES}/users/users.feature`)).toBe(true);
  });

  it('includeExamples: false — no features or steps; runner and serenity.conf stay', () => {
    const tree = serenity('single', {}, { includeExamples: false });
    expect(paths(tree).filter((p) => p.endsWith('.feature') || p.endsWith('Steps.java'))).toEqual([]);
    expect(tree.has(`${TEST}/tests/CucumberTest.java`)).toBe(true);
    expect(tree.has('src/test/resources/serenity.conf')).toBe(true);
    expectPackagesMatchDirectories(tree);
  });

  it('multi module: each tests module has its runner, serenity.conf and the aggregate goal; the browser only in ui-tests', () => {
    const tree = serenity('multi');
    for (const module of [UI_TESTS, API_TESTS, E2E_TESTS]) {
      expect(tree.has(`${module}/${TEST}/tests/CucumberTest.java`), module).toBe(true);
      expect(tree.has(`${module}/src/test/resources/serenity.conf`), module).toBe(true);
      expect(serenityPlugin(text(tree, `${module}/pom.xml`)), module).toBeDefined();
    }
    expect(serenityPlugin(text(tree, 'pom.xml'))).toBeUndefined();
    expect(text(tree, `${UI_TESTS}/src/test/resources/serenity.conf`)).toContain('webdriver');
    expect(text(tree, `${API_TESTS}/src/test/resources/serenity.conf`)).not.toContain('webdriver');
    expect(tree.has(`${UI_TESTS}/${FEATURES}/login/login.feature`)).toBe(true);
    expect(tree.has(`${API_TESTS}/${FEATURES}/users/users.feature`)).toBe(true);
    expect(paths(tree).filter((p) => p.startsWith('framework/') && /\.feature$|Steps\.java$|serenity/.test(p))).toEqual([]);
    expectPackagesMatchDirectories(tree);
  });
});
