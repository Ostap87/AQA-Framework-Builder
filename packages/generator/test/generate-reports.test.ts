import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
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
  it('the step order ends with reports, utilities, tms, nonfunctional, patterns, vcs, ci, quality, infrastructure, learning', () => {
    const ordered = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(ordered).toEqual([
      'build', 'buildtool', 'runner', 'approach', 'web', 'browsers', 'mobile', 'api', 'protocols', 'db', 'hardware', 'assertions', 'data', 'config', 'logging', 'reports',
      'utilities', 'tms', 'nonfunctional', 'patterns', 'vcs', 'ci', 'quality', 'infrastructure', 'learning',
    ]);
  });

  it('utilities is an optional multi-select step with en and uk titles', () => {
    const utilities = catalog.steps.find((s) => s.id === 'utilities');
    expect(utilities).toMatchObject({
      order: 17,
      select: 'multi',
      required: false,
      title: { en: 'Utilities', uk: 'Утиліти' },
    });
    expect(catalog.steps.find((s) => s.id === 'ci')?.order).toBe(22);
  });

  it('the generated framework-builder.json carries the catalog version 2026.12.41', () => {
    expect(catalog.catalogVersion).toBe('2026.12.41');
    const json = JSON.parse(text(treeOf('multi'), 'framework-builder.json')) as { catalogVersion: string };
    expect(json.catalogVersion).toBe('2026.12.41');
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
      expect(hooks, web).toMatch(/} finally {\s+(?:List<Path> \w+ = )?[\w.]+\.(stop|quit|closeContext)\(\);/);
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

describe('Playwright trace and video kept for failed tests only', () => {
  const find = (tree: FileTree, suffix: string): string => {
    const key = [...tree.keys()].find((p) => p.endsWith(suffix));
    return text(tree, key ?? `<no file ending ${suffix}>`);
  };

  it('PlaywrightFactory starts tracing and video, and keeps them only for marked tests', () => {
    const factory = find(treeOf('single', { web: ['playwright'] }), '/ui/playwright/PlaywrightFactory.java');
    expect(factory).toContain('tracing().start');
    expect(factory).toContain('setRecordVideoDir');
    expect(factory).toContain('public static void keepArtifacts(String testName)');
    // The first name stays: a failed clean-up does not rename the trace and video of the test (R-J709).
    expect(factory).toMatch(/if \(FAILED_TEST\.get\(\) == null\) \{\n\s+FAILED_TEST\.set\(/);
    expect(factory).toContain('public static List<Path> closeContext()');
    expect(factory).toContain('ArtifactPaths.next("traces"');
    expect(factory).toContain('ArtifactPaths.next("videos"');
    expect(factory).toContain('setSources(false)');
  });

  it('Config reads playwright.trace and playwright.video and fails fast on an invalid value', () => {
    const config = find(treeOf('single', { web: ['playwright'] }), '/core/config/Config.java');
    expect(config).toContain('public static String playwrightTrace()');
    expect(config).toContain('public static String playwrightVideo()');
    expect(config).toContain('"playwright.trace"');
    expect(config).toContain('"playwright.video"');
    expect(config).toContain('retain-on-failure');
    expect(config).toContain('IllegalArgumentException');
    expect(find(treeOf('single', { web: ['selenium'] }), '/core/config/Config.java')).not.toContain('playwrightTrace');
  });

  it('every environment file carries both keys only with Playwright', () => {
    const withPw = treeOf('single', { web: ['playwright'] });
    expect(text(withPw, 'src/main/resources/config/dev.properties')).toContain('playwright.trace=retain-on-failure');
    expect(text(withPw, 'src/main/resources/config/stage.properties')).toContain('playwright.video=retain-on-failure');
    const typesafe = treeOf('single', { web: ['playwright'], config: ['typesafe-config'] });
    expect(text(typesafe, 'src/main/resources/config/dev.conf')).toContain('playwright.trace = "retain-on-failure"');
    expect(text(typesafe, 'src/main/resources/config/dev.conf')).toContain('playwright.video = "retain-on-failure"');
    const noPw = treeOf('single', { web: ['selenium'] });
    expect(text(noPw, 'src/main/resources/config/dev.properties')).not.toContain('playwright.');
  });

  it('the CI workflow uploads traces and videos only with Playwright', () => {
    const yml = text(treeOf('single', { web: ['playwright'] }), '.github/workflows/tests.yml');
    expect(yml).toContain('**/target/traces/');
    expect(yml).toContain('**/target/videos/');
    const other = text(treeOf('single', { web: ['selenium'] }), '.github/workflows/tests.yml');
    expect(other).not.toContain('target/traces');
    expect(other).not.toContain('target/videos');
  });

  it('the evidence covers a failed set-up method and keeps the original error (R-J709)', () => {
    for (const web of ['playwright', 'selenide', 'selenium']) {
      for (const runner of ['junit5', 'junit6', 'testng']) {
        const shot = find(treeOf('single', { runner: [runner], web: [web] }), `/tests/ui/${web}/ScreenshotOnFailure.java`);
        if (runner === 'testng') {
          expect(shot, web).toContain('method.isTestMethod() || method.getTestMethod().isAfterMethodConfiguration()');
          continue;
        }
        expect(shot, web).toContain('implements AfterTestExecutionCallback, LifecycleMethodExecutionExceptionHandler {');
        for (const phase of ['Before', 'After']) {
          const from = shot.indexOf(`void handle${phase}EachMethodExecutionException(ExtensionContext context, Throwable failure)`);
          expect(from, `${web} ${phase}`).toBeGreaterThan(-1);
          const body = shot.slice(from, shot.indexOf('\n    }\n', from));
          expect(body, `${web} ${phase}`).toContain('collect(testName(context), failure);');
          expect(body.trimEnd().endsWith('throw failure;'), `${web} ${phase}`).toBe(true);
          // A skipped test (an assumption) leaves no evidence; a test that already failed has its own.
          const guard = phase === 'Before' ? 'if (!(failure instanceof TestAbortedException)) {' : 'if (context.getExecutionException().isEmpty()) {';
          expect(body, `${web} ${phase}`).toContain(guard);
        }
      }
    }
  });

  it('failure hooks mark the context before it is closed', () => {
    for (const runner of ['junit5', 'junit6', 'testng']) {
      const tree = treeOf('single', { runner: [runner], web: ['playwright'] });
      expect(find(tree, '/playwright/ScreenshotOnFailure.java'), runner).toContain('PlaywrightFactory.keepArtifacts(name)');
      const base = find(tree, '/playwright/PlaywrightTest.java');
      expect(base, runner).toContain('PlaywrightFactory.closeContext()');
      expect(base, runner).toContain('"Playwright trace"');
      expect(base, runner).toContain('"video/webm"');
    }
    const bdd = find(treeOf('single', { approach: ['cucumber'], web: ['playwright'] }), '/tests/hooks/Hooks.java');
    expect(bdd).toContain('PlaywrightFactory.keepArtifacts(scenario.getName())');
    expect(bdd).toContain('"application/zip", "Playwright trace"');
    const multi = treeOf('single', { approach: ['cucumber'], web: ['playwright', 'selenium'] });
    expect(find(multi, '/tests/hooks/Hooks.java')).toContain('current.keepArtifacts(scenario.getName())');
    expect(find(multi, '/ui/BrowserSession.java')).toContain('List<Path> stop()');
    expect(find(multi, '/ui/playwright/PlaywrightSession.java')).toContain('PlaywrightFactory.keepArtifacts(testName)');
  });

  it('the smoke test PlaywrightArtifactsTest exists only with Playwright examples', () => {
    expect(find(treeOf('single', { web: ['playwright'] }), '/tests/ui/playwright/PlaywrightArtifactsTest.java')).toContain('markedContextKeepsTraceAndVideo');
    const keys = (tree: FileTree) => [...tree.keys()].filter((p) => p.endsWith('PlaywrightArtifactsTest.java'));
    expect(keys(treeOf('single', { web: ['playwright'] }, false))).toEqual([]);
    expect(keys(treeOf('single', { approach: ['cucumber'], web: ['playwright'] }))).toEqual([]);
    expect(keys(treeOf('single', { web: ['selenium'] }))).toEqual([]);
  });

  it('README explains the trace and video modes only with Playwright', () => {
    const readme = text(treeOf('single', { web: ['playwright'] }), 'README.md');
    expect(readme).toContain('Playwright trace and video');
    expect(readme).toContain('playwright.trace');
    expect(readme).toContain('show-trace');
    expect(text(treeOf('single', { web: ['selenium'] }), 'README.md')).not.toContain('Playwright trace and video');
  });
});

describe('Allure Report 2 runtime and the Allure Report 3 option', () => {
  it('allure3 without allure is disabled, with the reports step as the fix', () => {
    const base = defaultSelection(catalog, project);
    const states = evaluate(catalog, { ...base, structure: 'single', choices: { ...base.choices, reports: [] } });
    const state = states['allure3'];
    if (state?.state !== 'disabled') throw new Error(`expected disabled, got ${state?.state}`);
    expect(state.reasons[0]?.fixStep).toBe('reports');
    expect(state.reasons[0]?.reason.en).toMatch(/Allure/);
    expect(state.reasons[0]?.reason.uk).toMatch(/Allure/);
  });

  it('allure3 is enabled next to allure', () => {
    const base = defaultSelection(catalog, project);
    const states = evaluate(catalog, { ...base, structure: 'single', choices: { ...base.choices, reports: ['allure'] } });
    expect(states['allure3']?.state).toBe('enabled');
  });

  it('Review Focus 5: reports [allure] differs from reports [allure, allure3] only in pom.xml, README, framework-builder.json and the ADRs', () => {
    const old = treeOf('multi', { reports: ['allure'] });
    const withAllure3 = treeOf('multi', { reports: ['allure', 'allure3'] });
    expect([...withAllure3.keys()].sort()).toEqual([...old.keys()].sort());
    const changed = [...old.keys()].filter((p) => JSON.stringify(old.get(p)) !== JSON.stringify(withAllure3.get(p))).sort();
    // Plan 3f: the Reports decision record and the ADR index name the chosen options too.
    expect(changed).toEqual(['README.md', 'docs/adr/0010-reports.md', 'docs/adr/README.md', 'framework-builder.json', 'pom.xml']);
  });

  it('README Reports: Allure 2 downloads the commandline from Maven Central, no Node.js', () => {
    const readme = text(treeOf('single', { reports: ['allure'] }), 'README.md');
    expect(readme).toContain('Allure Report 2');
    expect(readme).toContain('./mvnw -N allure:serve');
    expect(readme).toContain('./mvnw -N allure:report');
    expect(readme).toContain('Maven Central');
    expect(readme).toContain('2.46.2');
    expect(readme).toContain('Allure 2 commandline');
    expect(readme).toContain('needs Java only');
    expect(readme).not.toContain('private Node.js');
    expect(readme).not.toContain('Allure Report 3** (');
  });

  it('README Reports: Allure 3 downloads a private Node.js into .allure/', () => {
    const readme = text(treeOf('single', { reports: ['allure', 'allure3'] }), 'README.md');
    expect(readme).toContain('Allure Report 3');
    expect(readme).toContain('3.33.0');
    expect(readme).toContain('./mvnw -N allure:serve');
    expect(readme).toContain('./mvnw -N allure:report');
    expect(readme).toContain('private Node.js');
    expect(readme).toContain('.allure/');
  });

  it('the Allure options name their runtime in en and uk', () => {
    const allure = catalog.options.find((o) => o.id === 'allure');
    const allure3 = catalog.options.find((o) => o.id === 'allure3');
    expect(allure?.name).toBe('Allure Report 2');
    expect(allure?.summary.en).toContain('2.46.2');
    expect(allure?.details.en).toContain('Allure Report 3');
    expect(allure3?.name).toBe('Allure Report 3');
    expect(allure3?.status).toBe('active');
    expect(allure3?.default).not.toBe(true);
    expect(allure3?.sourceUrls?.some((u) => u.includes('registry.npmjs.org/allure'))).toBe(true);
  });
});
