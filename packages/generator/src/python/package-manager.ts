/**
 * The package manager of a generated Python project (plan 9b, R-P42): uv when no option of the `buildtool` step is
 * resolved (its version is the `uv@x.y.z` of the `build` variant, R-P4), otherwise the `packageManager` of the resolved
 * `buildtool` variant (`poetry@2.5.3`, `pip@26.3.1`). The commands and texts are a property of the tool, not of a catalog
 * option, so they live here, keyed by the tool's name; the templates read them as `py.pm.*` and never branch on the tool
 * (only on whether a field is empty). The uv entries are the texts of plan 9a, so a uv project stays byte-identical.
 *
 * Multi-line fields (`ci.githubSetup`, `readme.prerequisites`, ...) carry their own indentation and stand on a line of
 * their own in the templates. Poetry keeps the virtual environment in `.venv` of the project (`poetry.toml`); pip runs
 * the tools from `.venv` after activating it (on a developer machine) or as `.venv/bin/<tool>` (CI).
 */
import type { ResolvedProject } from '@fb/engine';
import { pyLayoutOf } from './layout.ts';
import { pythonDependencies, pythonVersionOf, tomlString, uvVersionOf } from './pyproject.ts';

export type PythonPackageManagerName = 'uv' | 'poetry' | 'pip';

/** The step of the package manager options (the build option names uv). */
export const PACKAGE_MANAGER_STEP = 'buildtool';

/** What the templates know about the package manager of a Python project (`{{py.pm.run}}pytest`). */
export interface PythonPackageManager {
  name: PythonPackageManagerName;
  /** The name as written in prose: uv, Poetry, pip. */
  title: string;
  /** The pinned version (`0.13.15`, `2.5.3`, `26.3.1`). */
  version: string;
  /** `uv 0.13.15`, `Poetry 2.5.3`, `pip 26.3.1`. */
  titleVersion: string;
  /** The lockfile the tool writes and init-git commits; empty for pip, which writes none. */
  lockFile: string;
  /** Writes the lockfile without installing anything (init-git); empty for pip. */
  lockOnly: string;
  /** The install on a developer machine (`uv sync`, `poetry install`, `pip install --group dev` in the active .venv). */
  sync: string;
  /** The prefix of a command run on a developer machine: `uv run `, `poetry run `, empty for pip (.venv is active). */
  run: string;
  /** The prefix of a command run in CI with the tool on the PATH: `uv run `, `poetry run `, `.venv/bin/`. */
  ciRun: string;
  /** The prefix of a command run on a Jenkins or TeamCity agent, where the build installs the tool into the checkout. */
  agentRun: string;
  /** The CI install line when the tool (uv, Poetry) or Python (pip) is on the PATH (GitHub Actions, Azure Pipelines). */
  ciInstall: string;
  /** The CI install line in a container image that has Python or uv only (GitLab, Bitbucket, CircleCI). */
  containerInstall: string;
  /** The install line of a Jenkins or TeamCity agent, after `ci.jenkinsSetup` / `ci.teamcitySetup`. */
  agentInstall: string;
  /**
   * The Dockerfile of the Infrastructure step (plan 9h): the install on the Playwright Python image, after uv installed the
   * project's Python (python3.X on the PATH), and the prefix of a command run in the image. The install runs as the
   * unprivileged pwuser of the image (RM1-3): `owns` are the folders outside /tests it writes to, created for pwuser.
   */
  docker: { install: string; run: string; owns: string[] };
  /** One sentence above the CI install line. */
  installNote: string;
  /** The CI install in a few words (CircleCI's command description, TeamCity's comment). */
  installSummary: string;
  /** Cleans the tool's cache at the end of a GitLab job (uv only). */
  cachePrune: string;
  /** `# Everything the tests need is a development dependency: <devGroupNote>.` in pyproject.toml. */
  devGroupNote: string;
  /**
   * The `[tool.*]` tables of pyproject.toml with their comment; empty for pip. In `multi` they also name the modules (a uv
   * workspace, Poetry path dependencies); pip's second install names them instead (`--no-deps -e <module>`).
   */
  toolSection: string;
  /** The first lines of .gitignore (the virtual environment and the CI caches in the checkout). */
  gitignoreHead: string;
  /**
   * In `multi`, whether the root's `[project] dependencies` name the modules: uv and Poetry install them from there (the
   * workspace, the path dependencies); pip never installs the root and installs the modules with `--no-deps` (RI3).
   */
  rootDependsOnModules: boolean;
  /**
   * What follows `>=<python>` in `requires-python` of the root and of every module: Poetry's solver checks every Python
   * the project allows and rejects a package whose Requires-Python is `<4` (polyfactory, cyclonedx-python-lib of
   * pip-audit), so a Poetry project caps it with `,<4`; uv and pip resolve for the chosen Python only.
   */
  requiresPythonUpper: string;
  ci: {
    /** The container image of GitLab, Bitbucket and CircleCI. */
    image: string;
    /** The image in the first line of those files (`the jobs run in <imageText>.`). */
    imageText: string;
    /** The CircleCI executor. */
    executor: string;
    /** The GitHub Actions steps that set up the tool and Python, before the install. */
    githubSetup: string;
    /** The Azure Pipelines steps that set up the tool and Python, before the install. */
    azureSetup: string;
    /** The GitLab variables of the caches, with their comment. */
    gitlabVariables: string;
    gitlabCacheNote: string;
    gitlabCacheKeyFiles: string[];
    gitlabCachePaths: string[];
    bitbucketCacheName: string;
    bitbucketCachePath: string;
    /** The Jenkinsfile lines that install the tool into the workspace, `// ` comment lines included. */
    jenkinsNote: string;
    jenkinsSetup: string;
    /** The TeamCity comment lines on the agent and the tool (the end of the last line is in the template). */
    teamcityNote: string;
    teamcitySetup: string;
    /** The Kotlin object of the TeamCity install script (`Uv.INSTALL`). */
    teamcityObject: string;
    /** Where the agent's administrator runs `depsCommand install-deps chromium`. */
    depsWhere: string;
    /** The Playwright command an administrator runs once on a Jenkins or TeamCity agent (`… install-deps chromium`). */
    depsCommand: string;
    /** How the first line of azure-pipelines.yml relates Python to `.python-version` (it is read, or pinned). */
    azurePythonNote: string;
    /** The CI files (output paths) that write the Python version themselves, in README order (RI8). */
    pythonPinFiles: string[];
  };
  readme: {
    prerequisites: string;
    setupBash: string;
    setupPowershell: string;
    lockParagraph: string;
    installRow: string;
    pythonVersionNote: string;
    ciInstall: string;
  };
  tutorialEn: { about: string; install: string; ciInstalls: string };
  tutorialUk: { about: string; install: string; ciInstalls: string };
  /**
   * How the tool installs the modules of a `multi` project (R-P59, R-P60), for README.md and TUTORIAL.md: `whole`
   * names the project (`a uv workspace` of N modules), `readme` opens "Project structure" (the sentence goes on with
   * "and the settings of pytest"), `*Pyproject` describe the root pyproject.toml in the project trees, `envRoot` the
   * project root in the comment of env.py.
   */
  multi: {
    whole: string;
    readme: string;
    readmePyproject: string;
    tutorialEn: string;
    tutorialEnPyproject: string;
    tutorialUk: string;
    tutorialUkPyproject: string;
    envRoot: string;
  };
  /**
   * The phrases of the catalog texts (step learn texts and option summaries, written for uv, the default) that name uv,
   * and what README and TUTORIAL say instead with this tool (`pythonCatalogText`); none for uv. In `multi` pip's own
   * `pip install --group dev` is followed by the module install (`pip install --no-deps -e <module> …`).
   */
  catalogPhrases: [RegExp, string][];
}

/** A two-part PEP 440 release (`pip@27.0`) is a version too: pip numbers its releases so. */
const SPEC = /^(poetry|pip)@([0-9]+\.[0-9]+(?:\.[0-9]+)?)$/;

/** A module of a `multi` project as the package manager installs it: its folder and its distribution (`[project] name`). */
export interface PythonPmModule {
  dir: string;
  distribution: string;
}

/** The package manager of the resolved project; throws on two `buildtool` options or on a tool it does not know. */
export function pythonPackageManagerOf(resolved: ResolvedProject): PythonPackageManager {
  let found: { spec: string; option: string } | undefined;
  for (const { option, variant } of resolved.options) {
    if (option.step !== PACKAGE_MANAGER_STEP || variant.packageManager === undefined) continue;
    if (found !== undefined) {
      throw new Error(
        `Two package managers are selected: ${found.spec} (option "${found.option}") and ${variant.packageManager} (option "${option.id}").`,
      );
    }
    found = { spec: variant.packageManager, option: option.id };
  }
  const python = pythonVersionOf(resolved);
  const { main, dev } = pythonDependencies(resolved);
  const playwright = [...main, ...dev].find((spec) => spec.toLowerCase().startsWith('playwright=='))?.slice('playwright=='.length) ?? '';
  const modules: PythonPmModule[] = pyLayoutOf(resolved).modules.map(({ dir, distribution }) => ({ dir, distribution }));
  if (found === undefined) return uv(uvVersionOf(resolved), python, playwright, modules);
  const match = SPEC.exec(found.spec);
  if (match === null) throw new Error(`Option "${found.option}" names "${found.spec}", not a Python package manager (poetry@x.y[.z], pip@x.y[.z]).`);
  return match[1] === 'poetry' ? poetry(match[2]!, python, playwright, modules) : pip(match[2]!, python, playwright, modules);
}

/** `distribution` as a key of a TOML table (`[tool.uv.sources]`, `[tool.poetry.dependencies]`). */
const tomlKey = (key: string): string => (/^[A-Za-z0-9_-]+$/.test(key) ? key : tomlString(key));

/** A catalog text (step learn text, option summary) as README and TUTORIAL show it with `pm` (see `catalogPhrases`). */
export function pythonCatalogText(pm: PythonPackageManager, text: string): string {
  return pm.catalogPhrases.reduce((result, [phrase, replacement]) => result.replace(phrase, replacement), text);
}

/**
 * The phrases of the catalog texts that name uv, with the words of another tool: `tool` is what installs the packages
 * (the build options), `ci` the CI install (the CI options), `venv` the build step's sentence on the virtual environment.
 * Every `uv run ` becomes the run prefix of the tool.
 */
const catalogPhrases = (
  run: string,
  text: { en: { tool: string; ci: string; venv: string }; uk: { tool: string; ci: string; venv: string } },
): [RegExp, string][] => [
  [/uv [0-9.]+ creates the virtual environment and installs the packages \(uv sync\)/g, text.en.tool],
  [/uv [0-9.]+ створює віртуальне середовище й встановлює пакети \(uv sync\)/g, text.uk.tool],
  [/uv with the Python version of \.python-version, uv sync --locked once uv\.lock is committed \(uv sync before\)/g, text.en.ci],
  [/uv з версією Python з \.python-version, uv sync --locked, щойно uv\.lock закомічено \(до того — uv sync\)/g, text.uk.ci],
  [
    /uv, the package manager of the generated project, creates the virtual environment in \.venv and installs the exact package versions from pyproject\.toml; \.python-version names the Python version for uv, every machine and the CI, and uv can download that version when a machine lacks it\./g,
    text.en.venv,
  ],
  [
    /uv, менеджер пакетів згенерованого проєкту, створює віртуальне середовище в \.venv і встановлює точні версії пакетів із pyproject\.toml; \.python-version вказує версію Python для uv, кожної машини та CI, а uv може завантажити цю версію, якщо на машині її немає\./g,
    text.uk.venv,
  ],
  [/\buv run /g, run],
];

const UV_INSTALL = 'if [ -f uv.lock ]; then uv sync --locked; else uv sync; fi';
const UV_AGENT_INSTALL = 'if [ -f uv.lock ]; then .uv/bin/uv sync --locked; else .uv/bin/uv sync; fi';

function uv(version: string, python: string, playwright: string, modules: PythonPmModule[]): PythonPackageManager {
  const toolSection =
    modules.length === 0
      ? [
          '# A test project, not a library: uv installs the dependencies only; the code in src/ is imported through `pythonpath`.',
          '[tool.uv]',
          'package = false',
        ]
      : [
          '# A uv workspace: the root is not a package, every module is a member that uv installs in place (editable).',
          '[tool.uv]',
          'package = false',
          '',
          '[tool.uv.workspace]',
          'members = [',
          ...modules.map((m) => `    ${tomlString(m.dir)},`),
          ']',
          '',
          '[tool.uv.sources]',
          ...modules.map((m) => `${tomlKey(m.distribution)} = { workspace = true }`),
        ];
  return {
    name: 'uv',
    title: 'uv',
    version,
    titleVersion: `uv ${version}`,
    lockFile: 'uv.lock',
    lockOnly: 'uv lock',
    sync: 'uv sync',
    run: 'uv run ',
    ciRun: 'uv run ',
    agentRun: '.uv/bin/uv run ',
    ciInstall: UV_INSTALL,
    containerInstall: UV_INSTALL,
    agentInstall: UV_AGENT_INSTALL,
    docker: { install: UV_INSTALL, run: 'uv run ', owns: [] },
    installNote: 'The locked install once uv.lock is committed; a plain install (that resolves the versions) before.',
    installSummary: 'uv sync --locked once uv.lock is committed',
    cachePrune: 'uv cache prune --ci',
    devGroupNote: '`uv sync` installs the "dev" group by default',
    toolSection: toolSection.join('\n'),
    rootDependsOnModules: true,
    requiresPythonUpper: '',
    gitignoreHead: [
      '# The virtual environment uv creates (uv.lock is committed)',
      '.venv/',
      '',
      '# uv installed and cached by CI jobs inside the checkout',
      '.uv/',
      '.uv-cache/',
    ].join('\n'),
    ci: {
      image: `ghcr.io/astral-sh/uv:${version}-python${python}-trixie`,
      imageText: `Astral's uv image ghcr.io/astral-sh/uv (uv ${version}, Python ${python}: keep it in sync with .python-version)`,
      executor: 'uv',
      githubSetup: [
        `      # uv installs Python ${python} of .python-version by itself; the uv cache is kept between runs.`,
        // setup-uv publishes no major-version tag; pinned by the commit of the tag, as in this repository's CI.
        '      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2',
        '        with:',
        `          version: '${version}'`,
      ].join('\n'),
      azureSetup: [
        `      # The official installer of uv ${version}; uv installs Python ${python} of .python-version by itself.`,
        '      - bash: |',
        '          set -e',
        `          curl --proto '=https' --tlsv1.2 -LsSf -o "$(Agent.TempDirectory)/uv-install.sh" https://astral.sh/uv/${version}/install.sh`,
        `          env UV_UNMANAGED_INSTALL="$(Agent.ToolsDirectory)/uv-${version}" sh "$(Agent.TempDirectory)/uv-install.sh"`,
        `          echo "##vso[task.prependpath]$(Agent.ToolsDirectory)/uv-${version}"`,
        `        displayName: Install uv ${version}`,
      ].join('\n'),
      gitlabVariables: [
        '  # The uv cache lives in the project directory, so GitLab can cache it; the build directory is a separate mount, so',
        '  # uv copies the packages instead of hard-linking them.',
        '  UV_CACHE_DIR: $CI_PROJECT_DIR/.uv-cache',
        '  UV_LINK_MODE: copy',
      ].join('\n'),
      gitlabCacheNote: 'A new cache when uv.lock or pyproject.toml changes; GitLab ignores uv.lock in the key until it is committed.',
      gitlabCacheKeyFiles: ['uv.lock', 'pyproject.toml'],
      gitlabCachePaths: ['.uv-cache/'],
      bitbucketCacheName: 'uv',
      bitbucketCachePath: '~/.cache/uv',
      jenkinsNote: [
        `// The build installs uv ${version} into the workspace (.uv/bin, with the official installer: the agent needs curl), and uv`,
        `// installs Python ${python} of .python-version when the agent does not have it.`,
      ].join('\n'),
      jenkinsSetup: `sh '''curl --proto '=https' --tlsv1.2 -LsSf --create-dirs -o .uv/install.sh https://astral.sh/uv/${version}/install.sh && env UV_UNMANAGED_INSTALL="$WORKSPACE/.uv/bin" sh .uv/install.sh'''`,
      teamcityNote: [
        `// Linux agents with curl: the build installs uv ${version} into the checkout directory (.uv/bin, with the official installer),`,
        `// and uv installs Python ${python} of .python-version when the agent does not have it.`,
      ].join('\n'),
      teamcitySetup: `curl --proto '=https' --tlsv1.2 -LsSf --create-dirs -o .uv/install.sh https://astral.sh/uv/${version}/install.sh && env UV_UNMANAGED_INSTALL="%teamcity.build.checkoutDir%/.uv/bin" sh .uv/install.sh`,
      teamcityObject: 'Uv',
      depsWhere: '(uv on its PATH)',
      depsCommand: `sudo "$(command -v uvx)" --from playwright==${playwright} playwright`,
      azurePythonNote: '.python-version',
      pythonPinFiles: IMAGE_PIN_FILES,
    },
    readme: {
      prerequisites: [
        `- **uv ${version}** or newer (check with \`uv --version\`): it installs Python ${python} (\`.python-version\`) when the machine`,
        '  does not have it, creates the virtual environment `.venv/` and installs the pinned packages. Install it once per',
        '  machine, one of these ways ([installation guide](https://docs.astral.sh/uv/getting-started/installation/)):',
        '  - macOS, Linux: `curl -LsSf https://astral.sh/uv/install.sh | sh` (or `brew install uv`);',
        '  - Windows: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"` (or',
        '    `winget install --id=astral-sh.uv -e`).',
      ].join('\n'),
      setupBash: 'uv sync',
      setupPowershell: 'uv sync',
      lockParagraph: [
        '`uv sync` creates `uv.lock`: commit it. The versions in `pyproject.toml` are exact (`==`), and the lock file pins the',
        'versions of their dependencies too, so every machine and the CI install the same tree (`uv sync --locked` uses it and',
        'fails when it is out of date).',
      ].join('\n'),
      installRow: '| `uv sync` | creates `.venv/` and installs the pinned packages (the `dev` group) |',
      pythonVersionNote: 'the Python version uv uses',
      ciInstall: [
        `- installs uv ${version} and Python ${python} (from \`.python-version\`);`,
        '- runs `uv sync --locked` when `uv.lock` is committed, `uv sync` otherwise;',
      ].join('\n'),
    },
    tutorialEn: {
      about: [
        `A Python ${python} project, run by pytest. uv manages it: it installs Python and the packages into a virtual`,
        'environment (`.venv/`), and `uv run <command>` runs a command inside it, so you never activate the environment by hand.',
      ].join('\n'),
      install: [
        'You need **uv**: `uv --version` shows yours. If the command is not found, install it once (see',
        'https://docs.astral.sh/uv/getting-started/installation/). You do not need to install Python yourself: uv downloads',
        `Python ${python} when the machine does not have it. Open a terminal in the project folder and install the dependencies`,
        'once:',
        '',
        '```bash',
        'uv sync',
        '```',
        '',
        'uv reads `pyproject.toml`, creates `.venv/`, installs the packages and writes `uv.lock`, the exact tree it installed.',
        'Commit `uv.lock`, so every machine and the CI install the same versions.',
      ].join('\n'),
      ciInstalls: `installs uv ${version} and the dependencies\n(\`uv sync --locked\` once \`uv.lock\` is committed)`,
    },
    tutorialUk: {
      about: [
        `Проєкт на Python ${python}, тести запускає pytest. Проєктом керує uv: він установлює Python і пакети у віртуальне`,
        'середовище (`.venv/`), а `uv run <команда>` запускає команду всередині нього, тож активувати середовище вручну не',
        'потрібно.',
      ].join('\n'),
      install: [
        'Потрібен **uv**: `uv --version` покаже вашу версію. Якщо команду не знайдено, встановіть uv один раз (див.',
        'https://docs.astral.sh/uv/getting-started/installation/). Сам Python установлювати не треба: uv завантажить Python',
        `${python}, якщо його немає на машині. Відкрийте термінал у теці проєкту й один раз установіть залежності:`,
        '',
        '```bash',
        'uv sync',
        '```',
        '',
        'uv читає `pyproject.toml`, створює `.venv/`, установлює пакети й записує `uv.lock` — точне дерево встановлених',
        'пакетів. Закомітьте `uv.lock`, щоб кожна машина й CI встановлювали ті самі версії.',
      ].join('\n'),
      ciInstalls: `встановлює uv ${version} і залежності\n(\`uv sync --locked\`, щойно закомічено \`uv.lock\`)`,
    },
    multi: {
      whole: 'a uv workspace',
      readme: [
        'A uv workspace: every module is a Python distribution with its own `pyproject.toml` (its import package and the modules',
        'it depends on), and `uv sync` installs every module in place (editable), so a change in a module needs no reinstall.',
        'The root `pyproject.toml` pins the PyPI packages and holds the workspace (`[tool.uv.workspace]`, `[tool.uv.sources]`)',
      ].join('\n'),
      readmePyproject: 'the workspace, the dependencies (exact versions) and the tool settings',
      tutorialEn: [
        'The project is a uv workspace of modules: each module is a small Python distribution with its own `pyproject.toml`',
        'and import package, and depends only on the modules it imports. `uv sync` installs every module in place.',
      ].join('\n'),
      tutorialEnPyproject: 'the workspace, the dependencies and the tool settings',
      tutorialUk: [
        'Проєкт — це робочий простір (workspace) uv із модулів: кожен модуль — невеликий Python-дистрибутив із власним',
        '`pyproject.toml` та пакетом імпорту, і він залежить лише від модулів, які імпортує. `uv sync` установлює кожен модуль',
        'на місці (editable).',
      ].join('\n'),
      tutorialUkPyproject: 'робочий простір, залежності та налаштування інструментів',
      envRoot: 'the uv workspace root',
    },
    catalogPhrases: [],
  };
}

/** The steps of GitHub Actions and Azure Pipelines that put Python of `.python-version` on the PATH. */
const githubPython = (cache: string, dependencyFiles: string[]): string[] => [
  '      - uses: actions/setup-python@v7.1.0',
  '        with:',
  '          python-version-file: .python-version',
  `          cache: ${cache}`,
  ...(dependencyFiles.length === 1
    ? [`          cache-dependency-path: ${dependencyFiles[0]}`]
    : ['          cache-dependency-path: |', ...dependencyFiles.map((file) => `            ${file}`)]),
];
const azurePython = (python: string): string[] => [
  '      - task: UsePythonVersion@0',
  '        inputs:',
  `          versionSpec: '${python}'`,
  `        displayName: Use Python ${python}`,
];
/** An administrator's one-off virtual environment with Playwright, for `playwright install-deps` on an agent. */
const depsCommand = (python: string, playwright: string): string =>
  `python${python} -m venv ~/playwright && ~/playwright/bin/pip install playwright==${playwright} && sudo ~/playwright/bin/playwright`;
const officialImage = (python: string): string => `python:${python}-trixie`;
/** The CI files whose container image names the Python version. */
const IMAGE_PIN_FILES = ['.gitlab-ci.yml', 'bitbucket-pipelines.yml', '.circleci/config.yml'];
/** Those, plus the files that install that version on the agent (Azure's UsePythonVersion, python3.X -m venv). */
const AGENT_PIN_FILES = [...IMAGE_PIN_FILES, 'azure-pipelines.yml', 'Jenkinsfile', '.teamcity/settings.kts'];

function poetry(version: string, python: string, playwright: string, modules: PythonPmModule[]): PythonPackageManager {
  const install = `pipx install poetry==${version}`;
  // Poetry 2.5 enriches the PEP 621 dependencies of the root (every module) with their source: a folder, installed in
  // place (`develop = true`). A module's own dependencies on other modules resolve to these root entries.
  const toolSection =
    modules.length === 0
      ? [
          '# A test project, not a library: Poetry installs the dependencies only; the code in src/ is imported through `pythonpath`.',
          '[tool.poetry]',
          'package-mode = false',
        ]
      : [
          '# The root is not a package (`package-mode = false`): Poetry installs the dependencies and every module from its',
          '# folder, in place (editable: `develop = true`).',
          '[tool.poetry]',
          'package-mode = false',
          '',
          '[tool.poetry.dependencies]',
          ...modules.map((m) => `${tomlKey(m.distribution)} = { path = ${tomlString(m.dir)}, develop = true }`),
        ];
  return {
    name: 'poetry',
    title: 'Poetry',
    version,
    titleVersion: `Poetry ${version}`,
    lockFile: 'poetry.lock',
    lockOnly: 'poetry lock',
    sync: 'poetry install',
    run: 'poetry run ',
    ciRun: 'poetry run ',
    agentRun: '.poetry/bin/poetry run ',
    // poetry sync (Poetry 2.x) removes the packages no longer in poetry.lock from a .venv the CI cache or the agent kept.
    ciInstall: 'poetry sync',
    containerInstall: `pip install poetry==${version} && poetry sync`,
    agentInstall: `.poetry/bin/poetry env use python${python} && .poetry/bin/poetry sync`,
    // The image's Ubuntu blocks pip outside a virtual environment (PEP 668): Poetry gets its own in /opt/poetry.
    docker: {
      install: `python${python} -m venv /opt/poetry && /opt/poetry/bin/pip install poetry==${version} && /opt/poetry/bin/poetry env use python${python} && /opt/poetry/bin/poetry sync`,
      run: '/opt/poetry/bin/poetry run ',
      owns: ['/opt/poetry'],
    },
    installNote: 'Poetry syncs .venv with poetry.lock once it is committed (and fails when it is out of date); it resolves the versions before.',
    installSummary: 'poetry sync, from poetry.lock once it is committed',
    cachePrune: '',
    devGroupNote: '`poetry install` installs the "dev" group by default',
    toolSection: toolSection.join('\n'),
    rootDependsOnModules: true,
    requiresPythonUpper: ',<4',
    gitignoreHead: [
      '# The virtual environment Poetry creates (poetry.toml; poetry.lock is committed)',
      '.venv/',
      '',
      '# Poetry installed and the pip and Poetry caches of CI jobs inside the checkout',
      '.poetry/',
      '.pip-cache/',
      '.poetry-cache/',
    ].join('\n'),
    ci: {
      image: officialImage(python),
      imageText: `the official Docker image \`${officialImage(python)}\` (Python ${python}: keep it in sync with .python-version) with Poetry ${version}`,
      executor: 'python',
      githubSetup: [
        `      # Poetry ${version} (pipx comes with the runner), then Python ${python} of .python-version; Poetry's cache is kept between runs.`,
        '      - name: Install Poetry',
        `        run: ${install}`,
        '',
        ...githubPython('poetry', ['pyproject.toml', 'poetry.lock']),
      ].join('\n'),
      azureSetup: [
        `      # Python ${python} (keep it in sync with .python-version), then Poetry ${version} (pipx comes with the agent).`,
        ...azurePython(python),
        '',
        `      - bash: ${install}`,
        `        displayName: Install Poetry ${version}`,
      ].join('\n'),
      gitlabVariables: [
        '  # pip and Poetry keep their caches in the project directory, so GitLab can cache them.',
        '  PIP_CACHE_DIR: $CI_PROJECT_DIR/.pip-cache',
        '  POETRY_CACHE_DIR: $CI_PROJECT_DIR/.poetry-cache',
      ].join('\n'),
      gitlabCacheNote: 'A new cache when poetry.lock or pyproject.toml changes; GitLab ignores poetry.lock in the key until it is committed.',
      gitlabCacheKeyFiles: ['poetry.lock', 'pyproject.toml'],
      gitlabCachePaths: ['.pip-cache/', '.poetry-cache/'],
      bitbucketCacheName: 'poetry',
      bitbucketCachePath: '~/.cache/pypoetry',
      jenkinsNote: [
        `// The agent needs Python ${python} (python${python} on its PATH, with its venv module: the python${python}-venv package on Debian`,
        `// and Ubuntu): the build installs Poetry ${version} into the workspace (the virtual environment .poetry), and Poetry`,
        '// installs the packages into .venv.',
      ].join('\n'),
      jenkinsSetup: `sh 'python${python} -m venv .poetry && .poetry/bin/pip install poetry==${version}'`,
      teamcityNote: [
        `// Linux agents with Python ${python} (python${python} on the PATH, with its venv module: the python${python}-venv package on Debian`,
        `// and Ubuntu): the build installs Poetry ${version} into the checkout directory (the virtual environment .poetry), and`,
        '// Poetry installs the packages into .venv.',
      ].join('\n'),
      teamcitySetup: `python${python} -m venv .poetry && .poetry/bin/pip install poetry==${version}`,
      teamcityObject: 'Poetry',
      depsWhere: `(python${python} with its venv module on its PATH, see above)`,
      depsCommand: depsCommand(python, playwright),
      azurePythonNote: 'keep it in sync with .python-version',
      pythonPinFiles: AGENT_PIN_FILES,
    },
    readme: {
      prerequisites: [
        `- **Python ${python}** (\`.python-version\`; check with \`python${python} --version\`, on Windows \`py -${python} --version\`).`,
        `- **Poetry ${version}** (check with \`poetry --version\`): it creates the virtual environment \`.venv/\` (\`poetry.toml\`) and`,
        `  installs the pinned packages. Install it once per machine with [pipx](https://pipx.pypa.io/): \`${install}\``,
        '  ([installation guide](https://python-poetry.org/docs/#installation)). If Poetry picks another Python version, run',
        `  \`poetry env use ${python}\` once.`,
      ].join('\n'),
      setupBash: 'poetry install',
      setupPowershell: 'poetry install',
      lockParagraph: [
        '`poetry install` creates `poetry.lock`: commit it. The versions in `pyproject.toml` are exact (`==`), and the lock',
        'file pins the versions of their dependencies too, so every machine and the CI install the same tree (`poetry install`',
        'uses it and fails when it is out of date; `poetry lock` updates it).',
      ].join('\n'),
      installRow:
        modules.length === 0
          ? '| `poetry install` | creates `.venv/` and installs the pinned packages (the `dev` group) |'
          : '| `poetry install` | creates `.venv/` and installs the pinned packages (the `dev` group) and every module (editable, `develop = true`) |',
      pythonVersionNote: 'the Python version of the project',
      ciInstall: [
        `- installs Python ${python} and Poetry ${version};`,
        '- runs `poetry sync`, which installs from `poetry.lock` once it is committed and removes the packages no longer in it;',
      ].join('\n'),
    },
    tutorialEn: {
      about: [
        `A Python ${python} project, run by pytest. Poetry manages it: it installs the packages into a virtual environment`,
        '(`.venv/`), and `poetry run <command>` runs a command inside it, so you never activate the environment by hand.',
      ].join('\n'),
      install: [
        `You need **Python ${python}** and **Poetry ${version}**: \`poetry --version\` shows yours. If the command is not found,`,
        `install Poetry once with pipx: \`${install}\` (see https://python-poetry.org/docs/#installation). Open a terminal`,
        'in the project folder and install the dependencies once:',
        '',
        '```bash',
        'poetry install',
        '```',
        '',
        'Poetry reads `pyproject.toml`, creates `.venv/`, installs the packages and writes `poetry.lock`, the exact tree it',
        'installed. Commit `poetry.lock`, so every machine and the CI install the same versions.',
      ].join('\n'),
      ciInstalls: `installs Poetry ${version} and the dependencies\n(\`poetry sync\`, from \`poetry.lock\` once it is committed)`,
    },
    tutorialUk: {
      about: [
        `Проєкт на Python ${python}, тести запускає pytest. Проєктом керує Poetry: він установлює пакети у віртуальне`,
        'середовище (`.venv/`), а `poetry run <команда>` запускає команду всередині нього, тож активувати середовище вручну',
        'не потрібно.',
      ].join('\n'),
      install: [
        `Потрібні **Python ${python}** і **Poetry ${version}**: \`poetry --version\` покаже вашу версію. Якщо команду не знайдено,`,
        `встановіть Poetry один раз через pipx: \`${install}\` (див. https://python-poetry.org/docs/#installation).`,
        'Відкрийте термінал у теці проєкту й один раз установіть залежності:',
        '',
        '```bash',
        'poetry install',
        '```',
        '',
        'Poetry читає `pyproject.toml`, створює `.venv/`, установлює пакети й записує `poetry.lock` — точне дерево',
        'встановлених пакетів. Закомітьте `poetry.lock`, щоб кожна машина й CI встановлювали ті самі версії.',
      ].join('\n'),
      ciInstalls: `встановлює Poetry ${version} і залежності\n(\`poetry sync\` — з \`poetry.lock\`, щойно його закомічено)`,
    },
    multi: {
      whole: 'a Poetry project',
      readme: [
        'Every module is a Python distribution with its own `pyproject.toml` (its import package and the modules it depends',
        'on), and `poetry install` installs every module in place (editable: a path dependency with `develop = true`), so a',
        'change in a module needs no reinstall. Add a PyPI package to the `dev` group (`[dependency-groups] dev`) of the root',
        '`pyproject.toml`, not to a module: neither',
        '`poetry check --lock` nor `poetry sync` notices a change in a module\'s `pyproject.toml`, so',
        'run `poetry lock` after editing a module\'s `pyproject.toml`. The root `pyproject.toml` pins the PyPI packages and',
        'holds the path dependencies of the modules (`[tool.poetry.dependencies]`)',
      ].join('\n'),
      readmePyproject: 'the modules, the dependencies (exact versions) and the tool settings',
      tutorialEn: [
        'The project is made of modules: each module is a small Python distribution with its own `pyproject.toml` and import',
        'package, and depends only on the modules it imports. `poetry install` installs every module in place (editable).',
        'Add PyPI packages to the `dev` group (`[dependency-groups] dev`) of the root `pyproject.toml`; after editing a',
        'module\'s `pyproject.toml`, run `poetry lock`',
        '(`poetry sync` does not notice the change).',
      ].join('\n'),
      tutorialEnPyproject: 'the modules, the dependencies and the tool settings',
      tutorialUk: [
        'Проєкт складається з модулів: кожен модуль — невеликий Python-дистрибутив із власним `pyproject.toml` та пакетом',
        'імпорту, і він залежить лише від модулів, які імпортує. `poetry install` установлює кожен модуль на місці',
        '(editable). PyPI-пакети додавайте в групу `dev` (`[dependency-groups] dev`) кореневого `pyproject.toml`;',
        'після зміни `pyproject.toml` модуля виконайте `poetry lock` (`poetry sync` цієї зміни не помічає).',
      ].join('\n'),
      tutorialUkPyproject: 'модулі, залежності та налаштування інструментів',
      envRoot: 'the folder of the root pyproject.toml',
    },
    catalogPhrases: catalogPhrases('poetry run ', {
      en: {
        tool: `Poetry ${version} creates the virtual environment and installs the packages (poetry install)`,
        ci: `Python of .python-version and Poetry ${version}, poetry sync (from poetry.lock once it is committed)`,
        venv:
          'Poetry, the package manager of the generated project, creates the virtual environment in .venv and installs the exact package versions from pyproject.toml; .python-version names the Python version for every machine and the CI, and Python itself is installed separately.',
      },
      uk: {
        tool: `Poetry ${version} створює віртуальне середовище й встановлює пакети (poetry install)`,
        ci: `Python з .python-version і Poetry ${version}, poetry sync (з poetry.lock, щойно його закомічено)`,
        venv:
          'Poetry, менеджер пакетів згенерованого проєкту, створює віртуальне середовище в .venv і встановлює точні версії пакетів із pyproject.toml; .python-version вказує версію Python для кожної машини та CI, а сам Python установлюють окремо.',
      },
    }),
  };
}

function pip(version: string, python: string, playwright: string, modules: PythonPmModule[]): PythonPackageManager {
  // In `multi` the dev group comes first, then every module in place without its dependencies (`--no-deps -e <folder>`):
  // the modules depend on one another by name only, so pip never looks one up on PyPI (RI3).
  const multi = modules.length > 0;
  const editables = multi ? `install --no-deps ${modules.map((m) => `-e ${m.dir}`).join(' ')}` : '';
  /** The install as prose shows it (the full commands are in README's Quick start). */
  const groupText = multi ? 'pip install --group dev && pip install --no-deps -e <module> …' : 'pip install --group dev';
  const groupCode = multi ? '`pip install --group dev`, then `pip install --no-deps -e <module> …`' : '`pip install --group dev`';
  // `--clear`: a kept checkout (TeamCity, a Jenkins workspace) gets a fresh .venv on every build (RI4).
  const venv = (interpreter: string): string =>
    [`${interpreter} -m venv --clear .venv`, `.venv/bin/python -m pip install pip==${version}`, '.venv/bin/pip install --group dev',
      ...(multi ? [`.venv/bin/pip ${editables}`] : [])].join(' && ');
  const bash = [
    `python${python} -m venv .venv    # Git Bash on Windows: py -${python} -m venv .venv`,
    '. .venv/bin/activate          # Git Bash on Windows: . .venv/Scripts/activate',
    `python -m pip install pip==${version}`, 'pip install --group dev', ...(multi ? [`pip ${editables}`] : [])];
  // No Activate.ps1: the default execution policy of Windows (Restricted) blocks scripts, and the next lines would run the
  // global Python. The installs name the .venv interpreter; the PATH line makes the later commands run from .venv.
  const activate = '$env:PATH = "$PWD\\.venv\\Scripts;$env:PATH"';
  const powershell = [
    `py -${python} -m venv .venv`,
    `.venv\\Scripts\\python -m pip install pip==${version}`,
    '.venv\\Scripts\\python -m pip install --group dev',
    ...(multi ? [`.venv\\Scripts\\python -m pip ${editables}`] : []),
    `${activate}    # .venv first on PATH in this terminal, no activation script needed`,
  ];
  return {
    name: 'pip',
    title: 'pip',
    version,
    titleVersion: `pip ${version}`,
    lockFile: '',
    lockOnly: '',
    sync: 'pip install --group dev',
    run: '',
    ciRun: '.venv/bin/',
    agentRun: '.venv/bin/',
    ciInstall: venv('python'),
    containerInstall: venv('python'),
    agentInstall: venv(`python${python}`),
    docker: { install: venv(`python${python}`), run: '.venv/bin/', owns: [] },
    installNote: multi
      ? `A virtual environment .venv with pip ${version}: the exact versions of pyproject.toml, every module in place, no lockfile.`
      : `A virtual environment .venv with pip ${version}, which installs the exact versions of pyproject.toml (pip writes no lockfile).`,
    installSummary: multi ? 'pip install --group dev, then every module (--no-deps -e), into .venv' : 'pip install --group dev into .venv',
    cachePrune: '',
    devGroupNote: multi
      ? '`pip install --group dev` installs the "dev" group,\n# then `pip install --no-deps -e <module> …` every module'
      : '`pip install --group dev` installs the "dev" group',
    toolSection: '',
    rootDependsOnModules: false,
    requiresPythonUpper: '',
    gitignoreHead: [
      '# The virtual environment of the project (pip writes no lock file)',
      '.venv/',
      '',
      "# pip's cache of CI jobs inside the checkout",
      '.pip-cache/',
    ].join('\n'),
    ci: {
      image: officialImage(python),
      imageText: `the official Docker image \`${officialImage(python)}\` (Python ${python}: keep it in sync with .python-version) with pip ${version}`,
      executor: 'python',
      githubSetup: [`      # Python ${python} of .python-version; pip's download cache is kept between runs.`, ...githubPython('pip', ['pyproject.toml'])].join('\n'),
      azureSetup: [`      # Python ${python} (keep it in sync with .python-version).`, ...azurePython(python)].join('\n'),
      gitlabVariables: [
        '  # pip keeps its download cache in the project directory, so GitLab can cache it.',
        '  PIP_CACHE_DIR: $CI_PROJECT_DIR/.pip-cache',
      ].join('\n'),
      gitlabCacheNote: 'A new cache when pyproject.toml changes.',
      gitlabCacheKeyFiles: ['pyproject.toml'],
      gitlabCachePaths: ['.pip-cache/'],
      bitbucketCacheName: 'pip-packages',
      bitbucketCachePath: '~/.cache/pip',
      jenkinsNote: [
        `// The agent needs Python ${python} (python${python} on its PATH, with its venv module: the python${python}-venv package on Debian`,
        `// and Ubuntu): the build creates the virtual environment .venv with pip ${version}, which installs the exact versions of`,
        `// pyproject.toml${multi ? ' and every module in place' : ''} (pip writes no lockfile).`,
      ].join('\n'),
      jenkinsSetup: '',
      teamcityNote: [
        `// Linux agents with Python ${python} (python${python} on the PATH, with its venv module: the python${python}-venv package on Debian`,
        `// and Ubuntu): the build creates the virtual environment .venv with pip ${version}, which installs the exact versions of`,
        `// pyproject.toml${multi ? ' and every module in place' : ''} (pip writes no lockfile).`,
      ].join('\n'),
      teamcitySetup: '',
      teamcityObject: 'Pip',
      depsWhere: `(python${python} with its venv module on its PATH, see above)`,
      depsCommand: depsCommand(python, playwright),
      azurePythonNote: 'keep it in sync with .python-version',
      pythonPinFiles: AGENT_PIN_FILES,
    },
    readme: {
      prerequisites: [
        `- **Python ${python}** (\`.python-version\`; check with \`python${python} --version\`, on Windows \`py -${python} --version\`): its`,
        `  \`venv\` module creates the virtual environment \`.venv/\`, and pip ${version} installs the pinned packages into it.`,
      ].join('\n'),
      setupBash: bash.join('\n'),
      setupPowershell: powershell.join('\n'),
      lockParagraph: [
        'pip writes no lock file: the versions in `pyproject.toml` are exact (`==`), but the versions of their dependencies are',
        'resolved at every install, so two machines may install different ones. The project does not use `pip lock`: it is',
        `experimental in pip ${version}, and its \`pylock.toml\` is valid only for the Python version and platform it was written`,
        'on. Activate `.venv/` in every new terminal',
        `(\`. .venv/bin/activate\`; PowerShell, in the project folder: \`${activate}\`) before the commands below.`,
      ].join('\n'),
      installRow: multi
        ? '| `pip install --group dev` | installs the pinned packages (the `dev` group) into the active `.venv/` |\n| `pip install --no-deps -e <module> …` | installs every module in place (editable), without its dependencies |'
        : '| `pip install --group dev` | installs the pinned packages (the `dev` group) into the active `.venv/` |',
      pythonVersionNote: 'the Python version of the project',
      ciInstall: [
        `- installs Python ${python};`,
        `- creates \`.venv/\` with pip ${version} and runs ${groupCode};`,
      ].join('\n'),
    },
    tutorialEn: {
      about: [
        `A Python ${python} project, run by pytest. Its packages live in a virtual environment (\`.venv/\`) that pip installs`,
        'them into; activate the environment in every new terminal, and the commands below run inside it.',
      ].join('\n'),
      install: [
        `You need **Python ${python}**: \`python${python} --version\` shows yours (on Windows: \`py -${python} --version\`). Open a`,
        'terminal in the project folder, create the virtual environment `.venv/`, install the dependencies into it once and',
        'activate it:',
        '',
        '```bash',
        ...bash,
        '```',
        '',
        '```powershell',
        ...powershell,
        '```',
        '',
        'pip reads the `dev` group of `pyproject.toml` and installs the packages into `.venv/`. It writes no lock file: the',
        'dependencies of the pinned packages are resolved at every install. Activate `.venv/` again in every new terminal (the',
        'second line in bash, the last one in PowerShell).',
      ].join('\n'),
      ciInstalls: multi
        ? `creates \`.venv/\` with pip ${version} and installs\nthe dependencies and the modules (${groupCode})`
        : `creates \`.venv/\` with pip ${version} and installs\nthe dependencies (\`pip install --group dev\`)`,
    },
    tutorialUk: {
      about: [
        `Проєкт на Python ${python}, тести запускає pytest. Його пакети лежать у віртуальному середовищі (\`.venv/\`), куди їх`,
        'установлює pip; активуйте середовище в кожному новому терміналі, і команди нижче виконуватимуться всередині нього.',
      ].join('\n'),
      install: [
        `Потрібен **Python ${python}**: \`python${python} --version\` покаже вашу версію (у Windows: \`py -${python} --version\`).`,
        'Відкрийте термінал у теці проєкту, створіть віртуальне середовище `.venv/`, один раз установіть у нього залежності',
        'й активуйте його:',
        '',
        '```bash',
        ...bash,
        '```',
        '',
        '```powershell',
        ...powershell,
        '```',
        '',
        'pip читає групу `dev` з `pyproject.toml` і встановлює пакети в `.venv/`. Lock-файла він не записує: залежності',
        'закріплених пакетів визначаються під час кожного встановлення. Активуйте `.venv/` знову в кожному новому терміналі',
        '(другий рядок у bash, останній у PowerShell).',
      ].join('\n'),
      ciInstalls: multi
        ? `створює \`.venv/\` з pip ${version} і встановлює\nзалежності та модулі (${groupCode.replace(', then ', ', потім ')})`
        : `створює \`.venv/\` з pip ${version} і встановлює\nзалежності (\`pip install --group dev\`)`,
    },
    multi: {
      whole: 'a project',
      readme: [
        'Every module is a Python distribution with its own `pyproject.toml` (its import package and the modules it depends',
        'on), and pip installs every module in place (editable: `pip install --no-deps -e <module> …`, see "Quick start"), so',
        'a change in a module needs no reinstall. Always install with both commands of "Quick start", every module included:',
        '`--no-deps` keeps pip from looking up a module on PyPI (the modules depend on one another by name only), so a module',
        'left out is missing, and the root is no package (`pip install -e .` fails). For the same reason pip skips the PyPI',
        'packages of a module: add a PyPI package to the `dev` group (`[dependency-groups] dev`) of the root `pyproject.toml`,',
        'not to a module. The root `pyproject.toml` pins the PyPI packages (pip installs its `dev` group)',
      ].join('\n'),
      readmePyproject: 'the dependencies (exact versions) and the tool settings',
      tutorialEn: [
        'The project is made of modules: each module is a small Python distribution with its own `pyproject.toml` and import',
        'package, and depends only on the modules it imports. pip installs every module in place (`-e`), without its',
        'dependencies (`--no-deps`): add PyPI packages to the `dev` group (`[dependency-groups] dev`) of the root `pyproject.toml`.',
      ].join('\n'),
      tutorialEnPyproject: 'the dependencies and the tool settings',
      tutorialUk: [
        'Проєкт складається з модулів: кожен модуль — невеликий Python-дистрибутив із власним `pyproject.toml` та пакетом',
        'імпорту, і він залежить лише від модулів, які імпортує. pip установлює кожен модуль на місці (editable, `-e`), без',
        'його залежностей (`--no-deps`): PyPI-пакети додавайте в групу `dev` (`[dependency-groups] dev`) кореневого `pyproject.toml`.',
      ].join('\n'),
      tutorialUkPyproject: 'залежності та налаштування інструментів',
      envRoot: 'the folder of the root pyproject.toml',
    },
    catalogPhrases: catalogPhrases('', {
      en: {
        tool: `pip ${version} installs the packages into the virtual environment .venv (${groupText})`,
        ci: `Python of .python-version, a virtual environment .venv with pip ${version} and ${groupText} (no lockfile)`,
        venv:
          'pip, the package manager of the generated project, installs the exact package versions from pyproject.toml into the virtual environment .venv; .python-version names the Python version for every machine and the CI, and Python itself is installed separately.',
      },
      uk: {
        tool: `pip ${version} встановлює пакети у віртуальне середовище .venv (${groupText})`,
        ci: `Python з .python-version, віртуальне середовище .venv з pip ${version} і ${groupText} (без lock-файла)`,
        venv:
          'pip, менеджер пакетів згенерованого проєкту, встановлює точні версії пакетів із pyproject.toml у віртуальне середовище .venv; .python-version вказує версію Python для кожної машини та CI, а сам Python установлюють окремо.',
      },
    }).concat(multi ? [[/pip install --group dev(?! && pip install --no-deps)/g, groupText]] : []),
  };
}
