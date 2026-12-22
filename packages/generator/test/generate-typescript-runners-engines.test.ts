import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan 7g: the Vitest and Jest runners and the WebdriverIO, Selenium WebDriver and Stagehand engines.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

/** The defaults with the given steps replaced; `web: []` drops Playwright's web module. */
const withChoices = (choices: Record<string, string[]>): Selection => ({
  ...defaults,
  choices: { ...defaults.choices, ...choices },
});
const gen = (selection: Selection): FileTree => generate(resolve(catalog, selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const scripts = (tree: FileTree): Record<string, string> =>
  (JSON.parse(text(tree, 'package.json')) as { scripts: Record<string, string> }).scripts;
const devDependencies = (tree: FileTree): Record<string, string> =>
  (JSON.parse(text(tree, 'package.json')) as { devDependencies: Record<string, string> }).devDependencies;

/** A Vitest or Jest project with fetch for the API and no Playwright option. */
const runnerProject = (runner: string, extra: Record<string, string[]> = {}): Selection =>
  withChoices({ runner: [runner], web: [], browsers: [], api: ['fetch'], reporting: [], ...extra });

const CI_FILES: Record<string, { file: string; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', vcs: 'github' },
  'gitlab-ci': { file: '.gitlab-ci.yml', vcs: 'gitlab' },
  jenkins: { file: 'Jenkinsfile', vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', vcs: 'azure-repos' },
  circleci: { file: '.circleci/config.yml', vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', vcs: 'github' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', vcs: 'bitbucket' },
};

describe('TypeScript runners (plan 7g)', () => {
  it('Vitest: its config, the test adapter and vitest scripts; no Playwright config or test package', () => {
    const tree = gen(runnerProject('vitest'));
    expect(tree.has('vitest.config.ts')).toBe(true);
    expect(tree.has('playwright.config.ts')).toBe(false);
    expect(tree.has('src/support/vitestGlobalSetup.ts')).toBe(true);
    expect(text(tree, 'src/fixtures.ts')).toContain("from 'vitest'");
    expect(scripts(tree)).toMatchObject({ test: 'vitest run', 'test:smoke': 'vitest run --tagsFilter smoke' });
    expect(devDependencies(tree)).toMatchObject({ vitest: '5.1.2', vite: '8.4.2' });
    expect(devDependencies(tree)['@playwright/test']).toBeUndefined();
    expect(text(tree, 'README.md')).toContain('with Vitest 5.1.2.');
    expect(text(tree, 'README.md')).not.toContain('playwright install');
  });

  it('Jest: every TypeScript file of the utilities runs through its strip-only transform', async () => {
    const { stripTypeScriptTypes } = await import('node:module');
    const base = runnerProject('jest');
    const states = evaluate(catalog, base);
    const utilities = catalog.options
      .filter((option) => option.step === 'utilities' && states[option.id]?.state !== 'disabled')
      .map((option) => option.id);
    expect(utilities).toEqual(expect.arrayContaining(['mailpit', 'ssh2']));
    const selection = runnerProject('jest', { utilities });
    expect(validateSelection(catalog, selection)).toEqual([]);
    const tree = gen(selection);
    const sources = [...tree.keys()].filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts'));
    for (const path of sources) expect(() => stripTypeScriptTypes(text(tree, path)), path).not.toThrow();
  });

  it('Jest: its config, the type-stripping transform and title-filtered scripts', () => {
    const tree = gen(runnerProject('jest'));
    expect(tree.has('jest.config.ts')).toBe(true);
    expect(tree.has('jest.strip-types.mjs')).toBe(true);
    expect(tree.has('playwright.config.ts')).toBe(false);
    const jest = 'node --experimental-vm-modules --disable-warning=ExperimentalWarning node_modules/jest/bin/jest.js';
    expect(scripts(tree)).toMatchObject({ test: jest, 'test:smoke': `${jest} -t @smoke` });
    expect(devDependencies(tree)).toMatchObject({ jest: '30.5.2', '@jest/globals': '30.5.2' });
    expect(text(tree, 'src/fixtures.ts')).toContain("from '@jest/globals'");
    // <rootDir> in a testMatch glob matched nothing under a dot folder on Windows (harness\.out): the folder is a root.
    expect(text(tree, 'jest.config.ts')).toContain("roots: ['<rootDir>/tests'],\n  testMatch: ['**/*.spec.ts'],");
  });

  it('without examples the scripts pass with no tests', () => {
    for (const [runner, flag] of [
      ['vitest', '--passWithNoTests'],
      ['jest', '--passWithNoTests'],
    ] as const) {
      const tree = gen({ ...runnerProject(runner), project: { ...defaults.project, includeExamples: false } });
      expect(scripts(tree).test, runner).toMatch(new RegExp(`${flag}$`));
      expect(scripts(tree)['test:smoke'], runner).toMatch(new RegExp(`${flag}$`));
      expect([...tree.keys()].filter((p) => p.endsWith('.spec.ts')), runner).toEqual([]);
    }
  });

  it('the Playwright-only options are disabled with Vitest and Jest, with a reason in English and Ukrainian', () => {
    const PLAYWRIGHT_ONLY = ['playwright-web', 'playwright-request', 'playwright-websocket', 'allure-playwright'];
    for (const runner of ['vitest', 'jest']) {
      const states = evaluate(catalog, runnerProject(runner));
      for (const option of [...PLAYWRIGHT_ONLY, 'monocart-reporter', 'chrome', 'edge', 'firefox', 'webkit']) {
        const state = states[option]!;
        expect(state.state, `${runner} ${option}`).toBe('disabled');
        const reasons = state.state === 'disabled' ? state.reasons : [];
        const reason = reasons.find((r) => r.fixStep === 'runner');
        expect(reason?.fixStep, option).toBe('runner');
        expect(reason?.reason.en, option).toMatch(/Playwright Test/);
        expect(reason?.reason.uk, option).toMatch(/Playwright Test/);
      }
    }
    const issues = validateSelection(catalog, runnerProject('vitest', { web: ['playwright-web'] }));
    expect(issues.map((i) => `${i.code}:${i.optionId}`)).toContain('SELECTED_DISABLED:playwright-web');
    expect(evaluate(catalog, defaults)['playwright-web']!.state).not.toBe('disabled');
  });

  it('the ORM examples run under Vitest and Jest: specs from src/fixtures.ts, Drizzle errors checked by shape in Jest', () => {
    for (const runner of ['vitest', 'jest']) {
      const tree = gen(runnerProject(runner, { db: ['sqlite', 'drizzle', 'typeorm'] }));
      for (const spec of ['tests/db/drizzle.spec.ts', 'tests/db/typeorm.spec.ts']) {
        expect(text(tree, spec)).not.toContain('@playwright/test');
        expect(text(tree, spec)).toContain("from '../../src/fixtures.ts'");
      }
      // Jest's VM context has its own Error, so node:sqlite's error fails `instanceof Error` there.
      expect(text(tree, 'src/db/drizzle/users.ts').includes('isErrorLike(error.cause)')).toBe(runner === 'jest');
    }
  });

  it('the plan 7d4–7i1b options: examples from src/fixtures.ts, Playwright-only ones disabled with Vitest and Jest', () => {
    const PLAYWRIGHT_ONLY = [
      ...['data-csv', 'data-excel', 'data-json', 'data-yaml', 'msw', 'sinon', 'reportportal', 'qase'],
      ...['azure-test-plans', 'testrail', 'xray', 'zephyr-scale', 'modbus-serial', 'mqtt', 'net-snmp', 'node-opcua'],
      ...['scpi-socket', 'serialport'],
    ];
    for (const runner of ['vitest', 'jest']) {
      const states = evaluate(catalog, runnerProject(runner));
      for (const option of PLAYWRIGHT_ONLY) {
        const state = states[option]!;
        const reason = state.state === 'disabled' ? state.reasons.find((r) => r.fixStep === 'runner') : undefined;
        expect(reason?.reason.en, `${runner} ${option}`).toMatch(/Playwright Test/);
        expect(reason?.reason.uk, `${runner} ${option}`).toMatch(/Playwright Test/);
      }
      const tree = gen(
        runnerProject(runner, {
          db: ['sqlite', 'prisma'],
          data: ['faker', 'fishery'],
          patterns: ['object-mother'],
          utilities: ['dayjs', 'lodash', 'jose'],
        }),
      );
      const specs = ['db/prisma', 'data/factories', 'data/userMother', 'utilities/dayjs', 'utilities/lodash', 'utilities/jose'];
      for (const spec of specs.map((s) => `tests/${s}.spec.ts`)) {
        expect(text(tree, spec), spec).not.toContain('@playwright/test');
        expect(text(tree, spec), spec).toContain("from '../../src/fixtures.ts'");
      }
    }
  });

  it('ESLint has no Playwright rules and the CI installs no Playwright browser without Playwright Test', () => {
    for (const [ci, { file, vcs }] of Object.entries(CI_FILES)) {
      const tree = gen(runnerProject('vitest', { vcs: [vcs], ci: [ci] }));
      const content = text(tree, file);
      expect(content, ci).not.toMatch(/playwright install|playwright-report/);
      expect(content, ci).toContain('npm run test:smoke');
      if (ci === 'github-actions') expect(content).toMatch(/^# Runs the Vitest tests/);
    }
    const quality = { quality: ['eslint', 'prettier'] };
    expect(text(gen(runnerProject('jest', quality)), 'eslint.config.mjs')).not.toContain('eslint-plugin-playwright');
    expect(text(gen(withChoices(quality)), 'eslint.config.mjs')).toContain('eslint-plugin-playwright');
  });
});

describe('TypeScript web engines (plan 7g)', () => {
  it('WebdriverIO and Selenium WebDriver: page objects, specs and BROWSER, with Vitest', () => {
    const tree = gen(runnerProject('vitest', { web: ['webdriverio', 'selenium-webdriver'] }));
    for (const path of [
      'src/pages/webdriverio/browser.ts',
      'src/pages/webdriverio/LoginPage.ts',
      'tests/web/webdriverio/login.spec.ts',
      'src/pages/selenium/driver.ts',
      'src/pages/selenium/LoginPage.ts',
      'tests/web/selenium/login.spec.ts',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(text(tree, 'tests/web/webdriverio/login.spec.ts')).toContain("from '../../../src/fixtures.ts'");
    expect(text(tree, '.env.example')).toMatch(/^BROWSER=$/m);
    expect(text(tree, '.env.example')).not.toContain('PW_CHANNEL');
    expect(text(tree, 'src/config/env.ts')).toContain("webDriverBrowser(read('BROWSER', 'chrome'))");
    expect(devDependencies(tree)).toMatchObject({ webdriverio: '10.2.0', 'selenium-webdriver': '4.55.0' });
  });

  it('the engines run in Playwright Test too, from @playwright/test', () => {
    const tree = gen(withChoices({ web: ['selenium-webdriver'], browsers: [] }));
    expect(tree.has('playwright.config.ts')).toBe(true);
    expect(text(tree, 'tests/web/selenium/login.spec.ts')).toContain("from '@playwright/test'");
    expect(text(tree, '.env.example')).toContain('PW_CHANNEL=');
    expect(text(tree, '.env.example')).toMatch(/^BROWSER=$/m);
  });

  it('the engines conflict with the Playwright browser projects', () => {
    for (const engine of ['webdriverio', 'selenium-webdriver', 'stagehand']) {
      const state = evaluate(catalog, withChoices({ web: [engine], browsers: ['firefox'] }))['firefox']!;
      expect(state.state, engine).toBe('disabled');
      expect(state.state === 'disabled' ? state.reasons[0]?.fixStep : undefined, engine).toBeDefined();
    }
  });

  it('Stagehand: the @ai tests run only through test:ai; the details tell it from the Java option', () => {
    const tree = gen(withChoices({ web: ['stagehand'], browsers: [] }));
    expect(scripts(tree)).toMatchObject({
      test: 'playwright test --grep-invert @ai',
      'test:smoke': 'playwright test --grep @smoke --grep-invert @ai',
      'test:ai': 'playwright test --grep @ai --workers=1',
    });
    const spec = text(tree, 'tests/web/stagehand/login.spec.ts');
    expect(spec).toContain("tag: '@ai'");
    expect(spec).toContain("tag: '@smoke'");
    expect(text(tree, '.env.example')).toMatch(/^STAGEHAND_API_KEY=$/m);
    expect(text(tree, 'README.md')).toContain('npm run test:ai');
    const stagehand = catalog.options.find((o) => o.id === 'stagehand')!;
    expect(stagehand.details?.en).toMatch(/not the Java/i);
    expect(stagehand.details?.uk).toMatch(/Java/);
  });
});
