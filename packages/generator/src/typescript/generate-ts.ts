/**
 * The TypeScript + Playwright Test generator (plan 7a): a `ResolvedProject` of the TypeScript catalog plus the
 * `templates/typescript` tree → the files of the generated project.
 *
 * Template folders are `core` followed by the `templates` of every resolved option (resolution order, each folder once;
 * the options of the Learning step last, as for Java, because a tutorial describes the rest). Every file of a folder goes
 * to its relative path in the single layout, which `layout.ts` maps to the project's layout (plan 7b2: in `multi` the
 * framework and test files go to their workspace module; the `pathOf`, `importOf` and `upToRoot` helpers follow it). `*.hbs` files are rendered with a
 * `TsTemplateContext` and lose the suffix; a rendered file that is blank is skipped, so whole files can be made
 * conditional with `{{#if}}`. Other files are copied verbatim. The path token `{{env}}` produces one file per
 * environment (rendered with that `env`), and `{{adr}}` one file per architecture decision record (plan 7f1a, as for Java). Line endings are normalized: CRLF for `*.cmd` / `*.bat`, LF otherwise;
 * `*.sh` files and the git hooks (`.githooks/`) get mode 0755. `package.json` is built by `buildPackageJson`, never templated;
 * so is the `knip.json` of the Knip option (`buildKnipJson`, from the files the templates produced).
 *
 * Template flags are derived generically, never from option id lists: `has.<option id>` for every resolved option, the
 * camelCase alias of a hyphenated id (`allure-playwright` → `has.allurePlaywright`), and `has.<step id>` for every step
 * with a resolved option (`has.web`, `has.api`, ...).
 */
import { displayProject, optionWarnings } from '@fb/engine';
import type { I18n, Language, Option, OptionId, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import { renderTemplate } from '../render.ts';
import type { Caveat, DomainNotes, StackEntry } from '../render.ts';
import { domainNotes } from '../domain-notes.ts';
import type { TemplateSource } from '../template-source.ts';
import { adrRecords, LEARNING_STEP } from '../adr.ts';
import type { AdrRecord } from '../adr.ts';
import { buildPackageJson, packageScripts, pnpmSettingsSummary, workspaceFiles } from './package-json.ts';
import { taggedRunsOf } from '../tagged-runs.ts';
import { packageManagerOf } from './package-manager.ts';
import { buildKnipJson } from './knip-json.ts';
import type { PackageManager } from './package-manager.ts';
import { browsersOf } from './browsers.ts';
import type { Browsers } from './browsers.ts';
import { tsLayoutOf } from './layout.ts';
import type { TsLayout } from './layout.ts';
import { testRunnerOptionOf } from './test-runner.ts';

/** The template folder every TypeScript project starts from. */
export const TS_CORE_FOLDER = 'core';
const EXECUTABLE = 0o755;
const PATH_TOKENS = new Set(['env', 'adr']);

/** A resolved option as the templates see it (README stack table, tutorials). */
export interface TsOptionEntry {
  id: string;
  step: string;
  name: string;
  version: string;
  auto: boolean;
  /** The npm packages of the option's variant, `name@version`, space-separated; empty for built-ins. */
  packages: string;
}

/** What `framework-builder.json` records. */
export interface TsStamp {
  generatorVersion: string;
  catalogVersion: string;
  language: Language;
  /** The canonical selection (keys in a fixed order, `language` first). */
  selection: Selection;
}

/** The code-check scripts of a project (`TsTemplateContext.checks`). */
export interface TsChecks {
  lint: boolean;
  format: boolean;
  knip: boolean;
}

export interface TsTemplateContext {
  project: ProjectInfo;
  language: Language;
  /**
   * The language of README.md: English, as for Java (the README is always English; a tutorial option chooses the
   * language of TUTORIAL.md through its own template folder).
   */
  lang: 'en';
  /** The Node.js major of the `build` option. */
  runtimeVersion: number;
  /** The test runner: the name and version of the option that owns the `testRunner` (plan 7g). */
  runnerName: string;
  runnerVersion: string;
  /** The runner's configuration file and the argument that passes a run without tests (its `testRunner`). */
  runnerConfigFile: string;
  runnerPassWithNoTests: string;
  /** The package manager and its commands (npm unless an option of the `buildtool` step names another; plan 7b). */
  pm: PackageManager;
  /** The pnpm settings `pnpm-workspace.yaml` carries (`peer overrides`, `blocked build scripts`; plan 7c), or empty. */
  pnpmSettings: string;
  /** The browsers of the web tests and how they are installed (the `browsers` step; plan 7b). */
  browsers: Browsers;
  /** Where the files go: one project or a workspace per module (plan 7b2). */
  layout: TsLayout;
  /** The output path of the file being rendered (the path helpers resolve against it). */
  file: string;
  /** `has.<option id>`, its camelCase alias, `has.<step id>`; an absent key is falsy in `{{#if has.x}}`. */
  has: Record<string, boolean>;
  /** The environment a `{{env}}` file is rendered for; elsewhere the default environment. */
  env: string;
  /** The decision records of the selection (`docs/adr/README.md`; plan 7f1a). */
  adrs: AdrRecord[];
  /** The record a `{{adr}}` file is rendered for; elsewhere `null`. */
  adr: AdrRecord | null;
  /** The first configured environment, used when `ENV` is not set. */
  defaultEnv: string;
  environments: string[];
  /** Resolved options in resolution order. */
  options: TsOptionEntry[];
  /** The names of the resolved options of each step, joined with ", " (`{{stepOptions.ci}}` → "GitHub Actions"). */
  stepOptions: Record<string, string>;
  /** The npm scripts of `package.json` in its order (README). */
  scripts: { name: string; command: string }[];
  /**
   * The code checks the scripts provide, whichever option supplies them (plan 7f1d2): `lint` (a `lint` script),
   * `format` (a `format:check` script) and `knip` (a `knip` script). The CI, the pull request templates and AGENTS.md
   * run the scripts through these; only text about a tool itself uses `has.<option>`.
   */
  checks: TsChecks;
  /**
   * The one SQL dialect of Drizzle and Prisma (`postgresql`, `mysql` for MySQL or MariaDB, `mssql`, `sqlite`) when the
   * project selects exactly one, else `null` (plan 7f1d2): their code then takes it directly instead of a `switch` with
   * one `case`, which the strict lint rules report as an always-true comparison.
   */
  ormDialect: string | null;
  /**
   * The names of the npm scripts the resolved options of each step add, in resolution order (plan 7f2:
   * `{{#each stepScripts.nonfunctional}}` lists the runs of the CI's non-functional job); a step without scripts has an empty list.
   */
  stepScripts: Record<string, string[]>;
  /**
   * The tags whose tests run only through their own `test:<tag>` script (plan 7c3: `docker`), sorted; empty when none.
   * Those tests skip themselves when what they need is missing, so the lint configuration allows a conditional skip.
   */
  taggedRuns: string[];
  /** Whether the project has tests tagged @docker: a `docker` tagged run and the examples (F2). */
  dockerTagged: boolean;
  /** Resolved options for the README stack table; `summary` is safe inside a Markdown table cell. */
  stack: StackEntry[];
  /** Warnings of the selected options (`warnWith`); empty when there are none. */
  caveats: Caveat[];
  /** The domain preset of the selection for the README "Domain notes" (plan 7i1b, as for Java); `null` for Generic. */
  domain: DomainNotes | null;
  generatorVersion: string;
  catalogVersion: string;
  stamp: TsStamp;
  /**
   * The project explained for TUTORIAL.md: set only while the options of the Learning step render, after every other
   * file exists; `null` otherwise.
   */
  learn: TsLearnContext | null;
}

/** What TUTORIAL.md describes: the steps with a resolved option, in catalog order, without the Learning step. */
export interface TsLearnContext {
  steps: TsLearnStep[];
}

export interface TsLearnStep {
  id: string;
  title: I18n;
  /** The step's beginner explanation (`learn` in the catalog), whitespace collapsed; empty when the step has none. */
  learn: I18n;
  options: TsLearnOption[];
}

export interface TsLearnOption {
  id: OptionId;
  name: string;
  version: string;
  /** Added automatically by another option, not chosen. */
  auto: boolean;
  summary: I18n;
  /** The first files the option's template folders produced (generation order); empty for options without a folder. */
  files: string[];
  /** How many more files it produced. */
  moreFiles: number;
}

/** At most this many files per option are listed in TUTORIAL.md. */
const LEARN_FILES = 5;

const camelCase = (id: string): string => id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** The generic template flags of a resolved project (see the module comment). */
export function tsTemplateFlags(resolved: ResolvedProject): Record<string, boolean> {
  const has: Record<string, boolean> = {};
  for (const { option } of resolved.options) {
    has[option.id] = true;
    has[camelCase(option.id)] = true;
    has[option.step] = true;
  }
  return has;
}

/** See `TsTemplateContext.ormDialect`. */
export function ormDialectOf(has: Record<string, boolean>): string | null {
  const dialects = [
    has['postgresql'] ? 'postgresql' : null,
    has['mysql'] || has['mariadb'] ? 'mysql' : null,
    has['mssql'] ? 'mssql' : null,
    has['sqlite'] ? 'sqlite' : null,
  ].filter((d) => d !== null);
  return dialects.length === 1 ? dialects[0]! : null;
}

/** The selection with its keys in a fixed order, `language` first (the same order as `canonicalSelection`). */
function canonical(selection: Selection, language: Language): Selection {
  const { project, structure, choices, moduleRenames, preset } = selection;
  return {
    language,
    project,
    structure,
    choices,
    ...(moduleRenames === undefined ? {} : { moduleRenames }),
    ...(preset === undefined ? {} : { preset }),
  };
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

function caveats(resolved: ResolvedProject): Caveat[] {
  const selected = new Set(resolved.options.map((o) => o.option.id));
  return resolved.options.flatMap(({ option }) =>
    optionWarnings(option, selected).map((w: I18n) => ({ name: option.name, reason: flat(w.en) })),
  );
}

function expandPath(path: string, sourcePath: string): (values: { env: string; adr: string }) => string {
  for (const [token, name] of path.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!PATH_TOKENS.has(name!)) throw new Error(`Unknown path token "${token}" in template "${sourcePath}".`);
  }
  return (values) => path.replace(/\{\{(env|adr)\}\}/g, (_, name: 'env' | 'adr') => values[name]);
}

function normalizeLineEndings(path: string, content: string): string {
  const lf = content.replace(/\r\n?/g, '\n');
  return /\.(cmd|bat)$/i.test(path) ? lf.replace(/\n/g, '\r\n') : lf;
}

function stepScriptNames(resolved: ResolvedProject): Record<string, string[]> {
  // Every step has a list (empty without scripts): the templates are compiled in strict mode, so a missing key throws.
  const names: Record<string, string[]> = Object.fromEntries(resolved.catalog.steps.map((step) => [step.id, []]));
  for (const { option, variant } of resolved.options) {
    for (const name of Object.keys(variant.scripts ?? {})) (names[option.step] ??= []).push(name);
  }
  return names;
}

function stepOptionNames(resolved: ResolvedProject): Record<string, string> {
  const names: Record<string, string[]> = {};
  for (const { option } of resolved.options) (names[option.step] ??= []).push(option.name);
  return Object.fromEntries(Object.entries(names).map(([step, list]) => [step, list.join(', ')]));
}

/** The steps and options TUTORIAL.md walks through (the same shape as the Java tutorial's `learn.steps`). */
function learnContext(resolved: ResolvedProject, producedBy: Map<string, string[]>): TsLearnContext {
  const steps: TsLearnStep[] = [];
  for (const step of [...resolved.catalog.steps].sort((a, b) => a.order - b.order)) {
    if (step.id === LEARNING_STEP) continue;
    const options = resolved.options
      .filter(({ option }) => option.step === step.id)
      .map(({ option, variant, auto }) => {
        const files = producedBy.get(option.id) ?? [];
        return {
          id: option.id,
          name: option.name,
          version: variant.version,
          auto,
          summary: { en: flat(option.summary.en), uk: flat(option.summary.uk) },
          files: files.slice(0, LEARN_FILES),
          moreFiles: Math.max(0, files.length - LEARN_FILES),
        };
      });
    if (options.length === 0) continue;
    steps.push({
      id: step.id,
      title: step.title,
      learn: { en: flat(step.learn?.en ?? ''), uk: flat(step.learn?.uk ?? '') },
      options,
    });
  }
  return { steps };
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function generateTypeScript(resolved: ResolvedProject, templates: TemplateSource, meta: GeneratorMeta): FileTree {
  const { project } = resolved;
  const defaultEnv = project.environments[0];
  if (defaultEnv === undefined) throw new Error('Project has no environments.');

  let learn: TsLearnContext | null = null;
  const layout = tsLayoutOf(resolved);
  const adrs = adrRecords(displayProject(resolved));
  const scripts = packageScripts(resolved);
  const has = tsTemplateFlags(resolved);
  const runner = testRunnerOptionOf(resolved);
  const base: Omit<TsTemplateContext, 'env' | 'adr' | 'learn' | 'file'> = {
    project,
    language: resolved.language,
    lang: 'en',
    runtimeVersion: resolved.runtimeVersion,
    runnerName: runner.option.name,
    runnerVersion: runner.variant.version,
    runnerConfigFile: runner.variant.testRunner!.configFile,
    runnerPassWithNoTests: runner.variant.testRunner!.passWithNoTests,
    pm: packageManagerOf(resolved),
    pnpmSettings: pnpmSettingsSummary(resolved),
    browsers: browsersOf(resolved),
    layout,
    has,
    adrs,
    defaultEnv,
    environments: project.environments,
    options: resolved.options.map(({ option, variant, auto }) => ({
      id: option.id,
      step: option.step,
      name: option.name,
      version: variant.version,
      auto,
      packages: (variant.packages ?? []).map((p) => `${p.name}@${p.version}`).join(' '),
    })),
    stepOptions: stepOptionNames(resolved),
    scripts: Object.entries(scripts).map(([name, command]) => ({ name, command })),
    checks: { lint: 'lint' in scripts, format: 'format:check' in scripts, knip: 'knip' in scripts },
    ormDialect: ormDialectOf(has),
    stepScripts: stepScriptNames(resolved),
    taggedRuns: taggedRunsOf(resolved),
    dockerTagged: resolved.project.includeExamples && taggedRunsOf(resolved).includes('docker'),
    stack: resolved.options.map(({ option, variant }) => ({
      id: option.id,
      name: option.name,
      summary: flat(option.summary.en).replace(/\|/g, '\\|'),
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
      selection: canonical(resolved.selection, resolved.language),
    },
  };

  const files: FileTree = new Map();
  files.set('package.json', { content: buildPackageJson(resolved) });
  for (const { path, content } of workspaceFiles(resolved)) files.set(path, { content });

  const emit = (path: string, content: string, source: string): void => {
    if (files.has(path)) {
      throw new Error(
        path === 'package.json' || path.endsWith('/package.json') || path === 'pnpm-workspace.yaml'
          ? `Template "${source}" produces ${path}, which is built from the resolved options.`
          : `Two templates produce "${path}" (the second is "${source}").`,
      );
    }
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
      const expand = expandPath(outRel, source);
      const envs = outRel.includes('{{env}}') ? project.environments : [defaultEnv];
      const records: (AdrRecord | null)[] = outRel.includes('{{adr}}') ? adrs : [null];
      for (const env of envs) {
        for (const adr of records) {
          const path = layout.place(expand({ env, adr: adr?.file ?? '' }));
          const raw = templates.read(source);
          const content = isTemplate ? renderTemplate<TsTemplateContext>(raw, { ...base, env, adr, learn, file: path }) : raw;
          if (isTemplate && content.trim() === '') continue;
          emit(path, normalizeLineEndings(path, content), source);
          const produced = producedBy.get(ownerId) ?? [];
          produced.push(path);
          producedBy.set(ownerId, produced);
        }
      }
    }
  };

  const deferred = (option: Option): boolean => option.step === LEARNING_STEP;
  const coreOwner = resolved.options.find(({ option }) => option.templates?.includes(TS_CORE_FOLDER))?.option.id ?? '';
  renderFolder(TS_CORE_FOLDER, 'every TypeScript project', coreOwner);
  for (const { option } of resolved.options) {
    if (deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  // knip.json lists the entry files the templates produced, so it is built after them (and before the tutorials list it).
  const knipOwner = resolved.options.find(({ variant }) => variant.scripts?.['knip'] !== undefined)?.option.id;
  if (knipOwner !== undefined) {
    emit('knip.json', buildKnipJson(resolved, files), `option "${knipOwner}"`);
    producedBy.set(knipOwner, [...(producedBy.get(knipOwner) ?? []), 'knip.json']);
  }
  if (resolved.options.some(({ option }) => deferred(option))) learn = learnContext(resolved, producedBy);
  for (const { option } of resolved.options) {
    if (!deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  return files;
}
