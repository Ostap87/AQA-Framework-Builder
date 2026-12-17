import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9h, Task L1: axe-selenium, axe-core in the browser a WebDriver drives (Selenium, SeleniumBase), injected from a
// vendored axe.min.js, against the real catalog/python.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
});

const selection = (choices: Record<string, string[]>, extra: Partial<Selection> = {}, project: Partial<Selection['project']> = {}): Selection => ({
  ...PYTHON_DEFAULTS,
  ...extra,
  project: { ...PYTHON_DEFAULTS.project, ...project },
  choices: { ...PYTHON_DEFAULTS.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, extra: Partial<Selection> = {}, project: Partial<Selection['project']> = {}): FileTree =>
  generate(resolve(catalog, selection(choices, extra, project)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const issueCodes = (choices: Record<string, string[]>): string[] => validateSelection(catalog, selection(choices)).map((i) => i.code);
const PKG = 'py_defaults';

const AXE = { nonfunctional: ['axe-selenium'] };
const SELENIUM = { web: ['selenium'], api: ['requests'], ...AXE };
const SELENIUMBASE = { web: ['seleniumbase'], api: ['requests'], ...AXE };
/** The SHA-256 of package/axe.min.js of https://registry.npmjs.org/axe-core/-/axe-core-4.14.1.tgz (its npm integrity checked). */
const AXE_SHA256 = '29348999450cdf2849a8e70b7912fc2da85a849da39c0d0d5394f51d4a9ed95c';
const CHECKER = `src/${PKG}/pages/webdriver_a11y.py`;
const VENDORED = 'vendor/axe-core/axe.min.js';
const CONTAINER_CI: Record<string, { file: string; vcs: string }> = {
  'gitlab-ci': { file: '.gitlab-ci.yml', vcs: 'gitlab' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', vcs: 'bitbucket' },
  circleci: { file: '.circleci/config.yml', vcs: 'github' },
};
const HOSTED_CI: Record<string, { file: string; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', vcs: 'azure-repos' },
  jenkins: { file: 'Jenkinsfile', vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', vcs: 'github' },
};
const CHROME_DEB = 'https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb';
/** The text of a CI file from its non-functional job on (every CI writes that job after the tests job). */
const NONFUNCTIONAL_JOB: Record<string, RegExp> = {
  'gitlab-ci': /\nnonfunctional:\n/,
  'bitbucket-pipelines': /\n {4}- step: &nonfunctional\n/,
  circleci: /\n {2}nonfunctional:\n/,
  'github-actions': /\n {2}nonfunctional:\n/,
  'azure-pipelines': /\n {2}- job: nonfunctional\n/,
  jenkins: /\n {4}stage\('Non-functional'\) \{\n/,
  teamcity: /\nobject NonFunctional : BuildType\(\{\n/,
};
const nonfunctionalJob = (ci: string, content: string): string => {
  const start = content.search(NONFUNCTIONAL_JOB[ci]!);
  if (start < 0) throw new Error(`${ci}: no non-functional job`);
  return content.slice(start);
};
const sha256 = (content: string): string => createHash('sha256').update(content, 'utf8').digest('hex');

describe('axe-selenium (plan 9h, L1)', () => {
  it('needs Selenium or SeleniumBase in the Web UI step and goes with axe-playwright', () => {
    const option = catalog.options.find((o) => o.id === 'axe-selenium')!;
    expect(option.step).toBe('nonfunctional');
    expect(option.constraints).toEqual([
      expect.objectContaining({ type: 'requiresAnyOf', options: ['selenium', 'seleniumbase'], fixStep: 'web' }),
    ]);
    expect(issueCodes({ ...AXE })).not.toEqual([]);
    expect(issueCodes(SELENIUM)).toEqual([]);
    expect(issueCodes(SELENIUMBASE)).toEqual([]);
    expect(issueCodes({ web: ['playwright-web', 'selenium'], nonfunctional: ['axe-playwright', 'axe-selenium'] })).toEqual([]);
  });

  it('vendors axe-core 4.14.1 with its licence; the checker pins the SHA-256 of the script and adds no PyPI package', () => {
    const tree = gen(SELENIUM);
    const script = text(tree, VENDORED);
    expect(script.startsWith('/*! axe v4.14.1\n')).toBe(true);
    expect(script).not.toContain('\r');
    expect(sha256(script)).toBe(AXE_SHA256);
    expect(text(tree, 'vendor/axe-core/LICENSE').startsWith('Mozilla Public License, version 2.0\n')).toBe(true);
    const checker = text(tree, CHECKER);
    expect(checker).toContain(`AXE_SHA256 = "${AXE_SHA256}"`);
    expect(checker).toContain('AXE_SCRIPT = PROJECT_ROOT / "vendor" / "axe-core" / "axe.min.js"');
    expect(checker).toContain('REPORTS_DIR = PROJECT_ROOT / "nonfunctional-reports" / "a11y"');
    expect(checker).toContain('execute_async_script');
    // No import of selenium: the checker also serves SeleniumBase, which brings selenium only as its own requirement.
    expect(checker).not.toMatch(/^(from|import) selenium/m);
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).not.toMatch(/axe/i);
    expect(pyproject).toContain('"a11y: left out of the default run (uv run pytest -m a11y)",\n');
  });

  it('Selenium: a smoke check of the login page and an a11y scan of each demo page', () => {
    const tree = gen(SELENIUM);
    const test = text(tree, 'tests/web/test_accessibility_selenium.py');
    expect(test).toContain(`from ${PKG}.pages.webdriver_a11y import AccessibilityChecker, blocking`);
    expect(test).toContain(`from ${PKG}.pages.selenium.login_page import LoginPage`);
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(1);
    expect(test.match(/@pytest\.mark\.a11y/g)).toHaveLength(2);
    expect(test).toContain('scan(f"selenium-login-smoke-{settings.browser}")');
    expect(tree.has('tests/web/test_accessibility_seleniumbase.py')).toBe(false);
    expect(tree.has('tests/web/test_accessibility.py')).toBe(false);
    expect(tree.has(`src/${PKG}/pages/a11y.py`)).toBe(false);
  });

  it('SeleniumBase: the checker scans the driver of the sb fixture', () => {
    const tree = gen({ ...SELENIUMBASE, quality: ['ruff', 'mypy', 'deptry'] });
    const test = text(tree, 'tests/web/test_accessibility_seleniumbase.py');
    expect(test).toContain('AccessibilityChecker(sb.driver)');
    expect(test).toContain('scan(f"seleniumbase-login-smoke-{sb.browser}")');
    expect(test.match(/@pytest\.mark\.a11y/g)).toHaveLength(2);
    expect(tree.has('tests/web/test_accessibility_selenium.py')).toBe(false);
    expect(text(tree, VENDORED).length).toBeGreaterThan(600_000);
  });

  it('next to axe-playwright and both WebDriver engines: every checker and test, reports named by the engine', () => {
    const tree = gen({ web: ['playwright-web', 'selenium'], nonfunctional: ['axe-playwright', 'axe-selenium'] });
    for (const path of [`src/${PKG}/pages/a11y.py`, CHECKER, 'tests/web/test_accessibility.py', 'tests/web/test_accessibility_selenium.py']) {
      expect(tree.has(path), path).toBe(true);
    }
    const both = gen({ web: ['selenium', 'seleniumbase'], api: ['requests'], ...AXE });
    expect(both.has('tests/web/test_accessibility_selenium.py')).toBe(true);
    expect(both.has('tests/web/test_accessibility_seleniumbase.py')).toBe(true);
  });

  it('without examples: the checker and axe-core, no tests and no a11y run', () => {
    const tree = gen({ ...SELENIUM, ci: ['github-actions'], vcs: ['github'] }, {}, { includeExamples: false });
    expect(tree.has(CHECKER)).toBe(true);
    expect(tree.has(VENDORED)).toBe(true);
    expect([...tree.keys()].filter((path) => path.includes('test_accessibility'))).toEqual([]);
    expect(text(tree, '.github/workflows/tests.yml')).not.toContain('-m a11y');
  });

  it('multi: the checker goes to framework-ui, the tests to the UI tests, axe-core stays at the root', () => {
    const tree = gen(SELENIUM, { structure: 'multi' });
    expect(tree.has(`framework/framework-ui/src/${PKG}_ui/pages/webdriver_a11y.py`)).toBe(true);
    expect(tree.has(VENDORED)).toBe(true);
    expect(tree.has('vendor/axe-core/LICENSE')).toBe(true);
    const test = [...tree.keys()].find((path) => path.endsWith('/test_accessibility_selenium.py'));
    expect(test).toMatch(/^tests\/ui-tests\//);
    expect(text(tree, test!)).toContain(`from ${PKG}_ui.pages.webdriver_a11y import AccessibilityChecker, blocking`);
  });

  it('every CI runs the a11y tests in the non-functional job with Google Chrome and no Playwright', () => {
    for (const [ci, { file, vcs }] of Object.entries({ ...CONTAINER_CI, ...HOSTED_CI })) {
      const content = text(gen({ ...SELENIUM, ci: [ci], vcs: [vcs] }), file);
      if (file.endsWith('.yml')) expect(() => parse(content), ci).not.toThrow();
      expect(content, ci).not.toContain('playwright install');
      const job = nonfunctionalJob(ci, content);
      expect(job, ci).toContain('uv run pytest -m a11y --junitxml=test-results/junit-a11y.xml');
      expect(job.includes(CHROME_DEB), ci).toBe(ci in CONTAINER_CI);
      expect(job, ci).toContain('nonfunctional-reports');
    }
    // With axe-playwright too, the job installs Playwright's browser as well.
    for (const [ci, { file, vcs }] of Object.entries(CONTAINER_CI)) {
      const choices = { web: ['playwright-web', 'selenium'], nonfunctional: ['axe-playwright', 'axe-selenium'], ci: [ci], vcs: [vcs] };
      const job = nonfunctionalJob(ci, text(gen(choices), file));
      expect(job, ci).toContain('playwright install --with-deps chromium');
      expect(job, ci).toContain(CHROME_DEB);
    }
  });

  it('every CI keeps SeleniumBase\'s latest_logs/ of the non-functional job', () => {
    for (const [ci, { file, vcs }] of Object.entries({ ...CONTAINER_CI, ...HOSTED_CI })) {
      const job = nonfunctionalJob(ci, text(gen({ ...SELENIUMBASE, ci: [ci], vcs: [vcs] }), file));
      expect(job, ci).toContain('latest_logs');
      expect(nonfunctionalJob(ci, text(gen({ ...SELENIUM, ci: [ci], vcs: [vcs] }), file)), ci).not.toContain('latest_logs');
    }
  });

  it('README: the checker, the vendored axe-core and its update; Sonar leaves vendor/ out', () => {
    const readme = text(gen(SELENIUM), 'README.md');
    expect(readme).toContain('- **Accessibility, axe-core in the WebDriver browser** (`uv run pytest -m a11y`)');
    expect(readme).toContain(`\`src/${PKG}/pages/webdriver_a11y.py\``);
    expect(readme).toContain('`vendor/axe-core/axe.min.js`');
    expect(readme).toContain('Example: `tests/web/test_accessibility_selenium.py`.');
    expect(readme).not.toContain('pages/a11y.py');
    const sonar = text(gen({ ...SELENIUM, quality: ['sonar'] }), 'sonar-project.properties');
    expect(sonar).toMatch(/^sonar\.exclusions=.*,vendor\/\*\*$/m);
    expect(text(gen({ web: ['selenium'], api: ['requests'], quality: ['sonar'] }), 'sonar-project.properties')).not.toContain('vendor/');
  });
});
