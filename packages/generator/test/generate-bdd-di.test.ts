import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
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
const paths = (tree: FileTree): string[] => [...tree.keys()];
const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

/** Playwright (the default web engine) with the chosen approach, runner and DI option. */
function treeOf(
  structure: 'single' | 'multi',
  approach: 'cucumber' | 'serenity',
  runner: string,
  config: string[] = [],
  extra: Record<string, string[]> = {},
  info: Partial<ProjectInfo> = {},
): FileTree {
  const base = defaultSelection(catalog, { ...project, ...info });
  const web: Record<string, string[]> = approach === 'serenity' ? { web: ['selenium', 'webdrivermanager'] } : {};
  const selection: Selection = {
    ...base,
    structure,
    choices: {
      ...base.choices,
      runner: [runner],
      approach: [approach],
      config: [...(base.choices['config'] ?? []), ...config],
      ...web,
      ...extra,
    },
  };
  return generate(resolve(catalog, selection), templates, META);
}

/** A classic (non-BDD) project with the given runner and DI container. */
function classicTree(runner: string, container: string): FileTree {
  const base = defaultSelection(catalog, project);
  const choices = { ...base.choices, runner: [runner], approach: ['classic'], config: ['dotenv', container] };
  return generate(resolve(catalog, { ...base, choices }), templates, META);
}

const TEST = 'src/test/java/com/example/demo/tests';
const STEPS = `${TEST}/steps`;
const FEATURES = 'src/test/resources/features';

describe('PicoContainer (Cucumber, the default container)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = treeOf('single', 'cucumber', 'junit6');
  });

  it('ScenarioContext is a plain class: no container annotation, no cucumber.properties, no Spring or Guice file', () => {
    const src = text(tree, `${STEPS}/ScenarioContext.java`);
    expect(src).toContain('package com.example.demo.tests.steps;');
    expect(src).toContain('public class ScenarioContext');
    expect(src).not.toContain('@ScenarioScope');
    expect(src).not.toContain('io.cucumber');
    expect(tree.has(`${STEPS}/CucumberSpringConfig.java`)).toBe(false);
    expect(tree.has(`${STEPS}/InjectorSource.java`)).toBe(false);
    expect(tree.has('src/test/resources/cucumber.properties')).toBe(false);
  });

  it('LoginSteps takes the ScenarioContext in its constructor and writes the user name; no @Inject', () => {
    const src = text(tree, `${STEPS}/LoginSteps.java`);
    expect(src).toContain('public LoginSteps(ScenarioContext context)');
    expect(src).toContain('context.put(ScenarioContext.USER_NAME, username)');
    expect(src).not.toContain('@Inject');
  });

  it('CommonSteps reads what LoginSteps and ConfigSteps wrote, and checks the context starts empty', () => {
    const src = text(tree, `${STEPS}/CommonSteps.java`);
    expect(src).toContain('public CommonSteps(ScenarioContext context)');
    expect(src).toContain('@Then("the scenario context remembers the user name {string}")');
    expect(src).toContain('@Then("the scenario context remembers the selected environment")');
    expect(src).toContain('@Then("the scenario context is empty")');
    expect(src).toContain('context.get(ScenarioContext.USER_NAME)');
    expect(src).toContain('context.isEmpty()');
    expect(src).not.toContain('@Inject');
    const config = text(tree, `${STEPS}/ConfigSteps.java`);
    expect(config).toContain('public ConfigSteps(ScenarioContext context)');
    expect(config).toContain('context.put(ScenarioContext.ENVIRONMENT');
  });

  it('Review Focus 5: a smoke scenario writes in one step class and reads in another, a second smoke scenario starts empty', () => {
    const feature = text(tree, `${FEATURES}/context/context.feature`);
    const scenarios = feature.split(/\n(?=\s*@)/).filter((b) => b.includes('Scenario:'));
    expect(scenarios).toHaveLength(2);
    for (const s of scenarios) expect(s.split('\n')[0]).toContain('@smoke');
    expect(scenarios[0]).toContain('When the configuration of the selected environment is loaded');
    expect(scenarios[0]).toContain('Then the scenario context remembers the selected environment');
    expect(scenarios[1]).toContain('Then the scenario context is empty');
    // The write comes before the empty check, so a context leaking between scenarios would fail the second one.
    expect(feature.indexOf('is loaded')).toBeLessThan(feature.indexOf('context is empty'));
    const login = text(tree, `${FEATURES}/login/login.feature`);
    expect(login).toContain('And the scenario context remembers the user name "demo-user"');
  });

  it('cucumber-picocontainer is a test dependency without a version, from the cucumber-bom', () => {
    const deps = pomXml(text(tree, 'pom.xml')).dependencies.dependency as { artifactId: string; version?: string; scope?: string }[];
    expect(deps.find((d) => d.artifactId === 'cucumber-picocontainer')).toEqual(
      expect.objectContaining({ groupId: 'io.cucumber', artifactId: 'cucumber-picocontainer', scope: 'test' }),
    );
    expect(deps.find((d) => d.artifactId === 'cucumber-picocontainer')?.version).toBeUndefined();
  });

  it('README says how steps share state', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('ScenarioContext');
    expect(readme).toContain('PicoContainer');
  });
});

describe('Cucumber with Spring', () => {
  it.each([['junit6'], ['testng']])('%s: CucumberSpringConfig, @ScenarioScope context, no @Inject', (runner) => {
    const tree = treeOf('single', 'cucumber', runner, ['spring-di']);
    const config = text(tree, `${STEPS}/CucumberSpringConfig.java`);
    expect(config).toContain('@CucumberContextConfiguration');
    expect(config).toContain('@ContextConfiguration(classes = {TestContext.class, ScenarioContext.class})');
    expect(config).toContain('import com.example.demo.core.di.TestContext;');
    expect(text(tree, `${STEPS}/ScenarioContext.java`)).toContain('@ScenarioScope');
    expect(text(tree, `${STEPS}/LoginSteps.java`)).toContain('public LoginSteps(ScenarioContext context)');
    expect(text(tree, `${STEPS}/LoginSteps.java`)).not.toContain('@Inject');
    expect(tree.has(`${STEPS}/InjectorSource.java`)).toBe(false);
    expect(tree.has('src/test/resources/cucumber.properties')).toBe(false);
    const deps = pomXml(text(tree, 'pom.xml')).dependencies.dependency as { artifactId: string; version?: string }[];
    expect(deps.map((d) => d.artifactId)).toEqual(expect.arrayContaining(['cucumber-spring', 'spring-test', 'spring-context']));
    expect(deps.map((d) => d.artifactId)).not.toContain('cucumber-picocontainer');
    expect(deps.find((d) => d.artifactId === 'cucumber-spring')?.version).toBeUndefined();
  });
});

describe('Cucumber with Guice', () => {
  it.each([['junit6'], ['junit5'], ['testng']])('%s: InjectorSource on the glue path, every glue class @ScenarioScoped, @Inject constructors', (runner) => {
    const tree = treeOf('single', 'cucumber', runner, ['guice']);
    const source = text(tree, `${STEPS}/InjectorSource.java`);
    expect(source).toContain('implements io.cucumber.guice.InjectorSource');
    expect(source).toContain('CucumberModules.createScenarioModule()');
    expect(source).toContain('new TestModule()');
    // The guice.injector-source property is deprecated in cucumber-guice 8: the class is found on the glue path instead.
    expect(tree.has('src/test/resources/cucumber.properties')).toBe(false);
    expect(source).toContain('package com.example.demo.tests.steps;');
    // cucumber-guice creates a new instance for every step unless the glue class is scoped to the scenario.
    for (const file of ['ScenarioContext', 'LoginSteps', 'CommonSteps', 'ConfigSteps', 'UserSteps']) {
      expect(text(tree, `${STEPS}/${file}.java`), file).toContain('@ScenarioScoped');
    }
    expect(text(tree, `${TEST}/hooks/Hooks.java`)).toContain('@ScenarioScoped');
    for (const file of ['LoginSteps', 'CommonSteps', 'ConfigSteps']) {
      const src = text(tree, `${STEPS}/${file}.java`);
      expect(src, file).toContain('@Inject');
      expect(src, file).toContain('import com.google.inject.Inject;');
    }
    expect(tree.has(`${STEPS}/CucumberSpringConfig.java`)).toBe(false);
  });
});

describe('Serenity BDD with PicoContainer', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = treeOf('single', 'serenity', 'junit6');
  });

  it('the same ScenarioContext, steps and scenarios as Cucumber', () => {
    expect(text(tree, `${STEPS}/ScenarioContext.java`)).toContain('public class ScenarioContext');
    expect(text(tree, `${STEPS}/LoginSteps.java`)).toContain('public LoginSteps(ScenarioContext context)');
    expect(text(tree, `${STEPS}/LoginSteps.java`)).toContain('context.put(ScenarioContext.USER_NAME, username)');
    expect(text(tree, `${STEPS}/CommonSteps.java`)).toContain('the scenario context is empty');
    expect(text(tree, `${FEATURES}/context/context.feature`)).toContain('@smoke');
    expect(text(tree, `${FEATURES}/login/login.feature`)).toContain('the scenario context remembers the user name');
  });

  it('a generated object factory lets PicoContainer build the steps and Serenity inject @Steps; it is registered for the service loader', () => {
    const factory = text(tree, `${TEST}/support/SerenityPicoObjectFactory.java`);
    expect(factory).toContain('new PicoFactory()');
    expect(factory).toContain('Serenity.initializeWithNoStepListener(instance)');
    expect(factory).toContain('Serenity.done(false)');
    expect(factory).toContain('BeforeScenario.class');
    expect(text(tree, 'src/test/resources/META-INF/services/io.cucumber.core.backend.ObjectFactory').trim()).toBe(
      'com.example.demo.tests.support.SerenityPicoObjectFactory',
    );
    // the factory is not a glue class
    expect(text(tree, 'src/test/resources/junit-platform.properties')).toContain('cucumber.glue=com.example.demo.tests.steps,com.example.demo.tests.hooks');
    expect(text(tree, `${TEST}/actions/EnvironmentActions.java`)).toContain('@Step(');
    const common = text(tree, `${STEPS}/CommonSteps.java`);
    expect(common).toContain('@Steps');
    expect(common).toContain('environment.selectedEnvironment()');
    expect(text(tree, 'README.md')).toContain('SerenityPicoObjectFactory');
  });

  it('Cucumber has no such factory and no @Steps', () => {
    const cucumber = treeOf('single', 'cucumber', 'junit6');
    expect(cucumber.has(`${TEST}/support/SerenityPicoObjectFactory.java`)).toBe(false);
    expect(cucumber.has('src/test/resources/META-INF/services/io.cucumber.core.backend.ObjectFactory')).toBe(false);
    expect(text(cucumber, `${STEPS}/CommonSteps.java`)).not.toContain('@Steps');
  });

  it('junit-platform.properties selects the object factory, because Serenity registers its own', () => {
    expect(text(tree, 'src/test/resources/junit-platform.properties')).toContain(
      'cucumber.object-factory=com.example.demo.tests.support.SerenityPicoObjectFactory',
    );
    const cucumber = treeOf('single', 'cucumber', 'junit6');
    expect(text(cucumber, 'src/test/resources/junit-platform.properties')).not.toContain('cucumber.object-factory');
  });

  it('cucumber-picocontainer comes without a version, so the cucumber-bom 8.0.4 of Serenity manages it', () => {
    const root = pomXml(text(tree, 'pom.xml'));
    const deps = root.dependencies.dependency as { artifactId: string; version?: string }[];
    expect(deps.find((d) => d.artifactId === 'cucumber-picocontainer')?.version).toBeUndefined();
    const managed = root.dependencyManagement.dependencies.dependency as { artifactId: string; version?: string }[];
    expect(managed.find((d) => d.artifactId === 'cucumber-bom')?.version).toBe('${cucumber-bom.version}');
    expect(root.properties['cucumber-bom.version']).toBe('8.0.4');
  });
});

describe('BDD with DI: other shapes', () => {
  it('includeExamples false: ScenarioContext and the container wiring stay, the example steps and features do not', () => {
    const spring = treeOf('single', 'cucumber', 'junit6', ['spring-di'], {}, { includeExamples: false });
    expect(spring.has(`${STEPS}/ScenarioContext.java`)).toBe(true);
    expect(spring.has(`${STEPS}/CucumberSpringConfig.java`)).toBe(true);
    const pico = treeOf('single', 'cucumber', 'junit6', [], {}, { includeExamples: false });
    expect(pico.has(`${STEPS}/ScenarioContext.java`)).toBe(true);
    for (const tree of [spring, pico]) {
      expect(paths(tree).filter((p) => p.endsWith('.feature') || p.endsWith('Steps.java'))).toEqual([]);
    }
    const guice = treeOf('single', 'cucumber', 'junit6', ['guice'], {}, { includeExamples: false });
    expect(guice.has(`${STEPS}/InjectorSource.java`)).toBe(true);
    expect(guice.has('src/test/resources/cucumber.properties')).toBe(false);
  });

  it('multi-module: every tests module has its own ScenarioContext, CommonSteps and context feature; nothing in the framework modules', () => {
    const tree = treeOf('multi', 'cucumber', 'junit6', ['spring-di'], { api: ['rest-assured'] });
    const contexts = paths(tree).filter((p) => p.endsWith('/tests/steps/ScenarioContext.java'));
    expect(contexts.length).toBeGreaterThanOrEqual(2);
    for (const path of contexts) {
      const module = path.slice(0, path.indexOf('/src/'));
      expect(tree.has(`${module}/src/test/java/com/example/demo/tests/steps/CucumberSpringConfig.java`), module).toBe(true);
      expect(tree.has(`${module}/src/test/resources/features/context/context.feature`), module).toBe(true);
      expect(module.startsWith('tests/'), module).toBe(true);
    }
  });

  it('classic with Spring or Guice: no ScenarioContext, no Cucumber wiring', () => {
    for (const id of ['spring-di', 'guice']) {
      const base = defaultSelection(catalog, project);
      const tree = generate(
        resolve(catalog, { ...base, choices: { ...base.choices, runner: ['junit6'], approach: ['classic'], config: ['dotenv', id] } }),
        templates,
        META,
      );
      expect(paths(tree).filter((p) => /ScenarioContext|CucumberSpringConfig|InjectorSource|cucumber\.properties/.test(p)), id).toEqual([]);
    }
  });

  it('the generated Javadoc of TestContext and TestModule does not promise one registry per test (TestNG shares it within a class)', () => {
    const spring = text(classicTree('testng', 'spring-di'), 'src/main/java/com/example/demo/core/di/TestContext.java');
    const guice = text(classicTree('junit6', 'guice'), 'src/main/java/com/example/demo/core/di/TestModule.java');
    for (const src of [spring, guice]) {
      expect(src).not.toMatch(/tests do not\s+share/);
      expect(src).toContain('TestNG');
    }
  });
});
