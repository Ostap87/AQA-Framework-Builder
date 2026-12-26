/**
 * The C# (.NET) generator (plans 10a and 10b): a `ResolvedProject` of the C# catalog plus the `templates/csharp` tree →
 * the files of the generated solution (NUnit, xUnit v3 or MSTest; Playwright for .NET or Selenium; `single`: one test
 * project, `multi`: a framework library and test projects, `layout.ts`).
 *
 * Template folders are `core` followed by the `templates` of every resolved option (resolution order, each folder once;
 * the options of the Learning step last, as for the other languages, because a tutorial describes the rest). `*.hbs`
 * files are rendered with a `CsTemplateContext` and lose the suffix; a rendered file that is blank is skipped, so whole
 * files can be made conditional with `{{#if}}`. Other files are copied verbatim. Path tokens: `{{tests}}` is the folder
 * of the test project (`tests/<Name>.Tests`; with `multi` the project `csRouteOf` picks for the file, or every test
 * project for the run settings and hooks), `{{env}}` produces one file per environment and `{{adr}}` one file per
 * decision record. Every file is UTF-8 without a BOM with LF line endings (R-C17; CRLF only for `*.cmd` / `*.bat`).
 *
 * Built in code, never templated: `global.json` (`global-json.ts`), `Directory.Packages.props` (`packages-props.ts`),
 * the solution `<Name>.slnx` (`solution.ts`) and the project files (`csproj.ts`, after the templates, because they
 * copy the non-C# files the templates produced to the build output). Template flags are the generic `has.<option id>`, its
 * camelCase alias and `has.<step id>` (`tsTemplateFlags`).
 */
import { defaultApplies, displayProject, optionWarnings } from '@fb/engine';
import type { I18n, Language, NuGetPackage, Option, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import { renderTemplate } from '../render.ts';
import type { Caveat, DomainNotes, StackEntry } from '../render.ts';
import { domainNotes } from '../domain-notes.ts';
import { taggedRunsOf } from '../tagged-runs.ts';
import type { TemplateSource } from '../template-source.ts';
import { adrRecords, LEARNING_STEP } from '../adr.ts';
import type { AdrRecord } from '../adr.ts';
import { tsTemplateFlags } from '../shared/template-context.ts';
import type { TsLearnContext, TsLearnStep, TsOptionEntry, TsStamp } from '../shared/template-context.ts';
import { buildGlobalJson } from './global-json.ts';
import { buildPackagesProps, csPackagesOf } from './packages-props.ts';
import { buildCsprojs, csReferencedPackages } from './csproj.ts';
import { buildSlnx } from './solution.ts';
import { csLayoutOf, csRouteOf, csTestProjects } from './layout.ts';
import type { CsLayout, CsProject } from './layout.ts';
import { runnerAttrsOf } from './runner-attrs.ts';
import type { CsRunnerAttrs } from './runner-attrs.ts';
import { CS_REPORTS_FOLDER, csCiOf } from './ci.ts';
import type { CsCi } from './ci.ts';
import { reportToolsOf } from '../shared/report-tools.ts';
import type { ReportTools } from '../shared/report-tools.ts';

/** The template folder every C# project starts from. */
export const CS_CORE_FOLDER = 'core';
const PATH_TOKENS = new Set(['env', 'adr', 'tests']);
/** The value of `{{tests}}` while a path is expanded; `csRouteOf` puts the project folder(s) in its place. */
const TESTS_MARK = '\u0000tests';
/** The mode of the shell scripts and git hooks (`init-git.sh`, `.githooks/pre-commit`). */
const EXECUTABLE = 0o755;

/** One browser of the `browsers` step as the run settings and the CI need it. */
export interface CsBrowserTarget {
  /** The CI matrix value: chromium, edge, firefox or webkit; with Selenium the BROWSER value chrome, edge or firefox. */
  id: string;
  title: string;
  /** Playwright's `BrowserName`: chromium, firefox or webkit. */
  browserName: string;
  /** Playwright's channel of an installed browser (`msedge`), or empty for Playwright's own build. */
  channel: string;
  /** The argument of `playwright.ps1 install`. */
  install: string;
  /** The run settings after `dotnet test --` that select the browser (Playwright only). */
  runSettings: string;
  /** Selenium: the `BROWSER` value of `DriverFactory` (chrome, edge, firefox), or empty for a browser it cannot drive. */
  webDriver: string;
}

export interface CsBrowsers {
  /** At least one browser is chosen; without one the project uses Chromium. */
  chosen: boolean;
  targets: CsBrowserTarget[];
  /** The browser of `.runsettings` (the first chosen one). */
  first: CsBrowserTarget;
  /**
   * The `playwright.ps1 install` arguments of every target, once each, space-separated, where system packages may be
   * installed (a root image, sudo); `msedge` goes last.
   */
  install: string;
  /**
   * The browsers Playwright downloads into its cache, without system packages (an agent without root): `install` without
   * Microsoft Edge, which is installed system-wide. Empty when Edge is the only browser.
   */
  download: string;
  /** The browsers of `download` in prose. */
  downloadTitle: string;
  /** Microsoft Edge is chosen: it must be installed on the machine (`playwright.ps1 install msedge` needs admin rights). */
  edge: boolean;
  /** The browser titles joined with ", " and "and". */
  title: string;
  /** More than one target: the CI runs the web tests once per browser. */
  matrix: boolean;
}

const BROWSER_TARGETS: Record<string, Omit<CsBrowserTarget, 'runSettings'>> = {
  chrome: { id: 'chromium', title: 'Chromium', browserName: 'chromium', channel: '', install: 'chromium', webDriver: 'chrome' },
  edge: { id: 'edge', title: 'Microsoft Edge', browserName: 'chromium', channel: 'msedge', install: 'msedge', webDriver: 'edge' },
  firefox: { id: 'firefox', title: 'Firefox', browserName: 'firefox', channel: '', install: 'firefox', webDriver: 'firefox' },
  webkit: { id: 'webkit', title: 'WebKit', browserName: 'webkit', channel: '', install: 'webkit', webDriver: '' },
};

/** The installed browsers Selenium drives (the `BROWSER` value is the id). */
const WEBDRIVER_TITLES: Record<string, string> = { chrome: 'Google Chrome', edge: 'Microsoft Edge', firefox: 'Firefox' };

const target = (t: Omit<CsBrowserTarget, 'runSettings'>, selenium: boolean): CsBrowserTarget =>
  selenium
    ? { ...t, id: t.webDriver, title: WEBDRIVER_TITLES[t.webDriver] ?? t.title, runSettings: '' }
    : {
        ...t,
        runSettings: `Playwright.BrowserName=${t.browserName}${t.channel ? ` Playwright.LaunchOptions.Channel=${t.channel}` : ''}`,
      };

const joinTitles = (titles: string[]): string =>
  titles.length <= 1 ? (titles[0] ?? '') : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;

export function csBrowsersOf(resolved: ResolvedProject): CsBrowsers {
  const chosen = resolved.options.filter(({ option }) => option.step === 'browsers').map(({ option }) => option.id);
  const selenium = resolved.options.some(({ option }) => option.id === 'selenium');
  const targets = (chosen.length > 0 ? chosen : ['chrome']).map((id) => {
    const t = BROWSER_TARGETS[id];
    if (t === undefined) throw new Error(`Unknown browser option "${id}".`);
    if (selenium && t.webDriver === '') throw new Error(`Selenium cannot drive the browser "${id}".`);
    return target(t, selenium);
  });
  const downloaded = targets.filter((t) => t.install !== 'msedge');
  const edge = downloaded.length < targets.length;
  const download = [...new Set(downloaded.map((t) => t.install))];
  return {
    chosen: chosen.length > 0,
    targets,
    first: targets[0]!,
    // msedge goes last: when Edge is already installed and CI is unset, `playwright install` stops at it and skips the
    // browsers after it (the TypeScript rule, plan 7b).
    install: [...download, ...(edge ? ['msedge'] : [])].join(' '),
    download: download.join(' '),
    downloadTitle: joinTitles(downloaded.map((t) => t.title)),
    edge,
    title: joinTitles(targets.map((t) => t.title)),
    matrix: targets.length > 1,
  };
}

const RUNNER_TITLES: Record<string, string> = { nunit: 'NUnit', 'xunit-v3': 'xUnit v3', mstest: 'MSTest' };

/** The C# facts of a project (`CsTemplateContext.cs`). */
export interface CsFacts extends CsLayout {
  /** The target framework (`net10.0`) and the SDK feature band of `global.json`. */
  tfm: string;
  sdkVersion: string;
  /**
   * The .NET SDK image of the Dockerfile and the container CIs, with the Ubuntu release in the tag: a tag without it moves
   * to the next base OS when Microsoft decides, maybe before Playwright's `install --with-deps` knows that OS.
   */
  sdkImage: string;
  /** The local tag of the test image (`docker build -t`): the artifact ID, lowercase as Docker requires. */
  imageName: string;
  /** The offline demo application the examples test (examples with web or API tests). */
  demoSut: boolean;
  /**
   * The example end-to-end test: a user created through the API (RestSharp, or the request API of Playwright's browser
   * context) logs in through the browser.
   */
  e2e: boolean;
  /** The runner: NUnit, xUnit v3 or MSTest (exactly one is true). */
  nunit: boolean;
  xunit: boolean;
  mstest: boolean;
  /** The name of the runner in the texts: NUnit, xUnit v3 or MSTest. */
  runnerTitle: string;
  /**
   * The cancellation token of the running test, as a C# expression (`attrs.cancellationToken`): NUnit's and xUnit's static test
   * context, MSTest's `TestContext` property (the test class declares it: `attrs.contextProperty`).
   */
  testToken: string;
  /**
   * The cancellation token argument of a call in a test, with every runner (R-C40): a stopped or timed-out test cancels
   * its I/O (xUnit's analyzer xUnit1051 also requires it). `ctArg` follows other arguments (`, cancellationToken: …`),
   * `ctOnlyArg` is the only one.
   */
  ctArg: string;
  ctOnlyArg: string;
  /**
   * NUnit with `single`: the run hooks are NUnit's own set-up fixture `TestRun` (plan 10a); otherwise `TestRun` is a
   * static class and every test project calls it from `Support/TestRunHooks.cs`.
   */
  nunitSingle: boolean;
  /** The web tests drive the browser through Selenium WebDriver (`DriverFactory`) instead of Playwright. */
  selenium: boolean;
  /** The test projects (one with `single`), the main one first. */
  testProjects: { role: CsProject['role']; name: string; dir: string }[];
  /** The folder of the API tests: the API test project with `multi`, otherwise the test project. */
  apiTestsDir: string;
  /** `Support/TestRun.cs`: the base URL of the run (web or API tests). */
  testRun: boolean;
  browsers: CsBrowsers;
  attrs: CsRunnerAttrs;
  packages: NuGetPackage[];
  /** The Microsoft.Playwright version (the CI cache key of the browsers), or empty without Playwright. */
  playwrightVersion: string;
  /** The Playwright run settings apply: Playwright web tests or Playwright API tests. */
  playwright: boolean;
  /** The web tests use Playwright (not Selenium). */
  playwrightWeb: boolean;
  /** The built-in patterns of the project (the `defaults` of the patterns step whose files it has; plan 10a, 3.18). */
  patterns: CsPattern[];
  /** The commands of the CI templates other than GitHub Actions. */
  ci: CsCi;
  /**
   * Plan 10h (R-C100): the example tests that start containers (category `Docker`, the `docker` tagged run of the
   * catalog) and those that need a cloud account (category `Cloud`, the `cloud` tagged run).
   */
  dockerTests: boolean;
  /** An option adds the folder Infra/ (environment variables, Docker, servers) to the framework. */
  infra: boolean;
  cloudTests: boolean;
  /**
   * The test case filter of `Directory.Build.props` that leaves those categories out of a `dotnet test` without
   * `--filter` (`Category!=Docker&Category!=Cloud`), or empty without them.
   */
  gatedFilter: string;
  /** The Playwright web tests connect to a Playwright server or a cloud browser when one is configured. */
  remotePlaywright: boolean;
  /** A cloud browser farm is chosen (CLOUD_BROWSER picks one of them). */
  cloudBrowsers: boolean;
  /** The values of CLOUD_BROWSER: the chosen farms. */
  clouds: string[];
  /** The Allure results folders of the test projects (plan 10e): every test project writes its own. */
  allureDirs: string[];
  /** The command-line tools of the README and the workflow (allure3, allurectl, trcli; plan 10e). */
  tools: ReportTools;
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

/** The cloud browser farms (plan 10h): CLOUD_BROWSER picks one of the chosen ones. */
const CS_CLOUD_BROWSERS: Record<string, string> = {
  'browserstack-web': 'browserstack',
  'sauce-labs-web': 'sauce-labs',
  'testmu-ai-web': 'testmu-ai',
};

/** The repeats of a failed test with the `retries` option (R-C30). */
export const CS_RETRIES = 2;

/**
 * The Ubuntu release of the SDK image of each .NET (the MCR tags `10.0-noble`, `11.0-resolute`); Playwright's
 * `install --with-deps` supports both (Ubuntu 24.04 and 26.04).
 */
const SDK_IMAGE_DISTROS: Record<number, string> = { 10: 'noble', 11: 'resolute' };

export function sdkImageOf(runtimeVersion: number): string {
  const distro = SDK_IMAGE_DISTROS[runtimeVersion];
  if (distro === undefined) throw new Error(`No SDK image distribution for .NET ${runtimeVersion}`);
  return `mcr.microsoft.com/dotnet/sdk:${runtimeVersion}.0-${distro}`;
}

/** A seam for the tests: another number of repeats than the `retries` option gives (0 without it, else 2). */
export interface CsGenerateOptions {
  retries?: number;
}

const byPackageId = (a: NuGetPackage, b: NuGetPackage): number => {
  const x = a.id.toLowerCase();
  const y = b.id.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

export function csFactsOf(resolved: ResolvedProject, has: Record<string, boolean>, options: CsGenerateOptions = {}): CsFacts {
  const layout = csLayoutOf(resolved);
  const examples = resolved.project.includeExamples;
  const web = has['web'] === true;
  const api = has['api'] === true;
  let packages = csPackagesOf(resolved);
  const playwright = packages.find((p) => p.id.toLowerCase().startsWith('microsoft.playwright'));
  // With multi the pages and API clients of the framework library use Playwright itself, without a test adapter.
  if (layout.multi && playwright !== undefined) {
    packages = [...packages, { id: 'Microsoft.Playwright', version: playwright.version }].sort(byPackageId);
  }
  const usesPlaywright = has['playwright'] === true || has['playwright-api'] === true;
  const selenium = has['selenium'] === true;
  const chosen = resolved.options.map(({ option }) => option.id);
  const retries = options.retries ?? (has['retries'] === true ? CS_RETRIES : 0);
  const flaky = has['playwright'] === true ? 'playwright' : selenium ? 'selenium' : usesPlaywright ? 'playwright' : 'other';
  const browsers = csBrowsersOf(resolved);
  const attrs = runnerAttrsOf(resolved.runner, retries, flaky);
  const tags = new Set(examples ? taggedRunsOf(resolved) : []);
  const gated = [tags.has('docker') ? 'Docker' : '', tags.has('cloud') ? 'Cloud' : ''].filter((c) => c !== '');
  const clouds = Object.entries(CS_CLOUD_BROWSERS).filter(([id]) => has[id] === true).map(([, cloud]) => cloud);
  const cloudBrowsers = clouds.length > 0;
  return {
    ...layout,
    tfm: `net${resolved.runtimeVersion}.0`,
    sdkVersion: `${resolved.runtimeVersion}.0.100`,
    sdkImage: sdkImageOf(resolved.runtimeVersion),
    imageName: `${resolved.project.artifactId.replace(/-+$/, '')}-tests`,
    demoSut: examples && (web || api),
    // The end-to-end test creates its user with UsersClient (RestSharp) or, next to Playwright, PlaywrightUsersClient (R-C62).
    e2e: examples && web && (has['restsharp'] === true || (has['playwright'] === true && has['playwright-api'] === true)),
    nunit: resolved.runner === 'nunit',
    xunit: resolved.runner === 'xunit-v3',
    mstest: resolved.runner === 'mstest',
    runnerTitle: RUNNER_TITLES[resolved.runner] ?? resolved.runner,
    testToken: attrs.cancellationToken,
    ctArg: `, cancellationToken: ${attrs.cancellationToken}`,
    ctOnlyArg: `cancellationToken: ${attrs.cancellationToken}`,
    nunitSingle: resolved.runner === 'nunit' && !layout.multi,
    selenium,
    testProjects: layout.projects.filter((p) => p.role !== 'framework').map(({ role, name, dir }) => ({ role, name, dir })),
    apiTestsDir: (layout.projects.find((p) => p.role === 'api') ?? { dir: layout.testsDir }).dir,
    testRun: web || api,
    browsers,
    attrs,
    packages,
    playwrightVersion: playwright?.version ?? '',
    playwright: usesPlaywright,
    playwrightWeb: has['playwright'] === true,
    // A built-in pattern applies while the project has the files its summary names: its appliesWhen (plan 10a, 3.18).
    patterns: (resolved.catalog.steps.find((s) => s.id === 'patterns')?.defaults ?? [])
      .filter((d) => defaultApplies(d, chosen, examples))
      .map(({ id, title, summary }) => ({ id, title, summary: { en: flat(summary.en), uk: flat(summary.uk) } })),
    ci: csCiOf({
      testsDir: layout.testsDir,
      tfm: `net${resolved.runtimeVersion}.0`,
      smokeFilter: attrs.smokeFilter,
      browsers,
      playwrightWeb: has['playwright'] === true,
      selenium,
      dotnetFormat: has['dotnet-format'] === true,
      allure: has['allure'] === true,
      nonfunctionalReports: resolved.options.some(({ option }) => (option.templates ?? []).includes(CS_REPORTS_FOLDER)),
    }),
    dockerTests: tags.has('docker'),
    infra: resolved.options.some(({ option }) => (option.templates ?? []).includes('infra-base')),
    cloudTests: tags.has('cloud'),
    gatedFilter: gated.map((c) => `${attrs.category}!=${c}`).join('&'),
    remotePlaywright: has['playwright'] === true && (has['playwright-server'] === true || cloudBrowsers),
    cloudBrowsers,
    clouds,
    allureDirs: csTestProjects(layout).map((p) => `${p.dir}/bin/Debug/net${resolved.runtimeVersion}.0/allure-results`),
    tools: reportToolsOf(resolved),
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
  if (resolved.structure !== 'single' && resolved.structure !== 'multi') {
    throw new Error(`The C# generator supports the single and multi structures only (got "${resolved.structure}").`);
  }
  const defaultEnv = project.environments[0];
  if (defaultEnv === undefined) throw new Error('Project has no environments.');

  let learn: TsLearnContext | null = null;
  const has = tsTemplateFlags(resolved);
  // The names and texts of the options as the selection shows them (textsWith, e.g. the Playwright adapter of the runner).
  const shown = displayProject(resolved);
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
    options: shown.options.map(({ option, variant, auto }) => ({
      id: option.id,
      step: option.step,
      name: option.name,
      version: variant.version,
      auto,
      packages: (variant.nuget ?? []).map((p) => `${p.id}@${p.version}`).join(' '),
    })),
    stepOptions: stepOptionNames(resolved),
    stack: shown.options.map(({ option, variant }) => ({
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
  const built = new Set(['global.json', 'Directory.Packages.props', cs.solution, ...cs.projects.map((p) => p.csproj)]);
  files.set('global.json', { content: buildGlobalJson(resolved.runtimeVersion) });
  files.set(cs.solution, { content: buildSlnx(cs) });

  const emit = (path: string, content: string, source: string): void => {
    if (built.has(path)) throw new Error(`Template "${source}" produces ${path}, which is built from the resolved options.`);
    if (files.has(path)) throw new Error(`Two templates produce "${path}" (the second is "${source}").`);
    files.set(path, path.endsWith('.sh') || path.startsWith('.githooks/') ? { content, mode: EXECUTABLE } : { content });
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
          const expanded = expand({ env, adr: adr?.file ?? '', tests: TESTS_MARK });
          const paths = expanded.startsWith(`${TESTS_MARK}/`)
            ? csRouteOf(cs, expanded.slice(TESTS_MARK.length + 1)).map((dir) => `${dir}${expanded.slice(TESTS_MARK.length)}`)
            : [expanded];
          for (const path of paths) {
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
    }
  };

  const deferred = (option: Option): boolean => option.step === LEARNING_STEP;
  const coreOwner = resolved.options.find(({ option }) => option.step === 'build')?.option.id ?? '';
  renderFolder(CS_CORE_FOLDER, 'every C# project', coreOwner);
  for (const { option } of resolved.options) {
    if (deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  // A project file copies the non-C# files of its project to the build output, so it is built after the templates.
  const serviceProtos = new Set(
    [...files].filter(([path, file]) => path.endsWith('.proto') && typeof file.content === 'string' && /^service\s/m.test(file.content)).map(([path]) => path),
  );
  const csprojInput = { layout: cs, packages: cs.packages, has, paths: [...files.keys()], runtimeVersion: resolved.runtimeVersion, serviceProtos };
  for (const [path, content] of buildCsprojs(csprojInput, resolved.runner)) {
    files.set(path, { content });
  }
  files.set('Directory.Packages.props', { content: buildPackagesProps(csReferencedPackages(csprojInput)) });
  if (resolved.options.some(({ option }) => deferred(option))) learn = learnContext(shown, producedBy);
  for (const { option } of resolved.options) {
    if (!deferred(option)) continue;
    for (const folder of option.templates ?? []) renderFolder(folder, `option "${option.id}"`, option.id);
  }
  return files;
}
