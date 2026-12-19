import type { Catalog, Constraint, ModuleKind, NpmPackage, Option, Selection, Step } from '@fb/engine';

// An in-memory Python catalog (plan 9a, "Option ids and template folders"; R-P17..R-P20), in sync with the ids, names,
// step order, versions, packages, depth, module and constraints of catalog/python (another stream writes it). The
// generator tests use it so that they do not depend on that stream.

const i18n = (en: string, uk = en): { en: string; uk: string } => ({ en, uk });

const step = (id: string, order: number, select: Step['select'], required: boolean): Step => ({
  id,
  order,
  title: i18n(`${id[0]!.toUpperCase()}${id.slice(1)}`, `Крок ${id}`),
  learn: i18n(`What the ${id} step is for.`, `Навіщо крок ${id}.`),
  select,
  required,
});

export interface Spec {
  id: string;
  step: string;
  name: string;
  version?: string;
  packages?: [string, string][];
  packageManager?: string;
  templates?: string[];
  default?: boolean;
  depth?: Option['depth'];
  module?: ModuleKind;
  requires?: { options: string[]; fixStep: string };
  envFiles?: boolean;
  taggedRuns?: string[];
}

export const option = (spec: Spec): Option => {
  const packages: NpmPackage[] = (spec.packages ?? []).map(([name, version]) => ({ name, version, dev: true }));
  const constraints: Constraint[] | undefined =
    spec.requires === undefined
      ? undefined
      : [{ type: 'requiresAnyOf', options: spec.requires.options, fixStep: spec.requires.fixStep, reason: i18n('Needs a partner.') }];
  return {
    id: spec.id,
    step: spec.step,
    name: spec.name,
    summary: i18n(`${spec.name} | summary.`, `${spec.name}: опис.`),
    details: i18n(`${spec.name} details.`),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    ...(spec.default === true ? { default: true } : {}),
    ...(spec.envFiles === true ? { envFiles: true } : {}),
    depth: spec.depth ?? 'full',
    module: spec.module ?? 'root',
    ...(constraints === undefined ? {} : { constraints }),
    versions: [
      {
        label: 'current',
        version: spec.version ?? spec.packages?.[0]?.[1] ?? 'n/a',
        artifacts: [],
        ...(packages.length > 0 ? { packages } : {}),
        ...(spec.packageManager === undefined ? {} : { packageManager: spec.packageManager }),
        ...(spec.taggedRuns === undefined ? {} : { taggedRuns: spec.taggedRuns }),
      },
    ],
    templates: spec.templates ?? [],
    verifiedAt: '2026-12-15',
    sourceUrls: ['https://pypi.org/'],
  };
};

const python = (minor: number): Spec => ({
  id: `python-3${minor}`,
  step: 'build',
  name: `Python 3.${minor}`,
  version: `3.${minor}`,
  packageManager: 'uv@0.13.15',
  default: minor === 14,
});

/** id, name, template folder, the VCS options it requires (any of), the tool version. */
const CI: [string, string, string, string[], string][] = [
  ['github-actions', 'GitHub Actions', 'ci-github-actions', ['github'], 'n/a'],
  ['gitlab-ci', 'GitLab CI/CD', 'ci-gitlab', ['gitlab'], 'n/a'],
  ['jenkins', 'Jenkins (declarative pipeline)', 'ci-jenkins', [], '2.580.3'],
  ['azure-pipelines', 'Azure Pipelines', 'ci-azure-pipelines', ['azure-repos', 'github', 'bitbucket'], 'n/a'],
  ['circleci', 'CircleCI', 'ci-circleci', ['github', 'bitbucket', 'gitlab'], 'n/a'],
  ['teamcity', 'TeamCity (Kotlin DSL)', 'ci-teamcity', [], '2026.03'],
  ['bitbucket-pipelines', 'Bitbucket Pipelines', 'ci-bitbucket-pipelines', ['bitbucket'], 'n/a'],
];

/** The two Playwright pins, carried by both Playwright options (R-P18); identical pins dedup. */
const PLAYWRIGHT: [string, string][] = [
  ['playwright', '1.66.0'],
  ['pytest-playwright', '0.10.0'],
];

export const PYTHON_CATALOG: Catalog = {
  catalogVersion: '2026.12.1',
  language: 'python',
  structures: ['single'],
  steps: [
    step('build', 1, 'single', true),
    step('runner', 2, 'single', true),
    step('web', 3, 'multi', false),
    step('api', 4, 'multi', false),
    step('assertions', 5, 'multi', false),
    step('data', 6, 'multi', false),
    step('config', 7, 'multi', false),
    step('logging', 8, 'single', false),
    step('reports', 9, 'multi', false),
    step('quality', 10, 'multi', false),
    step('vcs', 11, 'single', true),
    step('ci', 12, 'multi', false),
    step('learning', 13, 'single', false),
  ],
  options: [
    ...[12, 13, 14].map((minor) => option(python(minor))),
    option({ id: 'pytest', step: 'runner', name: 'pytest', packages: [['pytest', '9.2.0']], default: true }),
    option({ id: 'playwright-web', step: 'web', name: 'Playwright browser tests', packages: PLAYWRIGHT, default: true, module: 'ui' }),
    option({ id: 'playwright-request', step: 'api', name: 'Playwright APIRequestContext', packages: PLAYWRIGHT, default: true, module: 'api' }),
    // R-P19: requests 2.34.2 ships its own type hints (no types-requests).
    option({ id: 'requests', step: 'api', name: 'Requests', packages: [['requests', '2.34.2']], templates: ['requests'], module: 'api' }),
    option({ id: 'pydantic', step: 'assertions', name: 'Pydantic', packages: [['pydantic', '2.14.4']], templates: ['pydantic'], module: 'core' }),
    option({
      id: 'jsonschema',
      step: 'assertions',
      name: 'jsonschema',
      packages: [
        ['jsonschema', '4.26.0'],
        ['types-jsonschema', '4.26.0.20261006'],
      ],
      templates: ['jsonschema'],
      module: 'core',
    }),
    option({ id: 'faker', step: 'data', name: 'Faker', packages: [['faker', '40.69.0']], templates: ['faker'], module: 'core' }),
    option({
      id: 'python-dotenv',
      step: 'config',
      name: 'python-dotenv',
      packages: [['python-dotenv', '1.2.4']],
      default: true,
      depth: 'wired',
      module: 'core',
      envFiles: true,
    }),
    option({ id: 'loguru', step: 'logging', name: 'Loguru', packages: [['loguru', '0.8.0']], templates: ['loguru'], depth: 'wired', module: 'core' }),
    option({ id: 'pytest-html', step: 'reports', name: 'pytest-html', packages: [['pytest-html', '4.2.0']], depth: 'wired', module: 'core' }),
    option({
      id: 'allure-pytest',
      step: 'reports',
      name: 'Allure Report (allure-pytest)',
      packages: [['allure-pytest', '2.16.2']],
      depth: 'wired',
      module: 'core',
    }),
    option({ id: 'ruff', step: 'quality', name: 'Ruff', packages: [['ruff', '0.17.7']], depth: 'wired' }),
    option({ id: 'mypy', step: 'quality', name: 'mypy', packages: [['mypy', '2.4.1']], depth: 'wired' }),
    ...(
      [
        ['github', 'GitHub'],
        ['gitlab', 'GitLab'],
        ['bitbucket', 'Bitbucket Cloud'],
        ['azure-repos', 'Azure DevOps Repos'],
      ] as const
    ).map(([id, name]) => option({ id, step: 'vcs', name, templates: [`vcs-${id}`], default: id === 'github' })),
    ...CI.map(([id, name, folder, vcs, version]) =>
      option({
        id,
        step: 'ci',
        name,
        version,
        templates: [folder],
        // R-P20: GitHub Actions is the default CI, as in TypeScript.
        default: id === 'github-actions',
        ...(vcs.length === 0 ? {} : { requires: { options: vcs, fixStep: 'vcs' } }),
      }),
    ),
    option({ id: 'tutorial-en', step: 'learning', name: 'Tutorial in English', templates: ['tutorial-en'] }),
    option({ id: 'tutorial-uk', step: 'learning', name: 'Tutorial in Ukrainian', templates: ['tutorial-uk'] }),
  ],
};

/** The catalog defaults: Python 3.14, pytest, Playwright web + request, python-dotenv, GitHub, GitHub Actions. */
export const PYTHON_DEFAULTS: Selection = {
  language: 'python',
  project: {
    name: 'PY Defaults',
    artifactId: 'py-defaults',
    groupId: 'com.example',
    basePackage: 'com.example.py',
    version: '0.1.0-SNAPSHOT',
    description: 'Catalog defaults on Python 3.14',
    environments: ['dev', 'stage'],
    includeExamples: true,
  },
  structure: 'single',
  choices: {
    build: ['python-314'],
    runner: ['pytest'],
    web: ['playwright-web'],
    api: ['playwright-request'],
    config: ['python-dotenv'],
    vcs: ['github'],
    ci: ['github-actions'],
  },
};

/** Python 3.12 with every library, report and quality option and GitHub Actions (the plan's second E2E project). */
export const PYTHON_ALL: Selection = {
  ...PYTHON_DEFAULTS,
  project: { ...PYTHON_DEFAULTS.project, name: 'PY All', artifactId: 'py-all', description: 'Every option on Python 3.12' },
  choices: {
    ...PYTHON_DEFAULTS.choices,
    build: ['python-312'],
    api: ['playwright-request', 'requests'],
    assertions: ['pydantic', 'jsonschema'],
    data: ['faker'],
    logging: ['loguru'],
    reports: ['pytest-html', 'allure-pytest'],
    quality: ['ruff', 'mypy'],
    ci: ['github-actions'],
  },
};
