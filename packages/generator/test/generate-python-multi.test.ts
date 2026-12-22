import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildModuleTree, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';
import { pyLayoutOf } from '../src/python/layout.ts';
import { normalizeDistribution, pythonDistributionsOf } from '../src/python/pyproject.ts';
import { HATCHLING, pyLayoutFacts } from '../src/python/workspace.ts';
import { PYTHON_REQUIRED_DISTRIBUTIONS } from '../../engine/src/evaluate.ts';

// Plan 9b, stream F: the multi-module layout of a Python project (a uv workspace, one distribution per module).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const multi = (
  choices: Record<string, string[]> = {},
  moduleRenames?: Record<string, string>,
  project: Partial<Selection['project']> = {},
): Selection => ({
  ...defaults,
  structure: 'multi',
  project: { ...defaults.project, ...project },
  choices: { ...defaults.choices, ...choices },
  ...(moduleRenames === undefined ? {} : { moduleRenames }),
});
const resolvePy = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const layoutOf = (selection: Selection) => pyLayoutOf(resolvePy(selection));
// The generator's own checks (a backstop: the engine reports these names first, see evaluate.test.ts).
const uncheckedLayoutOf = (selection: Selection) => {
  const { moduleRenames, ...valid } = selection;
  const resolved = resolvePy(valid);
  const modules = buildModuleTree(selection.project.artifactId, resolved.options, 'multi', moduleRenames);
  return pyLayoutOf({ ...resolved, selection, modules });
};
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolvePy(selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const PKG = 'py_defaults_single';
const DIST = 'py-defaults-single';
const WEB_ONLY = { api: [] };
const API_ONLY = { web: [] };
const ALL_CORE = {
  data: ['faker'],
  logging: ['loguru'],
  assertions: ['pydantic', 'jsonschema'],
  quality: ['ruff', 'mypy'],
};

describe('Python layout (plan 9b, stream F)', () => {
  it('single: every path stays as it is and every import package is the framework package', () => {
    const layout = layoutOf(defaults);
    expect(layout.multi).toBe(false);
    expect(layout.modules).toEqual([]);
    for (const path of [`src/${PKG}/pages/login_page.py`, 'tests/conftest.py', 'tests/web/test_login.py', 'README.md']) {
      expect(layout.place(path)).toBe(path);
    }
    expect(layout.packages).toEqual({ core: PKG, ui: PKG, api: PKG, protocols: PKG, db: PKG });
  });

  it('multi with a web and an API tool: framework and test modules, distributions, import packages, dependencies', () => {
    const layout = layoutOf(multi());
    expect(layout.multi).toBe(true);
    expect(
      layout.modules.map((m) => [m.name, m.dir, m.distribution, m.package, m.importRoot, m.dependencies]),
    ).toEqual([
      ['framework-core', 'framework/framework-core', `${DIST}-framework-core`, `${PKG}_core`, 'framework/framework-core/src', []],
      ['framework-ui', 'framework/framework-ui', `${DIST}-framework-ui`, `${PKG}_ui`, 'framework/framework-ui/src', [`${DIST}-framework-core`]],
      ['framework-api', 'framework/framework-api', `${DIST}-framework-api`, `${PKG}_api`, 'framework/framework-api/src', [`${DIST}-framework-core`]],
      ['ui-tests', 'tests/ui-tests', `${DIST}-ui-tests`, `${PKG}_ui_tests`, 'tests/ui-tests', [`${DIST}-framework-core`, `${DIST}-framework-ui`]],
      ['api-tests', 'tests/api-tests', `${DIST}-api-tests`, `${PKG}_api_tests`, 'tests/api-tests', [`${DIST}-framework-core`, `${DIST}-framework-api`]],
      [
        'e2e-tests',
        'tests/e2e-tests',
        `${DIST}-e2e-tests`,
        `${PKG}_e2e_tests`,
        'tests/e2e-tests',
        [`${DIST}-framework-core`, `${DIST}-framework-ui`, `${DIST}-framework-api`],
      ],
    ]);
    expect(layout.packages).toEqual({
      core: `${PKG}_core`,
      ui: `${PKG}_ui`,
      api: `${PKG}_api`,
      protocols: `${PKG}_core`,
      db: `${PKG}_core`,
    });
  });

  it('multi: places the framework code, the tests and the root files', () => {
    const { place } = layoutOf(multi());
    expect(place(`src/${PKG}/__init__.py`)).toBe(`framework/framework-core/src/${PKG}_core/__init__.py`);
    expect(place(`src/${PKG}/config/env.py`)).toBe(`framework/framework-core/src/${PKG}_core/config/env.py`);
    expect(place(`src/${PKG}/pages/login_page.py`)).toBe(`framework/framework-ui/src/${PKG}_ui/pages/login_page.py`);
    expect(place(`src/${PKG}/api/users_api.py`)).toBe(`framework/framework-api/src/${PKG}_api/api/users_api.py`);
    expect(place('tests/web/test_login.py')).toBe(`tests/ui-tests/${PKG}_ui_tests/test_login.py`);
    expect(place('tests/api/__init__.py')).toBe(`tests/api-tests/${PKG}_api_tests/__init__.py`);
    expect(place('tests/e2e/test_new_user.py')).toBe(`tests/e2e-tests/${PKG}_e2e_tests/test_new_user.py`);
    expect(place('tests/conftest.py')).toBe('conftest.py');
    expect(place('tests/test_config.py')).toBe('framework/framework-core/tests/test_config.py');
    expect(place('tests/__init__.py')).toBe('framework/framework-core/tests/__init__.py');
    for (const path of ['pyproject.toml', 'demo_sut/server.py', '.github/workflows/tests.yml', 'README.md']) {
      expect(place(path)).toBe(path);
    }
  });

  it('multi web-only and API-only: one-child groups collapse, a missing module falls back to the core module', () => {
    const web = layoutOf(multi(WEB_ONLY));
    expect(web.modules.map((m) => m.dir)).toEqual(['framework/framework-core', 'framework/framework-ui', 'ui-tests']);
    expect(web.place(`src/${PKG}/api/paths.py`)).toBe(`framework/framework-core/src/${PKG}_core/api/paths.py`);
    expect(web.packages).toEqual({
      core: `${PKG}_core`,
      ui: `${PKG}_ui`,
      api: `${PKG}_core`,
      protocols: `${PKG}_core`,
      db: `${PKG}_core`,
    });
    const api = layoutOf(multi(API_ONLY));
    expect(api.modules.map((m) => m.dir)).toEqual(['framework/framework-core', 'framework/framework-api', 'api-tests']);
    expect(api.place('tests/api/test_users.py')).toBe(`api-tests/${PKG}_api_tests/test_users.py`);
    expect(api.place('tests/web/test_login.py')).toBe('framework/framework-core/tests/web/test_login.py');
  });

  it('multi with a protocols tool: a protocols framework module and a protocols test module (plan 9c, stream H)', () => {
    const layout = layoutOf(multi({ protocols: ['websockets'] }));
    expect(layout.modules.map((m) => [m.name, m.package, m.library, m.dependencies])).toEqual([
      ['framework-core', `${PKG}_core`, true, []],
      ['framework-ui', `${PKG}_ui`, true, [`${DIST}-framework-core`]],
      ['framework-api', `${PKG}_api`, true, [`${DIST}-framework-core`]],
      ['framework-protocols', `${PKG}_protocols`, true, [`${DIST}-framework-core`]],
      ['ui-tests', `${PKG}_ui_tests`, false, [`${DIST}-framework-core`, `${DIST}-framework-ui`]],
      ['api-tests', `${PKG}_api_tests`, false, [`${DIST}-framework-core`, `${DIST}-framework-api`]],
      ['protocols-tests', `${PKG}_protocols_tests`, false, [`${DIST}-framework-core`, `${DIST}-framework-protocols`]],
      ['e2e-tests', `${PKG}_e2e_tests`, false, [`${DIST}-framework-core`, `${DIST}-framework-ui`, `${DIST}-framework-api`]],
    ]);
    expect(layout.packages).toEqual({
      core: `${PKG}_core`,
      ui: `${PKG}_ui`,
      api: `${PKG}_api`,
      protocols: `${PKG}_protocols`,
      db: `${PKG}_core`,
    });
    expect(layout.place(`src/${PKG}/protocols/websocket/client.py`)).toBe(
      `framework/framework-protocols/src/${PKG}_protocols/protocols/websocket/client.py`,
    );
    expect(layout.place('tests/protocols/test_websocket.py')).toBe(`tests/protocols-tests/${PKG}_protocols_tests/test_websocket.py`);
    // Without a protocols tool the protocols code would go to the core module.
    expect(layoutOf(multi()).place(`src/${PKG}/protocols/x.py`)).toBe(`framework/framework-core/src/${PKG}_core/protocols/x.py`);
    expect(layoutOf(defaults).packages.protocols).toBe(PKG);

    const facts = pyLayoutFacts(layout, PKG, true);
    expect(facts.pathMap).toContainEqual({ from: `src/${PKG}/protocols/`, to: `framework/framework-protocols/src/${PKG}_protocols/protocols/` });
    expect(facts.pathMap).toContainEqual({ from: 'tests/protocols/', to: `tests/protocols-tests/${PKG}_protocols_tests/` });
    expect(facts.tree.map((l) => l.en)).toContain('clients and stub servers of other protocols and message formats');
    expect(facts.tree.map((l) => l.en)).toContain('tests of other protocols and message formats');
  });

  it('multi with a database: a framework-db module and a db-tests module (plan 9d)', () => {
    const layout = layoutOf(multi({ db: ['postgresql'] }));
    expect(
      layout.modules.filter((m) => m.kind === 'db' || m.kind === 'tests-db').map((m) => [m.name, m.dir, m.package, m.library, m.dependencies]),
    ).toEqual([
      ['framework-db', 'framework/framework-db', `${PKG}_db`, true, [`${DIST}-framework-core`]],
      ['db-tests', 'tests/db-tests', `${PKG}_db_tests`, false, [`${DIST}-framework-core`, `${DIST}-framework-db`]],
    ]);
    expect(layout.packages.db).toBe(`${PKG}_db`);
    expect(layout.place(`src/${PKG}/db/sql.py`)).toBe(`framework/framework-db/src/${PKG}_db/db/sql.py`);
    expect(layout.place(`src/${PKG}/db/migrations/env.py`)).toBe(`framework/framework-db/src/${PKG}_db/db/migrations/env.py`);
    expect(layout.place('tests/db/test_users.py')).toBe(`tests/db-tests/${PKG}_db_tests/test_users.py`);
    expect(layout.place('tests/db/conftest.py')).toBe(`tests/db-tests/${PKG}_db_tests/conftest.py`);
    expect(pyLayoutFacts(layout, PKG, true).pathMap).toEqual(
      expect.arrayContaining([
        { from: `src/${PKG}/db/`, to: `framework/framework-db/src/${PKG}_db/db/` },
        { from: 'tests/db/', to: `tests/db-tests/${PKG}_db_tests/` },
      ]),
    );
  });

  it('multi with renamed modules: folders and distributions follow the names, import packages do not', () => {
    const layout = layoutOf(multi({}, { framework: 'libs', 'framework-ui': 'web-kit', tests: 'suites', 'ui-tests': 'web' }));
    expect(layout.modules.map((m) => [m.dir, m.distribution, m.package])).toEqual([
      ['libs/framework-core', `${DIST}-framework-core`, `${PKG}_core`],
      ['libs/web-kit', `${DIST}-web-kit`, `${PKG}_ui`],
      ['libs/framework-api', `${DIST}-framework-api`, `${PKG}_api`],
      ['suites/web', `${DIST}-web`, `${PKG}_ui_tests`],
      ['suites/api-tests', `${DIST}-api-tests`, `${PKG}_api_tests`],
      ['suites/e2e-tests', `${DIST}-e2e-tests`, `${PKG}_e2e_tests`],
    ]);
  });

  it('multi: an import package that is a reserved name gets the _pkg suffix (R-P21)', () => {
    // pydantic requires pydantic-core, whose import name is `pydantic_core`.
    const layout = layoutOf(multi({ assertions: ['pydantic'] }, undefined, { artifactId: 'pydantic' }));
    expect(layout.packages).toEqual({
      core: 'pydantic_core_pkg',
      ui: 'pydantic_ui',
      api: 'pydantic_api',
      protocols: 'pydantic_core_pkg',
      db: 'pydantic_core_pkg',
    });
    expect(layoutOf(multi({}, undefined, { artifactId: 'pydantic' })).packages.core).toBe('pydantic_core');
  });

  it('multi: rejects distribution names that clash and the folder names .gitignore ignores', () => {
    expect(() => uncheckedLayoutOf(multi({ reports: ['allure-pytest'] }, { 'ui-tests': 'pytest' }, { artifactId: 'allure' }))).toThrow(
      'Module "pytest" would be the distribution "allure-pytest", the name of a PyPI package of the project. Rename the module.',
    );
    expect(() => uncheckedLayoutOf(multi({}, { 'ui-tests': 'reports' }))).toThrow(
      'Module name "reports" is reserved for Python projects',
    );
    expect(() => uncheckedLayoutOf(multi({}, { 'ui-tests': 'web-', 'api-tests': 'web' }))).toThrow(
      'Modules "web-" and "web" would be the same distribution',
    );
  });

  it('multi: the reserved folder names apply to the group folders too (QF1)', () => {
    expect(() => uncheckedLayoutOf(multi({}, { framework: 'reports' }))).toThrow('Module name "reports" is reserved for Python projects');
    expect(() => uncheckedLayoutOf(multi({}, { tests: 'reports' }))).toThrow('Module name "reports" is reserved for Python projects');
  });

  it('multi: rejects a module whose distribution would be the name of the project (QF4)', () => {
    expect(() => uncheckedLayoutOf(multi({}, { 'ui-tests': '-' }))).toThrow(
      `Module "-" would be the distribution "${DIST}", the name of the project. Rename the module.`,
    );
  });
});

describe('generatePython multi (plan 9b, stream F)', () => {
  it('writes one pyproject.toml per module with its own distribution and the modules it depends on', () => {
    const tree = generatePy(multi());
    expect(text(tree, 'framework/framework-core/pyproject.toml')).toBe(
      [
        '[project]',
        `name = "${DIST}-framework-core"`,
        'version = "0.1.0"',
        'description = "Module framework-core of Py Defaults Single: configuration and the code every module shares."',
        'requires-python = ">=3.14"',
        'dependencies = []',
        '',
        '[build-system]',
        `requires = ["${HATCHLING}"]`,
        'build-backend = "hatchling.build"',
        '',
        '[tool.hatch.build.targets.wheel]',
        `packages = ["src/${PKG}_core"]`,
        '',
      ].join('\n'),
    );
    const e2e = text(tree, 'tests/e2e-tests/pyproject.toml');
    expect(e2e).toContain(
      `dependencies = [\n    "${DIST}-framework-core",\n    "${DIST}-framework-ui",\n    "${DIST}-framework-api",\n]\n`,
    );
    expect(e2e).toContain(`packages = ["${PKG}_e2e_tests"]`);
    expect(HATCHLING).toMatch(/^hatchling==\d+\.\d+\.\d+$/);
  });

  it('the root pyproject.toml is the uv workspace: members, workspace sources, test paths and tool settings', () => {
    const tree = generatePy(multi(ALL_CORE));
    const root = text(tree, 'pyproject.toml');
    const members = ['framework-core', 'framework-ui', 'framework-api', 'ui-tests', 'api-tests', 'e2e-tests'];
    expect(root).toContain(`dependencies = [\n${members.map((m) => `    "${DIST}-${m}",\n`).join('')}]\n`);
    expect(root).toContain(
      '[tool.uv.workspace]\nmembers = [\n    "framework/framework-core",\n    "framework/framework-ui",\n    "framework/framework-api",\n    "tests/ui-tests",\n    "tests/api-tests",\n    "tests/e2e-tests",\n]\n',
    );
    expect(root).toContain(`[tool.uv.sources]\n${members.map((m) => `${DIST}-${m} = { workspace = true }\n`).join('')}`);
    expect(root).toContain(
      'testpaths = [\n    "framework/framework-core/tests",\n    "tests/ui-tests",\n    "tests/api-tests",\n    "tests/e2e-tests",\n]\n',
    );
    expect(root).toContain(
      'pythonpath = [\n    "framework/framework-core/src",\n    "framework/framework-ui/src",\n    "framework/framework-api/src",\n]\n',
    );
    expect(root).toContain(
      'src = [\n    "framework/framework-core/src",\n    "framework/framework-ui/src",\n    "framework/framework-api/src",\n    "tests/ui-tests",\n    "tests/api-tests",\n    "tests/e2e-tests",\n]\n',
    );
    expect(root).toContain('\n[tool.ruff.lint.isort]\nknown-first-party = ["demo_sut"]\n');
    expect(root).toContain(
      'mypy_path = [\n    "framework/framework-core/src",\n    "framework/framework-ui/src",\n    "framework/framework-api/src",\n]\n',
    );
    expect(root).toContain('files = [\n    "conftest.py",\n    "demo_sut",\n    "framework",\n    "tests",\n]\n');
    expect(root).not.toContain('testpaths = ["tests"]');
  });

  it('places the generated files and imports the framework code from the package of its module', () => {
    const tree = generatePy(multi(ALL_CORE));
    const paths = [...tree.keys()];
    expect(paths).not.toContain('tests/conftest.py');
    expect(paths.filter((p) => p.startsWith('src/'))).toEqual([]);
    for (const path of [
      'conftest.py',
      `framework/framework-core/src/${PKG}_core/__init__.py`,
      `framework/framework-core/src/${PKG}_core/py.typed`,
      `framework/framework-core/src/${PKG}_core/config/env.py`,
      `framework/framework-core/src/${PKG}_core/schemas/user.schema.json`,
      `framework/framework-ui/src/${PKG}_ui/__init__.py`,
      `framework/framework-ui/src/${PKG}_ui/py.typed`,
      `framework/framework-api/src/${PKG}_api/api/api_client.py`,
      'framework/framework-core/tests/test_config.py',
      `tests/ui-tests/${PKG}_ui_tests/test_login.py`,
      `tests/e2e-tests/${PKG}_e2e_tests/__init__.py`,
    ]) {
      expect(paths).toContain(path);
    }
    expect(text(tree, `framework/framework-core/src/${PKG}_core/config/env.py`)).toContain(
      'PROJECT_ROOT: Final = Path(__file__).resolve().parents[5]',
    );
    expect(text(tree, `tests/e2e-tests/${PKG}_e2e_tests/test_new_user.py`)).toContain(
      `from ${PKG}_api.api.users_api import UsersApi\nfrom ${PKG}_core.data.users import new_user\nfrom ${PKG}_ui.pages.login_page import LoginPage\n`,
    );
    expect(text(tree, `framework/framework-ui/src/${PKG}_ui/pages/home_page.py`)).toContain(
      `from ${PKG}_ui.pages.base_page import BasePage`,
    );
    const conftest = text(tree, 'conftest.py');
    expect(conftest).toContain(`from demo_sut.server import running_demo_sut\nfrom ${PKG}_core.config.env import settings\n`);
    expect(text(tree, 'README.md')).toContain(`| framework-ui | \`framework/framework-ui/\` | \`${DIST}-framework-ui\` | \`${PKG}_ui\` | framework-core |`);
  });

  it('without examples: every module still has its package, the root conftest looks for tests in every test path', () => {
    const tree = generatePy(multi({}, undefined, { includeExamples: false }));
    expect(text(tree, `tests/ui-tests/${PKG}_ui_tests/__init__.py`)).toMatch(/^""".+"""\n$/);
    const conftest = text(tree, 'conftest.py');
    expect(conftest).toContain('config.getini("testpaths")');
    expect(conftest).not.toContain('TESTS_DIR');
    expect(conftest).not.toContain('from pathlib import Path');
    expect(text(tree, 'pyproject.toml')).not.toContain('known-first-party');
  });

  // Ruff format and I001: one blank line after the docstring, then the standard-library imports (if any) and one blank
  // line after them, before `import pytest`.
  it('the root conftest separates the docstring, the standard-library imports and pytest by one blank line each', () => {
    const flags = [false, true];
    let checked = 0;
    for (const structure of ['single', 'multi'] as const)
      for (const includeExamples of flags)
        for (const web of flags)
          for (const playwrightRequest of flags)
            for (const loguru of flags)
              for (const pact of flags) {
              const choices = {
                web: web ? ['playwright-web'] : [],
                api: [...(playwrightRequest ? ['playwright-request'] : []), 'requests', ...(pact ? ['pact'] : [])],
                logging: loguru ? ['loguru'] : [],
              };
              const tree = generatePy({ ...multi(choices, undefined, { includeExamples }), structure });
              const lines = text(tree, structure === 'multi' ? 'conftest.py' : 'tests/conftest.py').split('\n');
              expect(lines).toContain('import pytest');
              const header = lines.slice(0, lines.indexOf('import pytest'));
              const stdlib = header.slice(2).filter((line) => line !== '');
              const label = JSON.stringify({ structure, includeExamples, web, playwrightRequest, loguru, pact });
              expect(header[0], label).toMatch(/^""".+"""$/);
              expect(stdlib.every((line) => /^(from|import) /.test(line)), label).toBe(true);
              expect(header, label).toEqual([header[0], '', ...stdlib, ...(stdlib.length > 0 ? [''] : [])]);
              // Ruff F401/F821: each standard-library name is imported exactly when the code below the imports uses it.
              const code = lines.filter((line) => !/^(from|import) /.test(line) && !/^\s*#/.test(line) && !/^\s*"""/.test(line)).join('\n');
              for (const name of ['Iterator', 'Path', 'Any']) {
                const imported = stdlib.some((line) => new RegExp(`^from \\S+ import .*\\b${name}\\b`).test(line));
                expect(imported, `${label}: ${name}`).toBe(new RegExp(`\\b${name}\\b`).test(code));
              }
              expect(stdlib.includes('import os'), `${label}: os`).toBe(/\bos\./.test(code));
              checked++;
            }
    expect(checked).toBe(64);
    expect(text(generatePy(multi({ web: [], api: ['requests'] }, undefined, { includeExamples: false })), 'conftest.py')).toMatch(
      /^""".+"""\n\nimport pytest\n\nfrom py_defaults_single_core\.config\.env import settings\n/,
    );
  }, 60_000);

  // Plan 9g's SeleniumBase hooks share the root conftest with Pact (os) and the Playwright web tests (Any).
  it('with SeleniumBase the root conftest imports os, shlex and (with pytest-xdist) warnings exactly when it uses them', () => {
    const flags = [false, true];
    for (const structure of ['single', 'multi'] as const)
      for (const xdist of flags)
        for (const pact of flags) {
          const choices = {
            web: ['seleniumbase'],
            api: ['requests', ...(pact ? ['pact'] : [])],
            runner: ['pytest', ...(xdist ? ['pytest-xdist'] : [])],
          };
          const tree = generatePy({ ...multi(choices), structure });
          const lines = text(tree, structure === 'multi' ? 'conftest.py' : 'tests/conftest.py').split('\n');
          const header = lines.slice(0, lines.indexOf('import pytest'));
          const stdlib = header.slice(2).filter((line) => line !== '');
          const label = JSON.stringify({ structure, xdist, pact });
          expect(header, label).toEqual([header[0], '', ...stdlib, '']);
          const code = lines.filter((line) => !/^(from|import) /.test(line) && !/^\s*#/.test(line) && !/^\s*"""/.test(line)).join('\n');
          for (const module of ['os', 'shlex', 'warnings'])
            expect(stdlib.includes(`import ${module}`), `${label}: ${module}`).toBe(new RegExp(`\\b${module}\\.`).test(code));
          expect(stdlib.includes('import shlex'), label).toBe(true);
          expect(stdlib.includes('import warnings'), label).toBe(xdist);
          expect(stdlib.some((line) => /\bAny\b/.test(line)), label).toBe(false);
        }
  }, 60_000);

  it('long valid names keep every generated Python line within the line length of Ruff (QF3, plan 9c QH-2)', () => {
    const long = (prefix: string): string => `${prefix}${'x'.repeat(64 - prefix.length)}`;
    // Every API option and protocol of plan 9c, each module renamed to a 64-character name.
    const all = {
      ...ALL_CORE,
      api: ['playwright-request', 'httpx', 'pact', 'deepdiff', 'schemathesis', 'openapi'],
      protocols: [
        'gql', 'grpc', 'protobuf', 'avro', 'kafka', 'rabbitmq', 'websockets', 'playwright-websocket', 'soap', 'fhir',
        'streaming-manifests',
      ],
    };
    const renames = Object.fromEntries(
      ['framework-core', 'framework-ui', 'framework-api', 'framework-protocols', 'tests', 'ui-tests', 'api-tests',
        'protocols-tests', 'e2e-tests'].map((id) => [id, long(`${id}-`)]),
    );
    for (const includeExamples of [true, false]) {
      const tree = generatePy(multi(all, renames, { artifactId: long('a'), includeExamples }));
      const tooLong = [...tree.keys()]
        // users_client/ is the committed output of openapi-python-client, which Ruff excludes.
        .filter((path) => path.endsWith('.py') && !path.includes('/users_client/'))
        .flatMap((path) => text(tree, path).split('\n').filter((line) => line.length > 120).map((line) => `${path}: ${line}`));
      expect(tooLong).toEqual([]);
    }
  });

  it('long valid names keep the Infrastructure and axe-core lines within the line length of Ruff (QA 9h QH-13)', () => {
    const long = (prefix: string): string => `${prefix}${'x'.repeat(64 - prefix.length)}`;
    // Every option of the Infrastructure step that can go together (Podman excludes Docker; QM1-1), the identity
    // providers and secret stores and the axe-core checks of both web engines.
    const identity = ['auth0', 'okta', 'keycloak', 'entra-id', 'generic-oidc', 'hashicorp-vault', 'aws-secrets-manager'];
    const playwright = {
      ...ALL_CORE,
      infrastructure: [
        'docker', 'playwright-server', 'azure-playwright', 'browserstack-web', 'sauce-labs-web', 'testmu-ai-web', ...identity,
      ],
      nonfunctional: ['axe-playwright'],
    };
    const webDriver = {
      ...ALL_CORE,
      web: ['selenium'],
      api: ['requests'],
      infrastructure: ['selenium-grid', ...identity],
      nonfunctional: ['axe-selenium'],
    };
    const renames = {
      'framework-core': long('core-'), 'framework-ui': long('ui-'), tests: long('tests-'), 'ui-tests': long('ui-tests-'),
      'e2e-tests': long('e2e-'),
    };
    // Ruff's E501 leaves out a trailing pragma comment (`# nosec B105  # why`, `# noqa: …`, `# type: ignore[…]`).
    const width = (line: string): number => line.replace(/\s+# (nosec|noqa|type:)\b.*$/, '').length;
    for (const includeExamples of [true, false]) for (const choices of [playwright, webDriver]) {
      const project = { artifactId: long('a'), includeExamples };
      const single = multi(choices, undefined, project);
      for (const selection of [multi(choices, renames, project), { ...single, structure: 'single' as const }]) {
        const tree = generatePy(selection);
        if (includeExamples) expect(tree.has(selection.structure === 'multi' ? 'conftest.py' : 'tests/conftest.py')).toBe(true);
        const tooLong = [...tree.keys()]
          .filter((path) => path.endsWith('.py'))
          .flatMap((path) => text(tree, path).split('\n').filter((line) => width(line) > 120).map((line) => `${path}: ${line}`));
        const engine = choices === webDriver ? 'selenium' : 'playwright';
        expect(tooLong, `${selection.structure}, ${engine}, examples: ${includeExamples}`).toEqual([]);
      }
    }
    // Eight large projects: more than the default 5 s while the other test files run in parallel.
  }, 60_000);

  it('the .env files and the Code quality section name the files of the modules (QF5)', () => {
    const tree = generatePy(multi({ ...ALL_CORE, config: ['python-dotenv'] }));
    const envPy = `framework/framework-core/src/${PKG}_core/config/env.py`;
    expect(text(tree, '.env.dev').split('\n')[0]).toContain(`loaded by ${envPy} with python-dotenv`);
    expect(text(tree, '.env.example').split('\n')[0]).toContain(`# The keys ${envPy} reads.`);
    expect(text(tree, 'README.md')).toContain(
      'strict type checking of `conftest.py`, `demo_sut/`, `framework/` and `tests/`; `uv run mypy`',
    );
    expect(text(tree, 'README.md')).toContain(`\`${envPy}\` resolves every setting once`);
  });

  it('README.md and TUTORIAL.md draw the module tree and map the single-layout paths to the modules', () => {
    const tree = generatePy(multi({ ...WEB_ONLY, learning: ['tutorial-uk'] }, { 'ui-tests': 'web' }));
    const tutorial = text(tree, 'TUTORIAL.md');
    expect(tutorial).toContain(
      '├── framework/\n│   ├── framework-core/    конфігурація та код, спільний для всіх модулів\n│   └── framework-ui/      page objects вебзастосунку\n└── web/                   вебтести\n```',
    );
    expect(tutorial).toContain(`- \`tests/web/\` → \`web/${PKG}_ui_tests/\``);
    expect(tutorial).toContain(`from ${PKG}_ui.pages.base_page import BasePage`);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('└── web/                   web tests\n```');
    expect(readme).toContain(`\`uv run pytest web/${PKG}_ui_tests/test_login.py\``);
    expect(readme).toContain('This README and TUTORIAL.md name the files');
  });

  it('the engine knows every PyPI distribution a Python option can bring (QF4)', () => {
    const everything = {
      options: catalog.options.flatMap((option) => option.versions.map((variant) => ({ option, variant }))),
    } as unknown as ResolvedProject;
    const direct = new Set(
      catalog.options.flatMap((o) => o.versions.flatMap((v) => (v.packages ?? []).map((p) => normalizeDistribution(p.name)))),
    );
    const unknown = pythonDistributionsOf(everything).filter((d) => !direct.has(d) && !PYTHON_REQUIRED_DISTRIBUTIONS.includes(d));
    expect(unknown).toEqual([]);
    // Requirements behind environment markers count as well (plan 9c, QH-3).
    expect(pythonDistributionsOf(everything)).toEqual(expect.arrayContaining(['tomli', 'httpx2-jsfetch', 'exceptiongroup']));
  });

  it('single output is unchanged by the layout', () => {
    const tree = generatePy(defaults);
    expect(text(tree, `src/${PKG}/config/env.py`)).toContain('PROJECT_ROOT: Final = Path(__file__).resolve().parents[3]');
    expect(text(tree, 'pyproject.toml')).toContain('pythonpath = ["src"]\ntestpaths = ["tests"]\n');
    expect([...tree.keys()].some((p) => p.endsWith('/pyproject.toml'))).toBe(false);
  });
});

// Plan 9b, stream G: `multi` with each package manager (R-P59, R-P60): uv a workspace, Poetry path dependencies
// installed in place (`develop = true`), pip an editable install (`-e`) of every module next to the dev group.
const MODULE_DIRS = ['framework/framework-core', 'framework/framework-ui', 'framework/framework-api', 'tests/ui-tests', 'tests/api-tests', 'tests/e2e-tests'];
const moduleName = (dir: string): string => dir.slice(dir.indexOf('/') + 1);
const EDITABLE = MODULE_DIRS.map((dir) => `-e ${dir}`).join(' ');
/** RI3: pip installs the dev group, then every module without its dependencies (never looked up on PyPI). */
const PIP_MODULES = `pip install --no-deps ${EDITABLE}`;
/** A pip install of the dev group that ends a command line, and no module install follows. */
const PIP_WITHOUT_MODULES = /install --group dev(?=['"]?$)(?!\n(\.venv\\Scripts\\python -m )?pip install --no-deps -e )/m;
const UV_COMMAND = /\buv (sync|run|lock|cache)\b|\buvx\b|setup-uv|astral\.sh\/uv/;
const CI_FILES: Record<string, { file: string; yaml: boolean; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', yaml: true, vcs: 'github' },
  'gitlab-ci': { file: '.gitlab-ci.yml', yaml: true, vcs: 'gitlab' },
  jenkins: { file: 'Jenkinsfile', yaml: false, vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', yaml: true, vcs: 'azure-repos' },
  circleci: { file: '.circleci/config.yml', yaml: true, vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', yaml: false, vcs: 'github' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', yaml: true, vcs: 'bitbucket' },
};

describe('generatePython multi with Poetry and pip (plan 9b, stream G)', () => {
  it('catalog/python offers both structures, single first (the wizard default)', () => {
    expect(catalog.structures).toEqual(['single', 'multi']);
  });

  it('Poetry: the root names every module as a path dependency that Poetry installs in place', () => {
    const tree = generatePy(multi({ buildtool: ['poetry'], ...ALL_CORE }));
    const root = text(tree, 'pyproject.toml');
    expect(root).toContain(
      `[tool.poetry]\npackage-mode = false\n\n[tool.poetry.dependencies]\n${MODULE_DIRS.map((dir) => `${DIST}-${moduleName(dir)} = { path = "${dir}", develop = true }\n`).join('')}\n[tool.pytest.ini_options]\n`,
    );
    expect(root).toContain(`dependencies = [\n${MODULE_DIRS.map((dir) => `    "${DIST}-${moduleName(dir)}",\n`).join('')}]\n`);
    expect(root).not.toContain('[tool.uv');
    expect(root).not.toContain('\n\n\n');
    expect(text(tree, 'framework/framework-ui/pyproject.toml')).toContain(`requires = ["${HATCHLING}"]`);
    expect(text(tree, 'init-git.sh')).toContain('if ! poetry lock; then');
    expect(tree.has('poetry.toml')).toBe(true);
  });

  it('pip: no tool section; the install names every module as an editable requirement next to the dev group', () => {
    const tree = generatePy(multi({ buildtool: ['pip'], ...ALL_CORE, learning: ['tutorial-en'] }));
    const root = text(tree, 'pyproject.toml');
    expect(root).not.toMatch(/\[tool\.(uv|poetry)/);
    expect(root).not.toContain('\n\n\n');
    expect(root).toContain('[dependency-groups]\ndev = [');
    // RI3: the root of a pip project names no module: pip never installs the root, and --no-deps skips the module names.
    expect(root).toContain('requires-python = ">=3.14"\ndependencies = []\n');
    const readme = text(tree, 'README.md');
    expect(readme).toContain(`\npip install --group dev\n${PIP_MODULES}\n`);
    expect(readme).toContain(`\n.venv\\Scripts\\python -m pip install --group dev\n.venv\\Scripts\\python -m ${PIP_MODULES}\n`);
    expect(text(tree, 'TUTORIAL.md')).toContain(`\npip install --group dev\n${PIP_MODULES}\n`);
    for (const path of ['README.md', 'TUTORIAL.md']) expect(text(tree, path), path).not.toMatch(PIP_WITHOUT_MODULES);
    expect(text(tree, 'init-git.sh')).not.toMatch(/lock/);
  });

  for (const [ci, { file, yaml, vcs }] of Object.entries(CI_FILES)) {
    it(`${ci}: the CI file installs every module with uv, Poetry and pip`, () => {
      const ciFile = (buildtool: string[]): string => text(generatePy(multi({ buildtool, vcs: [vcs], ci: [ci], quality: ['ruff', 'mypy'] })), file);
      const [uv, poetry, pip] = [ciFile([]), ciFile(['poetry']), ciFile(['pip'])];
      for (const [name, content] of [['uv', uv], ['poetry', poetry], ['pip', pip]] as const) {
        expect(content, `${ci} ${name}`).not.toMatch(/\n\n\n/);
        if (yaml) expect(() => parse(content), `${ci} ${name}`).not.toThrow();
        if (name !== 'uv') expect(content, `${ci} ${name}`).not.toMatch(UV_COMMAND);
      }
      expect(uv).toContain('uv sync --locked');
      expect(poetry).toContain('poetry sync');
      expect(pip).toContain(`.venv/bin/pip install --group dev && .venv/bin/${PIP_MODULES}`);
      expect(pip).not.toMatch(PIP_WITHOUT_MODULES);
      // RI4: a TeamCity or Jenkins agent keeps the checkout, so the CI recreates .venv.
      expect(pip).toContain('-m venv --clear .venv');
      expect(pip).not.toMatch(/-m venv \.venv/);
    });
  }

  it('README and TUTORIAL describe the modules with the chosen tool, uv keeps its workspace', () => {
    for (const learning of ['tutorial-en', 'tutorial-uk']) {
      for (const tool of ['poetry', 'pip']) {
        const tree = generatePy(multi({ buildtool: [tool], learning: [learning] }));
        // Only the buildtool step and its option may name uv (the default they replace), as in a single project.
        const tutorial = text(tree, 'TUTORIAL.md').replace(/\n### [^\n]*\n\n[^\n]*Poetry \(poetry\.lock\)[\s\S]*?(?=\n### )/, '');
        expect(tutorial, `${tool} ${learning}`).not.toMatch(/\buv\b/);
        const readme = text(tree, 'README.md').replace(/\n\| (Poetry|pip) \|[^\n]*/, '');
        expect(readme, `${tool} README`).not.toMatch(/\buv\b/);
        expect(readme, tool).toContain('installs every module in place (editable');
      }
      const uv = generatePy(multi({ learning: [learning] }));
      expect(text(uv, 'README.md')).toContain('a uv workspace of 6 modules');
      expect(text(uv, 'README.md')).toContain('`uv sync` installs every module in place (editable)');
    }
    const poetry = generatePy(multi({ buildtool: ['poetry'], learning: ['tutorial-uk'] }));
    expect(text(poetry, 'README.md')).toContain('`develop = true`');
    expect(text(poetry, 'TUTORIAL.md')).toContain('`poetry install` установлює кожен модуль');
    const pip = generatePy(multi({ buildtool: ['pip'], learning: ['tutorial-en'] }));
    expect(text(pip, 'TUTORIAL.md')).toContain('installs every module in place (`-e`)');
  });
});
describe('stream G QA fixes (plan 9b)', () => {
  const tools = [[], ['poetry'], ['pip']] as const;
  const envPyOf = (tree: FileTree): string => text(tree, [...tree.keys()].find((path) => path.endsWith('/config/env.py')) ?? 'env.py');

  it('RG1: the multi-command scripts of Azure Pipelines and TeamCity stop at the first failing command', () => {
    for (const structure of ['single', 'multi'] as const) {
      for (const buildtool of tools) {
        const choices = { buildtool: [...buildtool], quality: ['ruff', 'mypy'] };
        const selection = (ci: string, vcs: string): Selection =>
          structure === 'multi' ? multi({ ...choices, ci: [ci], vcs: [vcs] }) : { ...defaults, choices: { ...defaults.choices, ...choices, ci: [ci], vcs: [vcs] } };
        const azure = text(generatePy(selection('azure-pipelines', 'azure-repos')), 'azure-pipelines.yml');
        expect(azure, `${structure} ${buildtool}`).toMatch(/- bash: \|\n {10}set -e\n {10}[^\n]*ruff check \./);
        const teamcity = text(generatePy(selection('teamcity', 'github')), '.teamcity/settings.kts');
        expect(teamcity, `${structure} ${buildtool}`).toContain('const val INSTALL = """\n        set -e\n');
        expect(teamcity, `${structure} ${buildtool}`).toMatch(/name = "Checks"\n {12}scriptContent = """\n {16}set -e\n {16}[^\n]*ruff check \./);
      }
    }
  });

  it('RG2, QG2: Poetry multi says a module pyproject change needs poetry lock and that the install covers the modules', () => {
    for (const learning of ['tutorial-en', 'tutorial-uk']) {
      const tree = generatePy(multi({ buildtool: ['poetry'], learning: [learning] }));
      const readme = text(tree, 'README.md');
      expect(readme).toContain('Add a PyPI package to the `dev` group (`[dependency-groups] dev`) of the root\n`pyproject.toml`');
      expect(text(tree, 'TUTORIAL.md'), learning).toContain('[dependency-groups] dev');
      expect(readme).toContain('run `poetry lock` after editing a module\'s `pyproject.toml`');
      expect(readme).toContain('| `poetry install` | creates `.venv/` and installs the pinned packages (the `dev` group) and every module (editable, `develop = true`) |');
      expect(text(tree, 'TUTORIAL.md'), learning).toContain('`poetry lock`');
    }
    expect(text(generatePy(multi({ buildtool: ['poetry'], learning: ['tutorial-uk'] })), 'TUTORIAL.md')).toContain(
      'після зміни `pyproject.toml` модуля виконайте `poetry lock`',
    );
    expect(text(generatePy({ ...defaults, choices: { ...defaults.choices, buildtool: ['poetry'] } }), 'README.md')).toContain(
      '| `poetry install` | creates `.venv/` and installs the pinned packages (the `dev` group) |',
    );
  });

  it('RG3, RG4, RG8, QG3: pip multi installs all modules with one command everywhere it says so', () => {
    const tree = generatePy(multi({ buildtool: ['pip'], ci: ['jenkins'], vcs: ['github'] }));
    const readme = text(tree, 'README.md');
    expect(readme).toContain('Always install with both commands of "Quick start", every module included');
    expect(readme).toContain('the root is no package (`pip install -e .` fails)');
    expect(readme).toContain('add a PyPI package to the `dev` group (`[dependency-groups] dev`) of the root `pyproject.toml`,\nnot to a module');
    expect(readme).toContain('`pip lock`');
    expect(readme).toContain('`pylock.toml`');
    const root = text(tree, 'pyproject.toml');
    expect(root).toContain('# Everything the tests need is a development dependency: `pip install --group dev` installs the "dev" group,\n# then `pip install --no-deps -e <module> …` every module.');
    expect(root).not.toMatch(PIP_WITHOUT_MODULES);
    expect(text(tree, 'Jenkinsfile')).toContain('which installs the exact versions of\n// pyproject.toml and every module in place (pip writes no lockfile).');
    expect(text(generatePy(multi({ buildtool: ['pip'], ci: ['teamcity'], vcs: ['github'] })), '.teamcity/settings.kts')).toContain(
      'which installs the exact versions of\n// pyproject.toml and every module in place (pip writes no lockfile).',
    );
    const single = generatePy({ ...defaults, choices: { ...defaults.choices, buildtool: ['pip'] } });
    expect(text(single, 'README.md')).toContain('`pylock.toml`');
    expect(text(single, 'pyproject.toml')).toContain('development dependency: `pip install --group dev` installs the "dev" group.');
  });

  it('QG1: the env.py of a multi project names the root with the chosen tool', () => {
    expect(envPyOf(generatePy(multi()))).toContain('# The project root (the uv workspace root): ');
    for (const buildtool of [['poetry'], ['pip']]) {
      const envPy = envPyOf(generatePy(multi({ buildtool })));
      expect(envPy, `${buildtool}`).toContain('# The project root (the folder of the root pyproject.toml): ');
      expect(envPy, `${buildtool}`).not.toMatch(/\buv\b/);
    }
  });
});
describe('CI quoting of every tool and structure (plan 9b, RI2)', () => {
  const TOOLS: Record<string, Record<string, string[]>> = { uv: {}, poetry: { buildtool: ['poetry'] }, pip: { buildtool: ['pip'] } };
  const BROWSERS = { browsers: ['chrome', 'edge', 'firefox'], quality: ['ruff', 'mypy'] };
  for (const [tool, choices] of Object.entries(TOOLS)) {
    for (const structure of ['single', 'multi'] as const) {
      it(`${tool} ${structure}: Jenkins sh strings, TeamCity raw strings and YAML files survive their quoting`, () => {
        for (const [ci, { file, yaml, vcs }] of Object.entries(CI_FILES)) {
          const selection = multi({ ...choices, ...BROWSERS, ci: [ci], vcs: [vcs] });
          const content = text(generatePy(structure === 'multi' ? selection : { ...selection, structure: 'single' }), file);
          const where = `${tool} ${structure} ${ci}`;
          if (yaml) expect(() => parse(content), where).not.toThrow();
          if (ci === 'jenkins') {
            // Groovy interpolates "…" (and $ in it): every step is sh '…' or sh '''…'''.
            expect(content, where).not.toMatch(/\bsh\s+"/);
            for (const [, triple, value] of content.matchAll(/\bsh\s+('''|')([\s\S]*?)\1/g)) {
              if (triple === "'") expect(value, where).not.toContain('\n');
            }
            for (const line of content.split('\n').filter((l) => /^\s*sh '(?!'')/.test(l))) {
              expect(line, where).toMatch(/^\s*sh '[^']*'$/);
            }
          }
          if (ci === 'teamcity') {
            // A Kotlin raw string expands $name and ${…}: none is intended in the scripts.
            const raw = [...content.matchAll(/"""([\s\S]*?)"""/g)].map((m) => m[1]!);
            expect(raw.length, where).toBeGreaterThan(0);
            for (const value of raw) expect(value, where).not.toContain('$');
          }
        }
      });
    }
  }
});
describe('the e2e module without the Playwright request client (plan 9b, QI4)', () => {
  const E2E_LINE = /^.*e2e-tests\/ .*$/m;
  const NOTE_EN = "; no example: it creates its user with Playwright's request client";
  const NOTE_UK = '; без прикладу: він створює користувача клієнтом запитів Playwright';

  it('keeps the module (as TypeScript does) and says in the trees that it has no example', () => {
    const tree = generatePy(multi({ api: ['requests'], learning: ['tutorial-en'] }));
    const files = [...tree.keys()].filter((p) => p.startsWith('tests/e2e-tests/')).sort();
    expect(files).toEqual([`tests/e2e-tests/${PKG}_e2e_tests/__init__.py`, 'tests/e2e-tests/pyproject.toml']);
    for (const doc of ['README.md', 'TUTORIAL.md']) {
      expect(text(tree, doc).match(E2E_LINE)![0], doc).toContain(`end-to-end tests (the API and the browser together)${NOTE_EN}`);
    }
    const uk = generatePy(multi({ api: ['requests'], learning: ['tutorial-uk'] }));
    expect(text(uk, 'TUTORIAL.md').match(E2E_LINE)![0]).toContain(`наскрізні тести (API і браузер разом)${NOTE_UK}`);
  });

  it('writes no note when the example is there or when the project has no examples', () => {
    const withExample = generatePy(multi({ api: ['playwright-request', 'requests'], learning: ['tutorial-en'] }));
    const noExamples = generatePy(multi({ api: ['requests'], learning: ['tutorial-uk'] }, undefined, { includeExamples: false }));
    for (const [tree, doc] of [
      [withExample, 'README.md'],
      [withExample, 'TUTORIAL.md'],
      [noExamples, 'README.md'],
      [noExamples, 'TUTORIAL.md'],
    ] as const) {
      const line = text(tree, doc).match(E2E_LINE)![0];
      expect(line, doc).not.toContain(NOTE_EN);
      expect(line, doc).not.toContain(NOTE_UK);
    }
  });
});
describe('README "Run one file" with requests alone (plan 9b, item 17)', () => {
  const runOne = (tree: FileTree): string => text(tree, 'README.md').match(/^Run one file or one test: `[^`]*`/m)![0];

  it('names the requests example, the file that exists, in single and multi', () => {
    for (const structure of ['single', 'multi'] as const) {
      const selection = multi({ web: [], api: ['requests'] });
      const tree = generatePy(structure === 'multi' ? selection : { ...selection, structure: 'single' });
      const path = structure === 'multi' ? `api-tests/${PKG}_api_tests/test_users_requests.py` : 'tests/api/test_users_requests.py';
      expect(tree.has(path), structure).toBe(true);
      expect(runOne(tree), structure).toBe(`Run one file or one test: \`uv run pytest ${path}\``);
      const docstring = text(tree, path).split('\n')[0]!;
      expect(docstring, structure).not.toContain('test_users.py');
    }
  });

  it('keeps test_users.py when the Playwright request client is there', () => {
    const tree = generatePy(multi({ web: [], api: ['playwright-request', 'requests'] }));
    expect(runOne(tree)).toBe(`Run one file or one test: \`uv run pytest api-tests/${PKG}_api_tests/test_users.py\``);
  });
});