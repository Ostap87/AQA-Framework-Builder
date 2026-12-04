import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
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

describe('one web engine: no shared layer', () => {
  it.each(['playwright', 'selenium', 'selenide'])('%s alone', (engine) => {
    const tree = generate(resolveWith('single', { web: [engine] }), templates, META);
    for (const name of ['UiEngine', 'BrowserSession', 'LoginScreen', 'Ui']) {
      expect(tree.has(`${MAIN}/ui/${name}.java`)).toBe(false);
    }
    expect(text(tree, 'src/main/resources/config/dev.properties')).not.toContain('ui.engine');
    expect(text(tree, `${MAIN}/core/config/Config.java`)).not.toContain('uiEngine');
    expect(text(tree, `${MAIN}/ui/${engine}/pages/LoginPage.java`)).not.toContain('implements');
  });
});

describe('two engines (playwright, selenide), classic JUnit 6, single module', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(resolveWith('single', { web: ['playwright', 'selenide'] }), templates, META);
  });

  it('UiEngine lists the selected engines only', () => {
    const src = text(tree, `${MAIN}/ui/UiEngine.java`);
    expect(src).toContain('PLAYWRIGHT');
    expect(src).toContain('SELENIDE');
    expect(src).not.toContain('SELENIUM');
    expect(tree.has(`${MAIN}/ui/playwright/PlaywrightSession.java`)).toBe(true);
    expect(tree.has(`${MAIN}/ui/selenide/SelenideSession.java`)).toBe(true);
    expect(tree.has(`${MAIN}/ui/selenium/SeleniumSession.java`)).toBe(false);
  });

  it('classic: the UiEngine Javadoc does not claim that it runs shared tests', () => {
    const src = text(tree, `${MAIN}/ui/UiEngine.java`);
    const javadoc = src.slice(src.indexOf('/**'), src.indexOf('*/'));
    const first = javadoc.replace(/\r?\n \* ?/g, ' ').split(/\.\s/)[0] ?? '';
    expect(first).toContain('The web UI engines of this project');
    expect(first).not.toContain('shared tests');
    expect(first).toContain('engine-neutral tests');
  });

  it('the UiEngine error message is the pinned text', () => {
    const src = text(tree, `${MAIN}/ui/UiEngine.java`);
    expect(src).toContain('"Unknown ui.engine \\"" + value + "\\"; use one of: " + allowed');
    expect(src).toContain('toLowerCase(Locale.ROOT)).collect(Collectors.joining(", "))');
  });

  it('ui.engine defaults to the first selected engine with a comment on the allowed values', () => {
    const props = text(tree, 'src/main/resources/config/dev.properties');
    expect(props).toContain('ui.engine=playwright');
    expect(props).toMatch(/#.*playwright, selenide/);
    expect(text(tree, `${MAIN}/core/config/Config.java`)).toContain('uiEngine()');
  });

  it('both login pages implement LoginScreen', () => {
    expect(text(tree, `${MAIN}/ui/playwright/pages/LoginPage.java`)).toContain('implements LoginScreen');
    expect(text(tree, `${MAIN}/ui/playwright/pages/LoginPage.java`)).toContain('String messageText()');
    expect(text(tree, `${MAIN}/ui/selenide/pages/LoginPage.java`)).toContain('implements LoginScreen');
  });

  it('Ui is the only place naming engine classes', () => {
    const ui = text(tree, `${MAIN}/ui/Ui.java`);
    expect(ui).toContain('PlaywrightSession');
    expect(ui).toContain('SelenideSession');
    expect(ui).not.toContain('SeleniumSession');
  });

  it("keeps each engine's own tests", () => {
    expect(tree.has(`${TEST}/tests/ui/playwright/LoginSmokeTest.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/ui/selenide/LoginSmokeTest.java`)).toBe(true);
  });

  it('the ui.engine comment mentions Cucumber only with BDD', () => {
    expect(text(tree, 'src/main/resources/config/dev.properties')).not.toContain('Cucumber');
    expect(text(tree, `${MAIN}/ui/Ui.java`)).not.toMatch(/No (session|login page) for " \+/);
  });

  it('README has the section', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('Several web engines');
    expect(readme).toContain('starting point for tests you want to run on any engine');
  });

  it('classic: no docs promise a switch that nothing reads', () => {
    const readme = text(tree, 'README.md');
    expect(readme).not.toContain('-Dui.engine=');
    expect(readme).not.toContain('@ui');
    expect(readme).not.toContain('shared steps');
    expect(readme).toContain('the generated tests are per engine and do not read it');
    const props = text(tree, 'src/main/resources/config/dev.properties');
    expect(props).not.toContain('-Dui.engine=');
    expect(props).not.toContain('runs the shared UI tests');
    expect(props).toMatch(/not by the generated tests/);
    expect(text(tree, `${MAIN}/core/config/Config.java`)).toContain('not by the generated tests');
    expect(text(tree, `${MAIN}/ui/UiEngine.java`)).not.toContain('@ui');
  });
});

describe('three engines, multi-module', () => {
  it('shared classes in the ui module, each engine smoke test in ui-tests', () => {
    const tree = generate(resolveWith('multi', { web: ['playwright', 'selenium', 'selenide'] }), templates, META);
    const ui = 'framework/framework-ui/src/main/java/com/example/demo/ui';
    for (const f of [
      'UiEngine',
      'BrowserSession',
      'LoginScreen',
      'Ui',
      'playwright/PlaywrightSession',
      'selenium/SeleniumSession',
      'selenide/SelenideSession',
    ]) {
      expect(tree.has(`${ui}/${f}.java`), [...tree.keys()].join(' ').slice(0, 300)).toBe(true);
    }
    const src = text(tree, `${ui}/UiEngine.java`);
    expect(src.indexOf('PLAYWRIGHT')).toBeLessThan(src.indexOf('SELENIUM'));
    expect(src.indexOf('SELENIUM')).toBeLessThan(src.indexOf('SELENIDE'));
    for (const e of ['playwright', 'selenium', 'selenide']) {
      expect(tree.has(`tests/ui-tests/src/test/java/com/example/demo/tests/ui/${e}/LoginSmokeTest.java`), e).toBe(true);
    }
  });
});

describe('Cucumber with two engines', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(
      resolveWith('single', { runner: ['testng'], approach: ['cucumber'], web: ['playwright', 'selenide'] }),
      templates,
      META,
    );
  });

  it('documents the ui.engine switch for the @ui scenarios', () => {
    expect(text(tree, 'README.md')).toContain('-Dui.engine=selenide');
    expect(text(tree, 'README.md')).toContain('@ui');
    const props = text(tree, 'src/main/resources/config/dev.properties');
    expect(props).toContain('-Dui.engine=');
    expect(props).toContain('@ui');
    expect(props).not.toContain('not by the generated tests');
    expect(text(tree, `${MAIN}/ui/UiEngine.java`)).toContain('@ui');
  });

  it('LoginSteps goes through Ui.loginScreen() and imports no engine package', () => {
    const steps = text(tree, `${TEST}/tests/steps/LoginSteps.java`);
    expect(steps).toContain('Ui.loginScreen()');
    expect(steps).not.toMatch(/\.ui\.(playwright|selenium|selenide)\./);
  });

  it('Hooks use Ui.session() and have no engine branch', () => {
    const hooks = text(tree, `${TEST}/tests/hooks/Hooks.java`);
    expect(hooks).toContain('Ui.session()');
    expect(hooks).not.toContain('startSelenide');
    expect(hooks).not.toContain('SelenideFactory');
    expect(hooks).not.toContain('openPage');
    expect(hooks).toContain('PlaywrightFactory.close()');
    expect(hooks).toContain('if (current == null)');
    expect(text(tree, 'src/main/resources/config/dev.properties')).toContain('runs the Cucumber @ui scenarios');
  });
});

describe('Cucumber with one engine stays on the engine branch', () => {
  it('Selenide only', () => {
    const tree = generate(
      resolveWith('single', { runner: ['testng'], approach: ['cucumber'], web: ['selenide'] }),
      templates,
      META,
    );
    expect(text(tree, `${TEST}/tests/hooks/Hooks.java`)).toContain('startSelenide');
    expect(text(tree, `${TEST}/tests/steps/LoginSteps.java`)).not.toContain('Ui.loginScreen');
  });
});
