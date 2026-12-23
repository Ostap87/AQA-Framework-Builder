/**
 * The Python + pytest generator (plan 9a): a `ResolvedProject` of the Python catalog plus the `templates/python` tree
 * → the files of the generated project.
 *
 * The algorithm is the TypeScript one (`typescript/generate-ts.ts`) without package.json: the package manager (uv, Poetry,
 * pip: `package-manager.ts`), the browsers (`browsers.ts`) and the multi-module layout (`layout.ts`, `workspace.ts`)
 * are Python's own. Template folders are `core` followed by the
 * `templates` of every resolved option (resolution order, each folder once; the options of the Learning step last,
 * because a tutorial describes the rest). Every file of a folder goes to its relative path. `*.hbs` files are rendered
 * with a `PyTemplateContext` and lose the suffix; a rendered file that is blank is skipped, so whole files can be made
 * conditional with `{{#if}}`. Other files are copied verbatim. Path tokens: `{{env}}` produces one file per environment
 * (rendered with that `env`), `{{pkg}}` is the import package of the framework code (R-P5), `{{adr}}` one file per
 * architecture decision record (plan 9f, as for TypeScript). Line endings are LF (CRLF for `*.cmd` / `*.bat`); `*.sh`
 * files and the git hooks (`.githooks/`) get mode 0755. `pyproject.toml` is the `core/pyproject.toml.hbs` template (R-P6).
 *
 * Template flags are the TypeScript ones: `has.<option id>`, its camelCase alias (`allure-pytest` →
 * `has.allurePytest`) and `has.<step id>` for every step with a resolved option.
 *
 * Tagged runs (plan 9b, R-P119) are the catalog's `taggedRuns` (as in TypeScript, `../tagged-runs.ts`): every tag is a
 * pytest marker that the addopts filter `-m "not (...)"` leaves out of the default run, with its own README command. An
 * option whose variant has the tag `docker` also brings the `docker-tests` folder (`require_docker()`, R-P120), as does
 * an option that lists that folder in its `templates`.
 */
import { displayProject, optionWarnings } from '@fb/engine';
import type { I18n, Language, Option, ProjectInfo, ResolvedProject } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import { renderTemplate } from '../render.ts';
import type { Caveat, DomainNotes, StackEntry } from '../render.ts';
import { domainNotes } from '../domain-notes.ts';
import type { TemplateSource } from '../template-source.ts';
import { adrRecords, LEARNING_STEP } from '../adr.ts';
import type { AdrOption, AdrRecord } from '../adr.ts';
import { taggedRunsDeselect, taggedRunsOf } from '../tagged-runs.ts';
import { tsTemplateFlags } from '../shared/template-context.ts';
import { PACKAGE_MANAGER_STEP, pythonCatalogText, pythonPackageManagerOf } from './package-manager.ts';
import type { PythonPackageManager } from './package-manager.ts';
import type { TsLearnOption, TsLearnStep, TsOptionEntry, TsStamp } from '../shared/template-context.ts';
import {
  pep440VersionOf,
  pinnedRequirement,
  pythonDependencies,
  pythonDistributionsOf,
  pythonPackageOf,
  pythonProjectNameOf,
  pythonTarget,
  pythonVersionOf,
  tomlString,
  uvVersionOf,
} from './pyproject.ts';
import { browserPhrases, browsersOf } from './browsers.ts';
import type { PyBrowsers } from './browsers.ts';
import { pyImportHelper } from './imports.ts';
import { pyLayoutOf } from './layout.ts';
import { oneTestOf, pyLayoutFacts, pyModuleFiles } from './workspace.ts';
import { pythonExtraChecks } from './checks.ts';
import type { PyLayoutFacts } from './workspace.ts';
import { pythonToolsOf } from './tools.ts';
import type { PyTools } from './tools.ts';

/** The template folder every Python project starts from. */
export const PY_CORE_FOLDER = 'core';
const EXECUTABLE = 0o755;
const PATH_TOKENS = new Set(['env', 'pkg', 'adr']);
const TREE_COLUMN = 23;
/** The tag of the tagged run that needs a Docker engine; it brings the folder of the Docker helper (R-P120). */
const DOCKER_TAG = 'docker';
const DOCKER_TESTS_FOLDER = 'docker-tests';

/** What the templates know about Python, uv and `pyproject.toml`. */
export interface PyFacts {
  /** The Python version of the `build` option (`3.14`, R-P3). */
  version: string;
  /** Ruff's `target-version` (`py314`). */
  target: string;
  /** The import package of the framework code under `src/` (R-P5). */
  package: string;
  /** Whether `package` sorts before `demo_sut` in an import block (isort, ruff's I001), as both are first-party. */
  packageBeforeDemoSut: boolean;
  /** `src/<package>/` padded with spaces for the file trees of the tutorials (their second column starts after 23 characters). */
  srcTree: string;
  /** The pinned uv version (`0.13.15`, R-P4). */
  uv: string;
  /** `[project] dependencies`, `name==version`, sorted. */
  dependencies: string[];
  /** `[dependency-groups] dev`, `name==version`, sorted. */
  devDependencies: string[];
  /** `[project] name`: the artifactId, `<artifactId>-tests` if a dependency has that name (R-P21). */
  projectName: string;
  /** `projectName` as a TOML basic string. */
  nameToml: string;
  /** The pinned Playwright version (`1.66.0`), `''` without Playwright. */
  playwright: string;
  /** The image tag of `docker build -t` in the Dockerfile: the artifactId without trailing dashes (a valid image name; QM1-4). */
  imageName: string;
  /** The project description as a TOML basic string. */
  descriptionToml: string;
  /** The project version as PEP 440 (`0.1.0-SNAPSHOT` → `0.1.0.dev0`). */
  projectVersion: string;
  /** The browsers of the web tests (plan 9b, R-P37; `browsers.ts`). */
  browsers: PyBrowsers;
  /** The package manager: uv by default, Poetry or pip (plan 9b, R-P42). */
  pm: PythonPackageManager;
  /** The versions of the command-line tools of the TMS and report options (plan 9e, `tools.ts`). */
  tools: PyTools;
  /** The example test file of README.md's "Run one file", `''` when none is generated (`oneTestOf`). */
  oneTest: string;
}

/** The Docker helper of the tests (`docker-tests/`, R-P120). */
export interface PyDockerHelper {
  /** The output path of `docker_runtime.py`. */
  path: string;
  /** Its import module (`<core package>.docker.docker_runtime`). */
  module: string;
  /** Whether the project installs testcontainers: the helper then asks its Docker client, else the docker CLI. */
  testcontainers: boolean;
}

/** What the generated CI files have in common (RI8). */
export interface PyCiFacts {
  /** The generated CI files that write the Python version themselves, as Markdown code spans ("`a`, `b` and `c`"); `''` without one. */
  ciPythonPinText: string;
  /**
   * The check that the committed OpenAPI client matches users.yaml (`python … regenerate … --check`, without the package
   * manager's run prefix), run by the CI before the suite; `''` without openapi (plan 9c, QH-1).
   */
  openapiCheck: string;
  /**
   * The CI's tagged run of the property-based tests of the full suite (`pytest -m property …` with reports of its own, so
   * the suite's are kept), `''` without such tests (Schemathesis with examples; plan 9c, RH-11).
   */
  propertyRun: string;
}

/** The standard-library imports of the conftest.py of every test (`{{py.conftestImports.iterator}}`). */
export interface PyConftestImports {
  /** `import json`: the Playwright web tests connect to a Playwright server or a cloud (plan 9h, R-P324). */
  json: boolean;
  /**
   * `import os`: Pact's PACT_DO_NOT_TRACK is set before a test module imports pact (plan 9c); SeleniumBase's pytest
   * options are read from PYTEST_ADDOPTS (plan 9g); the Playwright web tests read the server or cloud variables (plan 9h).
   */
  os: boolean;
  /** `import shlex`: PYTEST_ADDOPTS is split into SeleniumBase's pytest options (plan 9g). */
  shlex: boolean;
  /** `import warnings`: with pytest-xdist, a failed SeleniumBase driver download before the workers start warns (plan 9g). */
  warnings: boolean;
  /** `from collections.abc import Callable`: the connect hooks of a Playwright server or a cloud (plan 9h). */
  callable: boolean;
  /** `from collections.abc import Iterator`: the demo app, the API request context or the logging fixture yields. */
  iterator: boolean;
  /** `from pathlib import Path`: the "no tests yet" hook of a single project without examples looks under tests/. */
  path: boolean;
  /** `from typing import Any`: the launch arguments of the Playwright web tests. */
  any: boolean;
  /** At least one of them: the block ends with a blank line before `import pytest` (Ruff's I001 and format). */
  stdlib: boolean;
}

export interface PyFlagFacts {
  conftestImports: PyConftestImports;
}

/** The standard-library imports of conftest.py, from the template flags (see `PyConftestImports`). */
export function conftestImportsOf(has: Record<string, boolean>, includeExamples: boolean, multi: boolean): PyConftestImports {
  const remote = ['playwrightServer', 'azurePlaywright', 'browserstackWeb', 'sauceLabsWeb', 'testmuAiWeb'].some((id) => has[id] === true);
  const json = remote && has.playwrightWeb === true;
  const os = has.pact === true || has.seleniumbase === true || json;
  const shlex = has.seleniumbase === true;
  const warnings = shlex && has.pytestXdist === true;
  const callable = json;
  const iterator = includeExamples || has.playwrightRequest === true || has.logging === true;
  const path = !includeExamples && !multi;
  const any = has.playwrightWeb === true;
  return { json, os, shlex, warnings, callable, iterator, path, any, stdlib: json || os || callable || iterator || path || any };
}

/** Where the identity provider and secret store code is in this project (`.env.example`; plan 9h M2). */
export interface PyInfraFacts {
  /** The output folders of `src/<package>/auth/` and `src/<package>/secrets/` ("framework/…/src/<pkg>_core/auth/"). */
  infraDirs: { auth: string; secrets: string };
}

export interface PyTemplateContext {
  project: ProjectInfo;
  language: Language;
  /** The language of README.md: always English (a tutorial option chooses the language of TUTORIAL.md). */
  lang: 'en';
  py: PyFacts & PyLayoutFacts & PyCiFacts & PyFlagFacts & PyInfraFacts;
  /** The output path of the file being rendered. */
  file: string;
  /** How many folders `file` is below the project root (`src/<package>/config/env.py`: 3). */
  rootDepth: number;
  /** `has.<option id>`, its camelCase alias, `has.<step id>`; an absent key is falsy in `{{#if has.x}}`. */
  has: Record<string, boolean>;
  /** The environment a `{{env}}` file is rendered for; elsewhere the default environment. */
  env: string;
  /** The decision records of the selection (`docs/adr/`; plan 9f), with the commands of the package manager. */
  adrs: AdrRecord[];
  /** The record a `{{adr}}` file is rendered for; elsewhere `null`. */
  adr: AdrRecord | null;
  /** The tagged runs that collect tests: `taggedRuns` without `a11y` and `visual` in a project without examples. */
  collectedTaggedRuns: string[];
  /**
   * Whether the project has tests marked docker (F2): a `docker` tagged run and the examples, or Toxiproxy (whose
   * resilience tests are always generated).
   */
  dockerTagged: boolean;
  /** The collected tagged runs of the non-functional tests: without `property` (Schemathesis, plan 9c). */
  nonfunctionalTaggedRuns: string[];
  /**
   * The tagged runs of the non-functional job of a CI with Docker (GitHub Actions, Azure Pipelines, Jenkins, TeamCity):
   * the non-functional ones but `docker` and `visual` (they need Docker or fixed fonts).
   */
  ciTaggedRuns: string[];
  /** The same on GitLab CI, CircleCI and Bitbucket Pipelines, whose job has no Docker engine: also without `security`. */
  ciTaggedRunsNoDocker: string[];
  /** The tags of `ciTaggedRuns` that `ciTaggedRunsNoDocker` leaves out (`security`). */
  ciDockerOnlyRuns: string[];
  /** The non-functional job installs Playwright's browsers: the `a11y` tests of axe-playwright run there (the `visual` ones stay local). */
  ciInstallsBrowsers: boolean;
  /** The `a11y` tests of axe-selenium run in the non-functional job: the job needs Google Chrome for the WebDriver engines. */
  ciWebDriverA11y: boolean;
  /** The names of the chosen CIs whose job has no Docker engine ("GitLab CI, CircleCI"), `''` without one. */
  ciWithoutDocker: string;
  /** The checks of the quality step after Ruff and mypy (`checks.ts`): a CI step title, the README text, the command without `run`. */
  extraChecks: { title: string; does: string; command: string }[];
  /** The command of each check of `extraChecks` by option id (`checkCommands.bandit`). */
  checkCommands: Record<string, string>;
  /** The first configured environment, used when `ENV` is not set. */
  defaultEnv: string;
  environments: string[];
  /** Resolved options in resolution order (`packages`: the PyPI packages, `name==version`, space-separated). */
  options: TsOptionEntry[];
  /** The names of the resolved options of each step, joined with ", " (`{{stepOptions.ci}}` → "GitHub Actions"). */
  stepOptions: Record<string, string>;
  /** Resolved options for the README stack table; `summary` is safe inside a Markdown table cell. */
  stack: StackEntry[];
  /** Warnings of the selected options (`warnWith`); empty when there are none. */
  caveats: Caveat[];
  /** The Domain notes section of README.md (plan 9i N1): set when the selection was configured with a domain preset. */
  domain: DomainNotes | null;
  generatorVersion: string;
  catalogVersion: string;
  stamp: TsStamp;
  /** The project explained for TUTORIAL.md: set only while the options of the Learning step render; `null` otherwise. */
  learn: PyLearnContext | null;
  /** The tags of the tagged runs (`taggedRuns` of the variants, sorted; R-P119): pytest markers out of the default run. */
  taggedRuns: string[];
  /** The `-m` expression of the default run that leaves them out (`not docker`), `''` without tags. */
  taggedRunsDeselect: string;
  /** The Docker helper, when the tag `docker` or an option's `templates` bring `docker-tests`; `null` otherwise. */
  dockerHelper: PyDockerHelper | null;
  /** Whether an option brings the `protocols` package (`src/<package>/protocols/`, `tests/protocols/`; plan 9c, QH-4). */
  protocolsPackage: boolean;
  /** `{{pyImport <module parts…> "a, b"}}`: a `from … import …` within Ruff's line length (`imports.ts`, QM1-1). */
  pyImport: typeof pyImportHelper;
}

/**
 * An option in TUTORIAL.md, listed as `**<heading>**: <text>` per language: the name and the version once, also when the
 * summary starts with them (`pytest 9.2.0: tests under tests/...`).
 */
export interface PyLearnOption extends TsLearnOption {
  heading: I18n;
  text: I18n;
}

export interface PyLearnContext {
  steps: (Omit<TsLearnStep, 'options'> & { options: PyLearnOption[] })[];
}

/** At most this many files per option are listed in TUTORIAL.md. */
const LEARN_FILES = 5;

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * `text` on one line: every run of control characters and line separators becomes one space, so a value can never end
 * the `//` or `#` comment of a Jenkinsfile, settings.kts or YAML file it is rendered into.
 */
export const oneLine = (text: string): string => text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ');

const RESERVED_ENVIRONMENT = 'example';

function caveats(resolved: ResolvedProject): Caveat[] {
  const selected = new Set(resolved.options.map((o) => o.option.id));
  return resolved.options.flatMap(({ option }) =>
    optionWarnings(option, selected).map((w: I18n) => ({ name: option.name, reason: flat(w.en) })),
  );
}

function stepOptionNames(resolved: ResolvedProject): Record<string, string> {
  const names: Record<string, string[]> = {};
  for (const { option } of resolved.options) (names[option.step] ??= []).push(option.name);
  return Object.fromEntries(Object.entries(names).map(([step, list]) => [step, list.join(', ')]));
}

/** The heading and the text of an option in TUTORIAL.md (see `PyLearnOption`). */
export function learnEntry(name: string, version: string, summary: string): [string, string] {
  const versioned = version !== 'n/a' && !name.includes(version) ? `${name} ${version}` : name;
  for (const lead of [versioned, name]) {
    if (summary.startsWith(`${lead}: `)) return [versioned, summary.slice(lead.length + 2)];
  }
  return [version !== 'n/a' && summary.includes(version) ? name : versioned, summary];
}

/**
 * An option summary names the version of the catalog's default variant (`pytest 9.2.0: …`); a project that resolves
 * another variant (pytest 9.1.1 with SeleniumBase, plan 9g QL1-6) reads the version it gets.
 */
export function variantVersionText(option: Option, version: string, text: string): string {
  return option.versions.reduce(
    (result, v) => (v.version === version ? result : result.split(`${option.name} ${v.version}`).join(`${option.name} ${version}`)),
    text,
  );
}

/** A catalog text as README and TUTORIAL show it: the package manager's words and the browsers of the project. */
function catalogTextOf(pm: PythonPackageManager, browsers: PyBrowsers, text: string): string {
  const phrased = pythonCatalogText(pm, flat(text));
  return browserPhrases(browsers).reduce((result, [phrase, replacement]) => result.replace(phrase, replacement), phrased);
}

function learnContext(resolved: ResolvedProject, producedBy: Map<string, string[]>): PyLearnContext {
  const steps: PyLearnContext['steps'] = [];
  const pm = pythonPackageManagerOf(resolved);
  const browsers = browsersOf(resolved);
  const catalogText = (text: string): string => catalogTextOf(pm, browsers, text);
  for (const step of [...resolved.catalog.steps].sort((a, b) => a.order - b.order)) {
    if (step.id === LEARNING_STEP) continue;
    const options = resolved.options
      .filter(({ option }) => option.step === step.id)
      .map(({ option, variant, auto }) => {
        const files = producedBy.get(option.id) ?? [];
        const summaryOf = (text: string): string => variantVersionText(option, variant.version, catalogText(text));
        const summary = { en: summaryOf(option.summary.en), uk: summaryOf(option.summary.uk) };
        const entry = (text: string): [string, string] => learnEntry(option.name, variant.version, text);
        const [headingEn, textEn] = entry(summary.en);
        const [headingUk, textUk] = entry(summary.uk);
        return {
          id: option.id,
          name: option.name,
          version: variant.version,
          heading: { en: headingEn, uk: headingUk },
          text: { en: textEn, uk: textUk },
          auto,
          summary,
          files: files.slice(0, LEARN_FILES),
          moreFiles: Math.max(0, files.length - LEARN_FILES),
        };
      });
    if (options.length === 0) continue;
    steps.push({
      id: step.id,
      title: step.title,
      learn: { en: catalogText(step.learn?.en ?? ''), uk: catalogText(step.learn?.uk ?? '') },
      options,
    });
  }
  return { steps };
}

/**
 * The decision records of `resolved` with the run commands of its package manager (`uv run mypy` → `poetry run mypy`),
 * except the record of the package manager step, whose options name their own tools.
 */
function pythonAdrRecords(resolved: ResolvedProject, pm: PythonPackageManager): AdrRecord[] {
  const texts = <T extends AdrOption>(o: T): T => ({
    ...o,
    summary: pythonCatalogText(pm, o.summary),
    why: pythonCatalogText(pm, o.why),
    whenNot: pythonCatalogText(pm, o.whenNot),
  });
  return adrRecords(displayProject(resolved)).map((record) =>
    record.file.endsWith(`-${PACKAGE_MANAGER_STEP}`)
      ? record
      : { ...record, chosen: record.chosen.map(texts), considered: record.considered.map(texts) },
  );
}

/**
 * The tags whose only tests are examples (they scan or photograph the demo pages): without examples no test collects
 * them, so the README, AGENTS.md and the CI leave their runs out (the marker stays registered for your own tests).
 */
const EXAMPLE_ONLY_TAGS = new Set(['a11y', 'visual']);
/**
 * The tags the CI's non-functional job leaves out: `docker` (Toxiproxy) and `visual` (screenshots differ between
 * machines) everywhere; `security` (ZAP runs `docker run`) also on GitLab CI, CircleCI and Bitbucket Pipelines, whose
 * job images have no Docker engine.
 */
const CI_LOCAL_TAGS = new Set(['docker', 'visual']);
/**
 * The tags whose tests are no non-functional checks: `property` (Schemathesis, plan 9c), which the full CI run runs in a
 * step of its own (`py.propertyRun`). The non-functional README section and the non-functional CI job leave them out.
 */
const FUNCTIONAL_TAGS = new Set(['property']);
const CI_WITHOUT_DOCKER = new Set(['gitlab-ci', 'circleci', 'bitbucket-pipelines']);
const DOCKER_CLI_TAGS = new Set(['security']);

/** The tagged runs that collect tests in this project (`taggedRuns` without the example-only tags when there are no examples). */
function collectedTaggedRunsOf(taggedRuns: string[], includeExamples: boolean): string[] {
  return includeExamples ? taggedRuns : taggedRuns.filter((tag) => !EXAMPLE_ONLY_TAGS.has(tag));
}

/** The collected tagged runs of the non-functional tests (without `FUNCTIONAL_TAGS`). */
function nonfunctionalTaggedRunsOf(collected: string[]): string[] {
  return collected.filter((tag) => !FUNCTIONAL_TAGS.has(tag));
}

/** The tagged runs of the CI's non-functional job (R-P198, R-P226): on a CI with Docker, or (`docker: false`) without. */
function ciTaggedRunsOf(collected: string[], docker: boolean): string[] {
  return nonfunctionalTaggedRunsOf(collected).filter((tag) => !CI_LOCAL_TAGS.has(tag) && (docker || !DOCKER_CLI_TAGS.has(tag)));
}

function expandPath(path: string, sourcePath: string, pkg: string): (values: { env: string; adr: string }) => string {
  for (const [token, name] of path.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!PATH_TOKENS.has(name!)) throw new Error(`Unknown path token "${token}" in template "${sourcePath}".`);
  }
  return (values) =>
    path.replace(/\{\{(env|adr)\}\}/g, (_, name: 'env' | 'adr') => values[name]).replace(/\{\{pkg\}\}/g, pkg);
}

function normalizeLineEndings(path: string, content: string): string {
  const lf = content.replace(/\r\n?/g, '\n');
  return /\.(cmd|bat)$/i.test(path) ? lf.replace(/\n/g, '\r\n') : lf;
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The facts of `py` (see `PyFacts`). */
export function pythonFacts(resolved: ResolvedProject): PyFacts {
  const version = pythonVersionOf(resolved);
  const { main, dev } = pythonDependencies(resolved);
  // Every install reads the dev group only (pip: `pip install --group dev`); `fb validate` reports such a package first.
  if (main.length > 0) {
    throw new Error(
      `PyPI package ${main.join(', ')} has no dev: true; a Python project installs only its [dependency-groups] dev group.`,
    );
  }
  const distributions = pythonDistributionsOf(resolved);
  const projectName = pythonProjectNameOf(resolved.project.artifactId, distributions);
  const playwright = [...main, ...dev].find((spec) => spec.toLowerCase().startsWith('playwright=='));
  const pkg = pythonPackageOf(resolved.project.artifactId, distributions);
  return {
    version,
    target: pythonTarget(version),
    package: pkg,
    packageBeforeDemoSut: pkg < 'demo_sut',
    srcTree: `src/${pkg}/`.padEnd(TREE_COLUMN - 1) + ' ',
    uv: uvVersionOf(resolved),
    dependencies: main,
    devDependencies: dev,
    projectName,
    nameToml: tomlString(projectName),
    playwright: playwright === undefined ? '' : playwright.slice('playwright=='.length),
    imageName: resolved.project.artifactId.replace(/^-+|-+$/g, ''),
    descriptionToml: tomlString(oneLine(resolved.project.description)),
    projectVersion: pep440VersionOf(resolved.project.version),
    browsers: browsersOf(resolved),
    pm: pythonPackageManagerOf(resolved),
    tools: pythonToolsOf(resolved),
    oneTest: oneTestOf(pyLayoutOf(resolved), tsTemplateFlags(resolved), resolved.project.includeExamples),
  };
}

export function generatePython(resolved: ResolvedProject, templates: TemplateSource, meta: GeneratorMeta): FileTree {
  const project: ProjectInfo = {
    ...resolved.project,
    name: oneLine(resolved.project.name),
    description: oneLine(resolved.project.description),
  };
  const defaultEnv = project.environments[0];
  if (defaultEnv === undefined) throw new Error('Project has no environments.');
  // An option flagged envFiles (python-dotenv) writes a .env.<env> file per environment next to .env.example.
  const envFiles = resolved.options.find(({ option }) => option.envFiles === true);
  if (envFiles !== undefined && project.environments.includes(RESERVED_ENVIRONMENT)) {
    throw new Error(
      `Environment name '${RESERVED_ENVIRONMENT}' is reserved for Python projects (.env.example): with ${envFiles.option.name} every environment has a .env.<env> file. Rename the environment.`,
    );
  }
  const facts = pythonFacts(resolved);
  const layout = pyLayoutOf(resolved);
  const outputs = new Set(
    resolved.options
      .flatMap(({ option }) => option.templates ?? [])
      .flatMap((folder) => {
        try {
          return templates.list(folder).map((source) => source.slice(folder.length + 1).replace(/\.hbs$/, ''));
        } catch {
          return [];
        }
      }),
  );
  const pins = facts.pm.ci.pythonPinFiles.filter((file) => outputs.has(file)).map((file) => `\`${file}\``);
  const has = tsTemplateFlags(resolved);
  const propertyReports = [
    '--junitxml=test-results/junit-property.xml',
    ...(has.pytestHtml ? ['--html=reports/report-property.html'] : []),
  ];
  const placeFolder = (path: string): string => layout.place(`${path}/__init__.py`).slice(0, -'__init__.py'.length);
  const py: PyFacts & PyLayoutFacts & PyCiFacts & PyFlagFacts & PyInfraFacts = {
    ...facts,
    conftestImports: conftestImportsOf(has, project.includeExamples, layout.multi),
    ciPythonPinText: pins.length < 2 ? (pins[0] ?? '') : `${pins.slice(0, -1).join(', ')} and ${pins[pins.length - 1]!}`,
    openapiCheck: has.openapi
      ? layout.multi
        ? `python -m ${layout.packages.api}.api.openapi.regenerate --check`
        : `python src/${facts.package}/api/openapi/regenerate.py --check`
      : '',
    propertyRun:
      has.schemathesis && project.includeExamples
        ? ['pytest -m property', ...(has.pytestXdist ? ['-n 0'] : []), ...propertyReports].join(' ')
        : '',
    ...pyLayoutFacts(layout, facts.package, project.includeExamples),
    ...(layout.multi
      ? {
          // uv and Poetry: the root depends on every module (they install them in place, package-manager.ts); pip installs
          // the modules itself (`--no-deps -e`, RI3). The modules depend on none of the PyPI packages: those stay in the
          // root's dev group.
          dependencies: [...(facts.pm.rootDependsOnModules ? layout.modules.map((m) => m.distribution) : []), ...facts.dependencies],
          packageBeforeDemoSut: layout.packages.core < 'demo_sut',
        }
      : {}),
    infraDirs: { auth: placeFolder(`src/${facts.package}/auth`), secrets: placeFolder(`src/${facts.package}/secrets`) },
  };
  // README.md and TUTORIAL.md name the identity provider and secret store files by their single-layout paths (M2).
  if (layout.multi) {
    const flags = tsTemplateFlags(resolved);
    // Python's flags are the option ids (tsTemplateFlags): a secret store is either store.
    const infraFolders = [
      ['auth', flags['authClient'] === true],
      ['secrets', flags['hashicorpVault'] === true || flags['awsSecretsManager'] === true],
    ] as const;
    for (const [folder, selected] of infraFolders) {
      if (!selected) continue;
      py.pathMap.push({ from: `src/${facts.package}/${folder}/`, to: placeFolder(`src/${facts.package}/${folder}`) });
      py.pathMap.push({ from: `tests/${folder}/`, to: placeFolder(`tests/${folder}`) });
    }
  }

  if (project.includeExamples) {
    const chosen = (id: string): boolean => resolved.options.some(({ option }) => option.id === id);
    if (chosen('stagehand')) py.paths.aiEngineTest = layout.place('tests/web/stagehand/test_login_stagehand.py');
    else if (chosen('browser-use')) py.paths.aiEngineTest = layout.place('tests/web/browser_use/test_login_agent.py');
  }

  let learn: PyLearnContext | null = null;
  const taggedRuns = taggedRunsOf(resolved);
  const collectedTaggedRuns = collectedTaggedRunsOf(taggedRuns, project.includeExamples);
  const checks = pythonExtraChecks(
    resolved.options.map(({ option }) => option.id),
    py.codePaths,
  );
  const taggedDocker = ({ variant }: ResolvedProject['options'][number]): boolean => (variant.taggedRuns ?? []).includes(DOCKER_TAG);
  const dockerHelper: PyDockerHelper | null =
    resolved.options.some((o) => taggedDocker(o) || (o.option.templates ?? []).includes(DOCKER_TESTS_FOLDER))
      ? {
          path: layout.place(`src/${py.package}/docker/docker_runtime.py`),
          module: `${layout.packages.core}.docker.docker_runtime`,
          testcontainers: pythonDistributionsOf(resolved).includes('testcontainers'),
        }
      : null;
  const base: Omit<PyTemplateContext, 'env' | 'adr' | 'learn' | 'file' | 'rootDepth'> = {
    project,
    language: resolved.language,
    lang: 'en',
    py,
    has,
    adrs: pythonAdrRecords(resolved, py.pm),
    collectedTaggedRuns,
    dockerTagged: collectedTaggedRuns.includes(DOCKER_TAG) && (project.includeExamples || has['toxiproxy'] === true),
    nonfunctionalTaggedRuns: nonfunctionalTaggedRunsOf(collectedTaggedRuns),
    ciTaggedRuns: ciTaggedRunsOf(collectedTaggedRuns, true),
    ciTaggedRunsNoDocker: ciTaggedRunsOf(collectedTaggedRuns, false),
    ciDockerOnlyRuns: ciTaggedRunsOf(collectedTaggedRuns, true).filter((tag) => DOCKER_CLI_TAGS.has(tag)),
    ciInstallsBrowsers: collectedTaggedRuns.includes('a11y') && has['axePlaywright'] === true,
    ciWebDriverA11y: collectedTaggedRuns.includes('a11y') && has['axeSelenium'] === true,
    ciWithoutDocker: resolved.options
      .filter(({ option }) => option.step === 'ci' && CI_WITHOUT_DOCKER.has(option.id))
      .map(({ option }) => option.name)
      .join(', '),
    extraChecks: checks.map(({ title, does, args }) => ({ title, does, command: args.join(' ') })),
    checkCommands: Object.fromEntries(checks.map(({ id, args }) => [id, args.join(' ')])),
    defaultEnv,
    environments: project.environments,
    options: resolved.options.map(({ option, variant, auto }) => ({
      id: option.id,
      step: option.step,
      name: option.name,
      version: variant.version,
      auto,
      packages: (variant.packages ?? []).map((p) => pinnedRequirement(p.name, p.version, p.extras)).join(' '),
    })),
    stepOptions: stepOptionNames(resolved),
    stack: resolved.options.map(({ option, variant }) => ({
      id: option.id,
      name: option.name,
      summary: variantVersionText(option, variant.version, catalogTextOf(py.pm, py.browsers, option.summary.en)).replace(
        /\|/g,
        '\\|',
      ),
      version: variant.version,
    })),
    caveats: caveats(resolved),
    domain: domainNotes(resolved),
    generatorVersion: meta.generatorVersion,
    catalogVersion: resolved.catalogVersion,
    stamp: {
      generatorVersion: meta.generatorVersion,
      catalogVersion: resolved.catalogVersion,
      language: resolved.language,
      selection: {
        language: resolved.language,
        project: resolved.selection.project,
        structure: resolved.selection.structure,
        choices: resolved.selection.choices,
        ...(resolved.selection.moduleRenames === undefined ? {} : { moduleRenames: resolved.selection.moduleRenames }),
        ...(resolved.selection.preset === undefined ? {} : { preset: resolved.selection.preset }),
      },
    },
    taggedRuns,
    taggedRunsDeselect: taggedRunsDeselect(taggedRuns),
    dockerHelper,
    protocolsPackage: resolved.options.some(({ option }) => (option.templates ?? []).includes('protocols-package')),
    pyImport: pyImportHelper,
  };

  const files: FileTree = new Map();
  const emit = (path: string, content: string, source: string): void => {
    if (files.has(path)) throw new Error(`Two templates produce "${path}" (the second is "${source}").`);
    files.set(path, path.endsWith('.sh') || path.startsWith('.githooks/') ? { content, mode: EXECUTABLE } : { content });
  };

  const seen = new Set<string>();
  /** The files each option's template folders produced, in generation order (core counts for the `build` option). */
  const producedBy = new Map<string, string[]>();
  const renderFolder = (folder: string, owner: string, ownerId: string): void => {
    if (seen.has(folder)) return;
    seen.add(folder);
    let paths: string[];
    try {
      paths = templates.list(folder);
    } catch {
      paths = [];
    }
    if (paths.length === 0) throw new Error(`Template folder "${folder}" required by ${owner} does not exist or is empty.`);
    for (const source of [...paths].sort(byPath)) {
      const rel = source.slice(folder.length + 1);
      const isTemplate = rel.endsWith('.hbs');
      const outRel = isTemplate ? rel.slice(0, -'.hbs'.length) : rel;
      const expand = expandPath(outRel, source, py.package);
      const envs = outRel.includes('{{env}}') ? project.environments : [defaultEnv];
      const records: (AdrRecord | null)[] = outRel.includes('{{adr}}') ? base.adrs : [null];
      for (const [env, adr] of envs.flatMap((e) => records.map((r) => [e, r] as const))) {
        const path = layout.place(expand({ env, adr: adr?.file ?? '' }));
        const raw = templates.read(source);
        const content = isTemplate
          ? renderTemplate<PyTemplateContext>(raw, { ...base, env, adr, learn, file: path, rootDepth: path.split('/').length - 1 })
          : raw;
        if (isTemplate && content.trim() === '') continue;
        emit(path, normalizeLineEndings(path, content), source);
        const produced = producedBy.get(ownerId) ?? [];
        produced.push(path);
        producedBy.set(ownerId, produced);
      }
    }
  };

  const deferred = (option: Option): boolean => option.step === LEARNING_STEP;
  const coreOwner = resolved.options.find(({ option }) => option.step === 'build')?.option.id ?? '';
  renderFolder(PY_CORE_FOLDER, 'every Python project', coreOwner);
  for (const resolvedOption of resolved.options) {
    const { option } = resolvedOption;
    if (deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
    if (taggedDocker(resolvedOption)) renderFolder(DOCKER_TESTS_FOLDER, `option "${option.id}" (taggedRuns: docker)`, option.id);
  }
  if (resolved.options.some(({ option }) => deferred(option))) learn = learnContext(resolved, producedBy);
  for (const { option } of resolved.options) {
    if (!deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  const moduleProject = {
    name: project.name,
    version: py.projectVersion,
    python: py.version,
    pythonUpper: py.pm.requiresPythonUpper,
  };
  for (const { path, content, ifAbsent } of pyModuleFiles(layout, moduleProject)) {
    if (!ifAbsent || !files.has(path)) emit(path, content, 'the module layout');
  }
  return files;
}
