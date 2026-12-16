import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';

// Plan 9e, stream J: assertions, test data, configuration, logging, reports and test management of the Python catalog.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  // catalog/python offers only `single` until the coordinator enables `multi` (plan 9b).
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection;
});

const select = (
  choices: Record<string, string[]>,
  structure: 'single' | 'multi' = 'single',
  project: Partial<Selection['project']> = {},
): Selection => ({
  ...defaults,
  structure,
  project: { ...defaults.project, ...project },
  choices: { ...defaults.choices, ...choices },
});
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolve(catalog, selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
/** The one path of the tree that ends with `suffix` (multi puts the files in module folders). */
const pathOf = (tree: FileTree, suffix: string): string => {
  const found = [...tree.keys()].filter((path) => path === suffix || path.endsWith(`/${suffix}`));
  if (found.length !== 1) throw new Error(`${found.length} paths end with ${suffix}`);
  return found[0] as string;
};
const PKG = 'py_defaults_single';
const DATA_FILES = ['data-csv', 'data-excel', 'data-json', 'data-yaml'];
const TMS = ['allure-testops', 'azure-test-plans', 'qase', 'testrail', 'xray', 'zephyr-scale'];

describe('Python catalog, plan 9e (stream J)', () => {
  it('pins the packages of every new option in the dev group', () => {
    const cases: [Record<string, string[]>, string[]][] = [
      [{ assertions: ['assertpy', 'pyhamcrest', 'dirty-equals'] }, ['assertpy==2.36.1', 'pyhamcrest==2.1.0', 'dirty-equals==0.11.0']],
      [{ data: ['factory-boy', 'hypothesis'] }, ['factory-boy==3.3.3', 'hypothesis==6.177.0']],
      [{ data: ['polyfactory'] }, ['polyfactory==3.5.0']],
      [{ data: ['data-excel', 'data-yaml'] }, ['openpyxl==3.1.5', 'pyyaml==6.0.5']],
      [{ config: ['python-dotenv', 'pydantic-settings'] }, ['pydantic-settings==2.16.4']],
      [{ logging: ['structlog'] }, ['structlog==26.1.0']],
      [{ reports: ['reportportal'] }, ['pytest-reportportal==5.6.13']],
      [{ tms: ['qase'] }, ['qase-pytest==9.0.5']],
    ];
    for (const [choices, pins] of cases) {
      const pyproject = text(generatePy(select(choices)), 'pyproject.toml');
      for (const pin of pins) expect(pyproject).toContain(`    "${pin}",\n`);
    }
    const typed = text(generatePy(select({ data: ['data-excel', 'data-yaml'], quality: ['mypy'] })), 'pyproject.toml');
    expect(typed).toContain('"types-openpyxl==3.1.5.20261216"');
    expect(typed).toContain('"types-pyyaml==6.0.12.20261216"');
    const csv = text(generatePy(select({ data: ['data-csv', 'data-json'] })), 'pyproject.toml');
    expect(csv).not.toMatch(/openpyxl|pyyaml/);
  });

  it('the new options are valid only in the documented combinations', () => {
    const problems = (choices: Record<string, string[]>) =>
      validateSelection(catalog, select(choices))
        .flatMap((issue) => (issue.reasons ?? []).map((reason) => `${issue.optionId}: ${reason.en}`))
        .join('\n');
    expect(problems({ data: ['factory-boy', 'polyfactory'] })).toMatch(/factory/i);
    expect(problems({ tms: ['allure-testops'] })).toMatch(/Allure/);
    expect(problems({ reports: ['allure3'] })).toMatch(/allure-pytest/);
    expect(problems({ tms: ['azure-test-plans'] })).toMatch(/Azure Pipelines/);
    expect(problems({ tms: ['allure-testops'], reports: ['allure-pytest'] })).toBe('');
    expect(problems({ reports: ['allure-pytest', 'allure3'] })).toBe('');
    expect(problems({ tms: ['azure-test-plans'], ci: ['azure-pipelines'] })).toBe('');
    expect(problems({ data: ['faker', 'factory-boy', 'hypothesis', ...DATA_FILES] })).toBe('');
  });

  it('the defaults generate nothing of the new options', () => {
    const tree = generatePy(defaults);
    expect([...tree.keys()].filter((path) => /testdata|reporting|factories|strategies|validation/.test(path))).toEqual([]);
    expect(text(tree, '.gitignore')).not.toContain('.hypothesis/');
  });

  describe('assertions', () => {
    it('each library has an example test on an inline record', () => {
      const tree = generatePy(select({ assertions: ['assertpy', 'pyhamcrest', 'dirty-equals'] }));
      expect(text(tree, 'tests/test_assertpy.py')).toContain('from assertpy import assert_that, soft_assertions');
      expect(text(tree, 'tests/test_hamcrest.py')).toContain('from hamcrest import');
      expect(text(tree, 'tests/test_dirty_equals.py')).toContain('from dirty_equals import');
      const readme = text(tree, 'README.md');
      expect(readme).toContain('- **assertpy** (`tests/test_assertpy.py`)');
      expect(readme).toContain('- **PyHamcrest** (`tests/test_hamcrest.py`)');
      expect(readme).toContain('- **dirty-equals** (`tests/test_dirty_equals.py`)');
    });

    it('without examples the libraries are only installed', () => {
      const tree = generatePy(select({ assertions: ['assertpy', 'pyhamcrest', 'dirty-equals'] }, 'single', { includeExamples: false }));
      expect([...tree.keys()].filter((path) => path.startsWith('tests/test_'))).toEqual([]);
      expect(text(tree, 'pyproject.toml')).toContain('"assertpy==2.36.1"');
    });
  });

  describe('test data', () => {
    it('data files: a reader per chosen format and testdata/<env> per environment', () => {
      const tree = generatePy(select({ data: ['data-csv', 'data-json'] }));
      const reader = text(tree, `src/${PKG}/data/data_files.py`);
      expect(reader).toContain('def users_from_csv(name: str) -> list[DataUser]:');
      expect(reader).toContain('def users_from_json(name: str) -> list[DataUser]:');
      expect(reader).not.toContain('users_from_yaml');
      expect(reader).not.toContain('openpyxl');
      expect(text(tree, 'testdata/dev/users.csv')).toBe(
        'id,name,email\ndev-user-1,Ada Lovelace,ada.lovelace@example.test\ndev-user-2,Grace Hopper,grace.hopper@example.test\ndev-user-3,Alan Turing,alan.turing@example.test\n',
      );
      expect(text(tree, 'testdata/stage/users.json')).toContain('"id": "stage-user-1"');
      expect(tree.has('testdata/dev/users.yaml')).toBe(false);
      expect(text(tree, `src/${PKG}/data/__init__.py`)).toBe('"""Test data: the readers of the test data files."""\n');
      const test = text(tree, 'tests/test_data_files.py');
      expect(test).toContain('@pytest.mark.parametrize("user", users_from_csv("users.csv"), ids=lambda user: user.id)');
      expect(test).not.toContain('write_workbook');
      expect(text(tree, 'README.md')).toContain('├── testdata/              test data files per environment');
    });

    it('data-excel writes its workbook in the test, data-yaml reads testdata/<env>/users.yaml', () => {
      const tree = generatePy(select({ data: ['data-excel', 'data-yaml'] }));
      const reader = text(tree, `src/${PKG}/data/data_files.py`);
      expect(reader).toContain('from openpyxl import Workbook, load_workbook');
      expect(reader).toContain('import yaml');
      expect(reader).toContain('def write_workbook(');
      expect(tree.has('testdata/dev/users.yaml')).toBe(true);
      expect([...tree.keys()].some((path) => path.endsWith('.xlsx'))).toBe(false);
      expect(text(tree, 'tests/test_data_files.py')).toContain('write_workbook(path, [');
    });

    it('faker alone keeps its data package text; every data option renders data/', () => {
      expect(text(generatePy(select({ data: ['faker'] })), `src/${PKG}/data/__init__.py`)).toBe('"""Test data factories."""\n');
      for (const id of ['factory-boy', 'polyfactory', 'hypothesis', ...DATA_FILES]) {
        const tree = generatePy(select({ data: [id] }));
        expect(tree.has(`src/${PKG}/data/__init__.py`), id).toBe(true);
        expect(text(tree, 'README.md'), id).toContain('data/');
      }
    });

    it('factory-boy and polyfactory build users and orders, with Faker when it is chosen', () => {
      for (const id of ['factory-boy', 'polyfactory']) {
        const plain = text(generatePy(select({ data: [id] })), `src/${PKG}/data/factories.py`);
        expect(plain).toContain('class UserFactory(');
        expect(plain).toContain('class OrderFactory(');
        expect(plain).not.toContain('new_user');
        const withFaker = text(generatePy(select({ data: ['faker', id] })), `src/${PKG}/data/factories.py`);
        expect(withFaker).toContain(`from ${PKG}.data.users import`);
        expect(text(generatePy(select({ data: [id] })), 'tests/test_factories.py')).toContain('OrderFactory');
      }
    });

    it('hypothesis: a strategy of users, a property test and a git-ignored database', () => {
      const tree = generatePy(select({ data: ['hypothesis'] }));
      expect(text(tree, `src/${PKG}/data/strategies.py`)).toContain('def users() -> st.SearchStrategy[');
      expect(text(tree, 'tests/test_properties.py')).toContain('@given(');
      expect(text(tree, '.gitignore')).toContain('.hypothesis/\n');
    });
  });

  describe('configuration and logging', () => {
    it('pydantic-settings validates the environment variables after the .env file is loaded', () => {
      const tree = generatePy(select({ config: ['python-dotenv', 'pydantic-settings'] }));
      const env = text(tree, `src/${PKG}/config/env.py`);
      expect(env).toContain(`from ${PKG}.config.validation import validate_environment`);
      const loaded = env.indexOf('os.environ[key] = value');
      const validated = env.indexOf('    validate_environment()');
      expect(loaded).toBeGreaterThan(0);
      expect(validated).toBeGreaterThan(loaded);
      expect(text(tree, `src/${PKG}/config/validation.py`)).toContain('class EnvironmentVariables(BaseSettings):');
      expect(text(tree, 'tests/test_config_validation.py')).toContain('validate_environment()');
    });

    it('structlog takes the place of loguru with the same logger API', () => {
      const tree = generatePy(select({ logging: ['structlog'], api: ['playwright-request', 'requests'] }));
      const logger = text(tree, `src/${PKG}/log/logger.py`);
      expect(logger).toContain('import structlog');
      expect(logger).toContain('def component_logger(component: str) -> Logger:');
      expect(text(tree, `src/${PKG}/config/env.py`)).toContain('log_level=_read("LOG_LEVEL", "INFO").upper()');
      expect(text(tree, 'tests/conftest.py')).toContain('with logger.contextualize(test=request.node.nodeid):');
      expect(text(tree, `src/${PKG}/pages/base_page.py`)).toContain('self._log.info("open page {}", self._path)');
      expect(text(tree, `src/${PKG}/api/requests_client.py`)).toContain('_log = component_logger("requests")');
      expect(text(tree, '.env.example')).toContain('# Level of the structlog logger: DEBUG, INFO (default), WARNING, ERROR or CRITICAL.\nLOG_LEVEL=\n');
      expect(text(tree, 'README.md')).toContain('- **structlog** (`src/');
      expect(text(tree, 'pyproject.toml')).not.toContain('loguru');
    });
  });

  describe('reports', () => {
    it('reportportal: off until RP_ENABLE=true, the launch attributes carry the environment', () => {
      const tree = generatePy(select({ reports: ['reportportal'], ci: ['github-actions'] }));
      const plugin = text(tree, `src/${PKG}/reporting/report_portal.py`);
      expect(plugin).toContain('def report_portal_options(');
      expect(text(tree, 'tests/conftest.py')).toContain(`pytest_plugins = [\n    "${PKG}.reporting.report_portal",\n]`);
      expect(text(tree, 'pyproject.toml')).toContain('rp_launch = "py-defaults-single"');
      expect(text(tree, '.env.example')).toContain('RP_ENABLE=\n');
      const workflow = text(tree, '.github/workflows/tests.yml');
      expect(workflow).toContain("RP_ENABLE: ${{ secrets.RP_API_KEY != '' && 'true' || 'false' }}");
      expect(parseYaml(workflow)).toBeTruthy();
    });

    it('allure3 builds the report from allure-results with npx', () => {
      const readme = text(generatePy(select({ reports: ['allure-pytest', 'allure3'] })), 'README.md');
      expect(readme).toContain('npx allure@3.34.1 generate allure-results');
    });
  });

  describe('test management', () => {
    it('xray and testrail: markers become JUnit properties, the JUnit report is on without CI', () => {
      const xray = generatePy(select({ tms: ['xray'], ci: [] }));
      expect(text(xray, `src/${PKG}/reporting/tms.py`)).toContain('def properties_of(');
      expect(text(xray, 'tests/test_tms_xray.py')).toContain('@pytest.mark.xray("PROJ-1", requirements="PROJ-7")');
      expect(text(xray, 'pyproject.toml')).toContain('"--junitxml=test-results/junit.xml"');
      const testrail = generatePy(select({ tms: ['testrail'] }));
      expect(text(testrail, 'tests/test_tms_testrail.py')).toContain('@pytest.mark.testrail("C1")');
      expect(text(testrail, 'pyproject.toml').match(/--junitxml/g)).toHaveLength(1);
    });

    it('zephyr-scale: test functions named after the case key are collected', () => {
      const tree = generatePy(select({ tms: ['zephyr-scale'] }));
      expect(text(tree, 'pyproject.toml')).toContain('python_functions = ["test_*", "[A-Z]*_T[0-9]*"]');
      expect(text(tree, 'tests/test_tms_zephyr.py')).toContain('def PROJ_T1_');
    });

    it('qase: the example links a test with @qase.id and mypy accepts the untyped package', () => {
      const tree = generatePy(select({ tms: ['qase'], quality: ['mypy'] }));
      expect(text(tree, 'tests/test_tms_qase.py')).toContain('@qase.id(1)');
      expect(text(tree, 'pyproject.toml')).toContain('module = ["qase", "qase.*"]');
    });

    it('GitHub Actions: every secret reaches only its own step, the job sees only whether it exists', () => {
      const tree = generatePy(select({ tms: ['xray'], reports: ['allure-pytest'] }));
      const workflow = text(tree, '.github/workflows/tests.yml');
      const parsed = parseYaml(workflow) as { jobs: { tests: { env: Record<string, string>; steps: { name?: string; env?: Record<string, string> }[] } } };
      expect(parsed.jobs.tests.env.HAS_XRAY_CLIENT_ID).toBe("${{ secrets.XRAY_CLIENT_ID != '' }}");
      const upload = parsed.jobs.tests.steps.find((step) => step.name === 'Import the results into Xray');
      expect(upload?.env?.XRAY_CLIENT_SECRET).toBe('${{ secrets.XRAY_CLIENT_SECRET }}');
      const secretSteps = parsed.jobs.tests.steps.filter((step) => JSON.stringify(step).includes('secrets.XRAY'));
      expect(secretSteps.map((step) => step.name)).toEqual(['Import the results into Xray']);
      for (const id of ['testrail', 'zephyr-scale', 'qase']) {
        const other = text(generatePy(select({ tms: [id] })), '.github/workflows/tests.yml');
        expect(parseYaml(other), id).toBeTruthy();
      }
      const testops = text(generatePy(select({ tms: ['allure-testops'], reports: ['allure-pytest'] })), '.github/workflows/tests.yml');
      expect(testops).toContain('if [ -n "$ALLURE_TOKEN" ]; then allurectl watch -- "$@"; else "$@"; fi');
      expect(testops).toContain('allurectl/releases/download/2.24.4/allurectl_linux_amd64');
      expect(parseYaml(testops)).toBeTruthy();
    });

    it('azure-test-plans: the pipeline runs the test cases of a plan with the AzureTestPlan task', () => {
      for (const buildtool of [[], ['poetry'], ['pip']]) {
        const tree = generatePy(select({ tms: ['azure-test-plans'], ci: ['azure-pipelines'], buildtool }));
        const pipeline = text(tree, 'azure-pipelines.yml');
        expect(pipeline).toContain("    condition: eq('${{ parameters.testPlan }}', 'none')");
        expect(pipeline).toContain('testLanguageInput: Python');
        const parsed = parseYaml(pipeline) as { parameters: { name: string }[]; jobs: unknown[] };
        expect(parsed.parameters.map((parameter) => parameter.name)).toEqual(['env', 'suite', 'testPlan', 'testSuite', 'testConfiguration']);
        expect(JSON.stringify(parsed.jobs)).toContain('AzureTestPlan@0');
      }
    });

    it('every test management option documents its link in the README', () => {
      for (const id of TMS) {
        const extra: Record<string, string[]> =
          id === 'allure-testops' ? { reports: ['allure-pytest'] } : id === 'azure-test-plans' ? { ci: ['azure-pipelines'] } : {};
        const readme = text(generatePy(select({ tms: [id], ...extra })), 'README.md');
        expect(readme, id).toContain('## Test management');
      }
    });
  });

  it('multi: the examples go to the core tests, the plugins to the core module, testdata/ stays at the root', () => {
    const tree = generatePy(
      select(
        {
          assertions: ['assertpy'],
          data: ['faker', 'factory-boy', 'hypothesis', 'data-csv'],
          config: ['python-dotenv', 'pydantic-settings'],
          logging: ['structlog'],
          reports: ['reportportal'],
          tms: ['xray'],
        },
        'multi',
      ),
    );
    expect(tree.has('testdata/dev/users.csv')).toBe(true);
    for (const file of ['test_assertpy.py', 'test_data_files.py', 'test_factories.py', 'test_properties.py', 'test_tms_xray.py']) {
      expect(pathOf(tree, file)).toBe(`framework/framework-core/tests/${file}`);
    }
    expect(pathOf(tree, 'reporting/tms.py')).toBe(`framework/framework-core/src/${PKG}_core/reporting/tms.py`);
    expect(text(tree, 'conftest.py')).toContain(
      `pytest_plugins = [\n    "${PKG}_core.reporting.report_portal",\n    "${PKG}_core.reporting.tms",\n]`,
    );
    expect(text(tree, pathOf(tree, 'data/factories.py'))).toContain(`from ${PKG}_core.data.users import`);
  });
});
