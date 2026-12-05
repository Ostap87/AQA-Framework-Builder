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

function treeOf(structure: 'single' | 'multi', choices: Record<string, string[]> = {}, includeExamples = true): FileTree {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return generate(resolve(catalog, selection), templates, META);
}

const CORE_SINGLE = 'src/main/java/com/example/demo/core/reporting/ArtifactPaths.java';
const TEST_SINGLE = 'src/test/java/com/example/demo/tests/reporting/ArtifactPathsTest.java';

describe('Utilities step and catalog version', () => {
  it('the step order ends with reports, utilities, ci', () => {
    const ordered = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(ordered).toEqual([
      'build', 'runner', 'approach', 'web', 'api', 'db', 'assertions', 'data', 'config', 'logging', 'reports', 'utilities', 'ci',
    ]);
  });

  it('utilities is an optional multi-select step with en and uk titles', () => {
    const utilities = catalog.steps.find((s) => s.id === 'utilities');
    expect(utilities).toMatchObject({
      order: 12,
      select: 'multi',
      required: false,
      title: { en: 'Utilities', uk: 'Утиліти' },
    });
    expect(catalog.steps.find((s) => s.id === 'ci')?.order).toBe(13);
  });

  it('the generated framework-builder.json carries the catalog version 2026.12.6', () => {
    expect(catalog.catalogVersion).toBe('2026.12.6');
    const json = JSON.parse(text(treeOf('multi'), 'framework-builder.json')) as { catalogVersion: string };
    expect(json.catalogVersion).toBe('2026.12.6');
  });
});

describe('ArtifactPaths (generated for every project)', () => {
  it('defaults-multi: ArtifactPaths in framework-core, ArtifactPathsTest in every tests module', () => {
    const tree = treeOf('multi');
    expect(tree.has(`framework/framework-core/${CORE_SINGLE}`)).toBe(true);
    const tests = [...tree.keys()].filter((p) => p.endsWith('/tests/reporting/ArtifactPathsTest.java'));
    expect(tests.length).toBeGreaterThanOrEqual(1);
    expect(tests.every((p) => p.includes('-tests/'))).toBe(true);
  });

  it('single-module: the class and its test land in the one module', () => {
    const tree = treeOf('single');
    expect(tree.has(CORE_SINGLE)).toBe(true);
    expect(tree.has(TEST_SINGLE)).toBe(true);
  });

  it('exposes the agreed API', () => {
    const src = text(treeOf('single'), CORE_SINGLE);
    expect(src).toContain('package com.example.demo.core.reporting;');
    expect(src).toContain('public static String safeName(String testName)');
    expect(src).toContain('public static Path next(String kind, String testName, String extension)');
    expect(src).toContain('Files.createFile');
  });

  it('the test is tagged smoke: JUnit @Tag, TestNG groups', () => {
    const junit = text(treeOf('single'), TEST_SINGLE);
    expect(junit).toContain('@Tag("smoke")');
    expect(junit).toContain('org.junit.jupiter');
    const testng = text(treeOf('single', { runner: ['testng'] }), TEST_SINGLE);
    expect(testng).toContain('groups = "smoke"');
    expect(testng).toContain('org.testng');
    expect(testng).not.toContain('org.junit');
  });

  it('the test asserts the agreed behaviour', () => {
    const src = text(treeOf('single'), TEST_SINGLE);
    for (const name of ['safeNameReplacesCharactersIllegalInFileNames', 'nextNeverReturnsTheSamePathTwice', 'kindMayBeNested']) {
      expect(src).toContain(name);
    }
    expect(src).toContain('Login____admin___ok_');
  });
});

describe('Review Focus 5: a selection without a utilities key', () => {
  it('resolves, and generates the old file set plus only ArtifactPaths and its test', () => {
    const base = defaultSelection(catalog, { ...project, includeExamples: false });
    const choices = { ...base.choices };
    delete choices['utilities'];
    const withoutKey = generate(resolve(catalog, { ...base, structure: 'multi', choices }), templates, META);
    const explicitEmpty = treeOf('multi', { utilities: [] }, false);
    expect([...withoutKey.keys()].sort()).toEqual([...explicitEmpty.keys()].sort());
    const added = [...withoutKey.keys()].filter((p) => /\/core\/reporting\/|\/tests\/reporting\//.test(p));
    expect(added.length).toBeGreaterThan(0);
    for (const p of added) expect(p).toMatch(/\/(ArtifactPaths|ArtifactPathsTest)\.java$/);
  });
});

describe('derived flag logging', () => {
  it('slf4j-logback keeps the logging output (TestNameMdcExtension, MDC in BaseTest)', () => {
    const tree = treeOf('single');
    expect(tree.has('src/test/java/com/example/demo/tests/support/TestNameMdcExtension.java')).toBe(true);
    expect(text(tree, 'src/test/java/com/example/demo/tests/BaseTest.java')).toContain('logging context');
  });

  it('without a logging backend, nothing logging-specific is generated', () => {
    const tree = treeOf('single', { logging: [] });
    expect(tree.has('src/test/java/com/example/demo/tests/support/TestNameMdcExtension.java')).toBe(false);
  });
});

describe('Failure evidence: page source and one file per attempt', () => {
  const find = (tree: FileTree, suffix: string): string => {
    const key = [...tree.keys()].find((p) => p.endsWith(suffix));
    return text(tree, key ?? `<no file ending ${suffix}>`);
  };
  const engines = [
    { web: 'playwright', call: 'page.content()' },
    { web: 'selenium', call: 'driver.getPageSource()' },
    { web: 'selenide', call: 'WebDriverRunner.source()' },
  ];

  for (const { web, call } of engines) {
    for (const runner of ['junit5', 'junit6', 'testng']) {
      it(`${web} + ${runner}: screenshot and page source go through ArtifactPaths.next`, () => {
        const tree = treeOf('single', { runner: [runner], web: [web] });
        const shot = find(tree, `/tests/ui/${web}/ScreenshotOnFailure.java`);
        expect(shot).toContain(call);
        expect(shot).toContain('ArtifactPaths.next("page-sources"');
        expect(shot).toContain('ArtifactPaths.next("screenshots"');
        expect(shot).toContain('"Page source"');
        expect(shot).toContain('"text/html"');
        if (runner === 'testng') {
          expect(shot).toContain('implements IInvokedMethodListener');
        } else {
          expect(shot).toContain('implements AfterTestExecutionCallback');
          expect(shot).not.toContain('TestExecutionExceptionHandler');
          expect(shot).toContain('context.getExecutionException()');
        }
      });
    }
  }

  it('keeps the Allure per-line style: 2.x for JUnit 5, 3.x for JUnit 6', () => {
    const j5 = find(treeOf('single', { runner: ['junit5'], web: ['playwright'] }), '/playwright/ScreenshotOnFailure.java');
    expect(j5).toContain('Allure.addAttachment("Page source"');
    const j6 = find(treeOf('single', { runner: ['junit6'], web: ['playwright'] }), '/playwright/ScreenshotOnFailure.java');
    expect(j6).toContain('Allure.attachment("Page source"');
  });

  it('the CI workflow uploads page sources next to screenshots', () => {
    expect(text(treeOf('single'), '.github/workflows/tests.yml')).toContain('**/target/page-sources/');
  });

  it('BDD hooks attach the page source to the scenario and write it through ArtifactPaths', () => {
    for (const web of ['playwright', 'selenium', 'selenide']) {
      const hooks = find(treeOf('single', { approach: ['cucumber'], web: [web] }), '/tests/hooks/Hooks.java');
      expect(hooks, web).toContain('ArtifactPaths.next("page-sources"');
      expect(hooks, web).toContain('scenario.attach(');
      expect(hooks, web).toContain('"text/html", "Page source"');
    }
  });

  it('multi-engine BDD goes through BrowserSession.pageSource()', () => {
    const tree = treeOf('single', { approach: ['cucumber'], web: ['playwright', 'selenium'] });
    expect(find(tree, '/ui/BrowserSession.java')).toContain('String pageSource()');
    expect(find(tree, '/ui/playwright/PlaywrightSession.java')).toContain('page.content()');
    expect(find(tree, '/ui/selenium/SeleniumSession.java')).toContain('getPageSource()');
    expect(find(tree, '/tests/hooks/Hooks.java')).toContain('current::pageSource');
  });

  it('BDD hooks guard every piece of evidence and always stop the browser', () => {
    for (const web of ['playwright', 'selenium', 'selenide']) {
      const hooks = find(treeOf('single', { approach: ['cucumber'], web: [web] }), '/tests/hooks/Hooks.java');
      expect(hooks, web).toContain('captureScreenshot(scenario');
      expect(hooks, web).toContain('capturePageSource(scenario');
      expect(hooks, web).toContain('scenario.log("Could not capture the page source: "');
      expect(hooks, web).toContain('scenario.log("Could not capture the screenshot: "');
      expect(hooks, web).not.toMatch(/^\s+(screenshot|pageSource)\(scenario, [^)]*(screenshot|getPageSource|source|content)\(/m);
      expect(hooks, web).toMatch(/} finally {\s+[\w.]+\.(stop|quit|closeContext|quit)\(\);/);
    }
    const multi = find(treeOf('single', { approach: ['cucumber'], web: ['playwright', 'selenium'] }), '/tests/hooks/Hooks.java');
    expect(multi).toContain('captureScreenshot(scenario, current::screenshot)');
    expect(multi).toContain('capturePageSource(scenario, current::pageSource)');
  });

  it('README claims only what the project does', () => {
    const readme = (choices: Record<string, string[]>) => text(treeOf('single', choices), 'README.md');
    const apiOnly = readme({ web: [], api: ['rest-assured'] });
    expect(apiOnly).not.toContain('page sources');
    expect(apiOnly).not.toContain('Failure evidence');
    const serenity = readme({ approach: ['serenity'], web: ['selenium'] });
    expect(serenity).not.toContain('page sources');
    const classic = readme({ web: ['playwright'] });
    expect(classic).toContain('failure screenshots and page sources');
    expect(classic).toContain('<Class>.<method>.html');
    expect(classic).toContain('suppressed exception');
    const bdd = readme({ approach: ['cucumber'], web: ['playwright'] });
    expect(bdd).toContain('page-sources/<scenario>.html');
    expect(bdd).not.toContain('<Class>.<method>');
    expect(bdd).not.toContain('suppressed exception');
    expect(bdd).toContain('scenario log');
  });
});
