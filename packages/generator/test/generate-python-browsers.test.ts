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

// Plan 9b, stream D: Python 3.15 (R-P33), the pytest plugins of the runner step (R-P34) and the browsers step (R-P37),
// against the real catalog/python.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
});

const selection = (choices: Record<string, string[]>): Selection => ({
  ...PYTHON_DEFAULTS,
  choices: { ...PYTHON_DEFAULTS.choices, ...choices },
});
const gen = (choices: Record<string, string[]>): FileTree => generate(resolve(catalog, selection(choices)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const envPy = (tree: FileTree): string => text(tree, [...tree.keys()].find((path) => path.endsWith('/config/env.py'))!);
const issueCodes = (choices: Record<string, string[]>): string[] => validateSelection(catalog, selection(choices)).map((i) => i.code);
/** The `addopts` list of pyproject.toml, one entry per line. */
const addopts = (tree: FileTree): string[] => {
  const block = /^addopts = \[\n([\s\S]*?)^\]/m.exec(text(tree, 'pyproject.toml'));
  if (block === null) throw new Error('no addopts');
  return block[1]!
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('"'))
    .map((line) => line.replace(/^"|",$/g, ''));
};

describe('Python 3.15 (R-P33)', () => {
  it('is offered next to 3.12-3.14, and 3.14 stays the default', () => {
    const build = catalog.options.filter((o) => o.step === 'build').map((o) => o.id);
    expect(build).toEqual(['python-312', 'python-313', 'python-314', 'python-315']);
    expect(catalog.options.find((o) => o.id === 'python-315')!.default).not.toBe(true);
    expect(catalog.options.find((o) => o.id === 'python-314')!.default).toBe(true);
  });

  it('requires-python, .python-version, Ruff and mypy target 3.15', () => {
    const tree = gen({ build: ['python-315'], quality: ['ruff', 'mypy'] });
    const pyproject = text(tree, 'pyproject.toml');
    expect(text(tree, '.python-version')).toBe('3.15\n');
    expect(pyproject).toContain('requires-python = ">=3.15"');
    expect(pyproject).toContain('target-version = "py315"');
    expect(pyproject).toContain('python_version = "3.15"');
    expect(text(tree, 'README.md')).toContain('Test automation framework on Python 3.15 with pytest 9.2.0');
  });
});

describe('pytest plugins of the runner step (R-P34)', () => {
  const PLUGINS = { 'pytest-xdist': '3.9.0', 'pytest-rerunfailures': '16.7.0', 'pytest-timeout': '2.4.0' };

  it('the step is multi-select; pytest is required and the default; each plugin needs pytest', () => {
    const step = catalog.steps.find((s) => s.id === 'runner')!;
    expect(step).toMatchObject({ select: 'multi', required: true });
    const runner = catalog.options.filter((o) => o.step === 'runner');
    expect(runner.map((o) => o.id).sort()).toEqual(['pytest', 'pytest-rerunfailures', 'pytest-timeout', 'pytest-xdist']);
    expect(runner.filter((o) => o.default === true).map((o) => o.id)).toEqual(['pytest']);
    for (const id of Object.keys(PLUGINS)) {
      expect(catalog.options.find((o) => o.id === id)!.constraints).toEqual([
        expect.objectContaining({ type: 'requiresAnyOf', options: ['pytest'], fixStep: 'runner' }),
      ]);
      expect(issueCodes({ runner: [id] })).toContain('SELECTED_DISABLED');
      expect(issueCodes({ runner: ['pytest', id] })).toEqual([]);
    }
  });

  it('each plugin pins its package as a dev dependency', () => {
    const pyproject = text(gen({ runner: ['pytest', ...Object.keys(PLUGINS)] }), 'pyproject.toml');
    for (const [name, version] of Object.entries(PLUGINS)) expect(pyproject).toContain(`    "${name}==${version}",`);
  });

  it('pytest-xdist runs the tests on one worker per CPU; pytest-rerunfailures retries a failure twice', () => {
    expect(addopts(gen({ runner: ['pytest', 'pytest-xdist'] }))).toContain('--numprocesses=auto');
    const reruns = addopts(gen({ runner: ['pytest', 'pytest-rerunfailures'] }));
    expect(reruns).toContain('--reruns=2');
    expect(reruns).toContain('--reruns-delay=1');
  });

  it('pytest-timeout sets a per-test timeout in [tool.pytest.ini_options]', () => {
    const pyproject = text(gen({ runner: ['pytest', 'pytest-timeout'] }), 'pyproject.toml');
    const ini = pyproject.slice(pyproject.indexOf('[tool.pytest.ini_options]'));
    expect(ini).toMatch(/^timeout = 120$/m);
  });

  it('without a plugin, pyproject.toml has none of their settings', () => {
    const pyproject = text(gen({}), 'pyproject.toml');
    for (const word of ['numprocesses', 'reruns', 'timeout', 'xdist']) expect(pyproject).not.toContain(word);
  });

  it('the README explains how to switch each plugin off for one run', () => {
    const readme = text(gen({ runner: ['pytest', ...Object.keys(PLUGINS)] }), 'README.md');
    for (const flag of ['-n 0', '--reruns 0', '--timeout 0']) expect(readme).toContain(flag);
    expect(text(gen({}), 'README.md')).not.toContain('--reruns 0');
  });

  // Verified by running each command in a generated project (QA of stream D): rerunfailures stops with "--reruns
  // incompatible with --pdb", xdist runs in-process under --pdb by itself, pytest-playwright refuses
  // --playwright-debug=cli with -n 0, -p no:xdist alone rejects --numprocesses=auto, an Inspector pause counts towards
  // the timeout.
  it('the README gives a working debug command for each plugin combination', () => {
    const readme = (...plugins: string[]): string => text(gen({ runner: ['pytest', ...plugins] }), 'README.md');
    const all = readme('pytest-xdist', 'pytest-rerunfailures', 'pytest-timeout');
    expect(all).toContain('`uv run pytest --pdb --reruns 0`');
    expect(all).toContain('\nPWDEBUG=1 uv run pytest -n 0 --timeout 0\n');
    expect(all).toContain("\n$env:PWDEBUG = '1'; uv run pytest -n 0 --timeout 0\n");
    expect(all).toContain('`uv run pytest -s -p no:xdist -o addopts="" --timeout 0 --playwright-debug=cli -k <test>`');
    expect(all).not.toMatch(/turns (them|the retries) off itself|--pdb is disabled|which `--pdb` and `-s` need/);
    const xdist = readme('pytest-xdist');
    expect(xdist).toContain('`uv run pytest --pdb`');
    expect(xdist).toContain('`uv run pytest -s -n 0`');
    expect(xdist).toContain('\nPWDEBUG=1 uv run pytest -n 0\n');
    expect(xdist).toContain('`uv run pytest -s -p no:xdist -o addopts="" --playwright-debug=cli -k <test>`');
    const reruns = readme('pytest-rerunfailures');
    expect(reruns).toContain('`uv run pytest --pdb --reruns 0`');
    expect(reruns).toContain('\nPWDEBUG=1 uv run pytest\n');
    expect(reruns).not.toContain('-n 0');
    const timeout = readme('pytest-timeout');
    expect(timeout).toContain('`uv run pytest --pdb`');
    expect(timeout).toContain('\nPWDEBUG=1 uv run pytest --timeout 0\n');
    expect(timeout).toContain("\n$env:PWDEBUG = '1'; uv run pytest --timeout 0\n");
    const pyproject = text(gen({ runner: ['pytest', 'pytest-xdist', 'pytest-rerunfailures'] }), 'pyproject.toml');
    expect(pyproject).not.toContain('(for -s, --pdb)');
    expect(pyproject).toContain('--pdb needs it');
  });

  it('the catalog texts of the plugins do not claim --pdb works with reruns or is disabled by xdist', () => {
    const details = (id: string): string => {
      const option = catalog.options.find((o) => o.id === id)!;
      return `${option.details.en}\n${option.details.uk}`;
    };
    expect(details('pytest-rerunfailures')).not.toMatch(/turns the retries off itself|сам вимикає повтори/);
    expect(details('pytest-rerunfailures')).toContain('--reruns incompatible with --pdb');
    expect(details('pytest-xdist')).not.toMatch(/--pdb is disabled|--pdb вимкнено/);
    expect(details('pytest-xdist')).toContain('-p no:xdist -o addopts=""');
    expect(details('pytest-timeout')).toContain('PWDEBUG=1');
    expect(details('edge')).not.toMatch(/root CI images|кореневі образи/);
  });

  it('the README says a test over the limit is rerun, each time for the full timeout', () => {
    const readme = (...plugins: string[]): string => text(gen({ runner: ['pytest', ...plugins] }), 'README.md');
    const phrase = 'a test over the limit runs up to 2 more times';
    expect(readme('pytest-timeout', 'pytest-rerunfailures')).toContain(phrase);
    expect(readme('pytest-timeout', 'pytest-rerunfailures', 'pytest-xdist')).toContain(phrase);
    expect(readme('pytest-timeout', 'pytest-rerunfailures', 'pytest-xdist')).toContain('pytest-xdist reschedules the crashed test');
    expect(readme('pytest-timeout')).not.toContain(phrase);
  });
});

describe('browsers step (R-P37)', () => {
  it('offers chrome, edge, firefox and webkit after Web UI, none by default, each needing Playwright web', () => {
    const step = catalog.steps.find((s) => s.id === 'browsers')!;
    expect(step).toMatchObject({ order: 5, select: 'multi', required: false });
    const options = catalog.options.filter((o) => o.step === 'browsers');
    expect(options.map((o) => o.id)).toEqual(['chrome', 'edge', 'firefox', 'webkit']);
    for (const option of options) {
      expect(option.default).not.toBe(true);
      expect(option.constraints).toEqual([
        expect.objectContaining({ type: 'requiresAnyOf', options: ['playwright-web'], fixStep: 'web' }),
      ]);
    }
    expect(issueCodes({ web: [], browsers: ['firefox'] })).toContain('SELECTED_DISABLED');
  });

  it('none chosen: the 9a conftest.py (Chromium, PW_CHANNEL) and the 9a CI install line', () => {
    const tree = gen({});
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).not.toContain('BROWSERS');
    expect(conftest).toContain('"channel": settings.browser_channel}');
    expect(text(tree, '.github/workflows/tests.yml')).toContain('run: uv run playwright install --with-deps chromium\n');
    expect(browsersOf(resolve(catalog, selection({})))).toMatchObject({ chosen: false, targets: [], install: 'chromium' });
  });

  it('chosen: a BROWSERS table in conftest.py from the generator table, used by browser_type and the channel', () => {
    const conftest = text(gen({ browsers: ['chrome', 'edge', 'firefox', 'webkit'] }), 'tests/conftest.py');
    expect(conftest).toContain(
      [
        'BROWSERS: dict[str, tuple[str, str | None]] = {',
        '    "chromium": ("chromium", settings.browser_channel),',
        '    "edge": ("chromium", "msedge"),',
        '    "firefox": ("firefox", None),',
        '    "webkit": ("webkit", None),',
        '}',
      ].join('\n'),
    );
    expect(conftest).toContain('        config.option.browser = list(BROWSERS)\n');
    expect(conftest).toContain('def browser_type(playwright: Playwright, browser_name: str) -> BrowserType:');
    expect(conftest).toContain('def browser_type_launch_args(browser_type_launch_args: dict[str, Any], browser_name: str)');
    expect(conftest).toContain('from playwright.sync_api import APIRequestContext, BrowserType, Playwright\n');
    expect(conftest).not.toContain('"channel": settings.browser_channel}');
  });

  it('only the chosen browsers are in the table, in catalog order', () => {
    const conftest = text(gen({ browsers: ['firefox', 'edge'] }), 'tests/conftest.py');
    expect(conftest).toContain('    "edge": ("chromium", "msedge"),\n    "firefox": ("firefox", None),\n}');
    expect(conftest).not.toContain('"chromium": (');
    expect(text(gen({ api: [], browsers: ['webkit'] }), 'tests/conftest.py')).toContain(
      'from playwright.sync_api import BrowserType, Playwright\n',
    );
  });

  it('the CI images install the chosen browsers, Edge last; Jenkins and TeamCity download all but Edge', () => {
    const ci = (browsers: string[], vcs: string, option: string, file: string): string =>
      text(gen({ browsers, vcs: [vcs], ci: [option] }), file);
    const all = ['chrome', 'edge', 'firefox', 'webkit'];
    // GitHub Actions (fix round 1, decision a): the hosted runner has Edge too, so msedge is installed only where it is missing.
    expect(ci(all, 'github', 'github-actions', '.github/workflows/tests.yml')).toContain(
      'run: |\n          uv run playwright install --with-deps chromium firefox webkit\n' +
        '          command -v microsoft-edge-stable >/dev/null || uv run playwright install --with-deps msedge\n',
    );
    expect(ci(all, 'gitlab', 'gitlab-ci', '.gitlab-ci.yml')).toContain('- uv run playwright install --with-deps chromium firefox webkit msedge\n');
    // Azure Pipelines (R-6): the hosted image has Edge, so msedge is installed only where it is missing.
    const azure = ci(all, 'azure-repos', 'azure-pipelines', 'azure-pipelines.yml');
    expect(azure).toContain('bash: uv run playwright install --with-deps chromium firefox webkit\n');
    expect(azure).toContain('bash: command -v microsoft-edge-stable >/dev/null || uv run playwright install --with-deps msedge\n');
    expect(ci(['edge'], 'azure-repos', 'azure-pipelines', 'azure-pipelines.yml')).not.toMatch(/install --with-deps (?!msedge)/);
    expect(ci(all, 'github', 'circleci', '.circleci/config.yml')).toContain(
      'command: uv run playwright install --with-deps chromium firefox webkit msedge\n',
    );
    expect(ci(all, 'bitbucket', 'bitbucket-pipelines', 'bitbucket-pipelines.yml').split('install --with-deps chromium firefox webkit msedge\n')).toHaveLength(3);
    const jenkins = ci(all, 'github', 'jenkins', 'Jenkinsfile');
    expect(jenkins).toContain("sh '.uv/bin/uv run playwright install chromium firefox webkit'");
    expect(jenkins).toContain('playwright install-deps chromium firefox webkit`');
    expect(jenkins).toContain('playwright install msedge` once');
    const teamcity = ci(all, 'github', 'teamcity', '.teamcity/settings.kts');
    expect(teamcity).toContain('.uv/bin/uv run playwright install chromium firefox webkit\n');
    expect(teamcity).toContain('playwright install msedge` once');
    const edgeOnly = ci(['edge'], 'github', 'jenkins', 'Jenkinsfile');
    expect(edgeOnly).not.toContain("playwright install'");
    expect(edgeOnly).not.toMatch(/playwright install (chromium|firefox|webkit)/);
    expect(edgeOnly).toContain('playwright install msedge` once');
    expect(ci(['edge'], 'github', 'teamcity', '.teamcity/settings.kts')).not.toMatch(/uv run playwright install/);
    for (const [vcs, option, file] of [
      ['github', 'github-actions', '.github/workflows/tests.yml'],
      ['gitlab', 'gitlab-ci', '.gitlab-ci.yml'],
      ['azure-repos', 'azure-pipelines', 'azure-pipelines.yml'],
      ['github', 'circleci', '.circleci/config.yml'],
      ['bitbucket', 'bitbucket-pipelines', 'bitbucket-pipelines.yml'],
    ] as const) {
      expect(() => parse(ci(all, vcs, option, file))).not.toThrow();
    }
  });

  it('the README and the tutorials name the browsers and how to run one', () => {
    const tree = gen({ browsers: ['chrome', 'edge'], learning: ['tutorial-en'] });
    const readme = text(tree, 'README.md');
    expect(readme).toContain('**The browsers of the web tests: Chromium and Microsoft Edge.**');
    expect(readme).toContain('uv run playwright install chromium\n');
    expect(readme).toContain('-k edge');
    expect(readme).not.toContain('**A Chromium-based browser**');
    expect(text(tree, 'TUTORIAL.md')).toContain('The web tests run in every browser chosen for the project: Chromium and Microsoft Edge.');
    expect(text(gen({ browsers: ['firefox', 'webkit'], learning: ['tutorial-uk'] }), 'TUTORIAL.md')).toContain(
      'Вебтести запускаються в кожному браузері, обраному для проєкту: Firefox і WebKit.',
    );
  });

  it('QI3: with one browser the README speaks of that browser in the singular', () => {
    const one = text(gen({ browsers: ['firefox'] }), 'README.md');
    expect(one).toContain('- **The browser of the web tests: Firefox.** Every web test runs in it:\n');
    expect(one).not.toContain('each of them');
    expect(text(gen({ browsers: ['chrome', 'edge'] }), 'README.md')).toContain(
      '- **The browsers of the web tests: Chromium and Microsoft Edge.** Every web test runs in each of them:\n',
    );
  });
  it('PW_CHANNEL is documented and read only where a chromium entry uses it', () => {
    for (const browsers of [['edge'], ['firefox'], ['webkit'], ['edge', 'firefox']]) {
      const tree = gen({ browsers });
      expect(text(tree, '.env.example')).not.toContain('PW_CHANNEL');
      expect(text(tree, 'README.md')).not.toContain('PW_CHANNEL');
      expect(envPy(tree)).not.toMatch(/PW_CHANNEL|browser_channel/);
      expect(text(tree, 'tests/conftest.py')).not.toContain('browser_channel');
    }
    const chrome = gen({ browsers: ['chrome', 'firefox'] });
    expect(text(chrome, '.env.example')).toContain('PW_CHANNEL=');
    expect(envPy(chrome)).toContain('browser_channel=_read("PW_CHANNEL") or None,');
  });

  it('PW_CHANNEL is nowhere in a project without Playwright web (API only), single and multi', () => {
    for (const structure of ['single', 'multi'] as const) {
      const choices = { web: [], learning: ['tutorial-en'], quality: ['ruff', 'mypy'] };
      const tree = generate(resolve(catalog, { ...selection(choices), structure }), TEMPLATES, META);
      const mentions = [...tree.keys()].filter((path) => /PW_CHANNEL|browser_channel/.test(text(tree, path)));
      expect(mentions, structure).toEqual([]);
    }
    expect(browsersOf(resolve(catalog, selection({ web: [] })))).toMatchObject({ channelEnv: false, channelEnvName: '' });
    expect(browsersOf(resolve(catalog, selection({})))).toMatchObject({ channelEnv: true, channelEnvName: 'chromium' });
  });

  it('an explicit --browser-channel wins over PW_CHANNEL for the chromium entry only', () => {
    const conftest = text(gen({ browsers: ['chrome', 'edge'] }), 'tests/conftest.py');
    expect(conftest).toContain('    if browser_name == "chromium":\n');
    expect(conftest).toContain('        channel = browser_type_launch_args.get("channel", channel)\n');
    expect(text(gen({ browsers: ['edge'] }), 'tests/conftest.py')).not.toContain('browser_type_launch_args.get(');
  });

  // pytest-playwright 0.10.0 puts --browser-channel into its browser_type_launch_args for every browser.
  it('every entry launches with its own channel only: --browser-channel never reaches Edge, Firefox or WebKit', () => {
    for (const browsers of [['edge', 'firefox', 'webkit'], ['chrome', 'edge', 'firefox', 'webkit']]) {
      const conftest = text(gen({ browsers }), 'tests/conftest.py');
      expect(conftest).toContain(
        '    launch_args = {key: value for key, value in browser_type_launch_args.items() if key != "channel"}\n' +
          '    return launch_args if channel is None else {**launch_args, "channel": channel}\n',
      );
      expect(conftest).not.toContain('    if channel is None:\n        return browser_type_launch_args\n');
    }
  });

  // pytest-playwright 0.10.0 knows only chromium, firefox and webkit: is_chromium compares the id, and
  // only_browser("edge") fails in its _get_skiplist (list.remove).
  it('is_chromium/is_firefox/is_webkit and the browser markers follow the BROWSERS table', () => {
    const tree = gen({ browsers: ['chrome', 'edge'] });
    const conftest = text(tree, 'tests/conftest.py');
    for (const engine of ['chromium', 'firefox', 'webkit']) {
      expect(conftest).toContain(`def is_${engine}(browser_name: str) -> bool:\n`);
      expect(conftest).toContain(`    return _engine(browser_name) == "${engine}"\n`);
    }
    expect(conftest).toContain('def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:\n');
    expect(conftest).toContain('item.add_marker(pytest.mark.skip(reason=f"skipped for this browser: {name}"))');
    expect(conftest).toContain('item.add_marker(pytest.mark.only_browser(_engine(name)), append=False)');
    expect(text(tree, 'README.md')).toContain('`@pytest.mark.only_browser("edge")`');
    const edge = catalog.options.find((o) => o.id === 'edge')!;
    expect(edge.details.en).toContain('only_browser("edge")');
    expect(edge.details.uk).toContain('only_browser("edge")');
    expect(text(gen({}), 'tests/conftest.py')).not.toMatch(/is_chromium|pytest_collection_modifyitems|_engine/);
  });

  it('browsersOf rejects a browser the Python generator does not know', () => {
    const resolved = resolve(catalog, selection({ browsers: ['chrome'] }));
    const option = resolved.options.find(({ option }) => option.id === 'chrome')!;
    const unknown = { ...resolved, options: [...resolved.options, { ...option, option: { ...option.option, id: 'opera' } }] };
    expect(() => browsersOf(unknown)).toThrow(/"opera"/);
  });
});
