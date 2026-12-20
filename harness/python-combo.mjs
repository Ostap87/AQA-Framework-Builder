// Pure helpers of the harness for Python combos (plan 9a R-P16: uv + pytest; plan 9b: Poetry or pip instead of uv), used by run-harness.mjs
// (`runPythonCombo`) and tested in packages/cli/test/python-combo.test.ts. No file system, no processes.
import { join, resolve } from 'node:path';
import { pythonCodePaths, pythonExtraChecks } from '../packages/generator/src/python/checks.ts';

/**
 * `expect` keys a Python combo may use: test counts of the smoke run and of the full run (as TypeScript combos), and
 * `docker` (plan 9b, R-P119): the project has tests tagged docker, out of the default run; `a11y` (plan 9h, L1): the same for
 * the tests tagged a11y, which the harness runs (axe-core against the demo pages, as the Java a11y run).
 */
export const PYTHON_EXPECT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax', 'fullRunExceedsSmoke', 'docker', 'a11y'];
const COUNT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax'];

/** Problems with the `expect` block of a Python combo; empty when it is absent or valid. */
export function pythonExpectProblems(expect) {
  if (expect === undefined) return [];
  if (typeof expect !== 'object' || expect === null || Array.isArray(expect)) return ['"expect" must be an object'];
  const problems = Object.keys(expect)
    .filter((k) => !PYTHON_EXPECT_KEYS.includes(k))
    .map((k) => `"expect" key "${k}" is not supported for Python combos (allowed: ${PYTHON_EXPECT_KEYS.join(', ')})`);
  for (const key of COUNT_KEYS) {
    if (key in expect && !(Number.isInteger(expect[key]) && expect[key] >= 0)) {
      problems.push(`"expect.${key}" must be a non-negative integer`);
    }
  }
  for (const key of ['fullRunExceedsSmoke', 'docker', 'a11y']) {
    if (key in expect && typeof expect[key] !== 'boolean') problems.push(`"expect.${key}" must be true or false`);
  }
  return problems;
}

/**
 * The tags of the tagged runs (plan 9b, R-P119) in a generated pyproject.toml (`text`): the marker expression after
 * `"-m",` in addopts, `not docker` or `not (docker or perf)`; empty without one.
 */
export function pythonTaggedRunsOf(text) {
  const filter = /^\s*"-m",\s*\n\s*"not \(?([^"()]*)\)?",\s*$/m.exec(String(text));
  return filter ? filter[1].split(' or ').map((tag) => tag.trim()).filter(Boolean) : [];
}

/** Why `expect[tag]` does not match the `tags` of the project, or undefined: it must be set exactly when `tag` is one. */
export function pythonTagExpectProblem(expect, tags, tag) {
  const tagged = tags.includes(tag);
  if (Boolean(expect?.[tag]) === tagged) return undefined;
  return tagged
    ? `pyproject.toml leaves the ${tag} tests out of the default run: set "expect.${tag}": true`
    : `"expect.${tag}" is set, but pyproject.toml has no ${tag} tag`;
}

/** Why `expect.docker` does not match the `tags` of the project, or undefined: it must be set exactly when docker is one. */
export function pythonDockerProblem(expect, tags) {
  return pythonTagExpectProblem(expect, tags, 'docker');
}

/**
 * The pytest arguments that select the tests of `tags`; in one process (`-n 0`) when the project's addopts start
 * pytest-xdist workers (`text`: its pyproject.toml), as the README tells for a tagged run.
 */
export function pythonTaggedRunArgs(tags, text) {
  return ['-m', tags.join(' or '), ...(/^\s*"--numprocesses=/m.test(String(text)) ? ['-n', '0'] : [])];
}

/** The node ids `pytest --collect-only -q` prints, one per line (the summary and blank lines are not ids). */
export function collectedNodeIds(stdout) {
  return String(stdout)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('::') && !/\s/.test(line.split('[')[0]));
}

/**
 * The `classname` and `name` pytest's JUnit report gives the test of `nodeId` (`mangle_test_address` of
 * _pytest/junitxml.py): the path with `/` → `.` and without `.py`, the classes, then the name with its parameters.
 */
export function junitCaseOfNodeId(nodeId) {
  const open = nodeId.indexOf('[');
  const path = open < 0 ? nodeId : nodeId.slice(0, open);
  const params = open < 0 ? '' : nodeId.slice(open);
  const names = path.split('::');
  names[0] = names[0].replace(/\//g, '.').replace(/\.py$/, '');
  names[names.length - 1] += params;
  return { classname: names.slice(0, -1).join('.'), name: names[names.length - 1] };
}

const XML_ENTITIES = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const unescapeXml = (value) =>
  value.replace(/&(quot|apos|lt|gt|amp|#x[0-9a-fA-F]+|#\d+);/g, (_, entity) =>
    entity.startsWith('#x') ? String.fromCodePoint(parseInt(entity.slice(2), 16))
      : entity.startsWith('#') ? String.fromCodePoint(Number(entity.slice(1)))
        : XML_ENTITIES[entity]);

/** The `classname` and `name` of every `<testcase>` of a JUnit XML report (comments and CDATA ignored). */
export function junitTestCases(xml) {
  const text = String(xml).replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const cases = [];
  for (const [, closing, name, attributes] of text.matchAll(XML_TAG)) {
    if (closing || name !== 'testcase') continue;
    const attribute = (key) => {
      const value = new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
      return value ? unescapeXml(value[1] ?? value[2]) : '';
    };
    cases.push({ classname: attribute('classname'), name: attribute('name') });
  }
  return cases;
}

/**
 * Why the `run` (smoke, full) is wrong to have reported tagged tests, or undefined (RI-9d-5): `nodeIds` are the tagged
 * tests (`pytest --co -q -m <tags>`), `xml` the run's JUnit report. A reported test ran or was skipped, so the default
 * filter (or `-m smoke` on a test also marked smoke) let it in.
 */
export function taggedLeakProblem(nodeIds, xml, run) {
  const reported = new Set(junitTestCases(xml).map(({ classname, name }) => `${classname}\u0000${name}`));
  const leaked = nodeIds.filter((id) => {
    const { classname, name } = junitCaseOfNodeId(id);
    return reported.has(`${classname}\u0000${name}`);
  });
  if (leaked.length === 0) return undefined;
  const shown = leaked.slice(0, 5).join(', ') + (leaked.length > 5 ? `, ... (${leaked.length - 5} more)` : '');
  return `the ${run} run ran ${leaked.length} tagged test${leaked.length === 1 ? '' : 's'}, which only its -m run may run: ${shown}`;
}

/**
 * Why `count` collected tagged tests are wrong for a project of `tags`, or undefined (R-P123): with the examples at
 * least one test carries a tag; without them (includeExamples: false) none needs to, the tags stay for the user's tests.
 */
export function taggedCollectionProblem(count, tags, examples) {
  return examples && count === 0 ? `no test is marked ${tags.join(' or ')}, though pyproject.toml leaves those tags out` : undefined;
}

/**
 * Why a `pytest -m <tag>` run that executed `executed` tests is wrong, or undefined (R-P123): with the examples it
 * executes at least one (skipped tests do not count), without them none.
 */
export function taggedRunCountProblem(tag, executed, examples) {
  const hint = tag === 'docker' ? '; is the Docker daemon running?' : '';
  if (examples && executed < 1) return `the ${tag} run executed no test (all skipped or none found)${hint}`;
  if (!examples && executed > 0) return `the ${tag} run of a project without examples ran ${executed} tests`;
  return undefined;
}

/** The Python version of a build option (`python-314` -> `3.14`; plan 9a R-P17), or undefined. */
export function pythonVersionOf(buildOption) {
  const match = /^python-3(\d+)$/.exec(buildOption ?? '');
  return match ? `3.${match[1]}` : undefined;
}

const JUNIT_COUNT_ATTRIBUTES = ['tests', 'failures', 'errors', 'skipped'];
// A start, end or empty-element tag; attribute values may hold `>` (XML allows it unescaped).
const XML_TAG = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;

/**
 * The counts of a JUnit XML report as pytest writes it (`--junitxml`): the `tests`, `failures`, `errors` and `skipped`
 * attributes summed over the top-level suites, that is the `<testsuite>` children of a root `<testsuites>` or a root
 * `<testsuite>` itself (nested suites and the totals of `<testsuites>` are not counted). Comments, CDATA sections,
 * processing instructions and the DOCTYPE are ignored. `tests` is required on every counted suite, the other three
 * count 0 when absent; every value must be a non-negative integer. Throws when the report breaks one of these rules or
 * has no top-level suite.
 */
export function junitCounts(xml) {
  const text = String(xml)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '');
  const suites = [];
  let depth = 0;
  let root;
  for (const [, closing, name, attributes, selfClosing] of text.matchAll(XML_TAG)) {
    if (closing) {
      depth -= 1;
      continue;
    }
    if (depth === 0 && root === undefined) root = name;
    const topLevel = (depth === 0 && name === 'testsuite') || (depth === 1 && root === 'testsuites' && name === 'testsuite');
    if (topLevel) suites.push(attributes);
    if (!selfClosing) depth += 1;
  }
  if (root !== 'testsuite' && root !== 'testsuites') {
    throw new Error(`the JUnit XML report's root element is ${root ? `<${root}>` : 'missing'}, expected <testsuites> or <testsuite>`);
  }
  if (suites.length === 0) throw new Error('the JUnit XML report has no <testsuite> element');
  const counts = { tests: 0, failures: 0, errors: 0, skipped: 0 };
  for (const attributes of suites) {
    for (const attribute of JUNIT_COUNT_ATTRIBUTES) {
      const value = new RegExp(`\\s${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
      if (!value) {
        if (attribute === 'tests') throw new Error('a <testsuite> of the JUnit XML report has no "tests" attribute');
        continue;
      }
      const raw = (value[1] ?? value[2]).trim();
      if (!/^\d+$/.test(raw)) {
        throw new Error(`a <testsuite> of the JUnit XML report has ${attribute}="${raw}", expected a non-negative integer`);
      }
      counts[attribute] += Number(raw);
    }
  }
  return counts;
}
/** Tests a pytest run executed according to its JUnit counts: every reported test except the skipped ones. */
export function junitExecutedTests(counts) {
  return counts.tests - counts.skipped;
}

/** The uv executable of the harness: the path in HARNESS_UV, else `uv` on PATH. */
export function uvExecutable(env) {
  return env.HARNESS_UV ? resolve(env.HARNESS_UV) : 'uv';
}

/**
 * Variables (uv 0.13 reference, docs.astral.sh/uv/reference/environment) that would make uv pick a Python other than a
 * uv-managed one of the project's .python-version, or a virtual environment other than the project's `.venv`, or change
 * the Python it runs (PYTHONHOME, PYTHONPATH).
 */
export const UV_INTERPRETER_VARS = [
  'UV_PYTHON',
  'UV_PYTHON_PREFERENCE',
  'UV_NO_MANAGED_PYTHON',
  'UV_SYSTEM_PYTHON',
  'UV_PYTHON_SEARCH_PATH',
  'UV_PYTHON_ARCH',
  'UV_PROJECT_ENVIRONMENT',
  'VIRTUAL_ENV',
  'CONDA_PREFIX',
  'CONDA_DEFAULT_ENV',
  'PYTHONHOME',
  'PYTHONPATH',
];
/**
 * Variables (same reference) that would change what `uv sync` installs or `uv run` does: dependency groups, lock and
 * sync modes, network, resolution, the project and configuration uv reads, `.env` files.
 */
export const UV_SYNC_VARS = [
  'UV_DEV',
  'UV_NO_DEV',
  'UV_NO_DEFAULT_GROUPS',
  'UV_NO_GROUP',
  'UV_FROZEN',
  'UV_LOCKED',
  'UV_NO_SYNC',
  'UV_OFFLINE',
  'UV_NO_INSTALL_PROJECT',
  'UV_NO_INSTALL_LOCAL',
  'UV_NO_INSTALL_WORKSPACE',
  'UV_NO_EDITABLE',
  'UV_NO_SOURCES',
  'UV_NO_SOURCES_PACKAGE',
  'UV_RESOLUTION',
  'UV_PRERELEASE',
  'UV_EXCLUDE_NEWER',
  'UV_CONSTRAINT',
  'UV_OVERRIDE',
  'UV_EXCLUDE',
  'UV_NO_PROJECT',
  'UV_PROJECT',
  'UV_WORKING_DIR',
  'UV_WORKING_DIRECTORY',
  'UV_ISOLATED',
  'UV_CONFIG_FILE',
  'UV_NO_CONFIG',
  'UV_ENV_FILE',
];

/**
 * The environment of every uv command of a Python combo: `env` (UV_PYTHON_INSTALL_DIR, UV_CACHE_DIR and the index
 * settings kept) without UV_INTERPRETER_VARS and UV_SYNC_VARS, with UV_PYTHON_DOWNLOADS=never and UV_MANAGED_PYTHON=1,
 * so uv neither downloads a Python nor uses one from PATH, a registry, an active virtual or Conda environment, and syncs
 * the project's default groups into its own `.venv`. Variable names are compared case-insensitively (Windows).
 */
export function uvEnvironment(env) {
  const drop = new Set([...UV_INTERPRETER_VARS, ...UV_SYNC_VARS, 'UV_PYTHON_DOWNLOADS', 'UV_MANAGED_PYTHON']);
  const kept = Object.fromEntries(Object.entries(env).filter(([k]) => !drop.has(k.toUpperCase())));
  return { ...kept, UV_PYTHON_DOWNLOADS: 'never', UV_MANAGED_PYTHON: '1' };
}

/**
 * The static checks of a Python combo (R-P16): ruff check and ruff format --check with ruff, mypy with mypy, then the
 * code checks of the generator's table (`PY_EXTRA_CHECKS`, plan 9f K2: Pyright, Bandit, Vulture, deptry) with the code
 * paths of the project (`moduleDirs`: the module folders of a multi project, none for a single one), so the harness runs
 * the commands of the generated CI files and README. Each is a module name and its arguments, run with `uvRunModule`.
 */
export function pythonCheckCommands(choices, moduleDirs = []) {
  const quality = choices?.quality ?? [];
  const commands = [];
  if (quality.includes('ruff')) commands.push(['ruff', 'check', '.'], ['ruff', 'format', '--check', '.']);
  if (quality.includes('mypy')) commands.push(['mypy']);
  for (const { args } of pythonExtraChecks(quality, pythonCodePaths(moduleDirs))) commands.push(args);
  return commands;
}

/**
 * The `uv` arguments that run `module` with the interpreter of the project's `.venv`, after the harness's explicit
 * `uv sync`: `--no-sync` (no second sync), `python -P -m` (the venv's `python`, which `uv run` puts first on PATH; a
 * module missing from the venv fails instead of falling back to a console script elsewhere on PATH; `-P` keeps the
 * project directory off sys.path, as the console scripts `uv run pytest` would start).
 */
export function uvRunModule(module, args = []) {
  return ['run', '--no-sync', 'python', '-P', '-m', module, ...args];
}

// Prints {"prefix": sys.prefix, "missing": [modules not importable]} as JSON.
const VENV_PROBE =
  'import importlib.util, json, sys; ' +
  'print(json.dumps({"prefix": sys.prefix, "missing": [m for m in sys.argv[1:] if importlib.util.find_spec(m) is None]}))';

/** The `uv` arguments of the probe `venvProbeProblem` reads: the interpreter's prefix and the missing `modules`. */
export function uvVenvProbe(modules) {
  return ['run', '--no-sync', 'python', '-P', '-c', VENV_PROBE, ...modules];
}

/**
 * Why the probe's output (`stdout` of `uvVenvProbe`) shows that the harness would not run the project's `.venv`
 * (`venvDir`): another interpreter, or modules the combo runs (pytest, ruff, mypy) missing from it; undefined when all
 * is well. `samePath`
 * compares two paths (case-insensitive on Windows).
 */
export function venvProbeProblem(stdout, venvDir, samePath = (a, b) => a === b) {
  let probe;
  try {
    probe = JSON.parse(String(stdout).trim().split(/\r?\n/).at(-1) ?? '');
  } catch {
    probe = undefined;
  }
  if (typeof probe?.prefix !== 'string' || !Array.isArray(probe.missing)) {
    return `the virtual environment probe printed no result (${String(stdout).trim() || 'nothing'})`;
  }
  if (!samePath(probe.prefix, venvDir)) return `uv run uses the Python at ${probe.prefix}, not the project's ${venvDir}`;
  if (probe.missing.length > 0) {
    return `${probe.missing.join(', ')} not installed in the project's virtual environment ${venvDir}`;
  }
  return undefined;
}

/**
 * The report outputs a full pytest run must leave in the project for the combo's reports choices (R-P12): pytest-html
 * writes `reports/report.html`, allure-pytest an `allure-results` directory. The JUnit XML of the project's addopts is
 * not listed: the harness's own --junitxml replaces it.
 */
export function pythonReportOutputs(choices) {
  const reports = choices?.reports ?? [];
  const outputs = [];
  if (reports.includes('pytest-html')) outputs.push({ option: 'pytest-html', path: 'reports/report.html', kind: 'file' });
  if (reports.includes('allure-pytest')) outputs.push({ option: 'allure-pytest', path: 'allure-results', kind: 'directory' });
  return outputs;
}

/**
 * Why `output` (of `pythonReportOutputs`) is not as a full run of `executed` tests must leave it, or undefined. `found`
 * is what the harness saw at its path: `{ type: 'file' | 'directory' | 'other', entries }`, or undefined when absent.
 * pytest-html 4.2.0 writes its report even when no test ran; allure-pytest 2.16.2 then creates `allure-results` but
 * writes no result into it, so the directory may be empty only after 0 tests (includeExamples false, R-P11).
 */
export function reportOutputProblem(output, found, executed) {
  const where = `${output.option}: the full run`;
  if (found?.type !== output.kind) return `${where} left no ${output.kind} ${output.path} (R-P12)`;
  if (output.kind === 'directory' && executed > 0 && !(found.entries > 0)) {
    return `${where} of ${executed} tests left ${output.path} empty (R-P12)`;
  }
  return undefined;
}

/** The version `uv --version` printed (`uv 0.13.15 (<commit> <date>)`), or undefined. */
export function uvVersionOf(output) {
  return /^uv (\d+\.\d+\.\d+)(?:\s|$)/.exec(String(output ?? '').trim())?.[1];
}

/**
 * The uv version the catalog pins for a Python combo (R-P4): the `packageManager` (`uv@x.y.z`) of the variant of its
 * build option that `pickVariant` (the engine's) chooses for `choices`, as `{ version }`, or `{ problem }`.
 */
export function catalogUvVersion(catalog, choices, pickVariant) {
  const id = choices?.build?.[0];
  const option = catalog?.options?.find((o) => o.id === id && o.step === 'build');
  if (!option) return { problem: `build option "${id ?? ''}" is not in the Python catalog` };
  let variant;
  try {
    variant = pickVariant(option, new Set(Object.values(choices).flat()));
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  const version = /^uv@(\d+\.\d+\.\d+)$/.exec(variant.packageManager ?? '')?.[1];
  if (!version) {
    return { problem: `the catalog's build option "${id}" (${variant.label}) pins no uv (packageManager "${variant.packageManager ?? ''}", R-P4)` };
  }
  return { version };
}

/** Why the uv that printed `versionOutput` (`uv --version`) is not the catalog's `expected` version, or undefined. */
export function uvVersionProblem(versionOutput, expected) {
  const actual = uvVersionOf(versionOutput);
  if (!actual) return `cannot read the uv version from "${String(versionOutput ?? '').trim()}"`;
  if (actual === expected) return undefined;
  return `uv ${actual} runs, but the catalog pins uv@${expected} (R-P4): install it or point HARNESS_UV at it`;
}

/** `poetry@x.y.z`, `pip@x.y.z` or a two-part PEP 440 release (`pip@27.0`), as the catalog schema allows. */
const PACKAGE_MANAGER_SPEC = /^(poetry|pip)@(\d+\.\d+(?:\.\d+)?)$/;

/**
 * The package manager of a Python combo (plan 9b): `{ tool: 'uv' }` when no option of the buildtool step is chosen
 * (uv of the build option, R-P4), else the `packageManager` (`poetry@x.y[.z]`, `pip@x.y[.z]`) of the variant of the
 * chosen option that `pickVariant` picks, as `{ tool, version }`, or `{ problem }` (two options, no pin). As the
 * generator, it reads the catalog's `packageManager`, not option ids.
 */
export function catalogPackageManager(catalog, choices, pickVariant) {
  const ids = choices?.buildtool ?? [];
  if (ids.length === 0) return { tool: 'uv' };
  if (ids.length > 1) return { problem: `two package managers are chosen (buildtool: ${ids.join(', ')})` };
  const option = catalog?.options?.find((o) => o.id === ids[0] && o.step === 'buildtool');
  if (!option) return { problem: `buildtool option "${ids[0]}" is not in the Python catalog` };
  let variant;
  try {
    variant = pickVariant(option, new Set(Object.values(choices).flat()));
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  const match = PACKAGE_MANAGER_SPEC.exec(variant.packageManager ?? '');
  if (!match) {
    return { problem: `the catalog's buildtool option "${option.id}" (${variant.label}) pins no Poetry or pip (packageManager "${variant.packageManager ?? ''}")` };
  }
  return { tool: match[1], version: match[2] };
}

/**
 * Plan 9i (N4, R-P561): the `choices` of a combo with its package manager replaced by `tool` (HARNESS_PYTHON_PACKAGE_MANAGER),
 * so one combo can be timed with uv, Poetry and pip. uv clears the buildtool step; Poetry and pip choose the buildtool
 * option whose current variant pins that tool (as `catalogPackageManager`, by `packageManager`, not by option id).
 * Returns `{ choices }` or `{ problem }`.
 */
export function withPythonPackageManager(catalog, choices, tool) {
  if (tool === 'uv') return { choices: { ...choices, buildtool: [] } };
  if (tool !== 'poetry' && tool !== 'pip') return { problem: `HARNESS_PYTHON_PACKAGE_MANAGER must be uv, poetry or pip, got "${tool}"` };
  const options = (catalog?.options ?? []).filter(
    (o) => o.step === 'buildtool' && o.versions.some((v) => PACKAGE_MANAGER_SPEC.exec(v.packageManager ?? '')?.[1] === tool),
  );
  if (options.length !== 1) return { problem: `the Python catalog has ${options.length} buildtool options that pin ${tool}, expected one` };
  return { choices: { ...choices, buildtool: [options[0].id] } };
}

/** The interpreter of the project's `.venv` in `projectDir` (`Scripts\\python.exe` on Windows, `bin/python` elsewhere). */
export function venvPython(projectDir, platform) {
  return platform === 'win32' ? join(projectDir, '.venv', 'Scripts', 'python.exe') : join(projectDir, '.venv', 'bin', 'python');
}

/**
 * Variables (Poetry 2.5 configuration, python-poetry.org/docs/configuration) that would move or disable the virtual
 * environment the generated poetry.toml keeps in the project's `.venv`: Poetry reads `POETRY_VIRTUALENVS_*` before it.
 */
export const POETRY_VENV_PREFIX = 'POETRY_VIRTUALENVS_';
/**
 * Variables (pip 26 configuration, pip.pypa.io/en/stable/topics/configuration: `PIP_<LONG_OPTION>`) that would change
 * what `pip install --group dev` installs into the `.venv`, or where.
 */
export const PIP_INSTALL_VARS = [
  'PIP_CONFIG_FILE',
  'PIP_ISOLATED',
  'PIP_REQUIRE_VIRTUALENV',
  'PIP_TARGET',
  'PIP_PREFIX',
  'PIP_ROOT',
  'PIP_USER',
  'PIP_NO_DEPS',
  'PIP_PRE',
  'PIP_NO_INDEX',
  'PIP_ONLY_BINARY',
  'PIP_NO_BINARY',
  'PIP_CONSTRAINT',
  'PIP_REQUIREMENT',
  'PIP_GROUP',
];

/**
 * The environment of every command of a Python combo with `tool`: `uvEnvironment(env)` (uv still finds the Python and
 * runs Poetry), for Poetry without the POETRY_VIRTUALENVS_* variables, for pip without PIP_INSTALL_VARS. Names are
 * compared case-insensitively (Windows).
 */
export function packageManagerEnvironment(tool, env) {
  const base = uvEnvironment(env);
  if (tool === 'poetry') return Object.fromEntries(Object.entries(base).filter(([k]) => !k.toUpperCase().startsWith(POETRY_VENV_PREFIX)));
  if (tool === 'pip') return Object.fromEntries(Object.entries(base).filter(([k]) => !PIP_INSTALL_VARS.includes(k.toUpperCase())));
  return base;
}

/**
 * The `uv` arguments that run Poetry `version` on `python` (`uv tool run --python <python> --from poetry==x.y.z poetry
 * ...`), without installing it: Poetry runs on the combo's Python, as in CI, not on whatever Python uv picks (RI7).
 */
export function uvPoetry(version, python, args) {
  return ['tool', 'run', '--python', python, '--from', `poetry==${version}`, 'poetry', ...args];
}

/**
 * The commands that install the project's dependencies into its `.venv` with `tool` (plan 9b), as the generated README
 * does: each `{ command, args, run }`. `uv` is the harness's uv, `python` the uv-managed interpreter of the combo's
 * version (`uv python find`), `venv` the `.venv` interpreter (`venvPython`). uv: `uv sync`. Poetry (run by uv, never
 * installed, on `python`): `poetry env use <python>` (so no Python from PATH), then `poetry sync` as the CI runs it (it
 * writes poetry.lock when it is missing). pip: `<python> -m venv .venv`, the pinned pip, then `pip install --group dev`;
 * in a multi project then `pip install --no-deps -e <dir> ...` for each of `modules` (the folders in the order of
 * README.md, `pipEditablesOf`; plan 9b, stream G, RI3). uv and Poetry find the modules in pyproject.toml (the workspace,
 * the path dependencies).
 */
export function pythonInstallCommands(tool, { uv, python, venv, version, modules = [] }) {
  if (tool === 'poetry') {
    return [
      { command: uv, args: uvPoetry(version, python, ['env', 'use', python]), run: 'poetry env use' },
      { command: uv, args: uvPoetry(version, python, ['sync']), run: 'poetry sync' },
    ];
  }
  if (tool === 'pip') {
    const editable = modules.flatMap((dir) => ['-e', dir]);
    return [
      { command: python, args: ['-m', 'venv', '.venv'], run: 'python -m venv .venv' },
      { command: venv, args: ['-m', 'pip', 'install', `pip==${version}`], run: `pip install pip==${version}` },
      { command: venv, args: ['-m', 'pip', 'install', '--group', 'dev'], run: 'pip install --group dev' },
      ...(editable.length > 0
        ? [{ command: venv, args: ['-m', 'pip', 'install', '--no-deps', ...editable], run: ['pip install --no-deps', ...editable].join(' ') }]
        : []),
    ];
  }
  return [{ command: uv, args: ['sync'], run: 'uv sync' }];
}

/**
 * The modules a pip project installs as editable requirements, as its README.md shows them (`-e <dir>` of the first
 * line that starts with `pip install --no-deps`, the bash Quick start): `{ dirs }` in the README's order (none without
 * modules), or `{ problem }` when the README leaves out one of `moduleDirs` (the modules found on disk) or names a folder
 * that is no module (RG5).
 */
export function pipEditablesOf(readme, moduleDirs) {
  const line = /^pip install --no-deps\b(.*)$/m.exec(String(readme));
  if (!line && moduleDirs.length === 0) return { dirs: [] };
  if (!line) return { problem: 'README.md shows no `pip install --no-deps -e <module>` line' };
  const dirs = [...line[1].matchAll(/(?:^|\s)-e\s+(\S+)/g)].map((m) => m[1]);
  const missing = moduleDirs.filter((dir) => !dirs.includes(dir));
  const extra = dirs.filter((dir) => !moduleDirs.includes(dir));
  if (missing.length === 0 && extra.length === 0) return { dirs };
  const listed = dirs.map((dir) => `-e ${dir}`).join(' ');
  const why = [
    ...(missing.length > 0 ? [`missing ${missing.join(', ')}`] : []),
    ...(extra.length > 0 ? [`${extra.join(', ')} ${extra.length === 1 ? 'is no module' : 'are no modules'}`] : []),
  ];
  return { problem: `README.md installs the modules ${listed}, ${why.join('; ')}` };
}
/**
 * The modules of a multi project from the `pyproject.toml` of each (`pyprojects`: `{ dir, text }`, `dir` the folder
 * relative to the project, with `/`): `{ modules: [{ dir, package }] }` sorted by folder, `package` the import package
 * the module's wheel holds (`[tool.hatch.build.targets.wheel] packages`, its last path segment), or `{ problem }`.
 */
export function pythonModulesOf(pyprojects) {
  const modules = [];
  for (const { dir, text } of pyprojects) {
    const table = /^\[tool\.hatch\.build\.targets\.wheel\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(String(text))?.[1] ?? '';
    const path = /^packages\s*=\s*\[\s*"([^"]+)"/m.exec(table)?.[1];
    if (path === undefined) return { problem: `${dir}/pyproject.toml names no package of the module ([tool.hatch.build.targets.wheel] packages)` };
    modules.push({ dir, package: path.slice(path.lastIndexOf('/') + 1) });
  }
  return { modules: modules.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0)) };
}

// Prints {package: the file it imports from, or null} as JSON.
const PACKAGES_PROBE =
  'import importlib.util, json, sys; ' +
  'print(json.dumps({p: getattr(importlib.util.find_spec(p), "origin", None) for p in sys.argv[1:]}))';

/** The probe `modulesInPlaceProblem` reads, run as `pythonVenvProbe` runs its own: where each of `packages` imports from. */
export function pythonPackagesProbe(tool, { uv, venv }, packages) {
  const args = ['-P', '-c', PACKAGES_PROBE, ...packages];
  return tool === 'uv' ? { command: uv, args: ['run', '--no-sync', 'python', ...args] } : { command: venv, args };
}

const slashes = (path) => String(path).replace(/\\/g, '/').replace(/\/+$/, '');

/**
 * Why the output of `pythonPackagesProbe` shows a module that is not installed in place (editable) from its folder in
 * `projectDir` (a copy in the venv, or not installed at all), or undefined. `inside(path, folder)` says whether a file is
 * in a folder (case-insensitive on Windows); by default it compares the paths with `/`.
 */
export function modulesInPlaceProblem(stdout, projectDir, modules, inside = (path, folder) => slashes(path).startsWith(`${slashes(folder)}/`)) {
  let probe;
  try {
    probe = JSON.parse(String(stdout).trim().split(/\r?\n/).at(-1) ?? '');
  } catch {
    probe = undefined;
  }
  if (probe === null || typeof probe !== 'object' || Array.isArray(probe)) {
    return `the module probe printed no result (${String(stdout).trim() || 'nothing'})`;
  }
  const wrong = modules.flatMap(({ dir, package: pkg }) => {
    const origin = probe[pkg];
    if (typeof origin !== 'string') return [`${pkg} (${dir}) is not installed`];
    return inside(origin, `${slashes(projectDir)}/${dir}`) ? [] : [`${pkg} (${dir}) imports from ${origin}`];
  });
  return wrong.length > 0 ? `not installed in place: ${wrong.join('; ')}` : undefined;
}

/**
 * The command whose output `packageManagerVersionProblem` reads: `poetry --version` (run by uv) or the `.venv`'s
 * `pip --version`; undefined for uv (`uvVersionProblem` checks it before the generation).
 */
export function packageManagerVersionCommand(tool, { uv, python, venv, version }) {
  if (tool === 'poetry') return { command: uv, args: uvPoetry(version, python, ['--version']) };
  if (tool === 'pip') return { command: venv, args: ['-m', 'pip', '--version'] };
  return undefined;
}

/**
 * The command that runs `module` with the `.venv` interpreter: `uv run --no-sync python -P -m` with uv (`uvRunModule`),
 * the `.venv` interpreter itself (`python -P -m`) with Poetry and pip, as `poetry run` and an activated venv do.
 */
export function pythonModuleCommand(tool, { uv, venv }, module, args = []) {
  return tool === 'uv' ? { command: uv, args: uvRunModule(module, args) } : { command: venv, args: ['-P', '-m', module, ...args] };
}

/** The probe of `venvProbeProblem` for `tool`: `uvVenvProbe` with uv, the `.venv` interpreter with Poetry and pip. */
export function pythonVenvProbe(tool, { uv, venv }, modules) {
  return tool === 'uv' ? { command: uv, args: uvVenvProbe(modules) } : { command: venv, args: ['-P', '-c', VENV_PROBE, ...modules] };
}

/**
 * Why the output of `packageManagerVersionCommand` (`Poetry (version 2.5.3)`, `pip 26.3.1 from ...`, `pip 27.0 from ...`) is
 * not the version the catalog pins for `tool`, or undefined. The release numbers compare as PEP 440 does: trailing
 * zeros do not count (27.0 is 27.0.0).
 */
export function packageManagerVersionProblem(tool, output, expected) {
  const text = String(output ?? '').trim();
  const pattern = tool === 'poetry' ? /Poetry \(version (\d+(?:\.\d+)+)\)/ : /^pip (\d+(?:\.\d+)+)(?:\s|$)/m;
  const actual = pattern.exec(text)?.[1];
  if (!actual) return `cannot read the ${tool} version from "${text}"`;
  const release = (version) => String(version).split('.').map(Number).join('.').replace(/(\.0)+$/, '');
  return release(actual) === release(expected) ? undefined : `${tool} ${actual} runs, but the catalog pins ${tool}@${expected}`;
}

/**
 * Why the generated pyproject.toml (`text`) does not suit `tool`, or undefined: Poetry needs
 * `[tool.poetry]` with `package-mode = false` (plan 9b), uv and pip must have no `[tool.poetry]`.
 */
export function pyprojectPackageManagerProblem(tool, text) {
  const poetrySection = /^\[tool\.poetry\]\s*$/m.test(String(text));
  if (tool === 'poetry') {
    if (!poetrySection || !/^package-mode\s*=\s*false\s*$/m.test(String(text))) {
      return 'pyproject.toml has no [tool.poetry] package-mode = false, which Poetry needs for a project that is not a package';
    }
    return undefined;
  }
  return poetrySection ? `pyproject.toml has a [tool.poetry] table, but the package manager is ${tool}` : undefined;
}
