import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PYTHON_EXPECT_KEYS,
  UV_INTERPRETER_VARS,
  UV_SYNC_VARS,
  catalogPackageManager,
  catalogUvVersion,
  collectedNodeIds,
  junitCaseOfNodeId,
  junitCounts,
  junitExecutedTests,
  junitTestCases,
  packageManagerEnvironment,
  packageManagerVersionCommand,
  packageManagerVersionProblem,
  pipEditablesOf,
  pyprojectPackageManagerProblem,
  pythonCheckCommands,
  pythonDockerProblem,
  pythonTagExpectProblem,
  pythonExpectProblems,
  pythonInstallCommands,
  pythonModuleCommand,
  pythonModulesOf,
  pythonPackagesProbe,
  modulesInPlaceProblem,
  pythonReportOutputs,
  pythonTaggedRunArgs,
  pythonTaggedRunsOf,
  pythonVenvProbe,
  pythonVersionOf,
  reportOutputProblem,
  taggedCollectionProblem,
  taggedLeakProblem,
  taggedRunCountProblem,
  uvEnvironment,
  uvExecutable,
  uvRunModule,
  uvVenvProbe,
  uvVersionOf,
  uvVersionProblem,
  venvProbeProblem,
  venvPython,
  withPythonPackageManager,
} from '../../../harness/python-combo.mjs';
import { pickVariant } from '../../engine/src/versions.ts';

// Plan 9a R-P16: the pure helpers of the harness for Python combos (run-harness.mjs `runPythonCombo`).

// As pytest 9 writes it: deselected tests are not reported, skipped ones are.
const PYTEST_JUNIT =
  '<?xml version="1.0" encoding="utf-8"?><testsuites name="pytest tests"><testsuite name="pytest" errors="0" failures="0" ' +
  'skipped="1" tests="3" time="0.030" timestamp="2026-12-15T21:24:09.977326+02:00" hostname="h"><testcase classname="test_a" ' +
  'name="test_one" time="0.001" /><testcase classname="test_a" name="test_two" time="0.000" /><testcase classname="test_a" ' +
  'name="test_three" time="0.000"><skipped type="pytest.skip" message="unconditional skip">test_a.py:7</skipped></testcase>' +
  '</testsuite></testsuites>';

describe('harness/python-combo.mjs', () => {
  it('reads the counts of a pytest JUnit XML report and counts the executed tests without the skipped ones', () => {
    const counts = junitCounts(PYTEST_JUNIT);
    expect(counts).toEqual({ tests: 3, failures: 0, errors: 0, skipped: 1 });
    expect(junitExecutedTests(counts)).toBe(2);
  });

  it('sums every testsuite of a report, not the enclosing testsuites element', () => {
    const xml =
      '<testsuites tests="99" skipped="99"><testsuite tests="2" failures="1" errors="0" skipped="0"></testsuite>' +
      '<testsuite errors="1" tests="4" skipped="3"/></testsuites>';
    expect(junitCounts(xml)).toEqual({ tests: 6, failures: 1, errors: 1, skipped: 3 });
  });

  it('ignores testsuite tags inside comments and CDATA sections', () => {
    const xml =
      '<?xml version="1.0"?><!-- <testsuite tests="50"/> --><testsuites><testsuite tests="2" skipped="1">' +
      '<testcase name="a"><system-out><![CDATA[<testsuite tests="70" skipped="0">]]></system-out></testcase>' +
      '</testsuite></testsuites>';
    expect(junitCounts(xml)).toEqual({ tests: 2, failures: 0, errors: 0, skipped: 1 });
  });

  it('counts only the top-level suites: the children of testsuites, or a root testsuite, not nested ones', () => {
    const nested = '<testsuites><testsuite tests="3"><testsuite tests="2"/></testsuite><testsuite tests="1"/></testsuites>';
    expect(junitCounts(nested).tests).toBe(4);
    expect(junitCounts('<testsuite tests="5" skipped="2"><testsuite tests="9"/></testsuite>')).toEqual({ tests: 5, failures: 0, errors: 0, skipped: 2 });
    expect(() => junitCounts('<report><testsuite tests="1"/></report>')).toThrow(/root element is <report>/);
  });

  it('reads attributes with spaces around = and single quotes, and values holding >', () => {
    const xml = `<testsuites><testsuite name="a > b" tests = '4' failures= "0" errors ='0' skipped =  "1"/></testsuites>`;
    expect(junitCounts(xml)).toEqual({ tests: 4, failures: 0, errors: 0, skipped: 1 });
  });

  it('requires tests on every counted suite and non-negative integer counts', () => {
    expect(() => junitCounts('<testsuites><testsuite tests="1"/><testsuite skipped="0"/></testsuites>')).toThrow(/no "tests" attribute/);
    expect(() => junitCounts('<testsuite tests="-1"/>')).toThrow(/tests="-1", expected a non-negative integer/);
    expect(() => junitCounts('<testsuite tests="2.5"/>')).toThrow(/tests="2.5"/);
    expect(() => junitCounts('<testsuite tests="3" skipped="x"/>')).toThrow(/skipped="x"/);
    expect(() => junitCounts('<testsuite tests=""/>')).toThrow(/tests=""/);
  });

  it('counts an empty run (no tests collected) as 0 and rejects a report without a testsuite', () => {
    const empty = '<testsuites name="pytest tests"><testsuite name="pytest" errors="0" failures="0" skipped="0" tests="0" time="0.01"></testsuite></testsuites>';
    expect(junitExecutedTests(junitCounts(empty))).toBe(0);
    expect(() => junitCounts('<testsuites name="pytest tests"></testsuites>')).toThrow(/testsuite/);
    expect(() => junitCounts('')).toThrow(/testsuite/);
  });

  it('accepts the expect keys of a TypeScript combo, docker included', () => {
    expect(PYTHON_EXPECT_KEYS).toEqual(['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax', 'fullRunExceedsSmoke', 'docker', 'a11y']);
    expect(pythonExpectProblems({ a11y: true })).toEqual([]);
    expect(pythonExpectProblems({ a11y: 'yes' })).toEqual(['"expect.a11y" must be true or false']);
    expect(pythonExpectProblems({ fullRunExceedsSmoke: false, docker: true })).toEqual([]);
    expect(pythonExpectProblems(undefined)).toEqual([]);
    expect(pythonExpectProblems({ smokeTestsMin: 4, smokeTestsMax: 4, fullTestsMin: 7, fullTestsMax: 7, fullRunExceedsSmoke: true })).toEqual([]);
    expect(pythonExpectProblems({ smokeTestsMax: 0, fullTestsMax: 0 })).toEqual([]);
  });

  it('rejects unknown keys, bad counts and bad flags in expect', () => {
    expect(pythonExpectProblems([])).toEqual(['"expect" must be an object']);
    expect(pythonExpectProblems(null)).toEqual(['"expect" must be an object']);
    expect(pythonExpectProblems({ verify: true })).toEqual([
      '"expect" key "verify" is not supported for Python combos (allowed: smokeTestsMin, smokeTestsMax, fullTestsMin, fullTestsMax, fullRunExceedsSmoke, docker, a11y)',
    ]);
    expect(pythonExpectProblems({ smokeTestsMin: -1, fullTestsMax: 1.5, fullRunExceedsSmoke: 'yes', docker: 1 })).toEqual([
      '"expect.smokeTestsMin" must be a non-negative integer',
      '"expect.fullTestsMax" must be a non-negative integer',
      '"expect.fullRunExceedsSmoke" must be true or false',
      '"expect.docker" must be true or false',
    ]);
  });

  describe('tagged runs (plan 9b, R-P119)', () => {
    const PYPROJECT = [
      'markers = [',
      '    "smoke: fast, essential checks (uv run pytest -m smoke)",',
      '    "docker: left out of the default run (uv run pytest -m docker)",',
      '    "perf: left out of the default run (uv run pytest -m perf)",',
      ']',
      'addopts = [',
      '    "--strict-markers",',
      '    # The tagged tests stay out of the default run; an `-m` on the command line replaces this one (`-m docker`).',
      '    "-m",',
      '    "not (docker or perf)",',
      '    "--numprocesses=auto",',
      ']',
    ].join('\n');
    const SINGLE = 'addopts = [\n    "--strict-markers",\n    "-m",\n    "not docker",\n]\n';

    it('reads the tags the default run leaves out from the addopts filter', () => {
      expect(pythonTaggedRunsOf(PYPROJECT)).toEqual(['docker', 'perf']);
      expect(pythonTaggedRunsOf(SINGLE)).toEqual(['docker']);
      expect(pythonTaggedRunsOf('addopts = [\n    "--strict-markers",\n]\n')).toEqual([]);
    });

    it('expect.docker is set exactly when docker is a tag', () => {
      expect(pythonDockerProblem({ docker: true }, ['docker', 'perf'])).toBeUndefined();
      expect(pythonDockerProblem(undefined, ['perf'])).toBeUndefined();
      expect(pythonDockerProblem({ docker: false }, [])).toBeUndefined();
      expect(pythonDockerProblem({}, ['docker'])).toBe('pyproject.toml leaves the docker tests out of the default run: set "expect.docker": true');
      expect(pythonDockerProblem({ docker: true }, ['perf'])).toBe('"expect.docker" is set, but pyproject.toml has no docker tag');
      // Plan 9h, L1: the a11y run of the harness, the same rule.
      expect(pythonTagExpectProblem({ a11y: true }, ['a11y', 'docker'], 'a11y')).toBeUndefined();
      expect(pythonTagExpectProblem({ docker: true }, ['docker'], 'a11y')).toBeUndefined();
      expect(pythonTagExpectProblem({ docker: true }, ['docker', 'a11y'], 'a11y')).toBe('pyproject.toml leaves the a11y tests out of the default run: set "expect.a11y": true');
      expect(pythonTagExpectProblem({ a11y: true }, ['perf'], 'a11y')).toBe('"expect.a11y" is set, but pyproject.toml has no a11y tag');
    });

    it('selects the tagged tests in one process when pytest-xdist is configured', () => {
      expect(pythonTaggedRunArgs(['docker', 'perf'], PYPROJECT)).toEqual(['-m', 'docker or perf', '-n', '0']);
      expect(pythonTaggedRunArgs(['docker'], SINGLE)).toEqual(['-m', 'docker']);
    });

    it('reads the node ids of `pytest --co -q`, without the summary', () => {
      const out = 'tests/db/test_sql.py::test_insert\ntests/db/test_sql.py::TestRows::test_read[sqlite-1]\n\n2/9 tests collected (7 deselected) in 0.31s\n';
      expect(collectedNodeIds(out)).toEqual(['tests/db/test_sql.py::test_insert', 'tests/db/test_sql.py::TestRows::test_read[sqlite-1]']);
      expect(collectedNodeIds('no tests collected (9 deselected) in 0.2s\n')).toEqual([]);
    });

    it('maps a node id to the classname and name pytest writes into the JUnit report', () => {
      expect(junitCaseOfNodeId('tests/db/test_sql.py::test_insert')).toEqual({ classname: 'tests.db.test_sql', name: 'test_insert' });
      expect(junitCaseOfNodeId('framework/m/tests/test_a.py::TestRows::test_read[a::b/c]')).toEqual({
        classname: 'framework.m.tests.test_a.TestRows',
        name: 'test_read[a::b/c]',
      });
    });

    it('reads the test cases of a JUnit report, attributes unescaped', () => {
      const xml = '<testsuites><testsuite tests="2"><testcase classname="t.test_a" name="test_x[&quot;a&quot; &amp; b]"/>' +
        "<testcase name='test_y' classname='t.test_a'><skipped/></testcase></testsuite></testsuites>";
      expect(junitTestCases(xml)).toEqual([
        { classname: 't.test_a', name: 'test_x["a" & b]' },
        { classname: 't.test_a', name: 'test_y' },
      ]);
    });

    it('reports tagged tests that a run executed or skipped, which the default filter must leave out', () => {
      const ids = ['tests/test_a.py::test_two', 'tests/test_b.py::test_docker'];
      const xml = PYTEST_JUNIT.replace(/classname="test_a"/g, 'classname="tests.test_a"');
      expect(taggedLeakProblem(ids, xml, 'smoke')).toBe('the smoke run ran 1 tagged test, which only its -m run may run: tests/test_a.py::test_two');
      expect(taggedLeakProblem(['tests/test_b.py::test_docker'], xml, 'full')).toBeUndefined();
      expect(taggedLeakProblem([], xml, 'full')).toBeUndefined();
    });

    it('needs a tagged test and a tagged run of at least one test with the examples; none without them (R-P123)', () => {
      expect(taggedCollectionProblem(0, ['docker'], true)).toBe('no test is marked docker, though pyproject.toml leaves those tags out');
      expect(taggedCollectionProblem(2, ['docker'], true)).toBeUndefined();
      // Without the examples (includeExamples: false) the Testcontainers fixtures stay, but no test uses them.
      expect(taggedCollectionProblem(0, ['docker', 'perf'], false)).toBeUndefined();
      expect(taggedRunCountProblem('docker', 0, true)).toBe('the docker run executed no test (all skipped or none found); is the Docker daemon running?');
      expect(taggedRunCountProblem('docker', 3, true)).toBeUndefined();
      expect(taggedRunCountProblem('docker', 0, false)).toBeUndefined();
      expect(taggedRunCountProblem('docker', 1, false)).toBe('the docker run of a project without examples ran 1 tests');
      expect(taggedRunCountProblem('a11y', 0, true)).toBe('the a11y run executed no test (all skipped or none found)');
    });
  });

  it('reads the Python version of a build option', () => {
    expect(pythonVersionOf('python-312')).toBe('3.12');
    expect(pythonVersionOf('python-314')).toBe('3.14');
    expect(pythonVersionOf('node-24')).toBeUndefined();
    expect(pythonVersionOf('python-3')).toBeUndefined();
    expect(pythonVersionOf('python-3.14')).toBeUndefined();
    expect(pythonVersionOf(undefined)).toBeUndefined();
  });

  it('runs uv from HARNESS_UV, else from PATH', () => {
    expect(uvExecutable({})).toBe('uv');
    expect(uvExecutable({ HARNESS_UV: '' })).toBe('uv');
    expect(uvExecutable({ HARNESS_UV: 'tools/uv/uv.exe' })).toBe(resolve('tools/uv/uv.exe'));
  });

  it('runs uv without Python downloads and with uv-managed Pythons only, keeping its install and cache directories', () => {
    const env = uvEnvironment({
      PATH: '/bin',
      UV_PYTHON_INSTALL_DIR: '/py',
      UV_CACHE_DIR: '/cache',
      UV_PYTHON_DOWNLOADS: 'automatic',
      UV_PYTHON: '3.10',
      VIRTUAL_ENV: '/venv',
      CONDA_PREFIX: '/conda',
      CONDA_DEFAULT_ENV: 'base',
      uv_managed_python: '0',
    });
    expect(env).toEqual({ PATH: '/bin', UV_PYTHON_INSTALL_DIR: '/py', UV_CACHE_DIR: '/cache', UV_PYTHON_DOWNLOADS: 'never', UV_MANAGED_PYTHON: '1' });
  });

  it('drops every variable that changes the interpreter or the sync, and keeps the index settings', () => {
    const changing = [
      'UV_PYTHON_PREFERENCE', 'UV_NO_MANAGED_PYTHON', 'UV_SYSTEM_PYTHON', 'UV_PROJECT_ENVIRONMENT', 'PYTHONHOME',
      'UV_NO_DEV', 'UV_NO_DEFAULT_GROUPS', 'UV_FROZEN', 'UV_LOCKED', 'UV_NO_SYNC', 'UV_OFFLINE', 'UV_ENV_FILE',
    ];
    for (const name of changing) expect([...UV_INTERPRETER_VARS, ...UV_SYNC_VARS]).toContain(name);
    const env = uvEnvironment({ ...Object.fromEntries(changing.map((n) => [n, '1'])), uv_no_dev: '1', UV_DEFAULT_INDEX: 'https://mirror/simple' });
    expect(env).toEqual({ UV_DEFAULT_INDEX: 'https://mirror/simple', UV_PYTHON_DOWNLOADS: 'never', UV_MANAGED_PYTHON: '1' });
  });

  it('runs a tool as a module of the venv interpreter without a second sync', () => {
    expect(uvRunModule('pytest', ['-m', 'smoke', '--junitxml=out/x.xml'])).toEqual([
      'run', '--no-sync', 'python', '-P', '-m', 'pytest', '-m', 'smoke', '--junitxml=out/x.xml',
    ]);
    expect(uvRunModule('mypy')).toEqual(['run', '--no-sync', 'python', '-P', '-m', 'mypy']);
    const probe = uvVenvProbe(['pytest', 'ruff']);
    expect(probe.slice(0, 5)).toEqual(['run', '--no-sync', 'python', '-P', '-c']);
    expect(probe.slice(-2)).toEqual(['pytest', 'ruff']);
  });

  it('fails a probe that shows another interpreter or modules missing from the venv', () => {
    const ok = JSON.stringify({ prefix: '/p/.venv', missing: [] });
    expect(venvProbeProblem(`${ok}\n`, '/p/.venv')).toBeUndefined();
    expect(venvProbeProblem(JSON.stringify({ prefix: '/opt/anaconda3', missing: [] }), '/p/.venv')).toBe(
      "uv run uses the Python at /opt/anaconda3, not the project's /p/.venv",
    );
    expect(venvProbeProblem(JSON.stringify({ prefix: '/p/.venv', missing: ['pytest', 'mypy'] }), '/p/.venv')).toBe(
      "pytest, mypy not installed in the project's virtual environment /p/.venv",
    );
    expect(venvProbeProblem('C:\\P\\.VENV', 'c:\\p\\.venv')).toMatch(/printed no result/);
    expect(venvProbeProblem(JSON.stringify({ prefix: 'C:\\P\\.VENV', missing: [] }), 'c:\\p\\.venv', (a, b) => a.toLowerCase() === b.toLowerCase())).toBeUndefined();
    expect(venvProbeProblem('', '/p/.venv')).toBe('the virtual environment probe printed no result (nothing)');
  });

  it('expects reports/report.html with pytest-html and allure-results with allure-pytest (R-P12)', () => {
    expect(pythonReportOutputs({ reports: ['pytest-html', 'allure-pytest'] })).toEqual([
      { option: 'pytest-html', path: 'reports/report.html', kind: 'file' },
      { option: 'allure-pytest', path: 'allure-results', kind: 'directory' },
    ]);
    expect(pythonReportOutputs({ reports: [] })).toEqual([]);
    expect(pythonReportOutputs(undefined)).toEqual([]);
  });

  it('requires the report file, and a non-empty allure-results unless the full run executed no test', () => {
    const html = { option: 'pytest-html', path: 'reports/report.html', kind: 'file' } as const;
    const allure = { option: 'allure-pytest', path: 'allure-results', kind: 'directory' } as const;
    expect(reportOutputProblem(html, { type: 'file' }, 3)).toBeUndefined();
    // pytest-html 4.2.0 writes its report after 0 tests too.
    expect(reportOutputProblem(html, undefined, 0)).toBe('pytest-html: the full run left no file reports/report.html (R-P12)');
    expect(reportOutputProblem(html, { type: 'directory', entries: 1 }, 3)).toMatch(/left no file/);
    expect(reportOutputProblem(allure, { type: 'directory', entries: 4 }, 3)).toBeUndefined();
    // allure-pytest 2.16.2 creates allure-results but writes nothing into it when no test ran (includeExamples false).
    expect(reportOutputProblem(allure, { type: 'directory', entries: 0 }, 0)).toBeUndefined();
    expect(reportOutputProblem(allure, { type: 'directory', entries: 0 }, 2)).toBe(
      'allure-pytest: the full run of 2 tests left allure-results empty (R-P12)',
    );
    expect(reportOutputProblem(allure, undefined, 0)).toBe('allure-pytest: the full run left no directory allure-results (R-P12)');
    expect(reportOutputProblem(allure, { type: 'file' }, 0)).toMatch(/left no directory/);
  });

  it('compares the running uv with the uv the catalog pins for the build option variant (R-P4)', () => {
    expect(uvVersionOf('uv 0.13.15 (0a1b2c3d4 2026-12-01)\n')).toBe('0.13.15');
    expect(uvVersionOf('uv 0.13.15')).toBe('0.13.15');
    expect(uvVersionOf('uv 0.13')).toBeUndefined();
    expect(uvVersionOf('ruff 0.13.15')).toBeUndefined();
    expect(uvVersionProblem('uv 0.13.15 (0a1b2c3d4 2026-12-01)', '0.13.15')).toBeUndefined();
    expect(uvVersionProblem('uv 0.13.14 (0a1b2c3d4 2026-11-01)', '0.13.15')).toBe(
      'uv 0.13.14 runs, but the catalog pins uv@0.13.15 (R-P4): install it or point HARNESS_UV at it',
    );
    expect(uvVersionProblem('', '0.13.15')).toBe('cannot read the uv version from ""');

    const build = (id: string, packageManager?: string) => ({
      id,
      step: 'build',
      versions: [{ label: 'current', version: '3.14', artifacts: [], ...(packageManager ? { packageManager } : {}) }],
    });
    const catalog = { options: [build('python-314', 'uv@0.13.15'), build('python-313'), { ...build('python-312', 'uv@0.13.15'), step: 'runner' }] };
    const choices = (id: string) => ({ build: [id], runner: ['pytest'] });
    expect(catalogUvVersion(catalog, choices('python-314'), pickVariant)).toEqual({ version: '0.13.15' });
    expect(catalogUvVersion(catalog, choices('python-313'), pickVariant)).toEqual({
      problem: 'the catalog\'s build option "python-313" (current) pins no uv (packageManager "", R-P4)',
    });
    expect(catalogUvVersion(catalog, choices('python-312'), pickVariant)).toEqual({
      problem: 'build option "python-312" is not in the Python catalog',
    });
    expect(catalogUvVersion(catalog, { build: [] }, pickVariant).problem).toBe('build option "" is not in the Python catalog');
    expect(catalogUvVersion({ options: [{ ...build('python-314', 'uv@0.13.15'), versions: [] }] }, choices('python-314'), pickVariant).problem).toMatch(
      /No version variant of option "python-314"/,
    );
  });
  it('runs ruff check and ruff format --check with ruff and mypy with mypy', () => {
    expect(pythonCheckCommands({ quality: ['ruff', 'mypy'] })).toEqual([['ruff', 'check', '.'], ['ruff', 'format', '--check', '.'], ['mypy']]);
    expect(pythonCheckCommands({ quality: ['mypy'] })).toEqual([['mypy']]);
    expect(pythonCheckCommands({ quality: [] })).toEqual([]);
    expect(pythonCheckCommands(undefined)).toEqual([]);
  });
  it('runs the checks of pyright, bandit, vulture and deptry when they are chosen (plan 9f, K2)', () => {
    expect(pythonCheckCommands({ quality: ['bandit'] }, ['modules/core', 'modules/web-tests', 'tools/data'])).toEqual([
      ['bandit', '-c', 'pyproject.toml', '-r', 'conftest.py', 'modules', 'tools', '-q'],
    ]);
    expect(pythonCheckCommands({ quality: ['deptry', 'vulture', 'bandit', 'pyright', 'gitleaks'] })).toEqual([
      ['pyright'],
      ['bandit', '-c', 'pyproject.toml', '-r', 'src', 'tests', '-q'],
      ['vulture'],
      ['deptry', '.'],
    ]);
  });

  // Plan 9b: Poetry or pip instead of uv.
  it('reads the package manager of the buildtool option from the catalog, uv without one', () => {
    const tool = (id: string, packageManager?: string) => ({
      id,
      step: 'buildtool',
      versions: [{ label: 'current', version: '1', artifacts: [], ...(packageManager ? { packageManager } : {}) }],
    });
    const catalog = {
      options: [tool('poetry', 'poetry@2.5.3'), tool('pip', 'pip@26.3.1'), tool('hatch'), { ...tool('pdm', 'pip@1.0.0'), step: 'runner' }, tool('pip27', 'pip@27.0'), tool('pip-major', 'pip@27')],
    };
    const choices = (ids: string[]) => ({ build: ['python-314'], buildtool: ids });
    expect(catalogPackageManager(catalog, { build: ['python-314'] }, pickVariant)).toEqual({ tool: 'uv' });
    expect(catalogPackageManager(catalog, choices([]), pickVariant)).toEqual({ tool: 'uv' });
    expect(catalogPackageManager(catalog, choices(['poetry']), pickVariant)).toEqual({ tool: 'poetry', version: '2.5.3' });
    expect(catalogPackageManager(catalog, choices(['pip']), pickVariant)).toEqual({ tool: 'pip', version: '26.3.1' });
    expect(catalogPackageManager(catalog, choices(['poetry', 'pip']), pickVariant).problem).toBe(
      'two package managers are chosen (buildtool: poetry, pip)',
    );
    expect(catalogPackageManager(catalog, choices(['hatch']), pickVariant).problem).toBe(
      'the catalog\'s buildtool option "hatch" (current) pins no Poetry or pip (packageManager "")',
    );
    expect(catalogPackageManager(catalog, choices(['pdm']), pickVariant).problem).toBe('buildtool option "pdm" is not in the Python catalog');
    // QE4: PEP 440 X.Y (pip 27.0) is a pin, a bare major is not.
    expect(catalogPackageManager(catalog, choices(['pip27']), pickVariant)).toEqual({ tool: 'pip', version: '27.0' });
    expect(catalogPackageManager(catalog, choices(['pip-major']), pickVariant).problem).toMatch(/pins no Poetry or pip \(packageManager "pip@27"\)/);
  });
  // Plan 9i (N4): HARNESS_PYTHON_PACKAGE_MANAGER times one combo with each package manager.
  it('replaces the package manager of a combo by the buildtool option that pins it, by packageManager', () => {
    const tool = (id: string, step: string, packageManager?: string) => ({
      id,
      step,
      versions: [{ label: 'current', version: '1', artifacts: [], ...(packageManager ? { packageManager } : {}) }],
    });
    const catalog = { options: [tool('py-poetry', 'buildtool', 'poetry@2.5.3'), tool('py-pip', 'buildtool', 'pip@26.3.1'), tool('hatch', 'buildtool'), tool('runner-pip', 'runner', 'pip@1.0.0')] };
    const choices = { build: ['python-314'], buildtool: ['py-poetry'], test: ['pytest'] };
    expect(withPythonPackageManager(catalog, choices, 'uv')).toEqual({ choices: { ...choices, buildtool: [] } });
    expect(withPythonPackageManager(catalog, choices, 'poetry')).toEqual({ choices });
    expect(withPythonPackageManager(catalog, { build: ['python-314'] }, 'pip')).toEqual({ choices: { build: ['python-314'], buildtool: ['py-pip'] } });
    expect(withPythonPackageManager(catalog, choices, 'pdm').problem).toBe('HARNESS_PYTHON_PACKAGE_MANAGER must be uv, poetry or pip, got "pdm"');
    const twoPips = { options: [...catalog.options, tool('pip-again', 'buildtool', 'pip@26.3.1')] };
    expect(withPythonPackageManager(twoPips, choices, 'pip').problem).toBe('the Python catalog has 2 buildtool options that pin pip, expected one');
  });
  it('installs with uv sync, with Poetry run by uv on the uv-managed Python, or with pip in a venv of that Python', () => {
    const tools = { uv: 'C:/uv/uv.exe', python: 'C:/uv/python/python.exe', venv: 'C:/p/.venv/Scripts/python.exe', version: '2.5.3' };
    expect(pythonInstallCommands('uv', { ...tools, version: undefined })).toEqual([{ command: 'C:/uv/uv.exe', args: ['sync'], run: 'uv sync' }]);
    expect(pythonInstallCommands('poetry', tools)).toEqual([
      { command: 'C:/uv/uv.exe', args: ['tool', 'run', '--python', 'C:/uv/python/python.exe', '--from', 'poetry==2.5.3', 'poetry', 'env', 'use', 'C:/uv/python/python.exe'], run: 'poetry env use' },
      { command: 'C:/uv/uv.exe', args: ['tool', 'run', '--python', 'C:/uv/python/python.exe', '--from', 'poetry==2.5.3', 'poetry', 'sync'], run: 'poetry sync' },
    ]);
    expect(pythonInstallCommands('pip', { ...tools, version: '26.3.1' })).toEqual([
      { command: 'C:/uv/python/python.exe', args: ['-m', 'venv', '.venv'], run: 'python -m venv .venv' },
      { command: 'C:/p/.venv/Scripts/python.exe', args: ['-m', 'pip', 'install', 'pip==26.3.1'], run: 'pip install pip==26.3.1' },
      { command: 'C:/p/.venv/Scripts/python.exe', args: ['-m', 'pip', 'install', '--group', 'dev'], run: 'pip install --group dev' },
    ]);
    expect(packageManagerVersionCommand('uv', tools)).toBeUndefined();
    expect(packageManagerVersionCommand('poetry', tools)).toEqual({
      command: 'C:/uv/uv.exe',
      args: ['tool', 'run', '--python', 'C:/uv/python/python.exe', '--from', 'poetry==2.5.3', 'poetry', '--version'],
    });
    expect(packageManagerVersionCommand('pip', tools)).toEqual({ command: 'C:/p/.venv/Scripts/python.exe', args: ['-m', 'pip', '--version'] });
  });
  it('multi (plan 9b, stream G): pip installs every module as an editable requirement next to the dev group, uv and Poetry from pyproject.toml', () => {
    const tools = { uv: 'uv', python: 'python', venv: 'venv-python', version: '26.3.1', modules: ['framework/framework-core', 'tests/ui-tests'] };
    // RI3: the dev group first, then the modules without their dependencies (pip never looks for a module on PyPI).
    expect(pythonInstallCommands('pip', tools).slice(-2)).toEqual([
      { command: 'venv-python', args: ['-m', 'pip', 'install', '--group', 'dev'], run: 'pip install --group dev' },
      {
        command: 'venv-python',
        args: ['-m', 'pip', 'install', '--no-deps', '-e', 'framework/framework-core', '-e', 'tests/ui-tests'],
        run: 'pip install --no-deps -e framework/framework-core -e tests/ui-tests',
      },
    ]);
    expect(pythonInstallCommands('uv', tools)).toEqual(pythonInstallCommands('uv', { ...tools, modules: [] }));
    expect(pythonInstallCommands('poetry', { ...tools, version: '2.5.3' })).toEqual(pythonInstallCommands('poetry', { ...tools, version: '2.5.3', modules: undefined }));
  });
  it('multi (RG5, QG4): pip installs the modules README.md names, in its order, and every discovered module must be there', () => {
    const readme = (modules: string): string =>
      `# P\n\n- Internet access for \`pip install --group dev\`.\n\n\`\`\`bash\npython3.14 -m venv .venv\npip install --group dev\n${modules}\n\`\`\`\n`;
    const dirs = ['framework/framework-core', 'tests/ui-tests'];
    const listed = readme('pip install --no-deps -e tests/ui-tests -e framework/framework-core');
    expect(pipEditablesOf(listed, dirs)).toEqual({ dirs: ['tests/ui-tests', 'framework/framework-core'] });
    expect(pipEditablesOf(readme(''), [])).toEqual({ dirs: [] });
    expect(pipEditablesOf(readme('pip install --no-deps -e tests/ui-tests'), dirs).problem).toBe(
      'README.md installs the modules -e tests/ui-tests, missing framework/framework-core',
    );
    expect(pipEditablesOf(readme('pip install --no-deps -e tests/ui-tests -e odd -e framework/framework-core'), dirs).problem).toBe(
      'README.md installs the modules -e tests/ui-tests -e odd -e framework/framework-core, odd is no module',
    );
    expect(pipEditablesOf(readme(''), dirs).problem).toBe('README.md shows no `pip install --no-deps -e <module>` line');
  });
  it('multi: reads the modules and their import packages from the module pyproject.toml files', () => {
    const module = (packages: string): string =>
      `[project]\nname = "p-core"\n\n[build-system]\nrequires = ["hatchling==1.33.0"]\n\n[tool.hatch.build.targets.wheel]\npackages = [${packages}]\n`;
    expect(
      pythonModulesOf([
        { dir: 'tests/ui-tests', text: module('"p_ui_tests"') },
        { dir: 'framework/framework-core', text: module('"src/p_core"') },
      ]),
    ).toEqual({ modules: [{ dir: 'framework/framework-core', package: 'p_core' }, { dir: 'tests/ui-tests', package: 'p_ui_tests' }] });
    expect(pythonModulesOf([])).toEqual({ modules: [] });
    expect(pythonModulesOf([{ dir: 'odd', text: '[project]\nname = "odd"\n' }]).problem).toBe(
      'odd/pyproject.toml names no package of the module ([tool.hatch.build.targets.wheel] packages)',
    );
  });
  it('multi: the probe shows whether every module is installed in place (editable), from its folder', () => {
    const tools = { uv: 'uv', venv: 'venv-python' };
    const uvProbe = pythonPackagesProbe('uv', tools, ['p_core']);
    expect(uvProbe.command).toBe('uv');
    expect(uvProbe.args.slice(0, 5)).toEqual(['run', '--no-sync', 'python', '-P', '-c']);
    expect(uvProbe.args.at(-1)).toBe('p_core');
    expect(pythonPackagesProbe('pip', tools, ['p_core', 'p_ui'])).toEqual({ command: 'venv-python', args: ['-P', '-c', uvProbe.args[5], 'p_core', 'p_ui'] });
    const modules = [{ dir: 'framework/framework-core', package: 'p_core' }, { dir: 'tests/ui-tests', package: 'p_ui_tests' }];
    const inPlace = JSON.stringify({ p_core: '/p/framework/framework-core/src/p_core/__init__.py', p_ui_tests: '/p/tests/ui-tests/p_ui_tests/__init__.py' });
    expect(modulesInPlaceProblem(`noise\n${inPlace}\n`, '/p', modules)).toBeUndefined();
    const copied = JSON.stringify({ p_core: '/p/.venv/lib/site-packages/p_core/__init__.py', p_ui_tests: null });
    expect(modulesInPlaceProblem(copied, '/p', modules)).toBe(
      'not installed in place: p_core (framework/framework-core) imports from /p/.venv/lib/site-packages/p_core/__init__.py; p_ui_tests (tests/ui-tests) is not installed',
    );
    expect(modulesInPlaceProblem('oops', '/p', modules)).toBe('the module probe printed no result (oops)');
  });
  it('runs modules and the probe through uv run with uv and with the .venv interpreter with Poetry and pip', () => {
    const tools = { uv: 'uv', venv: 'venv-python' };
    expect(pythonModuleCommand('uv', tools, 'pytest', ['-m', 'smoke'])).toEqual({ command: 'uv', args: uvRunModule('pytest', ['-m', 'smoke']) });
    expect(pythonModuleCommand('poetry', tools, 'pytest', ['-m', 'smoke'])).toEqual({ command: 'venv-python', args: ['-P', '-m', 'pytest', '-m', 'smoke'] });
    expect(pythonModuleCommand('pip', tools, 'mypy')).toEqual({ command: 'venv-python', args: ['-P', '-m', 'mypy'] });
    expect(pythonVenvProbe('uv', tools, ['pytest'])).toEqual({ command: 'uv', args: uvVenvProbe(['pytest']) });
    const probe = pythonVenvProbe('pip', tools, ['pytest', 'ruff']);
    expect(probe).toEqual({ command: 'venv-python', args: ['-P', '-c', uvVenvProbe([]).at(-1), 'pytest', 'ruff'] });
    expect(venvPython('/p', 'linux')).toBe(join('/p', '.venv', 'bin', 'python'));
    expect(venvPython('C:/p', 'win32')).toBe(join('C:/p', '.venv', 'Scripts', 'python.exe'));
  });
  it('drops the variables that move the Poetry environment or change the pip install, and keeps the uv environment for uv', () => {
    const env = { PATH: 'x', VIRTUAL_ENV: 'v', POETRY_VIRTUALENVS_IN_PROJECT: 'false', poetry_virtualenvs_path: 'p', POETRY_CACHE_DIR: 'c', PIP_TARGET: 't', pip_no_deps: '1', PIP_INDEX_URL: 'i' };
    expect(packageManagerEnvironment('uv', env)).toEqual(uvEnvironment(env));
    const poetry = packageManagerEnvironment('poetry', env);
    expect(Object.keys(poetry).sort()).toEqual(['PATH', 'PIP_INDEX_URL', 'PIP_TARGET', 'POETRY_CACHE_DIR', 'UV_MANAGED_PYTHON', 'UV_PYTHON_DOWNLOADS', 'pip_no_deps']);
    const pip = packageManagerEnvironment('pip', env);
    // QE5: no tool runs inside an active virtual or Conda environment or with another Python home.
    const active = { ...env, virtual_env: 'v2', CONDA_PREFIX: 'c', CONDA_DEFAULT_ENV: 'base', PYTHONHOME: 'h', PYTHONPATH: 'p' };
    for (const name of ['uv', 'poetry', 'pip'] as const) {
      expect(Object.keys(packageManagerEnvironment(name, active)).map((k) => k.toUpperCase()), name).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(VIRTUAL_ENV|CONDA_PREFIX|CONDA_DEFAULT_ENV|PYTHONHOME|PYTHONPATH)$/)]),
      );
    }
    expect(Object.keys(pip).sort()).toEqual(['PATH', 'PIP_INDEX_URL', 'POETRY_CACHE_DIR', 'POETRY_VIRTUALENVS_IN_PROJECT', 'UV_MANAGED_PYTHON', 'UV_PYTHON_DOWNLOADS', 'poetry_virtualenvs_path']);
  });
  it('checks the Poetry and pip versions against the pins and the [tool.poetry] table of pyproject.toml', () => {
    expect(packageManagerVersionProblem('poetry', 'Poetry (version 2.5.3)\n', '2.5.3')).toBeUndefined();
    expect(packageManagerVersionProblem('poetry', 'Poetry (version 2.5.2)', '2.5.3')).toBe('poetry 2.5.2 runs, but the catalog pins poetry@2.5.3');
    expect(packageManagerVersionProblem('pip', 'pip 26.3.1 from C:\\p\\.venv\\Lib\\site-packages\\pip (python 3.14)', '26.3.1')).toBeUndefined();
    expect(packageManagerVersionProblem('pip', 'pip 25.0.1 from x', '26.3.1')).toBe('pip 25.0.1 runs, but the catalog pins pip@26.3.1');
    expect(packageManagerVersionProblem('pip', '', '26.3.1')).toBe('cannot read the pip version from ""');
    // QE4: two-part versions, compared as PEP 440 release numbers (27.0 is 27.0.0, not 27.0.1).
    expect(packageManagerVersionProblem('pip', 'pip 27.0 from C:\\p\\.venv\\Lib\\site-packages\\pip (python 3.14)', '27.0')).toBeUndefined();
    expect(packageManagerVersionProblem('pip', 'pip 27.0.0 from x', '27.0')).toBeUndefined();
    expect(packageManagerVersionProblem('pip', 'pip 27.0.1 from x', '27.0')).toBe('pip 27.0.1 runs, but the catalog pins pip@27.0');
    expect(packageManagerVersionProblem('pip', 'pip 27.1 from x', '27.0')).toBe('pip 27.1 runs, but the catalog pins pip@27.0');
    expect(packageManagerVersionProblem('poetry', 'Poetry (version 2.6)', '2.6.0')).toBeUndefined();
    const poetryToml = '[project]\nname = "x"\n\n[tool.poetry]\npackage-mode = false\n';
    expect(pyprojectPackageManagerProblem('poetry', poetryToml)).toBeUndefined();
    expect(pyprojectPackageManagerProblem('poetry', '[project]\nname = "x"\n')).toMatch(/no \[tool\.poetry\] package-mode = false/);
    expect(pyprojectPackageManagerProblem('uv', '[project]\n[tool.pytest]\n')).toBeUndefined();
    expect(pyprojectPackageManagerProblem('pip', poetryToml)).toBe('pyproject.toml has a [tool.poetry] table, but the package manager is pip');
  });
});
