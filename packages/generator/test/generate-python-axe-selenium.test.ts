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
    expect(test).toContain(`from ${PKG}.pages.webdriver_a11y import (\n    AXE_VERSION,\n    AccessibilityChecker,\n    blocking,\n)`);
    expect(test).toContain(`from ${PKG}.pages.selenium.login_page import LoginPage`);
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(3);
    expect(test).toContain('    driver.execute_script(PLANTED_AXE, AXE_VERSION)\n    driver.execute_script(IMAGE_WITHOUT_ALT)\n');
    expect(test).toContain('    assert "image-alt" in found\n    assert "planted-by-the-page" not in found\n');
    expect(test).toContain('    driver.execute_script(ACCESSOR_AXE)\n\n    with pytest.raises(RuntimeError, match="accessor or read-only"):\n');
    expect(test).toContain('        with pytest.raises(RuntimeError, match="Object.prototype has accessors"):\n');
    expect(test).toContain('    finally:\n        driver.execute_script("delete Object.prototype.version;")\n');
    expect(test.match(/@pytest\.mark\.a11y/g)).toHaveLength(2);
    expect(test).toContain('scan(f"selenium-login-smoke-{settings.browser}")');
    expect(tree.has('tests/web/test_accessibility_seleniumbase.py')).toBe(false);
    expect(tree.has('tests/web/test_accessibility.py')).toBe(false);
    expect(tree.has(`src/${PKG}/pages/a11y.py`)).toBe(false);
  });

  it('SeleniumBase: the checker scans the driver of the sb fixture, narrowed from Optional for Pyright', () => {
    const tree = gen({ ...SELENIUMBASE, quality: ['ruff', 'mypy', 'deptry'] });
    const test = text(tree, 'tests/web/test_accessibility_seleniumbase.py');
    expect(test).toContain('    assert sb.driver is not None\n    driver: ScriptDriver = sb.driver\n    return AccessibilityChecker(driver)\n');
    expect(test).not.toContain('AccessibilityChecker(sb.driver)');
    expect(test.match(/checker\(sb\)\.scan\(/g)).toHaveLength(6);
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(3);
    expect(test).toContain('    sb.execute_script(PLANTED_AXE, AXE_VERSION)\n    sb.execute_script(IMAGE_WITHOUT_ALT)\n');
    expect(test).toContain('    sb.execute_script(ACCESSOR_AXE)\n\n    with pytest.raises(RuntimeError, match="accessor or read-only"):\n');
    expect(test).toContain('    finally:\n        sb.execute_script("delete Object.prototype.version;")\n');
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
    expect(text(tree, test!)).toContain(`from ${PKG}_ui.pages.webdriver_a11y import (\n    AXE_VERSION,\n    AccessibilityChecker,\n    blocking,\n)`);
  });

  it('every scan runs the verified axe-core in a scope of its own, never window.axe of the page, on the top document only', () => {
    const checker = text(gen(SELENIUM), CHECKER);
    expect(checker).toContain('const [expected, options, htmlLimit, done] = arguments;');
    expect(checker).toContain('  axeCore = (function (module, exports, define) {\n/* the verified axe.min.js */\n;\n    return module.exports;\n  })({ exports: {} }, undefined, undefined);\n');
    expect(checker).toContain('const version = data("version");\nconst run = data("run");\n');
    expect(checker).toContain('return found !== undefined && !accessor(found) && found.writable ? found.value : undefined;');
    expect(checker).toContain('run of the vendored axe-core is not its own function: a script of the page replaced it');
    expect(checker).toContain('Reflect.apply(run, axeCore, [document, options]).then(');
    // The page gets its window.axe back before the run: its scripts cannot reach the vendored copy while axe-core runs.
    expect(checker).toContain('const previous = Object.getOwnPropertyDescriptor(window, "axe");\nlet axeCore;\n');
    expect(checker).toContain('if (previous === undefined) {\n  delete window.axe;\n} else {\n  window.axe = previous.value;\n}\nif (window.axe === axeCore) {\n');
    expect(checker.indexOf('  delete window.axe;')).toBeGreaterThan(checker.indexOf('if (typeof run !== "function") {'));
    expect(checker.indexOf('  delete window.axe;')).toBeLessThan(checker.indexOf('Reflect.apply(run, axeCore'));
    expect(checker).toContain('    return _RUN_AXE.replace(_AXE_SOURCE_SLOT, _axe_source(), 1)\n');
    expect(checker).toContain('self.driver.execute_async_script(script, AXE_VERSION, AXE_OPTIONS, HTML_LIMIT)');
    // The only window.axe left is in the docstrings: no script reads it.
    expect(checker).not.toMatch(/window\.axe\.|window\.axe &&|_inject|execute_script\(_axe_source/);
    expect(checker).toContain('AXE_OPTIONS = {"runOnly": {"type": "tag", "values": WCAG_TAGS}, "resultTypes": ["violations"], "iframes": False}');
    expect(checker).toContain('an editor or git changed its line endings or trailing whitespace');
  });

  it('fails the scan when a script of the page could intercept the vendored axe-core while it loads', () => {
    const checker = text(gen(SELENIUM), CHECKER);
    expect(checker).toContain('for (let target = window; target !== null; target = Object.getPrototypeOf(target)) {\n  const found = Object.getOwnPropertyDescriptor(target, "axe");\n  if (found !== undefined && (accessor(found) || !found.writable)) {');
    expect(checker).toContain('(key) => key !== "__proto__" && accessor(Object.getOwnPropertyDescriptor(Object.prototype, key)),');
    expect(checker).toContain('they could intercept the vendored axe-core');
    // Both checks come before the vendored script, which sets window.axe and axe.version as it loads.
    expect(checker.indexOf('Reflect.ownKeys(Object.prototype)')).toBeLessThan(checker.indexOf('/* the verified axe.min.js */\n;'));
  });

  it('the report name is a file name, checked before the scan: no path out of the reports directory', () => {
    const checker = text(gen(SELENIUM), CHECKER);
    expect(checker).toContain('REPORT_NAME = re.compile(r"[\\w.-]{1,200}")');
    expect(checker).toContain('        if not REPORT_NAME.fullmatch(name) or not name.strip(".") or len(name.encode("utf-8")) > REPORT_NAME_BYTES:\n            raise ValueError(');
    expect(checker).toContain('REPORT_NAME_BYTES = 200\n');
    expect(checker.indexOf('REPORT_NAME.fullmatch(name)')).toBeLessThan(checker.indexOf('self.driver.execute_async_script('));
  });
  it('the browser returns a small payload; the report keeps the URL and the version; timeouts and navigations are named', () => {
    const checker = text(gen(SELENIUM), CHECKER);
    for (const field of ['id: rule.id', 'impact: rule.impact', 'help: rule.help', 'helpUrl: rule.helpUrl', 'target: node.target', 'html: short(node.html)', 'failureSummary: node.failureSummary']) {
      expect(checker, field).toContain(field);
    }
    expect(checker).not.toContain('violations: results.violations }');
    expect(checker).toContain('HTML_LIMIT = 300');
    expect(checker).toContain('report = {"url": _shown(result.get("url") or url), "axe_version": AXE_VERSION, "violations": violations}');
    expect(checker).toContain('    netloc = host if parts.port is None else f"{host}:{parts.port}"\n    return parts._replace(netloc=netloc, query="", fragment="").geturl()\n');
    expect(checker).toContain('    if ":" in host:\n        host = f"[{host}]"\n');
    expect(checker).toContain('raise RuntimeError(f"axe-core failed on {_shown(url)}: {result[\'error\']}")');
    expect(checker).toContain('from {_shown(url)} to {_shown(now)}');
    // On the error path the driver may be gone: asking it again must not replace the error of the scan.
    expect(checker).toContain('            moved = _unless_failing(lambda: self._moved_from(url))\n');
    expect(checker).toContain('            hint = _unless_failing(self._timeout_hint) if _is_timeout(error) else None\n');
    expect(checker).toContain('" >> ".join(part)');
    expect(checker).toContain('kind.__name__ in ("TimeoutException", "ScriptTimeoutException")');
    expect(checker).toContain('driver.set_script_timeout(120)');
    expect(checker).toContain('the page navigated during the axe scan');
    expect(checker).not.toMatch(/^(from|import) selenium/m);
  });

  it('a browser-free smoke test checks the report with a fake WebDriver, with the examples only', () => {
    const test = text(gen(SELENIUM), 'tests/web/test_accessibility_report.py');
    expect(test).toContain(`from ${PKG}.pages.webdriver_a11y import (\n    AXE_SCRIPT,\n    AXE_VERSION,\n    AccessibilityChecker,\n    blocking,\n)`);
    expect(test.match(/@pytest\.mark\.smoke/g)).toHaveLength(9);
    expect(test).toContain('    changed.write_bytes(AXE_SCRIPT.read_bytes() + b"\\n")\n');
    expect(test).toContain('    finally:\n        webdriver_a11y._axe_source.cache_clear()\n        webdriver_a11y._run_axe_script.cache_clear()\n    assert driver.scans == []\n');
    expect(test).toContain('    with pytest.raises(TimeoutException, match="script timeout"):\n');
    expect(test).toContain('PAGE_WITH_TOKEN = f"{PAGE}?token=secret#state"');
    expect(test).toContain('    page = "http://u:secret@127.0.0.1:8080/page"\n');
    expect(test).toContain('    assert "secret" not in str(failed.value)\n');
    expect(test).toContain('vendored in script and args[0] == AXE_VERSION');
    expect(test).toContain('paths = ["../escape", "sub/dir", "sub\\\\dir", "C:report", "..", ""]');
    expect(test).toContain('not_on_windows = ["a*b", "a?b", \'a"b\', "a<b>", "a|b", "a\\tb"]');
    expect(test).toContain('too_long = ["x" * 201, "я" * 120]');
    expect(test).toContain('    assert driver.scans == []\n');
    expect(test).not.toContain('@pytest.mark.a11y');
    expect(gen(SELENIUM, {}, { includeExamples: false }).has('tests/web/test_accessibility_report.py')).toBe(false);
    const multi = gen(SELENIUMBASE, { structure: 'multi' });
    expect([...multi.keys()].find((path) => path.endsWith('/test_accessibility_report.py'))).toMatch(/^tests\/ui-tests\//);
  });

  it('.editorconfig and .gitattributes leave vendor/ as published, only with axe-selenium', () => {
    const tree = gen(SELENIUM);
    const plain = gen({ web: ['selenium'], api: ['requests'] });
    const editorconfig = text(tree, '.editorconfig');
    expect(editorconfig.startsWith(text(plain, '.editorconfig'))).toBe(true);
    expect(editorconfig).toContain('\n[vendor/**]\ncharset = unset\nend_of_line = unset\ninsert_final_newline = unset\ntrim_trailing_whitespace = false\n');
    expect(text(plain, '.editorconfig')).not.toContain('vendor');
    const gitattributes = text(tree, '.gitattributes');
    expect(gitattributes.startsWith(text(plain, '.gitattributes'))).toBe(true);
    expect(gitattributes).toMatch(/\nvendor\/\*\* -text\nvendor\/axe-core\/axe\.min\.js -diff\n$/);
    expect(text(plain, '.gitattributes')).not.toContain('vendor');
  });

  it('vendor/axe-core/README.md gives the provenance and the update; Renovate tracks AXE_VERSION in its own pull request', () => {
    const readme = text(gen(SELENIUM), 'vendor/axe-core/README.md');
    for (const fact of [
      'https://registry.npmjs.org/axe-core/-/axe-core-4.14.1.tgz',
      'sha512-FHfa+lmNjQZfJz1q8wKqIDwC6DExcHt/pkjNQb09a3NPjCKg2rhu5qb2S4r76ASyFNNtuFooJpZe37OgudVGtQ==',
      AXE_SHA256,
      `\`src/${PKG}/pages/webdriver_a11y.py\``,
    ]) expect(readme, fact).toContain(fact);
    expect(readme).not.toContain('Renovate');
    const multiReadme = text(gen(SELENIUM, { structure: 'multi' }), 'vendor/axe-core/README.md');
    expect(multiReadme).toContain(`\`framework/framework-ui/src/${PKG}_ui/pages/webdriver_a11y.py\``);

    const renovated = gen({ ...SELENIUM, quality: ['renovate'] });
    expect(text(renovated, 'vendor/axe-core/README.md')).toContain('With Renovate, a pull request bumps `AXE_VERSION` only');
    const config = JSON.parse(text(renovated, 'renovate.json')) as { customManagers: unknown[]; packageRules: Record<string, unknown>[] };
    expect(config.customManagers).toEqual([
      {
        customType: 'regex',
        managerFilePatterns: ['**/pages/webdriver_a11y.py'],
        matchStrings: ['AXE_VERSION = "(?<currentValue>[^"]+)"'],
        depNameTemplate: 'axe-core',
        datasourceTemplate: 'npm',
        versioningTemplate: 'npm',
      },
    ]);
    expect(new RegExp('AXE_VERSION = "(?<currentValue>[^"]+)"').exec(text(renovated, CHECKER))?.groups?.['currentValue']).toBe('4.14.1');
    expect(config.packageRules[0]).toMatchObject({ groupName: 'test stack (minor and patch)', matchDepNames: ['!axe-core'] });
    expect(config.packageRules[1]).toMatchObject({ matchDepNames: ['axe-core'], matchManagers: ['custom.regex'] });
    const plain = JSON.parse(text(gen({ web: ['selenium'], api: ['requests'], quality: ['renovate'] }), 'renovate.json')) as Record<string, unknown>;
    expect(plain).not.toHaveProperty('customManagers');
    expect(JSON.stringify(plain)).not.toContain('axe');
  });

  it('README: the multi paths of the checker and the examples, and the smoke check of axe-core', () => {
    const readme = text(gen(SELENIUMBASE, { structure: 'multi' }), 'README.md');
    expect(readme).toContain(`\`framework/framework-ui/src/${PKG}_ui/pages/webdriver_a11y.py\``);
    expect(readme).toMatch(/`tests\/ui-tests\/[a-z_]+\/test_accessibility_seleniumbase\.py`/);
    expect(readme).toMatch(/`tests\/ui-tests\/[a-z_]+\/test_accessibility_report\.py`/);
    expect(readme).not.toContain('`tests/web/test_accessibility');
    expect(readme).not.toContain(`src/${PKG}/pages/webdriver_a11y.py`);
    expect(readme).toContain('the axe-core smoke checks of the login page run axe-core in the browser');
    expect(readme).toContain('`iframes: false`');
    expect(text(gen({ web: ['selenium'], api: ['requests'] }), 'README.md')).not.toContain('axe-core smoke checks');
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
    expect(readme).toContain('Examples:\n  `tests/web/test_accessibility_selenium.py`\n  (smoke tests plant a `window.axe` in the page to show it is not used, and hooks that could intercept axe-core to show\n  they fail the scan); `tests/web/test_accessibility_report.py` checks the checker with a fake WebDriver in the smoke run.');
    expect(readme).toContain('runs that copy in a scope of its own (an axe-core the page ships does not replace it; the\n  scan fails when a script of the page could intercept that copy while it loads');
    expect(readme).toContain('(`name`: 1 to 200 letters, digits, `_`, `.` or `-`, at most 200 bytes in\n  UTF-8)');
    expect(readme).toContain('(without its user info, query and fragment, which may carry secrets; errors name it the same way)');
    expect(readme).not.toContain('unless the page already runs');
    expect(readme).not.toContain('pages/a11y.py');
    const sonar = text(gen({ ...SELENIUM, quality: ['sonar'] }), 'sonar-project.properties');
    expect(sonar).toMatch(/^sonar\.exclusions=.*,vendor\/\*\*$/m);
    expect(text(gen({ web: ['selenium'], api: ['requests'], quality: ['sonar'] }), 'sonar-project.properties')).not.toContain('vendor/');
  });
});
