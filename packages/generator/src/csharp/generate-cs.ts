/**
 * The C# (.NET) generator (plan 10a): a `ResolvedProject` of the C# catalog plus the `templates/csharp` tree → the files
 * of the generated solution (NUnit + Playwright for .NET; `single` structure: one test project).
 *
 * Template folders are `core` followed by the `templates` of every resolved option (resolution order, each folder once;
 * the options of the Learning step last, as for the other languages, because a tutorial describes the rest). `*.hbs`
 * files are rendered with a `CsTemplateContext` and lose the suffix; a rendered file that is blank is skipped, so whole
 * files can be made conditional with `{{#if}}`. Other files are copied verbatim. Path tokens: `{{tests}}` is the folder
 * of the test project (`tests/<Name>.Tests`), `{{env}}` produces one file per environment and `{{adr}}` one file per
 * decision record. Every file is UTF-8 without a BOM with LF line endings (R-C17; CRLF only for `*.cmd` / `*.bat`).
 *
 * Built in code, never templated: `global.json` (`global-json.ts`), `Directory.Packages.props` (`packages-props.ts`),
 * the solution `<Name>.slnx` (`solution.ts`) and the test project file (`csproj.ts`, after the templates, because it
 * copies the non-C# files they produced to the build output). Template flags are the generic `has.<option id>`, its
 * camelCase alias and `has.<step id>` (`tsTemplateFlags`).
 */
import { defaultApplies, displayProject, optionWarnings } from '@fb/engine';
import type { I18n, Language, NuGetPackage, Option, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import { renderTemplate } from '../render.ts';
import type { Caveat, DomainNotes, StackEntry } from '../render.ts';
import { domainNotes } from '../domain-notes.ts';
import type { TemplateSource } from '../template-source.ts';
import { adrRecords, LEARNING_STEP } from '../adr.ts';
import type { AdrRecord } from '../adr.ts';
import { tsTemplateFlags } from '../typescript/generate-ts.ts';
import type { TsLearnContext, TsLearnStep, TsOptionEntry, TsStamp } from '../typescript/generate-ts.ts';
import { buildGlobalJson } from './global-json.ts';
import { buildPackagesProps, csPackagesOf } from './packages-props.ts';
import { buildTestsCsproj } from './csproj.ts';
import { buildSlnx } from './solution.ts';
import { csLayoutOf } from './layout.ts';
import type { CsLayout } from './layout.ts';
import { runnerAttrsOf } from './runner-attrs.ts';
import type { CsRunnerAttrs } from './runner-attrs.ts';

/** The template folder every C# project starts from. */
export const CS_CORE_FOLDER = 'core';
const PATH_TOKENS = new Set(['env', 'adr', 'tests']);

/** One browser of the `browsers` step as the run settings and the CI need it. */
export interface CsBrowserTarget {
  /** The CI matrix value: chromium, edge, firefox or webkit. */
  id: string;
  title: string;
  /** Playwright's `BrowserName`: chromium, firefox or webkit. */
  browserName: string;
  /** Playwright's channel of an installed browser (`msedge`), or empty for Playwright's own build. */
  channel: string;
  /** The argument of `playwright.ps1 install`. */
  install: string;
  /** The run settings after `dotnet test --` that select the browser. */
  runSettings: string;
}

export interface CsBrowsers {
  /** At least one browser is chosen; without one the project uses Chromium. */
  chosen: boolean;
  targets: CsBrowserTarget[];
  /** The browser of `.runsettings` (the first chosen one). */
  first: CsBrowserTarget;
  /** The `playwright.ps1 install` arguments of every target, once each, space-separated. */
  install: string;
  /** The browser titles joined with ", " and "and". */
  title: string;
  /** More than one target: the CI runs the web tests once per browser. */
  matrix: boolean;
}

const BROWSER_TARGETS: Record<string, Omit<CsBrowserTarget, 'runSettings'>> = {
  chrome: { id: 'chromium', title: 'Chromium', browserName: 'chromium', channel: '', install: 'chromium' },
  edge: { id: 'edge', title: 'Microsoft Edge', browserName: 'chromium', channel: 'msedge', install: 'msedge' },
  firefox: { id: 'firefox', title: 'Firefox', browserName: 'firefox', channel: '', install: 'firefox' },
  webkit: { id: 'webkit', title: 'WebKit', browserName: 'webkit', channel: '', install: 'webkit' },
};

const target = (t: Omit<CsBrowserTarget, 'runSettings'>): CsBrowserTarget => ({
  ...t,
  runSettings: `Playwright.BrowserName=${t.browserName}${t.channel ? ` Playwright.LaunchOptions.Channel=${t.channel}` : ''}`,
});

const joinTitles = (titles: string[]): string =>
  titles.length <= 1 ? (titles[0] ?? '') : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;

export function csBrowsersOf(resolved: ResolvedProject): CsBrowsers {
  const chosen = resolved.options.filter(({ option }) => option.step === 'browsers').map(({ option }) => option.id);
  const targets = (chosen.length > 0 ? chosen : ['chrome']).map((id) => {
    const t = BROWSER_TARGETS[id];
    if (t === undefined) throw new Error(`Unknown browser option "${id}".`);
    return target(t);
  });
  return {
    chosen: chosen.length > 0,
    targets,
    first: targets[0]!,
    install: [...new Set(targets.map((t) => t.install))].join(' '),
    title: joinTitles(targets.map((t) => t.title)),
    matrix: targets.length > 1,
  };
}

/** A SQL driver of the db step (plan 10d) as the database code, the tests and the README name it. */
export interface CsSqlDriver {
  /** The option id, also the provider name of the settings and the tests (`postgresql`). */
  id: string;
  title: string;
  /** A database server (every driver but SQLite): tested in a container or against a configured database. */
  server: boolean;
  /** The Docker image of its Testcontainers module, or empty (SQLite). */
  image: string;
}

/** The databases of a project (plan 10d). */
export interface CsDb {
  /** At least one SQL driver is chosen. */
  sql: boolean;
  /** The chosen SQL drivers, servers first in the order of the catalog, SQLite last. */
  drivers: CsSqlDriver[];
  servers: CsSqlDriver[];
  /** The default of the DbProvider setting: the first chosen server, else sqlite (empty without SQL). */
  defaultProvider: string;
  /** The chosen data access libraries (`ado-net`, `dapper`, `ef-core`), in this order. */
  access: string[];
  /** README phrases, joined with ", " and "and": the provider names (`postgresql`), the access library and server
   * names, the Docker images of the Testcontainers runs, and the big images (Oracle Database, SQL Server). */
  providerList: string;
  accessTitle: string;
  serverTitle: string;
  imageList: string;
  bigImageTitle: string;
}

const SQL_DRIVERS: CsSqlDriver[] = [
  { id: 'postgresql', title: 'PostgreSQL', server: true, image: 'postgres:17-alpine' },
  { id: 'mysql', title: 'MySQL', server: true, image: 'mysql:8.4' },
  { id: 'mariadb', title: 'MariaDB', server: true, image: 'mariadb:11.4' },
  { id: 'mssql', title: 'SQL Server', server: true, image: 'mcr.microsoft.com/mssql/server:2022-latest' },
  { id: 'oracle', title: 'Oracle Database', server: true, image: 'gvenzl/oracle-free:23-slim-faststart' },
  { id: 'sqlite', title: 'SQLite', server: false, image: '' },
];
const DB_ACCESS = ['ado-net', 'dapper', 'ef-core'];
const DB_ACCESS_TITLES: Record<string, string> = {
  'ado-net': 'ADO.NET',
  dapper: 'Dapper',
  'ef-core': 'Entity Framework Core',
};

export function csDbOf(resolved: ResolvedProject): CsDb {
  const chosen = new Set(resolved.options.filter(({ option }) => option.step === 'db').map(({ option }) => option.id));
  const drivers = SQL_DRIVERS.filter((d) => chosen.has(d.id));
  const servers = drivers.filter((d) => d.server);
  const access = DB_ACCESS.filter((id) => chosen.has(id));
  const images = [
    ...servers.map((d) => d.image),
    ...(chosen.has('mongodb') ? ['mongo:8.0'] : []),
    ...(chosen.has('redis') ? ['redis:7-alpine'] : []),
  ];
  return {
    sql: drivers.length > 0,
    drivers,
    servers,
    defaultProvider: (servers[0] ?? drivers[0])?.id ?? '',
    access,
    providerList: joinTitles(drivers.map((d) => `\`${d.id}\``)),
    accessTitle: joinTitles(access.map((id) => DB_ACCESS_TITLES[id] ?? id)),
    serverTitle: joinTitles(servers.map((d) => d.title)),
    imageList: joinTitles(images.map((image) => `\`${image}\``)),
    bigImageTitle: joinTitles(servers.filter((d) => d.id === 'oracle' || d.id === 'mssql').map((d) => d.title)),
  };
}

/** The C# facts of a project (`CsTemplateContext.cs`). */
export interface CsFacts extends CsLayout {
  /** The target framework (`net10.0`) and the SDK feature band of `global.json`. */
  tfm: string;
  sdkVersion: string;
  /** The offline demo application the examples test (examples with web or API tests). */
  demoSut: boolean;
  /** The example end-to-end test: a user created through the API logs in through the browser. */
  e2e: boolean;
  /** `Support/TestRun.cs`: the base URL of the run (web or API tests). */
  testRun: boolean;
  browsers: CsBrowsers;
  attrs: CsRunnerAttrs;
  packages: NuGetPackage[];
  /** The Microsoft.Playwright version (the CI cache key of the browsers), or empty without Playwright. */
  playwrightVersion: string;
  /** The Playwright run settings apply: web tests or Playwright API tests. */
  playwright: boolean;
  /** The built-in patterns of the project (the `defaults` of the patterns step whose files it has; plan 10a, 3.18). */
  patterns: CsPattern[];
  /** The databases of the db step (plan 10d). */
  db: CsDb;
}

/** A built-in pattern: a `default` of the patterns step. */
export interface CsPattern {
  id: string;
  title: I18n;
  summary: I18n;
}

/** A decision record; `patterns` marks the record of the built-in and chosen patterns (plan 10a, 3.18). */
export interface CsAdrRecord extends AdrRecord {
  patterns: boolean;
}

export interface CsTemplateContext {
  project: ProjectInfo;
  language: Language;
  lang: 'en';
  runtimeVersion: number;
  cs: CsFacts;
  file: string;
  has: Record<string, boolean>;
  env: string;
  adrs: CsAdrRecord[];
  adr: CsAdrRecord | null;
  defaultEnv: string;
  environments: string[];
  options: TsOptionEntry[];
  stepOptions: Record<string, string>;
  stack: StackEntry[];
  caveats: Caveat[];
  domain: DomainNotes | null;
  generatorVersion: string;
  catalogVersion: string;
  stamp: TsStamp;
  learn: TsLearnContext | null;
}

/** At most this many files per option are listed in TUTORIAL.md. */
const LEARN_FILES = 5;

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

type PathValues = { env: string; adr: string; tests: string };

function expandPath(path: string, sourcePath: string): (values: PathValues) => string {
  for (const [token, name] of path.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!PATH_TOKENS.has(name!)) throw new Error(`Unknown path token "${token}" in template "${sourcePath}".`);
  }
  return (values) => path.replace(/\{\{(env|adr|tests)\}\}/g, (_, name: keyof PathValues) => values[name]);
}

function normalizeLineEndings(path: string, content: string): string {
  const lf = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return /\.(cmd|bat)$/i.test(path) ? lf.replace(/\n/g, '\r\n') : lf;
}

function stepOptionNames(resolved: ResolvedProject): Record<string, string> {
  const names: Record<string, string[]> = {};
  for (const { option } of resolved.options) (names[option.step] ??= []).push(option.name);
  return Object.fromEntries(Object.entries(names).map(([step, list]) => [step, list.join(', ')]));
}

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

/** The step records plus, with the ADR option, the record "Patterns in this framework" (plan 10a, 3.18). */
function csAdrRecords(resolved: ResolvedProject, has: Record<string, boolean>): CsAdrRecord[] {
  const records: CsAdrRecord[] = adrRecords(displayProject(resolved)).map((r) => ({ ...r, patterns: false }));
  const adrOption = resolved.options.find(({ option }) => option.id === 'adr')?.option;
  if (!has['adr'] || adrOption === undefined) return records;
  const number = String(records.length + 1).padStart(4, '0');
  records.push({
    number,
    file: `${number}-patterns-in-this-framework`,
    stepTitle: 'Patterns & architecture',
    title: 'Patterns in this framework',
    date: adrOption.verifiedAt,
    outcome: '',
    several: false,
    chosen: [],
    considered: [],
    builtIn: [],
    patterns: true,
  });
  return records;
}

/** Settings the catalog does not offer yet; a seam for the tests (`retries` becomes an option in 10b). */
export interface CsGenerateOptions {
  retries?: number;
}

export function csFactsOf(resolved: ResolvedProject, has: Record<string, boolean>, options: CsGenerateOptions = {}): CsFacts {
  const layout = csLayoutOf(resolved);
  const examples = resolved.project.includeExamples;
  const web = has['web'] === true;
  const api = has['api'] === true;
  const packages = csPackagesOf(resolved);
  const playwright = packages.find((p) => p.id.toLowerCase().startsWith('microsoft.playwright'));
  const usesPlaywright = has['playwright'] === true || has['playwright-api'] === true;
  const chosen = resolved.options.map(({ option }) => option.id);
  return {
    ...layout,
    tfm: `net${resolved.runtimeVersion}.0`,
    sdkVersion: `${resolved.runtimeVersion}.0.100`,
    demoSut: examples && (web || api),
    e2e: examples && web && api,
    testRun: web || api,
    browsers: csBrowsersOf(resolved),
    attrs: runnerAttrsOf(resolved.runner, options.retries ?? 0, usesPlaywright),
    packages,
    playwrightVersion: playwright?.version ?? '',
    playwright: usesPlaywright,
    // A built-in pattern applies while the project has the files its summary names: its appliesWhen (plan 10a, 3.18).
    patterns: (resolved.catalog.steps.find((s) => s.id === 'patterns')?.defaults ?? [])
      .filter((d) => defaultApplies(d, chosen, examples))
      .map(({ id, title, summary }) => ({ id, title, summary: { en: flat(summary.en), uk: flat(summary.uk) } })),
    db: csDbOf(resolved),
  };
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function generateCsharp(
  resolved: ResolvedProject,
  templates: TemplateSource,
  meta: GeneratorMeta,
  options: CsGenerateOptions = {},
): FileTree {
  const { project } = resolved;
  if (resolved.structure !== 'single') throw new Error(`The C# generator supports the single structure only (got "${resolved.structure}").`);
  const defaultEnv = project.environments[0];
  if (defaultEnv === undefined) throw new Error('Project has no environments.');

  let learn: TsLearnContext | null = null;
  const has = tsTemplateFlags(resolved);
  const cs = csFactsOf(resolved, has, options);
  const adrs = csAdrRecords(resolved, has);
  const base: Omit<CsTemplateContext, 'env' | 'adr' | 'learn' | 'file'> = {
    project,
    language: resolved.language,
    lang: 'en',
    runtimeVersion: resolved.runtimeVersion,
    cs,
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
      packages: (variant.nuget ?? []).map((p) => `${p.id}@${p.version}`).join(' '),
    })),
    stepOptions: stepOptionNames(resolved),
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
  const built = new Set(['global.json', 'Directory.Packages.props', cs.solution, cs.testsCsproj]);
  files.set('global.json', { content: buildGlobalJson(resolved.runtimeVersion) });
  files.set('Directory.Packages.props', { content: buildPackagesProps(cs.packages) });
  files.set(cs.solution, { content: buildSlnx(cs) });

  const emit = (path: string, content: string, source: string): void => {
    if (built.has(path)) throw new Error(`Template "${source}" produces ${path}, which is built from the resolved options.`);
    if (files.has(path)) throw new Error(`Two templates produce "${path}" (the second is "${source}").`);
    files.set(path, { content });
  };

  const seen = new Set<string>();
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
      const records: (CsAdrRecord | null)[] = outRel.includes('{{adr}}') ? adrs : [null];
      for (const env of envs) {
        for (const adr of records) {
          const path = expand({ env, adr: adr?.file ?? '', tests: cs.testsDir });
          const raw = templates.read(source);
          const content = isTemplate ? renderTemplate<CsTemplateContext>(raw, { ...base, env, adr, learn, file: path }) : raw;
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
  const coreOwner = resolved.options.find(({ option }) => option.step === 'build')?.option.id ?? '';
  renderFolder(CS_CORE_FOLDER, 'every C# project', coreOwner);
  for (const { option } of resolved.options) {
    if (deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  // The project file copies the non-C# files of the project to the build output, so it is built after the templates.
  files.set(cs.testsCsproj, { content: buildTestsCsproj({ layout: cs, packages: cs.packages, has, paths: files.keys() }) });
  if (resolved.options.some(({ option }) => deferred(option))) learn = learnContext(resolved, producedBy);
  for (const { option } of resolved.options) {
    if (!deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  return files;
}
