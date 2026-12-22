import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { browsersOf } from '../src/python/browsers.ts';
import { PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9g, stream L1: the WebDriver engines of the web step, `selenium` and `seleniumbase`, against the real
// catalog/python.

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

const SELENIUM = { web: ['selenium'], api: ['requests'] };
const SELENIUMBASE = { web: ['seleniumbase'], api: ['requests'] };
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

describe('selenium (plan 9g, L1)', () => {
  it('the README patterns section says that every test gets its own browser', () => {
    expect(text(gen(SELENIUM), 'README.md')).toContain(
      '- **Test isolation**: every test gets its own fixtures, including its own browser (a Selenium session from the `driver` fixture); tests share',
    );
  });

  it('pins selenium 4.55.0 and brings no Playwright: no package, file, PW_CHANNEL or option', () => {
    const tree = gen(SELENIUM);
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain('"selenium==4.55.0"');
    expect(pyproject).not.toMatch(/playwright/);
    for (const [path, file] of tree) {
      if (typeof file.content === 'string' && path.endsWith('.py')) expect(file.content, path).not.toMatch(/playwright/);
    }
    expect(tree.has(`src/${PKG}/pages/base_page.py`)).toBe(false);
    expect(tree.has('tests/web/test_login.py')).toBe(false);
    expect(tree.has('tests/e2e/test_new_user.py')).toBe(false);
    expect(text(tree, '.env.example')).not.toContain('PW_CHANNEL');
    expect(text(tree, `src/${PKG}/config/env.py`)).not.toContain('browser_channel');
    expect(text(tree, 'README.md')).not.toMatch(/playwright install|PWDEBUG|PW_CHANNEL|test-results\/playwright/);
  });

  it('generates the driver, the page objects and the login tests, two of them marked smoke', () => {
    const tree = gen(SELENIUM);
    const driver = text(tree, `src/${PKG}/pages/selenium/driver.py`);
    expect(driver).toContain('def start_driver() -> WebDriver:');
    expect(driver).toContain('settings.browser');
    expect(driver).toContain('"--headless=new"');
    expect(driver).toContain('"-headless"');
    expect(text(tree, `src/${PKG}/pages/selenium/login_page.py`)).toContain('class LoginPage(BasePage):');
    expect(text(tree, `src/${PKG}/pages/selenium/home_page.py`)).toContain('class HomePage(BasePage):');
    const test = text(tree, 'tests/web/test_login_selenium.py');
    expect(test).toContain(`from ${PKG}.pages.selenium.login_page import LoginPage`);
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(2);
    expect(test).toContain('def test_user_logs_in_with_a_name_and_a_password(driver: WebDriver, base_url: str) -> None:');
  });

  it('the driver fixture quits the browser and keeps a screenshot of a failed test', () => {
    const conftest = text(gen(SELENIUM), 'tests/web/conftest.py');
    expect(conftest).toContain('def driver(request: pytest.FixtureRequest) -> Iterator[WebDriver]:');
    expect(conftest).toContain('session.quit()');
    expect(conftest).toContain('save_screenshot');
    expect(conftest).toContain('"test-results" / "selenium"');
    expect(conftest).toContain('def pytest_runtest_makereport(');
  });

  it('BROWSER picks the browser: chrome by default, edge or firefox', () => {
    const tree = gen(SELENIUM);
    const env = text(tree, `src/${PKG}/config/env.py`);
    expect(env).toContain('    browser: str\n');
    expect(env).toContain('browser=_browser(),');
    expect(env).toContain('BROWSERS: Final = ("chrome", "edge", "firefox")');
    expect(text(tree, '.env.example')).toContain('\nBROWSER=\n');
    expect(text(tree, 'README.md')).toContain('`BROWSER`');
  });

  it('without examples: the driver and its fixture, no page objects or tests', () => {
    const tree = gen(SELENIUM, {}, { includeExamples: false });
    expect(tree.has(`src/${PKG}/pages/selenium/driver.py`)).toBe(true);
    expect(tree.has('tests/web/conftest.py')).toBe(true);
    expect(tree.has(`src/${PKG}/pages/selenium/login_page.py`)).toBe(false);
    expect(tree.has('tests/web/test_login_selenium.py')).toBe(false);
  });

  it('runs next to playwright-web, with or without the browsers step: the selenium tests run once', () => {
    expect(issueCodes({ web: ['playwright-web', 'selenium'] })).toEqual([]);
    expect(issueCodes({ web: ['playwright-web', 'selenium'], browsers: ['chrome', 'edge'] })).toEqual([]);
    const tree = gen({ web: ['playwright-web', 'selenium'] });
    expect(tree.has('tests/web/test_login.py')).toBe(true);
    expect(tree.has('tests/web/test_login_selenium.py')).toBe(true);
    const env = text(tree, `src/${PKG}/config/env.py`);
    expect(env).toContain('browser_channel=');
    expect(env).toContain('browser=_browser(),');
  });

  it('multi: the page objects go to framework-ui and the tests and the fixture to the UI test package', () => {
    const tree = gen(SELENIUM, { structure: 'multi' });
    const paths = [...tree.keys()];
    expect(paths).toContain(`framework/framework-ui/src/${PKG}_ui/pages/selenium/driver.py`);
    const test = paths.find((p) => p.endsWith(`${PKG}_ui_tests/test_login_selenium.py`));
    expect(test).toBeDefined();
    expect(paths).toContain(test!.replace('test_login_selenium.py', 'conftest.py'));
    expect(text(tree, test!)).toContain(`from ${PKG}_ui.pages.selenium.login_page import LoginPage`);
    expect(text(tree, 'README.md')).toContain(`pytest ${test}\``);
    expect(text(tree, 'README.md')).toContain(`\`start_driver()\` in \`framework/framework-ui/src/${PKG}_ui/pages/selenium/driver.py\``);
  });

  it('an artifactId that is an import name of selenium\'s requirements gets the _pkg suffix', () => {
    const paths = [...gen(SELENIUM, {}, { artifactId: 'trio' }).keys()];
    expect(paths).toContain('src/trio_pkg/pages/selenium/driver.py');
  });
});

describe('seleniumbase (plan 9g, L1)', () => {
  it('cannot be combined with Playwright: pytest-playwright and SeleniumBase both register --browser', () => {
    const option = catalog.options.find((o) => o.id === 'seleniumbase')!;
    expect(option.constraints).toEqual([
      expect.objectContaining({ type: 'conflictsWith', options: ['playwright-web'], fixStep: 'web' }),
      expect.objectContaining({ type: 'conflictsWith', options: ['playwright-request'], fixStep: 'api' }),
      expect.objectContaining({ type: 'conflictsWith', options: ['browser-use'], fixStep: 'web' }),
      expect.objectContaining({ type: 'conflictsWith', options: ['reportportal'], fixStep: 'reports' }),
    ]);
    expect(issueCodes({ web: ['seleniumbase'] })).toContain('SELECTED_DISABLED');
    expect(issueCodes({ web: ['seleniumbase', 'playwright-web'], api: ['requests'] })).toContain('SELECTED_DISABLED');
    expect(issueCodes(SELENIUMBASE)).toEqual([]);
    expect(issueCodes({ web: ['seleniumbase', 'selenium'], api: ['requests'] })).toEqual([]);
  });

  it('pins seleniumbase 4.60.2 with its selenium, pytest 9.1.1 and pytest-html 4.0.2; pytest stays 9.2.0 without it', () => {
    const pyproject = text(gen({ ...SELENIUMBASE, reports: ['pytest-html'], runner: ['pytest', 'pytest-xdist', 'pytest-rerunfailures'] }), 'pyproject.toml');
    for (const pin of ['seleniumbase==4.60.2', 'selenium==4.55.0', 'pytest==9.1.1', 'pytest-html==4.0.2', 'pytest-xdist==3.9.0']) {
      expect(pyproject).toContain(`"${pin}"`);
    }
    const other = text(gen({ ...SELENIUM, reports: ['pytest-html'] }), 'pyproject.toml');
    expect(other).toContain('"pytest==9.2.0"');
    expect(other).toContain('"pytest-html==4.2.0"');
  });

  it('the root conftest hands BROWSER to the plugin and runs headless unless --headed', () => {
    const conftest = text(gen(SELENIUMBASE), 'tests/conftest.py');
    expect(conftest).toContain('@pytest.hookimpl(tryfirst=True)');
    expect(conftest).toContain('config.option.browser = settings.browser');
    expect(conftest).toContain('config.option.headless = True');
    expect(conftest).not.toContain('browser_type_launch_args');
  });

  it('page objects and the sb login tests; mypy and .gitignore know SeleniumBase', () => {
    const tree = gen({ ...SELENIUMBASE, quality: ['ruff', 'mypy'] });
    expect(text(tree, `src/${PKG}/pages/seleniumbase/login_page.py`)).toContain('class LoginPage:');
    const test = text(tree, 'tests/web/test_login_seleniumbase.py');
    expect(test).toContain('from seleniumbase import BaseCase');
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(2);
    expect(text(tree, 'pyproject.toml')).toContain('module = ["seleniumbase", "seleniumbase.*"]');
    expect(text(tree, '.gitignore')).toContain('latest_logs/');
    expect(tree.has('tests/web/conftest.py')).toBe(false);
  });
});

describe('QA of plan 9g, L1', () => {
  const ALL_CI = { ...CONTAINER_CI, ...HOSTED_CI };
  const DRIVER_TEXTS: [string, Record<string, string[]>][] = [
    ['README.md', {}],
    ['TUTORIAL.md', { learning: ['tutorial-en'] }],
    ['TUTORIAL.md', { learning: ['tutorial-uk'] }],
    ...Object.entries(CONTAINER_CI).map(([ci, { file, vcs }]): [string, Record<string, string[]>] => [file, { ci: [ci], vcs: [vcs] }]),
  ];

  it('QL1-1: a dead session (the test quit the driver) makes the screenshot hook warn instead of an INTERNALERROR', () => {
    const conftest = text(gen(SELENIUM), 'tests/web/conftest.py');
    expect(conftest).toContain('from selenium.common.exceptions import WebDriverException');
    expect(conftest).toContain('from urllib3.exceptions import HTTPError');
    expect(conftest).toMatch(/except \(WebDriverException, HTTPError\) as error:\n\s+warnings\.warn\(/);
  });

  it('QL1-2: with pytest-xdist the controller starts the browser once, so SeleniumBase downloads its driver once', () => {
    const xdist = text(gen({ ...SELENIUMBASE, runner: ['pytest', 'pytest-xdist'] }), 'tests/conftest.py');
    expect(xdist).toContain('from seleniumbase import Driver');
    // RL1-1: no browser for --collect-only (IDE test discovery).
    expect(xdist).toContain(
      'if not hasattr(config, "workerinput") and config.getoption("numprocesses", None) and not config.option.collectonly:',
    );
    expect(xdist).toContain('Driver(browser=browser, headless=True).quit()');
    expect(text(gen(SELENIUMBASE), 'tests/conftest.py')).not.toContain('Driver(');
  });

  it('QL1-3: every CI keeps SeleniumBase\'s latest_logs/ as an artifact; Selenium alone has none', () => {
    for (const [ci, { file, vcs }] of Object.entries(ALL_CI)) {
      expect(text(gen({ ...SELENIUMBASE, ci: [ci], vcs: [vcs] }), file), ci).toContain('latest_logs');
      expect(text(gen({ ...SELENIUM, ci: [ci], vcs: [vcs] }), file), ci).not.toContain('latest_logs');
    }
  });

  it('QL1-4: the tutorial of a WebDriver-only project installs no Chromium in the CI', () => {
    for (const learning of ['tutorial-en', 'tutorial-uk']) {
      const tutorial = text(gen({ ...SELENIUM, learning: [learning] }), 'TUTORIAL.md');
      expect(tutorial, learning).not.toMatch(/(installs|встановлює) Chromium/);
      expect(text(gen({ learning: [learning] }), 'TUTORIAL.md'), learning).toMatch(/(installs|встановлює) Chromium/);
    }
  });

  it('QL1-5: SeleniumBase downloads its own driver; Selenium Manager is named only with selenium', () => {
    for (const [path, choices] of DRIVER_TEXTS) {
      const base = text(gen({ ...SELENIUMBASE, ...choices }), path);
      expect(base, path).not.toContain('Selenium Manager');
      expect(base, path).toMatch(/SeleniumBase (downloads|завантажує)/);
      const selenium = text(gen({ ...SELENIUM, ...choices }), path);
      expect(selenium, path).toContain('Selenium Manager');
      expect(selenium, path).not.toMatch(/SeleniumBase (downloads|завантажує)/);
      const both = text(gen({ web: ['selenium', 'seleniumbase'], api: ['requests'], ...choices }), path);
      expect(both, path).toContain('Selenium Manager');
      expect(both, path).toMatch(/SeleniumBase (downloads|завантажує)/);
    }
  });

  it('QL1-6: the README and the tutorial name the version of the chosen variant (pytest 9.1.1 with SeleniumBase)', () => {
    const choices = { ...SELENIUMBASE, reports: ['pytest-html'] };
    const readme = text(gen(choices), 'README.md');
    expect(readme).toContain('| pytest | pytest 9.1.1: tests under tests/');
    expect(readme).toContain('| pytest-html | pytest-html 4.0.2 writes');
    expect(readme).not.toMatch(/pytest 9\.2\.0|pytest-html 4\.2\.0/);
    expect(text(gen({ ...choices, learning: ['tutorial-en'] }), 'TUTORIAL.md')).toContain('- **pytest 9.1.1**: tests under tests/');
    expect(text(gen({ ...choices, learning: ['tutorial-uk'] }), 'TUTORIAL.md')).toContain('- **pytest-html**: pytest-html 4.0.2 пише');
    expect(text(gen({ ...SELENIUM, reports: ['pytest-html'] }), 'README.md')).toContain('| pytest | pytest 9.2.0: tests under tests/');
  });

  it('QL1-7: the CI summary names Google Chrome for the WebDriver tests, Playwright\'s Chromium only with Playwright', () => {
    for (const [ci, { vcs }] of Object.entries(ALL_CI)) {
      const webDriver = text(gen({ ...SELENIUM, ci: [ci], vcs: [vcs] }), 'README.md');
      expect(webDriver, ci).not.toContain('Playwright\'s Chromium');
      expect(webDriver, ci).toContain('the chosen browsers (Google Chrome for the WebDriver tests)');
      const both = text(gen({ web: ['playwright-web', 'selenium'], ci: [ci], vcs: [vcs] }), 'README.md');
      expect(both, ci).toContain('(Playwright\'s Chromium by default, Google Chrome for the WebDriver tests)');
      expect(text(gen({ ci: [ci], vcs: [vcs] }), 'README.md'), ci).toContain('the chosen browsers (Playwright\'s Chromium by default)');
    }
    const uk = text(gen({ ...SELENIUM, learning: ['tutorial-uk'] }), 'TUTORIAL.md');
    expect(uk).not.toContain('Chromium від Playwright');
    expect(uk).toContain('обрані браузери (Google Chrome для WebDriver-тестів)');
  });

  it('QL1-8: BROWSER yields to --browser of the command line, PYTEST_ADDOPTS and the ini addopts', () => {
    const conftest = text(gen(SELENIUMBASE), 'tests/conftest.py');
    expect(conftest).toContain('shlex.split(os.environ.get("PYTEST_ADDOPTS", ""))');
    expect(conftest).toContain('config.getini("addopts")');
    expect(conftest).toContain('config.invocation_params.args');
  });
});

describe('the browsers of a WebDriver-only project (plan 9g, L1)', () => {
  // Plan 9b-fix: PW_CHANNEL also needs a web tool, so the API-only project (playwright-request) has none either.
  it('PW_CHANNEL only with Playwright web: neither the WebDriver-only nor the API-only project has it', () => {
    expect(browsersOf(resolve(catalog, selection(SELENIUM))).channelEnv).toBe(false);
    expect(browsersOf(resolve(catalog, selection({ web: [] }))).channelEnv).toBe(false);
    // Playwright only through the API client (playwright-request) with a WebDriver web tool: nothing reads PW_CHANNEL.
    const mixed = gen({ web: ['selenium'], api: ['playwright-request'] });
    expect(browsersOf(resolve(catalog, selection({ web: ['selenium'], api: ['playwright-request'] }))).channelEnv).toBe(false);
    expect(text(mixed, '.env.example')).not.toContain('PW_CHANNEL');
  });

  it('no playwright install in any CI; the container CIs install Google Chrome', () => {
    for (const [ci, { file, vcs }] of Object.entries({ ...CONTAINER_CI, ...HOSTED_CI })) {
      const content = text(gen({ ...SELENIUM, ci: [ci], vcs: [vcs] }), file);
      expect(content, ci).not.toContain('playwright install');
      if (file.endsWith('.yml')) expect(() => parse(content), ci).not.toThrow();
      expect(content.includes(CHROME_DEB), ci).toBe(ci in CONTAINER_CI);
    }
    for (const [ci, { file, vcs }] of Object.entries(CONTAINER_CI)) {
      const content = text(gen({ web: ['playwright-web', 'selenium'], ci: [ci], vcs: [vcs] }), file);
      expect(content, ci).toContain('playwright install --with-deps chromium');
      expect(content, ci).toContain(CHROME_DEB);
      expect(text(gen({ ci: [ci], vcs: [vcs] }), file), ci).not.toContain(CHROME_DEB);
    }
  });
});
