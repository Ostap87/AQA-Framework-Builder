/**
 * The C# (.NET) generator (plans 10a, 10b and 10g): a `ResolvedProject` of the C# catalog plus the `templates/csharp` tree
 * → the files of the generated solution (NUnit, xUnit v3 or MSTest; Playwright for .NET, Selenium or Atata; classic tests
 * or Reqnroll scenarios; Appium for mobile; `single`: one test project, `multi`: a framework library and test projects,
 * `layout.ts`).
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
import { csLayoutOf, csReqnrollReplaces, csRouteOf, csTestProjects } from './layout.ts';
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
  // Atata drives the browser through Selenium WebDriver too (the shared DriverFactory).
  const selenium = resolved.options.some(({ option }) => option.id === 'selenium' || option.id === 'atata');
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

/** A SQL driver of the db step (plan 10d) as the database code, the tests and the README name it. */
export interface CsSqlDriver {
  /** The option id, also the provider name of the settings and the tests (`postgresql`). */
  id: string;
  title: string;
  /** A database server (every driver but SQLite): tested in a container or against a configured database. */
  server: boolean;
}

/**
 * The Docker image of a Testcontainers module (R-C262, R-C263): its tag, the digest of the tag that pins it (an image
 * index, or the manifest of a single-architecture image such as SQL Server, which is linux/amd64 only; from
 * `docker buildx imagetools inspect <tag>`), and the licence of the database server inside, which the README lists.
 */
export interface CsDbImage {
  /** The provider name (`postgresql`, `mongodb`, `redis`). */
  id: string;
  title: string;
  tag: string;
  digest: string;
  /** `tag@digest`, what `Db/DbContainers.cs` pulls. */
  ref: string;
  license: string;
  /** The server's licence is not OSI-approved (SQL Server, Oracle Database Free, MongoDB). */
  nonOsi: boolean;
}

const DB_IMAGES: Omit<CsDbImage, 'ref'>[] = [
  {
    id: 'postgresql',
    title: 'PostgreSQL',
    tag: 'postgres:17-alpine',
    digest: 'sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325',
    license: 'PostgreSQL License',
    nonOsi: false,
  },
  {
    id: 'mysql',
    title: 'MySQL',
    tag: 'mysql:8.4',
    digest: 'sha256:40cbe63f35f4ebcf8261d4bf3eceabce8a7d0043fef38b36315206a0c91a60ea',
    license: 'GPL-2.0 (MySQL Community Server)',
    nonOsi: false,
  },
  {
    id: 'mariadb',
    title: 'MariaDB',
    tag: 'mariadb:11.4',
    digest: 'sha256:a106fece95d9c406df814614fb6c7922df0687a04b38810c794223e12758eca0',
    license: 'GPL-2.0',
    nonOsi: false,
  },
  {
    id: 'mssql',
    title: 'SQL Server',
    tag: 'mcr.microsoft.com/mssql/server:2022-latest',
    digest: 'sha256:aa8b3d8c1fcfbc2613c30c9f47df4cdb83cca7d1af3793809be23d9268dc8aff',
    license: 'SQL Server Developer Edition license terms (development and tests only)',
    nonOsi: true,
  },
  {
    id: 'oracle',
    title: 'Oracle Database Free',
    tag: 'gvenzl/oracle-free:23-slim-faststart',
    digest: 'sha256:cebd977833411a42170777d8e9ccf616a028a2bb137ae96498354ab6c7510268',
    license: 'Oracle Free Use Terms and Conditions',
    nonOsi: true,
  },
  {
    id: 'mongodb',
    title: 'MongoDB',
    tag: 'mongo:8.0',
    digest: 'sha256:409c6c0c62512e19f2b24460e17d5114ed147d555ef4b782d72c902cb816c81c',
    license: 'Server Side Public License v1 (SSPL-1.0)',
    nonOsi: true,
  },
  {
    id: 'redis',
    title: 'Valkey (Redis-compatible)',
    tag: 'valkey/valkey:8-alpine',
    digest: 'sha256:082126f460d612af52b7266ca1b20e870a2f03487c680fabd1d6c053f6d2d6b1',
    license: 'BSD-3-Clause',
    nonOsi: false,
  },
];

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
   * names, and the big images (Oracle Database, SQL Server). */
  providerList: string;
  accessTitle: string;
  serverTitle: string;
  bigImageTitle: string;
  /** The images of the Testcontainers runs (servers first, then MongoDB and Redis), whether or not Testcontainers is chosen. */
  images: CsDbImage[];
  /** `Db/DbContainers.cs`: the pinned reference (`tag@digest`) of each image by provider name. */
  imageRef: Record<string, string>;
  /** The README marks these images: their server is not under an OSI-approved licence. */
  nonOsiImages: CsDbImage[];
  /**
   * The `dotnet test --filter` of the full run of the generated CI with Testcontainers (R-C265, R-C277): the Docker
   * category left out by name (`TestCategory!=Docker` with MSTest), the same as `gatedFilter`. Empty without
   * Testcontainers, and with Cloud tests too: a filter of the command line replaces the one of Directory.Build.props,
   * which leaves both categories out.
   */
  fullFilter: string;
  /**
   * The run hooks file (`Support/TestRunHooks.cs`) of the test project with the database tests: with MSTest only that
   * project's [AssemblyCleanup] removes the containers (R-C267).
   */
  hooksFile: string;
  /** `Db/DbContainers.cs` of the project: the docker job of the CI reads the images to pull from it. */
  containersFile: string;
  /**
   * The command of the Docker run (R-C100, R-C274): the tests of the category `Docker`, which Directory.Build.props
   * leaves out of a run without a filter.
   */
  dockerRun: string;
}

const SQL_DRIVERS: CsSqlDriver[] = [
  { id: 'postgresql', title: 'PostgreSQL', server: true },
  { id: 'mysql', title: 'MySQL', server: true },
  { id: 'mariadb', title: 'MariaDB', server: true },
  { id: 'mssql', title: 'SQL Server', server: true },
  { id: 'oracle', title: 'Oracle Database', server: true },
  { id: 'sqlite', title: 'SQLite', server: false },
];
const DB_ACCESS = ['ado-net', 'dapper', 'ef-core'];
const DB_ACCESS_TITLES: Record<string, string> = {
  'ado-net': 'ADO.NET',
  dapper: 'Dapper',
  'ef-core': 'Entity Framework Core',
};

/** The database step brings Docker tests (`taggedRuns: [docker]` of the catalog): the containers of Testcontainers. */
const hasDbDockerTests = (resolved: ResolvedProject): boolean =>
  resolved.options.some(({ option, variant }) => option.step === 'db' && variant.taggedRuns?.includes('docker') === true);

export function csDbOf(resolved: ResolvedProject, attrs: CsRunnerAttrs, apiTestsDir: string, codeDir: string, gated: readonly string[]): CsDb {
  const chosen = new Set(resolved.options.filter(({ option }) => option.step === 'db').map(({ option }) => option.id));
  const drivers = SQL_DRIVERS.filter((d) => chosen.has(d.id));
  const servers = drivers.filter((d) => d.server);
  const access = DB_ACCESS.filter((id) => chosen.has(id));
  const pinned: CsDbImage[] = DB_IMAGES.filter((image) => chosen.has(image.id)).map((image) => ({
    ...image,
    ref: `${image.tag}@${image.digest}`,
  }));
  return {
    sql: drivers.length > 0,
    drivers,
    servers,
    defaultProvider: (servers[0] ?? drivers[0])?.id ?? '',
    access,
    providerList: joinTitles(drivers.map((d) => `\`${d.id}\``)),
    accessTitle: joinTitles(access.map((id) => DB_ACCESS_TITLES[id] ?? id)),
    serverTitle: joinTitles(servers.map((d) => d.title)),
    bigImageTitle: joinTitles(servers.filter((d) => d.id === 'oracle' || d.id === 'mssql').map((d) => d.title)),
    images: pinned,
    imageRef: Object.fromEntries(pinned.map((image) => [image.id, image.ref])),
    nonOsiImages: pinned.filter((image) => image.nonOsi),
    fullFilter: hasDbDockerTests(resolved) && gated.length === 1 ? `${attrs.category}!=${gated[0]}` : '',
    containersFile: `${codeDir}/Db/DbContainers.cs`,
    hooksFile: `${apiTestsDir}/Support/TestRunHooks.cs`,
    dockerRun: `dotnet test --filter ${attrs.category}=Docker`,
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
   * NUnit with `single` (without Reqnroll): the run hooks are NUnit's own set-up fixture `TestRun` (plan 10a); otherwise
   * `TestRun` is a static class and every test project calls it from `Support/TestRunHooks.cs` (Reqnroll:
   * `Hooks/TestRunHooks.cs`).
   */
  nunitSingle: boolean;
  /**
   * The web tests drive the browser through Selenium WebDriver (`DriverFactory`) instead of Playwright: the `selenium`
   * option, or Atata on top of it.
   */
  selenium: boolean;
  /** Atata drives the web tests (page objects with controls, an `AtataContext` per test; plan 10g). */
  atata: boolean;
  /**
   * BDD with Reqnroll (plan 10g): Gherkin features, step definitions and hooks instead of the test classes; the run starts
   * in `Hooks/TestRunHooks.cs` and the browser of a scenario in `Hooks/BrowserHooks.cs`.
   */
  reqnroll: boolean;
  /** Reqnroll resolves the step classes through Microsoft.Extensions.DependencyInjection (`Hooks/Dependencies.cs`). */
  reqnrollDi: boolean;
  /** The mobile step (Appium): `Mobile/` of the framework and the mobile tests. */
  mobile: boolean;
  /** The generated mobile test classes: the examples without Reqnroll, whose projects have no mobile scenario. */
  mobileTests: boolean;
  /** A device cloud capability preset (BrowserStack or Sauce Labs) is chosen. */
  mobileCloud: boolean;
  /**
   * The `BROWSER` variable picks the browser of a run (Selenium's DriverFactory, or the Playwright browser of the Reqnroll
   * hooks), so the CI sets it per browser.
   */
  browserEnv: boolean;
  /**
   * Playwright's test adapter reads the browser from the run settings (`<Playwright>` of `.runsettings`, PW_CHANNEL in
   * `Directory.Build.props`): Playwright without Reqnroll, whose hooks read the variables themselves.
   */
  playwrightSettings: boolean;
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
  /** The databases of the db step (plan 10d). */
  db: CsDb;
  /** The commands of the CI templates other than GitHub Actions. */
  ci: CsCi;
  /**
   * Plan 10h (R-C100): the example tests that start containers (category `Docker`, the `docker` tagged run of the
   * catalog), or the containers of the db step for tests of your own, and those that need a cloud account (category
   * `Cloud`, the `cloud` tagged run).
   */
  dockerTests: boolean;
  /** Docker tests of the other steps (`DockerRuntime.TimeLimit`), next to or without those of the db step. */
  otherDockerTests: boolean;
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
  const atata = has['atata'] === true;
  const selenium = has['selenium'] === true || atata;
  const reqnroll = has['reqnroll'] === true;
  const browserEnv = selenium || (reqnroll && has['playwright'] === true);
  const chosen = resolved.options.map(({ option }) => option.id);
  const retries = options.retries ?? (has['retries'] === true ? CS_RETRIES : 0);
  const flaky = has['playwright'] === true ? 'playwright' : selenium ? 'selenium' : usesPlaywright ? 'playwright' : 'other';
  const browsers = csBrowsersOf(resolved);
  const attrs = runnerAttrsOf(resolved.runner, retries, flaky);
  const tags = new Set(examples ? taggedRunsOf(resolved) : []);
  // With Testcontainers the category is gated without examples too: the project has the containers for its own tests.
  const dockerTests = tags.has('docker') || hasDbDockerTests(resolved);
  const gated = [dockerTests ? 'Docker' : '', tags.has('cloud') ? 'Cloud' : ''].filter((c) => c !== '');
  const clouds = Object.entries(CS_CLOUD_BROWSERS).filter(([id]) => has[id] === true).map(([, cloud]) => cloud);
  const cloudBrowsers = clouds.length > 0;
  const apiTestsDir = (layout.projects.find((p) => p.role === 'api') ?? { dir: layout.testsDir }).dir;
  const db = csDbOf(resolved, attrs, apiTestsDir, layout.frameworkDir, gated);
  return {
    ...layout,
    tfm: `net${resolved.runtimeVersion}.0`,
    sdkVersion: `${resolved.runtimeVersion}.0.100`,
    sdkImage: sdkImageOf(resolved.runtimeVersion),
    imageName: `${resolved.project.artifactId.replace(/-+$/, '')}-tests`,
    demoSut: examples && (web || api),
    // The end-to-end test creates its user with UsersClient (RestSharp) or, next to Playwright, PlaywrightUsersClient (R-C62).
    // Reqnroll has features instead of the test classes.
    e2e: examples && web && !reqnroll && (has['restsharp'] === true || (has['playwright'] === true && has['playwright-api'] === true)),
    nunit: resolved.runner === 'nunit',
    xunit: resolved.runner === 'xunit-v3',
    mstest: resolved.runner === 'mstest',
    runnerTitle: RUNNER_TITLES[resolved.runner] ?? resolved.runner,
    testToken: attrs.cancellationToken,
    ctArg: `, cancellationToken: ${attrs.cancellationToken}`,
    ctOnlyArg: `cancellationToken: ${attrs.cancellationToken}`,
    nunitSingle: resolved.runner === 'nunit' && !layout.multi && !reqnroll,
    selenium,
    atata,
    reqnroll,
    reqnrollDi: has['reqnroll-di'] === true,
    mobile: has['mobile'] === true,
    mobileTests: has['mobile'] === true && examples && !reqnroll,
    mobileCloud: has['browserstack'] === true || has['sauce-labs'] === true,
    browserEnv,
    playwrightSettings: usesPlaywright && !reqnroll,
    testProjects: layout.projects.filter((p) => p.role !== 'framework').map(({ role, name, dir }) => ({ role, name, dir })),
    apiTestsDir,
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
    db,
    ci: csCiOf({
      testsDir: layout.testsDir,
      tfm: `net${resolved.runtimeVersion}.0`,
      smokeFilter: attrs.smokeFilter,
      fullFilter: db.fullFilter,
      browsers,
      playwrightWeb: has['playwright'] === true,
      selenium,
      browserEnv,
      runSettings: has['playwright'] === true && !reqnroll,
      dotnetFormat: has['dotnet-format'] === true,
      allure: has['allure'] === true || has['allure-reqnroll'] === true,
      nonfunctionalReports: resolved.options.some(({ option }) => (option.templates ?? []).includes(CS_REPORTS_FOLDER)),
    }),
    dockerTests,
    otherDockerTests: examples && resolved.options.some(({ option, variant }) => option.step !== 'db' && variant.taggedRuns?.includes('docker') === true),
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
          const inTests = expanded.startsWith(`${TESTS_MARK}/`);
          if (inTests && cs.reqnroll && csReqnrollReplaces(expanded.slice(TESTS_MARK.length + 1))) continue;
          const paths = inTests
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
