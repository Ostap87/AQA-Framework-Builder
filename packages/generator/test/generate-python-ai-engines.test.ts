import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9g (L2): the AI browser engines of the web step, Stagehand and browser-use, against the real catalog/python.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
});

const selection = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): Selection => ({
  ...PYTHON_DEFAULTS,
  ...extra,
  choices: { ...PYTHON_DEFAULTS.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): FileTree =>
  generate(resolve(catalog, selection(choices, extra)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const find = (tree: FileTree, suffix: string): string | undefined => [...tree.keys()].find((path) => path.endsWith(suffix));
const at = (tree: FileTree, suffix: string): string => text(tree, find(tree, suffix) ?? suffix);
const issueCodes = (choices: Record<string, string[]>): string[] =>
  validateSelection(catalog, selection(choices)).map((i) => i.code);
const addopts = (tree: FileTree): string => /^addopts = \[\n([\s\S]*?)^\]/m.exec(text(tree, 'pyproject.toml'))![1]!;
const BASE = { api: ['requests'], quality: ['ruff', 'mypy'], learning: ['tutorial-en'] };
const STAGEHAND = { ...BASE, web: ['stagehand'] };
const BROWSER_USE = { ...BASE, web: ['browser-use'] };
const taggedRunsOf = (id: string): string[] | undefined =>
  catalog.options.find((o) => o.id === id)!.versions.flatMap((v) => v.taggedRuns ?? []);

describe('Stagehand (R-P260)', () => {
  it('pins the Python SDK as a dev dependency and tags its LLM tests as the ai run', () => {
    expect(catalog.options.find((o) => o.id === 'stagehand')!.step).toBe('web');
    expect(taggedRunsOf('stagehand')).toEqual(['ai']);
    const pyproject = text(gen(STAGEHAND), 'pyproject.toml');
    expect(pyproject).toMatch(/"stagehand==\d+\.\d+\.\d+"/);
    expect(addopts(gen(STAGEHAND))).toMatch(/"-m",\n\s+"not ai",/);
    expect(pyproject).toMatch(/"ai: /);
  });

  it('generates the session, the page object and the tests, without Playwright', () => {
    const tree = gen(STAGEHAND);
    for (const suffix of [
      '/pages/stagehand/session.py',
      '/pages/stagehand/login_page.py',
      'tests/web/stagehand/conftest.py',
      'tests/web/stagehand/test_login_stagehand.py',
    ]) {
      expect(find(tree, suffix), suffix).toBeDefined();
    }
    expect(find(tree, '/pages/login_page.py')).toBeUndefined();
    expect(find(tree, 'tests/web/test_login.py')).toBeUndefined();
    expect(text(tree, 'pyproject.toml')).not.toMatch(/"playwright==|pytest-playwright/);
    expect(addopts(tree)).not.toContain('--tracing');
    expect(text(tree, '.github/workflows/tests.yml')).not.toContain('playwright install');
  });

  it('the default run never calls the LLM: only the ai tests ask for the model', () => {
    const test = at(gen(STAGEHAND), 'tests/web/stagehand/test_login_stagehand.py');
    const aiTests = test.split('@pytest.mark.ai').slice(1);
    expect(aiTests.length).toBe(2);
    expect(aiTests.every((t) => t.includes('stagehand_ai_session'))).toBe(true);
    const beforeAi = test.split('@pytest.mark.ai')[0]!;
    expect(beforeAi).not.toContain('stagehand_ai_session');
    expect(beforeAi).toContain('@pytest.mark.smoke');
    expect(at(gen(STAGEHAND), '/pages/stagehand/session.py')).toContain('raise RuntimeError(AI_RUN_HINT)');
  });

  it('the settings, .env.example and the README name the keys, the costs and the ai run', () => {
    const tree = gen(STAGEHAND);
    for (const key of ['STAGEHAND_BROWSER_PATH', 'STAGEHAND_MODEL', 'STAGEHAND_API_KEY']) {
      expect(at(tree, '/config/env.py')).toContain(key);
      expect(text(tree, '.env.example')).toContain(`${key}=`);
    }
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## AI browser tests');
    expect(readme).toContain('uv run pytest -m ai');
    expect(readme).toContain('costs tokens');
    expect(readme).toContain('not the Java library');
    expect(readme).toContain('The CI never runs the `ai` tests');
    expect(text(tree, 'TUTORIAL.md')).toContain('### AI browser tests: costs and keys');
  });

  it('page objects without examples: the session only, no tests', () => {
    const tree = gen(STAGEHAND, { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } });
    expect(find(tree, '/pages/stagehand/session.py')).toBeDefined();
    expect(find(tree, '/pages/stagehand/login_page.py')).toBeUndefined();
    expect(find(tree, 'tests/web/stagehand/test_login_stagehand.py')).toBeUndefined();
  });

  it('can be combined with Playwright web tests', () => {
    expect(issueCodes({ ...BASE, web: ['playwright-web', 'stagehand'] })).toEqual([]);
    const tree = gen({ ...BASE, web: ['playwright-web', 'stagehand'] });
    expect(find(tree, '/pages/login_page.py')).toBeDefined();
    expect(find(tree, '/pages/stagehand/session.py')).toBeDefined();
    expect(addopts(tree)).toContain('--tracing');
  });
});

describe('browser-use (R-P261)', () => {
  it('pins browser-use as a dev dependency and tags the agent tests as the ai run', () => {
    expect(catalog.options.find((o) => o.id === 'browser-use')!.step).toBe('web');
    expect(taggedRunsOf('browser-use')).toEqual(['ai']);
    const tree = gen(BROWSER_USE);
    expect(text(tree, 'pyproject.toml')).toMatch(/"browser-use==\d+\.\d+\.\d+"/);
    expect(addopts(tree)).toMatch(/"-m",\n\s+"not ai",/);
  });

  it('generates the agent helper and its tests; only the ai test runs the agent', () => {
    const tree = gen(BROWSER_USE);
    const agent = at(tree, '/pages/browser_use/agent.py');
    expect(agent).toContain('allowed_domains=');
    expect(agent).toContain('sensitive_data=');
    expect(agent).toContain('ANONYMIZED_TELEMETRY');
    const test = at(tree, 'tests/web/browser_use/test_login_agent.py');
    const [beforeAi, ...aiTests] = test.split('@pytest.mark.ai');
    expect(aiTests.length).toBe(1);
    expect(aiTests[0]).toContain('run_task(');
    expect(beforeAi).not.toContain('run_task(');
    expect(beforeAi).toContain('@pytest.mark.smoke');
    expect(find(tree, '/pages/login_page.py')).toBeUndefined();
    expect(text(tree, 'pyproject.toml')).not.toMatch(/pytest-playwright/);
  });

  it('the settings and .env.example name the LLM keys', () => {
    const tree = gen(BROWSER_USE);
    for (const key of ['BROWSER_AGENT_BROWSER_PATH', 'BROWSER_AGENT_MODEL', 'BROWSER_AGENT_API_KEY']) {
      expect(at(tree, '/config/env.py')).toContain(key);
      expect(text(tree, '.env.example')).toContain(`${key}=`);
    }
    expect(text(tree, 'README.md')).toContain('BROWSER_AGENT_API_KEY');
  });

  it('conflicts with Pydantic of the assertions step and with Stagehand', () => {
    expect(issueCodes({ web: ['browser-use'], assertions: ['pydantic'] })).toContain('SELECTED_DISABLED');
    expect(issueCodes({ web: ['browser-use', 'stagehand'] })).toContain('SELECTED_DISABLED');
  });

  it('multi: places the helper in the ui module and its tests in the ui test module (Poetry)', () => {
    const tree = gen({ ...BROWSER_USE, buildtool: ['poetry'] }, { structure: 'multi' });
    const helper = find(tree, '/pages/browser_use/agent.py')!;
    const test = find(tree, '/browser_use/test_login_agent.py')!;
    expect(helper).toMatch(/ui\/src\/[a-z_]+\/pages\/browser_use\/agent\.py$/);
    expect(test).toMatch(/ui-tests\//);
    expect(text(tree, 'pyproject.toml')).toContain('[tool.poetry');
  });
});

describe('QA L2: the Stagehand session lifecycle and the honest secret wording', () => {
  it('the session closes once, drains the loop, stops its thread, times calls out and refuses calls after close', () => {
    const session = at(gen(STAGEHAND), '/pages/stagehand/session.py');
    expect(session).toContain('if self._closed:');
    expect(session).toContain('await loop.shutdown_asyncgens()');
    expect(session).toContain('await loop.shutdown_default_executor()');
    expect(session).toContain('self._thread.join(');
    expect(session).toContain('def __enter__(self) -> Self:');
    expect(session).toContain('def __exit__(');
    expect(session).toContain('DEFAULT_TIMEOUT = 120.0');
    expect(session).toContain('future.cancel()');
    expect(session).toContain('raise TimeoutError(');
    expect(session).toContain('The Stagehand session is closed');
  });

  it('the default run tests the session lifecycle without a browser or an LLM', () => {
    const tree = gen(STAGEHAND);
    const test = at(tree, 'tests/web/stagehand/test_stagehand_session.py');
    expect(test).not.toContain('@pytest.mark.ai');
    expect(test).not.toContain('.start()');
    for (const name of [
      'test_closing_twice_is_harmless_and_stops_the_loop_thread',
      'test_a_call_after_close_fails_with_a_clear_error',
      'test_a_call_that_outlives_the_timeout_is_cancelled',
      'test_the_session_is_a_context_manager_that_closes_when_start_fails',
    ]) {
      expect(test, name).toContain(`def ${name}(`);
    }
    const bare = gen(STAGEHAND, { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } });
    expect(find(bare, 'tests/web/stagehand/test_stagehand_session.py')).toBeUndefined();
  });

  it('the browser-use ai test reports the agent errors when it fails', () => {
    const test = at(gen(BROWSER_USE), 'tests/web/browser_use/test_login_agent.py');
    expect(test).toContain('history.errors()');
    expect(test).not.toContain('assert history.is_successful(), history.final_result()\n');
  });

  it('README, TUTORIAL, the helpers and the catalog texts say secrets are no sandbox', () => {
    for (const choices of [STAGEHAND, BROWSER_USE]) {
      const tree = gen(choices);
      const readme = text(tree, 'README.md');
      expect(readme).toContain('not a sandbox');
      expect(readme).toContain('test-only credentials');
      expect(readme).not.toMatch(/never sees it|reach the browser, not the LLM/);
      expect(text(tree, 'TUTORIAL.md')).toContain('test-only credentials');
    }
    const ukTree = gen({ ...STAGEHAND, learning: ['tutorial-uk'] });
    expect(text(ukTree, 'TUTORIAL.md')).toContain('тестові облікові дані');
    expect(at(gen(BROWSER_USE), '/pages/browser_use/agent.py')).toContain('not a sandbox');
    expect(at(gen(STAGEHAND), '/pages/stagehand/login_page.py')).toContain('not a sandbox');
    const prose = JSON.stringify(catalog.options.find((o) => o.id === 'browser-use')!.details);
    expect(prose).not.toContain('never sees');
    expect(prose).toContain('not a sandbox');
  });
});

describe('QA L2: the README of the AI engines with the web convention of L1 (R-P275, R-P276)', () => {
  const runOneFile = (tree: FileTree): string => /^Run one file or one test: `uv run pytest ([^`]+)`/m.exec(text(tree, 'README.md'))![1]!;
  const testsLine = (tree: FileTree): string => /^└── tests\/ .*$/m.exec(text(tree, 'README.md'))![0];

  it('"Run one file" names the example of the engine, single and multi, and only with the examples', () => {
    expect(runOneFile(gen(STAGEHAND))).toBe('tests/web/stagehand/test_login_stagehand.py');
    expect(runOneFile(gen(BROWSER_USE))).toBe('tests/web/browser_use/test_login_agent.py');
    for (const choices of [STAGEHAND, BROWSER_USE]) {
      const multi = gen(choices, { structure: 'multi' });
      const path = runOneFile(multi);
      expect(multi.has(path), path).toBe(true);
      const bare = gen(choices, { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } });
      // Without the examples there is no file to name (plan 9f, K1): the line keeps only `pytest -k`.
      expect(text(bare, 'README.md')).toContain('Run one test: `uv run pytest -k "<part of a test name>"`.');
      expect(text(bare, 'README.md')).not.toMatch(/stagehand\/test_|browser_use\/test_/);
    }
    expect(runOneFile(gen({ ...BASE, web: ['playwright-web', 'stagehand'] }))).toBe('tests/web/test_login.py');
  });

  it('the tests tree shows web/ for the AI engines, and pages/ says what is there', () => {
    expect(testsLine(gen(STAGEHAND))).toContain(': web/, api/, test_config.py');
    expect(testsLine(gen(BROWSER_USE))).toContain(': web/, api/, test_config.py');
    expect(text(gen(STAGEHAND), 'README.md')).toMatch(/── pages\/ +Stagehand session and page objects$/m);
    expect(text(gen(BROWSER_USE), 'README.md')).toMatch(/── pages\/ +the browser-use agent helper$/m);
    expect(at(gen(BROWSER_USE), '/pages/__init__.py')).toContain('browser-use agent helper');
    expect(text(gen({ ...STAGEHAND, ci: [] }), 'README.md')).toContain('pytest prints the results in the terminal');
  });

  it('Stagehand goes with Selenium and SeleniumBase, browser-use with Selenium only', () => {
    for (const web of [
      ['stagehand', 'selenium'],
      ['stagehand', 'seleniumbase'],
      ['browser-use', 'selenium'],
    ]) {
      expect(issueCodes({ ...BASE, web }), web.join('+')).toEqual([]);
      const tree = gen({ ...BASE, web });
      const readme = text(tree, 'README.md');
      expect(readme).toContain('## AI browser tests');
      expect(readme).toContain('page objects (locators and actions, no assertions)');
      expect(readme).toContain('`BROWSER`');
      expect(text(tree, 'pyproject.toml')).not.toContain('pytest-playwright');
    }
    expect(issueCodes({ ...BASE, web: ['browser-use', 'seleniumbase'] })).toContain('SELECTED_DISABLED');
  });
});

describe('review L2: the AI engines run untrusted model output (R-P277–R-P279)', () => {
  const optionOf = (id: string) => catalog.options.find((o) => o.id === id)!;
  const pinOf = (id: string, pkg: string): string =>
    optionOf(id).versions.flatMap((v) => v.packages ?? []).find((p) => p.name === pkg)!.version;

  it('RL2-1: README, both tutorials and the catalog say the browser-use model runs Python on the host', () => {
    const tree = gen(BROWSER_USE);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('runs Python that the model writes on this machine');
    expect(readme).toContain('throwaway container or VM');
    expect(readme).not.toContain('opens the pages of the host of `start_url` only');
    expect(readme).toContain('limits navigation only');
    expect(text(tree, 'TUTORIAL.md')).toContain('throwaway container or VM');
    expect(text(gen({ ...BROWSER_USE, learning: ['tutorial-uk'] }), 'TUTORIAL.md')).toContain('одноразовому контейнері чи віртуальній машині');
    const details = optionOf('browser-use').details;
    expect(details.en).toContain('runs Python that the model writes');
    expect(details.uk).toContain('Python, який пише модель');
    expect(text(gen(STAGEHAND), 'README.md')).not.toContain('throwaway container or VM');
  });

  it('RL2-2: the API keys of the settings stay out of repr and equality', () => {
    const stagehand = at(gen(STAGEHAND), '/config/env.py');
    expect(stagehand).toContain('stagehand_api_key: str = field(repr=False, compare=False)');
    expect(stagehand).toContain('from dataclasses import dataclass, field');
    // Plan 9b-fix (R-P346) keeps the password out of repr and equality as well, so every env.py imports `field`.
    expect(stagehand).toContain('password: str = field(repr=False, compare=False)');
    expect(at(gen(BROWSER_USE), '/config/env.py')).toContain('browser_agent_api_key: str = field(repr=False, compare=False)');
    expect(at(gen(BASE), '/config/env.py')).not.toContain('api_key');
  });

  it('RL2-3: the secrets are typed on the origin of the start URL only', () => {
    const tree = gen(BROWSER_USE);
    const agent = at(tree, '/pages/browser_use/agent.py');
    expect(agent).toContain('def sensitive_data_of(');
    expect(agent).toContain('sensitive_data=sensitive_data_of(start_url, secrets)');
    expect(at(tree, 'tests/web/browser_use/test_login_agent.py')).toContain('agent.sensitive_data_of(');
  });

  it('QL2-R-1: the secret origin drops the default port of the scheme and refuses an IPv6 host', () => {
    const tree = gen(BROWSER_USE);
    const agent = at(tree, '/pages/browser_use/agent.py');
    expect(agent).toContain('DEFAULT_PORTS = {"http": 80, "https": 443}');
    expect(agent).toContain('if port is not None and port != DEFAULT_PORTS.get(parts.scheme):');
    expect(agent).toContain('if ":" in parts.hostname:');
    const test = at(tree, 'tests/web/browser_use/test_login_agent.py');
    expect(test).not.toContain('netloc');
    expect(test).toContain('("https://app.example.test:443/login", "https://app.example.test")');
    expect(test).toContain('("https://App.Example.TEST:8443/login", "https://app.example.test:8443")');
    expect(test).toContain('agent.sensitive_data_of("http://[::1]:8080/login"');
  });

  it('RL2-4: the ai tests never rerun and stop within their own timeout', () => {
    const runner = { runner: ['pytest', 'pytest-rerunfailures', 'pytest-timeout'] };
    const agentTest = at(gen({ ...BROWSER_USE, ...runner }), 'tests/web/browser_use/test_login_agent.py');
    const stagehandTest = at(gen({ ...STAGEHAND, ...runner }), 'tests/web/stagehand/test_login_stagehand.py');
    for (const test of [agentTest, stagehandTest]) {
      for (const ai of test.split('@pytest.mark.ai').slice(1)) {
        expect(ai).toMatch(/^\n@pytest\.mark\.flaky\(reruns=0\)\n@pytest\.mark\.timeout\((agent\.)?AI_TEST_TIMEOUT\)\ndef /);
      }
    }
    for (const test of [
      at(gen(BROWSER_USE), 'tests/web/browser_use/test_login_agent.py'),
      at(gen(STAGEHAND), 'tests/web/stagehand/test_login_stagehand.py'),
    ]) {
      expect(test).not.toContain('@pytest.mark.flaky');
      expect(test).not.toContain('@pytest.mark.timeout');
    }
    const agent = at(gen(BROWSER_USE), '/pages/browser_use/agent.py');
    expect(agent).toContain('agent.run_sync(max_steps=max_steps, timeout=timeout)');
    expect(agent).toMatch(/^AGENT_TIMEOUT = 240\.0$/m);
    expect(agent).toMatch(/^AI_TEST_TIMEOUT = 360$/m);
    expect(at(gen(STAGEHAND), '/pages/stagehand/session.py')).toMatch(/^AI_TEST_TIMEOUT = 360$/m);
  });

  it('RL2-5: the container CIs install Google Chrome for Stagehand, not for browser-use alone', () => {
    const files: [string, string, string][] = [
      ['gitlab-ci', '.gitlab-ci.yml', 'gitlab'],
      ['bitbucket-pipelines', 'bitbucket-pipelines.yml', 'bitbucket'],
      ['circleci', '.circleci/config.yml', 'github'],
    ];
    for (const [ci, file, vcs] of files) {
      expect(text(gen({ ...STAGEHAND, vcs: [vcs], ci: [ci] }), file), ci).toContain('google-chrome-stable_current_amd64.deb');
      expect(text(gen({ ...BROWSER_USE, vcs: [vcs], ci: [ci] }), file), ci).not.toContain('google-chrome-stable_current_amd64.deb');
    }
    // QL2-R-2: Stagehand alone needs Chrome only in the full suite; the smoke suite runs without a browser.
    const installs = (choices: Record<string, string[]>, ci: string, file: string, vcs: string): string[] =>
      text(gen({ ...choices, vcs: [vcs], ci: [ci] }), file).split('\n').filter((l) => l.includes('google-chrome-stable_current_amd64.deb'));
    expect(installs(STAGEHAND, 'gitlab-ci', '.gitlab-ci.yml', 'gitlab')).toEqual([
      expect.stringMatching(/^ {4}- if \[ "\$SUITE" = full \]; then curl .*; fi$/),
    ]);
    expect(installs(STAGEHAND, 'bitbucket-pipelines', 'bitbucket-pipelines.yml', 'bitbucket')).toEqual([
      expect.stringMatching(/^ {10}- if \[ "\$\{SUITE:-smoke\}" = full \]; then curl .*; fi$/),
      expect.stringMatching(/^ {12}- curl /),
    ]);
    const circle = text(gen({ ...STAGEHAND, vcs: ['github'], ci: ['circleci'] }), '.circleci/config.yml');
    expect(circle).toContain('      - when:\n          condition:\n            equal: [full, << parameters.suite >>]\n          steps:\n            - run:\n                name: Install Google Chrome\n');
    for (const [ci, file, vcs] of files) {
      for (const line of installs({ ...BASE, web: ['stagehand', 'selenium'] }, ci, file, vcs)) {
        expect(line, ci).toMatch(/^ +(- |command: )curl /);
      }
    }
    const both = text(gen({ ...BASE, web: ['stagehand', 'selenium'], vcs: ['gitlab'], ci: ['gitlab-ci'] }), '.gitlab-ci.yml');
    expect(both.match(/google-chrome-stable_current_amd64\.deb/g)!.length).toBe(1);
    expect(text(gen({ ...STAGEHAND, vcs: ['gitlab'], ci: ['gitlab-ci'] }), 'README.md')).toContain('the container jobs install it from dl.google.com');
  });

  it('RL2-6: browser-use settings are assigned, and the README names its .env lookup', () => {
    const agent = at(gen(BROWSER_USE), '/pages/browser_use/agent.py');
    expect(agent).not.toContain('setdefault');
    expect(agent).toContain('os.environ["ANONYMIZED_TELEMETRY"] = "false"');
    expect(text(gen(BROWSER_USE), 'README.md').replace(/\s+/g, ' ')).toContain('the first `.env` file it finds in the working folder or a parent folder');
  });

  it('RL2-7, RL2-8: the conflicts are named on both sides', () => {
    const details = optionOf('browser-use').details;
    expect(details.en).toContain('SeleniumBase');
    expect(details.uk).toContain('SeleniumBase');
    const pydantic = optionOf('pydantic');
    const conflict = (pydantic.constraints ?? []).find((c) => c.type === 'conflictsWith' && c.options.includes('browser-use'));
    expect(conflict).toBeDefined();
    expect(conflict!.fixStep).toBe('web');
    const reverse = (optionOf('browser-use').constraints ?? []).find((c) => c.type === 'conflictsWith' && c.options.includes('pydantic'));
    expect(reverse).toBeDefined();
    expect(reverse!.fixStep).toBe('assertions');
    expect(issueCodes({ ...BASE, assertions: ['pydantic'], web: ['browser-use'] })).toContain('SELECTED_DISABLED');
  });

  it('RL2-9: the python-dotenv option keeps the version browser-use pins; the README asks to commit the lock file', () => {
    // browser-use 1.0.12 requires python-dotenv==1.2.4 (and pydantic==2.14.3): a different version of the python-dotenv
    // option makes every browser-use project with it unresolvable.
    const BROWSER_USE_PINS = { 'python-dotenv': '1.2.4', pydantic: '2.14.3' };
    expect(pinOf('browser-use', 'browser-use')).toBe('1.0.12');
    expect(pinOf('python-dotenv', 'python-dotenv')).toBe(BROWSER_USE_PINS['python-dotenv']);
    expect(pinOf('pydantic', 'pydantic')).not.toBe(BROWSER_USE_PINS.pydantic);
    expect(text(gen(BROWSER_USE), 'README.md')).toContain('commit `uv.lock`');
    expect(text(gen({ ...BROWSER_USE, buildtool: ['poetry'] }), 'README.md')).toContain('commit `poetry.lock`');
  });

  it('RL2-10: Stagehand declares the Pydantic its extract test imports, the version of the Pydantic option', () => {
    expect(pinOf('stagehand', 'pydantic')).toBe(pinOf('pydantic', 'pydantic'));
    expect(text(gen(STAGEHAND), 'pyproject.toml')).toContain(`"pydantic==${pinOf('pydantic', 'pydantic')}"`);
    expect(() => gen({ ...STAGEHAND, assertions: ['pydantic'] })).not.toThrow();
  });

  it('RL2-11, RL2-12: the agent works in test-results/, and the README says Stagehand has no domain limit', () => {
    const agent = at(gen(BROWSER_USE), '/pages/browser_use/agent.py');
    expect(agent).toContain('workspace=workspace');
    expect(agent).toContain('PROJECT_ROOT / "test-results" / "browser-use"');
    expect(agent).toContain('shutil.rmtree(workspace, ignore_errors=True)');
    expect(text(gen(STAGEHAND), 'README.md')).toContain('Stagehand sets no domain limit');
  });

  it('QL2-R-4: the docs say the Stagehand LLM requests leave from its browser extension, not from Python', () => {
    const flat = (choices: Record<string, string[]>, file: string): string => text(gen(choices), file).replace(/\s+/g, ' ');
    expect(flat(STAGEHAND, 'README.md')).toContain('LLM requests are sent by its browser extension');
    expect(flat({ ...STAGEHAND, learning: ['tutorial-en'] }, 'TUTORIAL.md')).toContain('browser extension sends those requests from inside Chrome');
    expect(flat({ ...STAGEHAND, learning: ['tutorial-uk'] }, 'TUTORIAL.md')).toContain('надсилає розширення Stagehand зсередини Chrome');
  });

  it('RL2-14: the multi README names the module paths of the AI engines', () => {
    for (const [choices, page, example] of [
      [STAGEHAND, '/pages/stagehand/', 'tests/web/stagehand/test_login_stagehand.py'],
      [BROWSER_USE, '/pages/browser_use/agent.py', 'tests/web/browser_use/test_login_agent.py'],
    ] as const) {
      const tree = gen(choices, { structure: 'multi' });
      const section = text(tree, 'README.md').split('## AI browser tests')[1]!.split('\n## ')[0]!;
      const pagePath = /\(`([^`]+)`\)/.exec(section)![1]!;
      expect(pagePath.endsWith(page)).toBe(true);
      expect([...tree.keys()].some((p) => p.startsWith(pagePath)), pagePath).toBe(true);
      const examplePath = /Example: `([^`]+)`/.exec(section)![1]!;
      expect(examplePath.endsWith(example.split('/').pop()!)).toBe(true);
      expect(tree.has(examplePath), examplePath).toBe(true);
    }
  });
});

describe('the AI engine options (R-P262)', () => {
  it('their texts name no tool version', () => {
    for (const id of ['stagehand', 'browser-use']) {
      const option = catalog.options.find((o) => o.id === id)!;
      const prose = JSON.stringify([option.summary, option.details, option.pricing]);
      expect(prose, id).not.toMatch(/\b\d+\.\d+\.\d+\b/);
    }
  });
});
