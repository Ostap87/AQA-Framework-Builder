/**
 * The files and template facts of a multi-module Python project (plan 9b): the modules of `PyLayout`, which the package
 * manager installs in place (a uv workspace, Poetry path dependencies, `pip install -e`; package-manager.ts). Every module
 * is a distribution with its own `pyproject.toml` (`[project]` with the distributions of the modules it depends on, one
 * pinned build backend for all, the import package of the module); the PyPI packages, the tool settings (pytest, Ruff,
 * mypy) and the tool's own tables (`[tool.uv.workspace]`, `[tool.poetry.dependencies]`) are in the root `pyproject.toml`. The generator adds the `__init__.py` of a module's import package (and `py.typed` for a
 * framework module) when no template produced it.
 */
import type { I18n } from '@fb/engine';
import type { PyLayout, PyModule } from './layout.ts';
import { tomlString } from './pyproject.ts';
import { pythonCodePaths } from './checks.ts';

/**
 * The build backend of every module (R-P52): pure Python (one wheel for every platform, no Rust toolchain), PEP 660
 * editable installs through a `.pth` file, so uv, Poetry path dependencies (`develop = true`) and `pip install -e` all
 * install a module in place. Verified on PyPI on 2026-12-16 (released 2026-10-28).
 */
export const HATCHLING = 'hatchling==1.33.0';

/** The column the descriptions of the project trees in README.md and TUTORIAL.md start at. */
const TREE_COLUMN = 27;

const KIND_TEXT: Record<string, I18n> = {
  core: { en: 'configuration and the code every module shares', uk: 'конфігурація та код, спільний для всіх модулів' },
  ui: { en: 'page objects of the web application', uk: 'page objects вебзастосунку' },
  api: { en: 'clients of the API under test', uk: 'клієнти API, що тестується' },
  protocols: {
    en: 'clients and stub servers of other protocols and message formats',
    uk: 'клієнти й сервери-заглушки інших протоколів і форматів повідомлень',
  },
  db: { en: 'database clients and helpers', uk: 'клієнти бази даних і допоміжний код' },
  'tests-ui': { en: 'web tests', uk: 'вебтести' },
  'tests-api': { en: 'API tests', uk: 'API-тести' },
  'tests-protocols': { en: 'tests of other protocols and message formats', uk: 'тести інших протоколів і форматів повідомлень' },
  'tests-db': { en: 'database tests', uk: 'тести бази даних' },
  'tests-e2e': { en: 'end-to-end tests (the API and the browser together)', uk: 'наскрізні тести (API і браузер разом)' },
  hardware: {
    en: 'device clients, simulators and the QAT core (limits, test records)',
    uk: 'клієнти пристроїв, симулятори та ядро QAT (межі, записи тестів)',
  },
  'tests-hardware': { en: 'hardware and QAT tests', uk: 'тести обладнання та QAT' },
  'tests-nonfunctional': {
    en: 'non-functional tests (load, security, resilience)',
    uk: 'нефункціональні тести (навантаження, безпека, стійкість до збоїв)',
  },
};

export interface PyModuleView extends PyModule {
  /** The direct dependencies for README.md: module names joined with ", ", or "—". */
  dependsOnText: string;
}

/** One line of the module tree in README.md / TUTORIAL.md: `prefix` is the tree drawing and the padded folder name. */
export interface PyTreeLine {
  prefix: string;
  en: string;
  uk: string;
  /**
   * The line of the e2e test module: the templates note that it has no example when the API client is not Playwright's
   * (the example creates its user with it; TypeScript keeps the module empty the same way, QI4).
   */
  e2e: boolean;
}

/** What the templates know about the layout (`py.multi`, `py.packages.core`, ...). */
export interface PyLayoutFacts {
  /** Whether the project is made of modules (plan 9b). */
  multi: boolean;
  /**
   * The import packages of the core, UI, API, protocols and database framework code (the framework package in
   * `single`).
   */
  packages: PyLayout['packages'];
  /** The modules in tree order; empty in `single`. */
  modules: PyModuleView[];
  /** The output path of the conftest.py of every test: `tests/conftest.py`, `conftest.py` in `multi`. */
  conftest: string;
  /** `[tool.pytest.ini_options] testpaths` / `pythonpath`, Ruff's `src`, mypy's `mypy_path` / `files` in `multi`. */
  testpaths: string[];
  pythonpath: string[];
  ruffSrc: string[];
  /** Ruff's `known-first-party` in `multi`: the importable folders at the project root (`demo_sut`). */
  ruffFirstParty: string[];
  mypyPath: string[];
  mypyFiles: string[];
  /** `mypyFiles` for README.md: "`conftest.py`, `demo_sut/`, `framework/` and `tests/`". */
  mypyFilesText: string;
  /** The folders Bandit and Vulture scan (`checks.ts`): `src`, `tests`; multi: `conftest.py` and the module folders. */
  codePaths: string[];
  /** The output path of `src/<package>/config/env.py`. */
  envPy: string;
  /** The module lines of the project tree (folders below the project root), in tree order. */
  tree: PyTreeLine[];
  /** Single-layout folders and files → where they are in this project, for README.md and TUTORIAL.md. */
  pathMap: { from: string; to: string }[];
  /**
   * The output paths of the example web and API tests (README.md, "Run one file"): `requestsTest` is the API example
   * when the Playwright request client (`apiTest`) is not chosen. The `*Test` assertion paths are the example
   * assertion tests. `seleniumTest` and `seleniumbaseTest` are the web examples of the WebDriver engines and
   * `seleniumDriver` the module that starts the Selenium browser (plan 9g, L1). `aiEngineTest` is the example of
   * Stagehand or browser-use, set only with the examples (plan 9g, L2).
   */
  paths: {
    webTest: string;
    apiTest: string;
    requestsTest: string;
    assertpyTest: string;
    softChecksTest: string;
    hamcrestTest: string;
    dirtyEqualsTest: string;
    seleniumTest: string;
    seleniumbaseTest: string;
    seleniumDriver: string;
    aiEngineTest?: string;
    /** Stagehand's session and page objects (a folder, ending in `/`) and its example; the browser-use helper and its example (plan 9g, L2). */
    stagehandPages: string;
    stagehandTest: string;
    browserUseAgent: string;
    browserUseTest: string;
    /** The WebDriver axe-core checker, its examples per engine and its browser-free test (plan 9h, L1). */
    webdriverA11y: string;
    seleniumA11yTest: string;
    seleniumbaseA11yTest: string;
    a11yReportTest: string;
  };
}

const textList = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]!}`;
const tomlArray = (values: string[]): string =>
  values.length === 0 ? '[]' : `[\n${values.map((v) => `    ${tomlString(v)},\n`).join('')}]`;

function treeLines(modules: PyModule[]): PyTreeLine[] {
  // Every folder of a module path, so the group folders (`framework/`, `tests/`) get a line too.
  const folders = new Map<string, PyModule | undefined>();
  for (const module of modules) {
    const parts = module.dir.split('/');
    for (let i = 1; i < parts.length; i++) {
      const group = parts.slice(0, i).join('/');
      if (!folders.has(group)) folders.set(group, undefined);
    }
    folders.set(module.dir, module);
  }
  const all = [...folders.keys()];
  const childrenOf = (parent: string): string[] =>
    all.filter((f) => (parent === '' ? !f.includes('/') : f.startsWith(`${parent}/`) && !f.slice(parent.length + 1).includes('/')));
  const lines: PyTreeLine[] = [];
  const walk = (parent: string, indent: string): void => {
    const children = childrenOf(parent);
    children.forEach((folder, i) => {
      const last = i === children.length - 1;
      const name = `${folder.slice(folder.lastIndexOf('/') + 1)}/`;
      const head = `${indent}${last ? '└── ' : '├── '}`;
      const module = folders.get(folder);
      const text = module === undefined ? undefined : KIND_TEXT[module.kind]!;
      const prefix = text === undefined ? `${head}${name}` : `${head}${name}`.padEnd(TREE_COLUMN - 1) + ' ';
      lines.push({
        prefix,
        en: text?.en ?? '',
        uk: text?.uk ?? '',
        e2e: module?.kind === 'tests-e2e',
      });
      walk(folder, `${indent}${last ? '    ' : '│   '}`);
    });
  };
  // The modules are the last entries of the root folder.
  walk('', '');
  return lines;
}

/** The template facts of `layout` (`includeExamples`: whether `demo_sut/` is generated). */
export function pyLayoutFacts(layout: PyLayout, pkg: string, includeExamples: boolean): PyLayoutFacts {
  const modules: PyModuleView[] = layout.modules.map((m) => ({
    ...m,
    dependsOnText: m.dependsOn.length === 0 ? '—' : m.dependsOn.join(', '),
  }));
  const libraries = layout.modules.filter((m) => m.library);
  const tests = layout.modules.filter((m) => !m.library);
  const core = libraries.find((m) => m.kind === 'core');
  const folderOf = (path: string): string => layout.place(`${path}/__init__.py`).slice(0, -'__init__.py'.length);
  // One entry per top-level folder: the modules nested in a group folder share it.
  const mypyFiles = layout.multi
    ? ['conftest.py', ...(includeExamples ? ['demo_sut'] : []), ...new Set(layout.modules.map((m) => m.dir.split('/')[0]!))]
    : [];
  const pathMap: PyLayoutFacts['pathMap'] = [];
  if (layout.multi) {
    pathMap.push({ from: `src/${pkg}/`, to: folderOf(`src/${pkg}`) });
    if (libraries.some((m) => m.kind === 'ui')) pathMap.push({ from: `src/${pkg}/pages/`, to: folderOf(`src/${pkg}/pages`) });
    if (libraries.some((m) => m.kind === 'api')) pathMap.push({ from: `src/${pkg}/api/`, to: folderOf(`src/${pkg}/api`) });
    if (libraries.some((m) => m.kind === 'protocols')) {
      pathMap.push({ from: `src/${pkg}/protocols/`, to: folderOf(`src/${pkg}/protocols`) });
    }
    if (libraries.some((m) => m.kind === 'db')) pathMap.push({ from: `src/${pkg}/db/`, to: folderOf(`src/${pkg}/db`) });
    if (libraries.some((m) => m.kind === 'hardware')) {
      pathMap.push({ from: `src/${pkg}/hardware/`, to: folderOf(`src/${pkg}/hardware`) });
    }
    pathMap.push({ from: 'tests/conftest.py', to: layout.place('tests/conftest.py') });
    pathMap.push({ from: 'tests/test_config.py', to: layout.place('tests/test_config.py') });
    const testFolders = [
      ['web', 'tests-ui'],
      ['api', 'tests-api'],
      ['protocols', 'tests-protocols'],
      ['db', 'tests-db'],
      ['e2e', 'tests-e2e'],
      ['hardware', 'tests-hardware'],
      ['nonfunctional', 'tests-nonfunctional'],
    ] as const;
    for (const [folder, kind] of testFolders) {
      if (tests.some((m) => m.kind === kind)) pathMap.push({ from: `tests/${folder}/`, to: folderOf(`tests/${folder}`) });
    }
  }
  return {
    multi: layout.multi,
    packages: layout.packages,
    modules,
    conftest: layout.place('tests/conftest.py'),
    testpaths: core === undefined ? [] : [`${core.dir}/tests`, ...tests.map((m) => m.dir)],
    pythonpath: libraries.map((m) => m.importRoot),
    // Not ".": a root folder named after a dependency's import package (a group renamed to `requests`) would make that
    // package first-party, and isort would sort its imports with the project's.
    ruffSrc: layout.multi ? [...libraries.map((m) => m.importRoot), ...tests.map((m) => m.importRoot)] : [],
    ruffFirstParty: layout.multi && includeExamples ? ['demo_sut'] : [],
    mypyPath: libraries.map((m) => m.importRoot),
    mypyFiles,
    mypyFilesText: textList(mypyFiles.map((f) => `\`${f.endsWith('.py') ? f : `${f}/`}\``)),
    codePaths: pythonCodePaths(layout.multi ? layout.modules.map((m) => m.dir) : []),
    envPy: layout.place(`src/${pkg}/config/env.py`),
    tree: treeLines(layout.modules),
    pathMap,
    paths: {
      webTest: layout.place('tests/web/test_login.py'),
      apiTest: layout.place('tests/api/test_users.py'),
      requestsTest: layout.place('tests/api/test_users_requests.py'),
      assertpyTest: layout.place('tests/test_assertpy.py'),
      softChecksTest: layout.place('tests/test_soft_checks.py'),
      hamcrestTest: layout.place('tests/test_hamcrest.py'),
      dirtyEqualsTest: layout.place('tests/test_dirty_equals.py'),
      seleniumTest: layout.place('tests/web/test_login_selenium.py'),
      seleniumbaseTest: layout.place('tests/web/test_login_seleniumbase.py'),
      seleniumDriver: layout.place(`src/${pkg}/pages/selenium/driver.py`),
      stagehandPages: layout.place(`src/${pkg}/pages/stagehand/session.py`).replace(/session\.py$/, ''),
      stagehandTest: layout.place('tests/web/stagehand/test_login_stagehand.py'),
      browserUseAgent: layout.place(`src/${pkg}/pages/browser_use/agent.py`),
      browserUseTest: layout.place('tests/web/browser_use/test_login_agent.py'),
      webdriverA11y: layout.place(`src/${pkg}/pages/webdriver_a11y.py`),
      seleniumA11yTest: layout.place('tests/web/test_accessibility_selenium.py'),
      seleniumbaseA11yTest: layout.place('tests/web/test_accessibility_seleniumbase.py'),
      a11yReportTest: layout.place('tests/web/test_accessibility_report.py'),
    },
  };
}

export interface PyModuleFile {
  path: string;
  content: string;
  /** Written only when no template produced the path (the `__init__.py` and `py.typed` of a module's package). */
  ifAbsent: boolean;
}

/** What a module's pyproject.toml needs to know about the project. */
export interface PyModuleProject {
  /** The project name, on one line. */
  name: string;
  /** The PEP 440 version. */
  version: string;
  /** The Python version (`3.14`). */
  python: string;
  /** What follows `>=<python>` in `requires-python` (`,<4` with Poetry, package-manager.ts). */
  pythonUpper: string;
}

/** The `pyproject.toml` of a module (see the module comment). */
export function modulePyproject(module: PyModule, project: PyModuleProject): string {
  const text = KIND_TEXT[module.kind]!.en;
  const packageDir = module.library ? `src/${module.package}` : module.package;
  return [
    '[project]',
    `name = ${tomlString(module.distribution)}`,
    `version = ${tomlString(project.version)}`,
    `description = ${tomlString(`Module ${module.name} of ${project.name}: ${text}.`)}`,
    `requires-python = ${tomlString(`>=${project.python}${project.pythonUpper}`)}`,
    `dependencies = ${tomlArray(module.dependencies)}`,
    '',
    '[build-system]',
    `requires = [${tomlString(HATCHLING)}]`,
    'build-backend = "hatchling.build"',
    '',
    '[tool.hatch.build.targets.wheel]',
    `packages = [${tomlString(packageDir)}]`,
    '',
  ].join('\n');
}

/** The files the generator writes for every module of `layout` (none in `single`). */
export function pyModuleFiles(layout: PyLayout, project: PyModuleProject): PyModuleFile[] {
  return layout.modules.flatMap((module) => {
    const packageDir = `${module.importRoot}/${module.package}`;
    const text = KIND_TEXT[module.kind]!.en;
    const sentence = `${text[0]!.toUpperCase()}${text.slice(1)}.`;
    const line = `"""Module ${module.name}: ${sentence}"""`;
    // A long module name: the summary line alone, within Ruff's line length (120).
    const docstring = line.length <= 120 ? `${line}\n` : `"""Module ${module.name}.\n\n${sentence}\n"""\n`;
    return [
      { path: `${module.dir}/pyproject.toml`, content: modulePyproject(module, project), ifAbsent: false },
      { path: `${packageDir}/__init__.py`, content: docstring, ifAbsent: true },
      ...(module.library ? [{ path: `${packageDir}/py.typed`, content: '', ifAbsent: true }] : []),
    ];
  });
}

/**
 * The example test of each utility option (plan 9f) that the default run selects, the files without a `docker` test
 * first: `addopts` leaves the Docker tests out, so the S3, Azure Blob, Cloud Storage and MinIO files run only their smoke
 * test there, and the Mailpit file, all Docker, would run nothing.
 */
const UTILITY_EXAMPLE_TESTS: [option: string, file: string][] = [
  ['tenacity', 'test_tenacity.py'],
  ['paramiko', 'test_ssh.py'],
  ['beautifulsoup', 'test_beautifulsoup.py'],
  ['pypdf', 'test_pdf.py'],
  ['pyjwt', 'test_pyjwt.py'],
  ['joserfc', 'test_joserfc.py'],
  ['cryptography', 'test_cryptography.py'],
  ['pytest-mock', 'test_pytest_mock.py'],
  ['responses', 'test_responses.py'],
  ['respx', 'test_respx.py'],
  ['time-machine', 'test_time_machine.py'],
  ['freezegun', 'test_freezegun.py'],
  ['aws-sdk', 'test_s3.py'],
  ['azure-sdk', 'test_azure_blob.py'],
  ['google-cloud', 'test_gcs.py'],
  ['minio', 'test_minio.py'],
];

/**
 * The example test file README.md names under "Run one file": the web test (Playwright, else Selenium, else SeleniumBase,
 * else the Stagehand or browser-use test; plan 9g), else an API test, else the hardware example, else the first utility
 * example of the default run; '' when the project has none of them (no examples).
 */
export function oneTestOf(layout: PyLayout, has: Record<string, boolean>, includeExamples: boolean): string {
  if (!includeExamples) return '';
  if (has.playwrightWeb) return layout.place('tests/web/test_login.py');
  if (has.selenium) return layout.place('tests/web/test_login_selenium.py');
  if (has.seleniumbase) return layout.place('tests/web/test_login_seleniumbase.py');
  if (has.stagehand) return layout.place('tests/web/stagehand/test_login_stagehand.py');
  if (has.browserUse) return layout.place('tests/web/browser_use/test_login_agent.py');
  if (has.playwrightRequest) return layout.place('tests/api/test_users.py');
  if (has.requests) return layout.place('tests/api/test_users_requests.py');
  if (has.hardware) return layout.place('tests/hardware/test_qat_core.py');
  const utility = UTILITY_EXAMPLE_TESTS.find(([option]) => has[option]);
  return utility === undefined ? '' : layout.place(`tests/utilities/${utility[1]}`);
}
