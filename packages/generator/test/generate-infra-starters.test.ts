import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection, Starter } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan Y3: the starter "Web with containers and infrastructure" of TypeScript and Python has the web tests in Chromium
// and Firefox and an API client on Playwright's APIRequestContext.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const PY_PACKAGE = 'src/py_starter_web_infrastructure_single';

interface Project {
  starter: Starter;
  tree: FileTree;
}

const load = async (language: 'typescript' | 'python'): Promise<Project> => {
  const catalog: Catalog = await loadCatalogFromDir(join(ROOT, 'catalog', language));
  const starter = catalog.starters!.find((s) => s.id === 'web-infrastructure')!;
  const combo = readCombo(join(ROOT, 'harness', 'combos', `${starter.harnessCombo}.json`)).selection as Selection;
  // The choices of the starter itself, as the wizard applies them; the combo gives only the project details.
  const selection: Selection = { ...combo, structure: starter.structure, choices: starter.choices };
  const templates = fsTemplateSource(join(ROOT, 'templates', language));
  return { starter, tree: generate(resolve(catalog, selection), templates, { generatorVersion: '0.1.0' }) };
};
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const count = (content: string, part: string): number => content.split(part).length - 1;

let ts: Project;
let py: Project;
beforeAll(async () => {
  [ts, py] = await Promise.all([load('typescript'), load('python')]);
});

describe('the web-infrastructure starters of TypeScript and Python (plan Y3)', () => {
  it('choose Chromium, Firefox and the API client of Playwright, and say so in both languages', () => {
    for (const { starter } of [ts, py]) {
      expect(starter.choices['browsers'], starter.harnessCombo).toEqual(['chrome', 'firefox']);
      expect(starter.choices['api'], starter.harnessCombo).toEqual(['playwright-request']);
      for (const summary of [starter.summary.en, starter.summary.uk]) {
        for (const name of ['Chromium', 'Firefox', 'APIRequestContext', 'BUSL-1.1']) {
          expect(summary, starter.harnessCombo).toContain(name);
        }
      }
    }
    expect(ts.starter.summary.en).toContain('test:docker');
    expect(ts.starter.summary.uk).toContain('test:docker');
    expect(py.starter.summary.en).toContain('pytest -m docker');
    expect(py.starter.summary.uk).toContain('pytest -m docker');
  });

  it('TypeScript: a chromium and a firefox project for the web tests; the other tests run once', () => {
    const config = text(ts.tree, 'playwright.config.ts');
    expect([...config.matchAll(/^ +(?:\{ )?name: '([^']+)'/gm)].map((m) => m[1])).toEqual(['no-browser', 'chromium', 'firefox']);
    expect(config).toContain("use: { ...devices['Desktop Firefox'] },");
    // PW_CHANNEL switches the chromium project only, and not on a Playwright server.
    expect(count(config, 'channel: localChannel')).toBe(1);
  });

  it('Python: a chromium and a firefox entry of the browser table', () => {
    const conftest = text(py.tree, 'tests/conftest.py');
    expect(conftest).toContain('    "chromium": ("chromium", settings.browser_channel),\n    "firefox": ("firefox", None),\n}');
  });

  it('TypeScript: the API client, its fixture and a users API test tagged @smoke', () => {
    expect(text(ts.tree, 'src/api/UsersApi.ts')).toContain('class UsersApi extends ApiClient');
    expect(ts.tree.has('src/api/ApiClient.ts')).toBe(true);
    expect(text(ts.tree, 'src/fixtures.ts')).toContain('apiRequest: async ({ playwright }, use)');
    const spec = text(ts.tree, 'tests/api/users.spec.ts');
    expect(count(spec, "tag: '@smoke'")).toBe(1);
    expect(spec).toContain('new UsersApi(apiRequest).getUser(1)');
  });

  it('Python: the API client, its fixture, a users API test marked smoke and the authorized request of Keycloak', () => {
    expect(text(py.tree, `${PY_PACKAGE}/api/users_api.py`)).toContain('class UsersApi(ApiClient):');
    expect(py.tree.has(`${PY_PACKAGE}/api/api_client.py`)).toBe(true);
    expect(text(py.tree, 'tests/conftest.py')).toContain('def api_request(playwright: Playwright, api_base_url: str)');
    const users = text(py.tree, 'tests/api/test_users.py');
    expect(count(users, '@pytest.mark.smoke')).toBe(1);
    expect(users).toContain('UsersApi(api_request).get_user(1)');
    expect(text(py.tree, `${PY_PACKAGE}/auth/api_request.py`)).toContain('def authorized_request(');
  });

  it('the README and every install step of GitHub Actions name both browsers', () => {
    const tsReadme = text(ts.tree, 'README.md');
    const pyReadme = text(py.tree, 'README.md');
    // Quick start: bash and PowerShell.
    expect(count(tsReadme, '\nnpx playwright install chromium firefox\n')).toBe(2);
    expect(count(pyReadme, '\nuv run playwright install chromium firefox\n')).toBe(2);
    for (const { tree } of [ts, py]) {
      expect(text(tree, 'README.md')).toContain('**The browsers of the web tests: Chromium and Firefox.**');
      const installs = text(tree, '.github/workflows/tests.yml').match(/playwright install .*/g);
      // The jobs tests and docker.
      expect(installs).toEqual(Array(2).fill('playwright install --with-deps chromium firefox'));
    }
  });
});
