import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { applyRequiredDefaults, resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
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
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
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
      [{ assertions: ['pytest-check'] }, ['pytest-check==3.2.0']],
      [{ data: ['factory-boy', 'hypothesis'] }, ['factory-boy==3.3.3', 'hypothesis==6.173.3']],
      [{ data: ['polyfactory'] }, ['polyfactory==3.5.0']],
      [{ data: ['data-excel', 'data-yaml'] }, ['openpyxl==3.1.5', 'defusedxml==0.7.1', 'pyyaml==6.0.4']],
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
    expect(typed).toContain('"types-openpyxl==3.1.5.20261204"');
    expect(typed).toContain('"types-pyyaml==6.0.12.20261206"');
    const csv = text(generatePy(select({ data: ['data-csv', 'data-json'] })), 'pyproject.toml');
    expect(csv).not.toMatch(/openpyxl|defusedxml|pyyaml/);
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

    it('pytest-check: an example test, and pytest loads the plugin itself when the project masks no secrets', () => {
      const tree = generatePy(select({ assertions: ['pytest-check'] }));
      expect(text(tree, 'tests/test_soft_checks.py')).toContain('from pytest_check import check');
      expect(text(tree, 'README.md')).toContain('- **pytest-check** (`tests/test_soft_checks.py`)');
      expect(text(tree, 'pyproject.toml')).not.toContain('no:check');
      expect([...tree.keys()].filter((path) => /soft_checks/.test(path))).toEqual(['tests/test_soft_checks.py']);
    });

    // The choices that make each option with secret redaction (the infra-base templates) selectable.
    const MASKING: Record<string, Record<string, string[]>> = {
      'auth-client': { infrastructure: ['keycloak'] },
      'aws-secrets-manager': { infrastructure: ['aws-secrets-manager'] },
      'azure-playwright': { infrastructure: ['azure-playwright'] },
      'browserstack-web': { infrastructure: ['browserstack-web'] },
      'hashicorp-vault': { infrastructure: ['hashicorp-vault'] },
      'playwright-server': { infrastructure: ['playwright-server'] },
      'sauce-labs-web': { infrastructure: ['sauce-labs-web'] },
      'selenium-grid': { web: ['selenium'], api: ['requests'], infrastructure: ['selenium-grid'] },
      'testmu-ai-web': { infrastructure: ['testmu-ai-web'] },
    };

    it('every option that masks secrets in the reports is covered below', () => {
      const masking = catalog.options.filter((option) => option.templates?.includes('infra-base')).map((option) => option.id);
      expect(masking.sort()).toEqual(Object.keys(MASKING));
    });

    it.each(Object.keys(MASKING).flatMap((id) => (['single', 'multi'] as const).map((structure) => [id, structure] as const)))(
      'pytest-check is registered after the secret redaction of conftest.py (%s, %s)',
      (id, structure) => {
        const selection = applyRequiredDefaults(catalog, select({ ...MASKING[id], assertions: ['pytest-check'] }, structure));
        expect(resolve(catalog, selection).options.map(({ option }) => option.id)).toContain(id);
        const tree = generatePy(selection);
        expect(text(tree, 'pyproject.toml')).toContain('    "-p",\n    "no:check",\n');
        const conftest = text(tree, structure === 'multi' ? 'conftest.py' : 'tests/conftest.py');
        expect(conftest).toMatch(/pytest_plugins = \[\n(?: {4}".*",\n)* {4}"[\w.]+\.infra\.soft_checks",\n\]/);
        expect(conftest).toContain('redaction_hooks(SECRET_VARIABLES');
        expect(text(tree, 'README.md')).toContain('The helpers print their operands as they are');
        pathOf(tree, 'infra/soft_checks.py');
        pathOf(tree, 'tests/infra/test_soft_checks_redaction.py');
        const without = generatePy({ ...selection, choices: { ...selection.choices, assertions: [] } });
        expect([...without.keys()].filter((path) => /soft_checks/.test(path))).toEqual([]);
        expect(text(without, 'pyproject.toml')).not.toContain('no:check');
      },
    );

    it.each(Object.keys(MASKING).flatMap((id) => (['single', 'multi'] as const).map((structure) => [id, structure] as const)))(
      'the clients of Qase and ReportPortal send masked results (%s, %s)',
      (id, structure) => {
        const treeWith = (choices: Record<string, string[]>): FileTree =>
          generatePy(applyRequiredDefaults(catalog, select({ ...MASKING[id], ...choices }, structure)));
        const conftestOf = (tree: FileTree): string => text(tree, structure === 'multi' ? 'conftest.py' : 'tests/conftest.py');
        for (const [choices, own, other] of [
          [{ tms: ['qase'] }, 'QaseCoreReporter', 'RPClient'],
          [{ reports: ['reportportal'] }, 'RPClient', 'QaseCoreReporter'],
        ] as const) {
          const tree = treeWith(choices as unknown as Record<string, string[]>);
          expect(conftestOf(tree)).toMatch(/pytest_plugins = \[\n(?: {4}".*",\n)* {4}"[\w.]+\.infra\.client_redaction",\n\]/);
          const plugin = text(tree, pathOf(tree, 'infra/client_redaction.py'));
          expect(plugin).toContain(own);
          expect(plugin).not.toContain(other);
          pathOf(tree, 'tests/infra/test_client_redaction.py');
        }
        const plain = treeWith({});
        expect(conftestOf(plain)).toContain('pytest_runtest_logreport, pytest_collectreport = final_redaction(SECRET_VARIABLES)\n');
        expect([...plain.keys()].filter((path) => path.includes('client_redaction'))).toEqual([]);
      },
    );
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
      // On the nightly and manual runs only: a pull request run neither enables the agent nor gets the key.
      const nonPr = "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')";
      const run = (parseYaml(workflow) as { jobs: { tests: { steps: { env?: Record<string, string> }[] } } }).jobs.tests.steps.find(
        (step) => step.env?.RP_ENABLE !== undefined,
      );
      expect(run?.env?.RP_ENABLE).toBe(`\${{ ${nonPr} && secrets.RP_API_KEY != '' && 'true' || 'false' }}`);
      expect(run?.env?.RP_API_KEY).toBe(`\${{ ${nonPr} && secrets.RP_API_KEY || '' }}`);
      expect(text(generatePy(select({ reports: ['reportportal'], ci: ['github-actions'] })), 'README.md')).toContain(
        'a pull request run sends nothing and gets no key.',
      );
    });

    it('allure3 builds the report from allure-results with npx, the README and the tutorials name its version', () => {
      const readme = text(generatePy(select({ reports: ['allure-pytest', 'allure3'] })), 'README.md');
      expect(readme).toContain('npx allure@3.34.1 generate allure-results');
      // The Node.js requirement of that release comes from tools.ts (engines.node of npm allure), not from the template.
      expect(readme).toContain('it needs Node.js 22.18 or newer');
      for (const tutorial of ['tutorial-en', 'tutorial-uk']) {
        const withAllure3 = text(generatePy(select({ reports: ['allure-pytest', 'allure3'], learning: [tutorial] })), 'TUTORIAL.md');
        expect(withAllure3, tutorial).toContain('`npx allure@3.34.1 generate allure-results --open --host 127.0.0.1`');
        expect(withAllure3, tutorial).not.toContain('allure serve');
        const allure2 = text(generatePy(select({ reports: ['allure-pytest'], learning: [tutorial] })), 'TUTORIAL.md');
        expect(allure2, tutorial).toContain('`allure serve allure-results`');
      }
    });
  });

  describe('test management', () => {
    it('xray and testrail: markers become JUnit properties, the JUnit report is on without CI', () => {
      const xray = generatePy(select({ tms: ['xray'], ci: [] }));
      const plugin = text(xray, `src/${PKG}/reporting/tms.py`);
      expect(plugin).toContain('def properties_of(');
      // A list of requirements becomes the keys separated by commas, not the text of the list.
      expect(plugin).toContain('properties.append(("requirements", _requirements(mark)))');
      expect(plugin).toContain('return ",".join(value)');
      const example = text(xray, 'tests/test_tms_xray.py');
      expect(example).toContain('@pytest.mark.xray("PROJ-1", requirements="PROJ-7")');
      expect(example).toContain('[("test_key", "PROJ-1"), ("requirements", "PROJ-7,PROJ-8")]');
      expect(text(xray, 'pyproject.toml')).toContain('"--junitxml=test-results/junit.xml"');
      const testrail = generatePy(select({ tms: ['testrail'] }));
      expect(text(testrail, `src/${PKG}/reporting/tms.py`)).not.toContain('_requirements');
      expect(text(testrail, 'tests/test_tms_testrail.py')).toContain('@pytest.mark.testrail("C1")');
      expect(text(testrail, 'pyproject.toml').match(/--junitxml/g)).toHaveLength(1);
    });

    it('zephyr-scale: test functions named after the case key are collected, with their case on every OS', () => {
      const tree = generatePy(select({ tms: ['zephyr-scale'] }));
      expect(text(tree, 'pyproject.toml')).toContain('python_functions = ["test", "[A-Z]*_T[0-9]*"]');
      expect(text(tree, 'tests/test_tms_zephyr.py')).toContain('def PROJ_T1_');
      // pytest matches python_functions with fnmatch, which ignores case on Windows; the plugin applies fnmatchcase.
      const plugin = text(tree, `src/${PKG}/reporting/zephyr.py`);
      expect(plugin).toContain('name.startswith(pattern) or fnmatchcase(name, pattern)');
      // A function with __test__ = True is collected whatever its name, as pytest does.
      expect(plugin).toContain('or is_marked_as_test(obj)\n');
      expect(plugin).toContain('return getattr(obj, "__test__", False) is True');
      expect(text(tree, 'tests/test_tms_zephyr.py')).toContain('check_collected_by_its_test_attribute.__test__ = True');
      expect(plugin).toContain('@pytest.hookimpl(wrapper=True)\ndef pytest_pycollect_makeitem(');
      expect(text(tree, 'tests/conftest.py')).toContain(`pytest_plugins = [\n    "${PKG}.reporting.zephyr",\n]`);
      expect(text(tree, 'tests/test_tms_zephyr.py')).toContain('def make_t1_note() -> str:');
      const other = generatePy(select({ tms: ['xray'] }));
      expect([...other.keys()].some((path) => path.endsWith('reporting/zephyr.py'))).toBe(false);
    });

    it('qase: the example links a test with @qase.id and mypy accepts the untyped package', () => {
      const tree = generatePy(select({ tms: ['qase'], quality: ['mypy'] }));
      expect(text(tree, 'tests/test_tms_qase.py')).toContain('@qase.id(1)');
      const pyproject = text(tree, 'pyproject.toml');
      expect(pyproject).toContain('module = ["qase", "qase.*"]');
      // Only the warning about the module `pytest`, with its exact message.
      expect(pyproject).toContain(
        'filterwarnings = [\n    "ignore:Module already imported so cannot be rewritten; pytest$:pytest.PytestAssertRewriteWarning",\n]',
      );
      expect(text(generatePy(select({ tms: ['xray'] })), 'pyproject.toml')).not.toContain('filterwarnings');
    });

    type Step = { name?: string; uses?: string; if?: string; shell?: string; env?: Record<string, string>; run?: string; with?: Record<string, string> };
    type Job = { needs?: string; if?: string; permissions?: Record<string, string>; env?: Record<string, string>; outputs?: Record<string, string>; steps: Step[] };
    const workflowOf = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}) => {
      const workflow = text(generatePy(select(choices, 'single', project)), '.github/workflows/tests.yml');
      return { workflow, jobs: (parseYaml(workflow) as { jobs: Record<string, Job> }).jobs };
    };
    const NON_PR = "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')";

    it('GitHub Actions: the JUnit report goes to the TMS from a separate job, never from a pull request', () => {
      for (const id of ['xray', 'zephyr-scale', 'testrail']) {
        const { jobs } = workflowOf({ tms: [id] });
        const tests = jobs.tests as Job;
        const upload = jobs['tms-upload'] as Job;
        expect(tests.outputs?.junit, id).toBe('${{ steps.junit.outcome }}');
        expect(JSON.stringify(tests), id).not.toMatch(/XRAY|ZEPHYR|TESTRAIL/);
        expect(upload.needs, id).toBe('tests');
        expect(upload.if, id).toBe(`\${{ !cancelled() && ${NON_PR} && needs.tests.outputs.junit == 'success' }}`);
        expect(upload.permissions, id).toEqual({});
        expect(upload.steps.some((step) => step.uses?.startsWith('actions/checkout')), id).toBe(false);
        expect(upload.steps[0]?.uses, id).toBe('actions/download-artifact@v8');
        for (const step of upload.steps.slice(1)) {
          expect(step.shell, id).toBe('bash');
          expect(step.run?.startsWith('set -euo pipefail\n'), id).toBe(true);
        }
      }
      const { jobs } = workflowOf({ tms: ['xray'] });
      expect(jobs['tms-upload']?.env?.HAS_XRAY).toBe("${{ secrets.XRAY_CLIENT_ID != '' && secrets.XRAY_CLIENT_SECRET != '' }}");
      const xray = jobs['tms-upload']?.steps.find((step) => step.name === 'Import the results into Xray');
      expect(xray?.run).toContain(`if [ -z "$token" ]; then echo '::error::Xray returned no token.'; exit 1; fi`);
      expect(xray?.run).toContain('| curl -fsS -X POST -H \'Content-Type: application/json\' --data @- ');
      expect(xray?.run).toContain("printf 'Authorization: Bearer %s\\n' \"$token\" \\\n");
      for (const id of ['qase', 'allure-testops']) {
        const { workflow, jobs: other } = workflowOf({ tms: [id], reports: ['allure-pytest'] });
        expect(other['tms-upload'], id).toBeUndefined();
        expect(workflow, id).toContain(NON_PR);
      }
      expect(workflowOf({}).jobs['tms-upload']).toBeUndefined();
    });

    it('GitHub Actions: no secret on a command line, the project name reaches the shell only as a variable', () => {
      const name = `O'Brien \${{ github.token }} "x" $(id) Suite`;
      const { workflow, jobs } = workflowOf({ tms: ['testrail'] }, { name });
      const step = jobs['tms-upload']?.steps.find((found) => found.name === 'Send the results to TestRail');
      expect(step?.env?.TR_CLI_KEY).toBe('${{ secrets.TESTRAIL_API_KEY }}');
      expect(step?.env?.TR_CLI_HOST).toBe('${{ vars.TESTRAIL_URL }}');
      // A GitHub expression literal: the runner reads ${{ inside it as text.
      expect(step?.env?.PROJECT_NAME).toBe(`\${{ 'O''Brien \${{ github.token }} "x" $(id) Suite' }}`);
      expect(step?.run).toContain('pipx run --spec trcli==1.16.1 trcli -y parse_junit ');
      expect(step?.run).toContain('--title "$PROJECT_NAME $SUITE run $GITHUB_RUN_NUMBER"');
      expect(workflow).not.toMatch(/ -k |--key|O'Brien[^']/);
      const readme = text(generatePy(select({ tms: ['testrail'] }, 'single', { name })), 'README.md');
      expect(readme).toContain("--title 'Test run'");
      expect(readme.split('\n').filter((line) => line.includes('trcli') && line.includes('Brien'))).toEqual([]);
      expect(readme).toContain('# TR_CLI_KEY');
    });

    it('GitHub Actions: allurectl is checked by its SHA-256 before it runs, only on the nightly and manual runs', () => {
      const { workflow, jobs } = workflowOf({ tms: ['allure-testops'], reports: ['allure-pytest'] });
      expect(workflow).toContain('if [ -n "$ALLURE_TOKEN" ]; then allurectl watch -- "$@"; else "$@"; fi');
      expect(workflow).toContain('allurectl/releases/download/2.24.4/allurectl_linux_amd64');
      expect(workflow).toContain('curl -fsSL --retry 3 -o "$RUNNER_TEMP/allurectl/allurectl"');
      expect(jobs.tests?.steps[0]).toEqual({ uses: 'actions/checkout@v7', with: { 'persist-credentials': false } });
      expect(workflow).toContain(
        'echo "c295d3b0a88ad9687abb3a16198eb8e9f145b92427c53c48176ade58411da848  $RUNNER_TEMP/allurectl/allurectl" | sha256sum -c -',
      );
      expect(jobs.tests?.env?.HAS_ALLURE_TOKEN).toBe(`\${{ ${NON_PR} && secrets.ALLURE_TOKEN != '' }}`);
      const versioned = (version: string): Catalog => ({
        ...catalog,
        options: catalog.options.map((option) =>
          option.id === 'allure-testops'
            ? { ...option, versions: option.versions.map((variant) => ({ ...variant, version })) }
            : option,
        ),
      });
      const selection = select({ tms: ['allure-testops'], reports: ['allure-pytest'] });
      expect(() => generatePython(resolve(versioned('2.24.5'), selection), TEMPLATES, { generatorVersion: '0.1.0' })).toThrow(
        'No SHA-256 of allurectl 2.24.5',
      );
      expect(() => generatePython(resolve(versioned('n/a'), selection), TEMPLATES, { generatorVersion: '0.1.0' })).toThrow(
        'not the version of its tool',
      );
    });

    it('azure-test-plans: the pipeline runs the test cases of a plan with the AzureTestPlan task', () => {
      for (const buildtool of [[], ['poetry'], ['pip']]) {
        const tree = generatePy(select({ tms: ['azure-test-plans'], ci: ['azure-pipelines'], buildtool }));
        const pipeline = text(tree, 'azure-pipelines.yml');
        // The test plan parameter is read when the pipeline is compiled, never pasted into a runtime expression.
        expect(pipeline).not.toContain("'${{ parameters.testPlan }}'");
        expect(pipeline).toContain("    displayName: Tests\n");
        const parsed = parseYaml(pipeline) as {
          parameters: { name: string }[];
          jobs: ({ job: string } & Record<string, unknown>)[];
        };
        const [tests, testPlan] = parsed.jobs;
        expect(tests?.["${{ if ne(parameters.testPlan, 'none') }}"]).toEqual({ condition: false });
        expect(tests?.condition).toBeUndefined();
        expect(testPlan?.job).toBe('testPlan');
        expect(testPlan?.["${{ if eq(parameters.testPlan, 'none') }}"]).toEqual({ condition: false });
        expect(testPlan?.["${{ if ne(parameters.testPlan, 'none') }}"]).toEqual({
          condition: "ne(variables['Build.Reason'], 'PullRequest')",
        });
        expect(pipeline).toContain('testLanguageInput: Python');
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

  it('multi: the README names the example assertion tests by their place in the core module', () => {
    const tree = generatePy(select({ assertions: ['assertpy', 'pyhamcrest', 'dirty-equals'] }, 'multi'));
    const readme = text(tree, 'README.md');
    for (const file of ['test_assertpy.py', 'test_hamcrest.py', 'test_dirty_equals.py']) {
      expect(pathOf(tree, file)).toBe(`framework/framework-core/tests/${file}`);
      expect(readme, file).toContain(`framework/framework-core/tests/${file}`);
      expect(readme, file).not.toContain(` tests/${file}`);
    }
  });
});
