import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';

// A Playwright trace holds request headers (tokens) and typed text (passwords): it reaches Qase or Allure TestOps only
// with SEND_PLAYWRIGHT_TRACES=true. It is always recorded on the machine that runs the tests.
const ROOT = join(import.meta.dirname, '../../..');
const LANGUAGES = ['java', 'typescript', 'python'] as const;
type Language = (typeof LANGUAGES)[number];
const PERMISSION = 'SEND_PLAYWRIGHT_TRACES';

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'Automated tests for the demo product',
  environments: ['dev'],
  includeExamples: true,
};

const catalogs = new Map<Language, Catalog>();
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs.set(language, await loadCatalogFromDir(join(ROOT, 'catalog', language)));
});

function filesOf(language: Language, choices: Record<string, readonly string[]>, structure: 'single' | 'multi' = 'single') {
  const catalog = catalogs.get(language)!;
  const base = defaultSelection(catalog, project);
  const selection = { ...base, language, structure, choices: { ...base.choices, ...(choices as Record<string, string[]>) } };
  const tree = generate(resolve(catalog, selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
  const paths = [...tree.keys()];
  return {
    paths,
    text(end: string): string {
      const path = paths.find((candidate) => candidate.endsWith(end));
      if (path === undefined) throw new Error(`no file ends with ${end}`);
      return String(tree.get(path)!.content);
    },
  };
}

const JAVA_TESTOPS = { web: ['playwright'], reports: ['allure'], tms: ['allure-testops'] };
const TS_QASE = { runner: ['playwright-test'], web: ['playwright-web'], reports: [], tms: ['qase'] };
const TS_TESTOPS = { ...TS_QASE, reports: ['allure-playwright'], tms: ['allure-testops'] };
const PY_QASE = { web: ['playwright-web'], reports: [], tms: ['qase'] };

describe.each(['single', 'multi'] as const)('Playwright traces and the test management services, %s', (structure) => {
  it.each(['junit5', 'testng'])('Java, %s: the trace is attached to Allure only when it may be sent', (runner) => {
    const files = filesOf('java', { ...JAVA_TESTOPS, runner: [runner] }, structure);
    expect(files.text('/PlaywrightTest.java')).toContain('if (!video && !Config.attachPlaywrightTrace()) {');
    expect(files.text('/Config.java')).toContain('ConfigLoader.getBoolean("send.playwright.traces", false)');
    expect(files.text('/Config.java')).toContain('ConfigLoader.find("allure.token").isPresent()');
    expect(files.text('/PlaywrightTraceSendingTest.java')).toContain('Config.attachPlaywrightTrace(true, false)');
  });

  it('Java, Cucumber: the same rule in the hooks', () => {
    const files = filesOf('java', { ...JAVA_TESTOPS, runner: ['junit5'], approach: ['cucumber'] }, structure);
    expect(files.text('/Hooks.java')).toContain('} else if (Config.attachPlaywrightTrace()) {');
    expect(files.text('/Hooks.java')).toContain('.core.config.Config;');
  });

  it('TypeScript: the reporters of Qase and Allure leave the trace out', () => {
    const qase = filesOf('typescript', TS_QASE, structure);
    expect(qase.text('playwright.config.ts')).toMatch(/\['\.\/.*src\/reporting\/qaseReporter\.ts', \{\}\]/);
    expect(qase.text('playwright.config.ts')).not.toContain("'playwright-qase-reporter'");
    const allure = filesOf('typescript', TS_TESTOPS, structure);
    expect(allure.text('playwright.config.ts')).toMatch(/\['\.\/.*src\/reporting\/allureReporter\.ts', \{ resultsDir/);
    expect(allure.text('playwright.config.ts')).toContain("trace: 'retain-on-failure'");
  });

  it('Python: qase-pytest is told that there is no trace', () => {
    const files = filesOf('python', PY_QASE, structure);
    expect(files.text('conftest.py')).toContain('qase.config.framework.playwright.set_trace("off")');
    expect(files.text('pyproject.toml')).toContain('--tracing=retain-on-failure');
  });
});

it.each([
  ['java', JAVA_TESTOPS],
  ['typescript', TS_TESTOPS],
] as const)('%s: a run in the container knows that its results go to Allure TestOps, without the token', (language, choices) => {
  const files = filesOf(language, { ...choices, infrastructure: ['docker'] });
  const compose = files.paths.filter((path) => /compose/.test(path)).map((path) => files.text(path)).join('\n');
  expect(compose).toContain('      - ALLURE_TESTOPS=${ALLURE_TOKEN:+true}\n');
  expect(compose).not.toMatch(/^\s*(- )?ALLURE_TOKEN/m);
  expect(files.text(language === 'java' ? '/Config.java' : 'env.ts')).toMatch(/allure\.testops|ALLURE_TESTOPS/);
});

it.each([
  ['java', JAVA_TESTOPS],
  ['typescript', TS_QASE],
  ['typescript', TS_TESTOPS],
  ['python', PY_QASE],
] as const)('%s: the permission is documented, off by default and passed to the container (%#)', (language, choices) => {
  const files = filesOf(language, { ...choices, infrastructure: ['docker'] });
  expect(files.text('.env.example')).toMatch(new RegExp(`^${PERMISSION}=$`, 'm'));
  expect(files.text('README.md')).toContain(`\`${PERMISSION}=true\``);
  expect(files.text('README.md').replace(/\s+/g, ' ')).toMatch(/A trace holds the headers of every request \(tokens\) and the typed text \(passwords\)/);
  expect(files.text('README.md').replace(/\s+/g, ' ')).toMatch(/Screenshots.* are sent/);
  expect(files.paths.filter((path) => /compose/.test(path)).some((path) => files.text(path).includes(PERMISSION))).toBe(true);
});

it.each([
  ['java', { ...JAVA_TESTOPS, tms: [] }],
  ['java', { ...JAVA_TESTOPS, web: ['selenium'] }],
  ['java', { ...JAVA_TESTOPS, tms: ['qase'], runner: ['junit5'] }],
  ['typescript', { ...TS_TESTOPS, tms: [] }],
  ['python', { ...PY_QASE, tms: [] }],
  ['python', { ...PY_QASE, web: [] }],
  ['python', { ...PY_QASE, reports: ['allure-pytest'], tms: ['allure-testops'] }],
] as const)('%s: nothing changes where no trace could reach a service (%#)', (language, choices) => {
  const files = filesOf(language, choices);
  for (const path of files.paths) expect(files.text(path), path).not.toMatch(/SEND_PLAYWRIGHT_TRACES|send\.playwright\.traces/);
});
