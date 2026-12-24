// Pure helpers of `runCsharpCombo` in harness/run-harness.mjs (plan 10a, section 5.3): the `expect` keys of a C# combo,
// the dotnet environment and commands, the JUnit reports of a run and the rule that fails a run.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { junitCounts, junitExecutedTests } from './python-combo.mjs';

/** `expect` keys a C# combo may use. */
export const CSHARP_EXPECT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax', 'fullRunExceedsSmoke', 'container', 'docker'];
const COUNT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax'];
const BOOLEAN_KEYS = ['fullRunExceedsSmoke', 'container', 'docker'];

/** Problems with the `expect` block of a C# combo; empty when it is absent or valid. */
export function csharpExpectProblems(expect) {
  if (expect === undefined) return [];
  if (typeof expect !== 'object' || expect === null || Array.isArray(expect)) return ['"expect" must be an object'];
  const problems = Object.keys(expect)
    .filter((k) => !CSHARP_EXPECT_KEYS.includes(k))
    .map((k) => `"expect" key "${k}" is not supported for C# combos (allowed: ${CSHARP_EXPECT_KEYS.join(', ')})`);
  for (const key of COUNT_KEYS) {
    if (key in expect && !(Number.isInteger(expect[key]) && expect[key] >= 0)) problems.push(`"expect.${key}" must be a non-negative integer`);
  }
  for (const key of BOOLEAN_KEYS) {
    if (key in expect && typeof expect[key] !== 'boolean') problems.push(`"expect.${key}" must be true or false`);
  }
  return problems;
}

/** The dotnet SDK of the harness: HARNESS_DOTNET (resolved by the caller), else `dotnet` on PATH. */
export function dotnetExecutable(env) {
  return env.HARNESS_DOTNET || 'dotnet';
}

/**
 * The environment of every dotnet command: no telemetry, banner or first-run experience, no XML docs unpacked, and the
 * shared packages folder of HARNESS_NUGET_PACKAGES when set (else NUGET_PACKAGES or ~/.nuget/packages as usual).
 */
export function dotnetEnvironment(env) {
  return {
    ...env,
    DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    DOTNET_NOLOGO: '1',
    DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
    NUGET_XMLDOC_MODE: 'skip',
    ...(env.HARNESS_NUGET_PACKAGES ? { NUGET_PACKAGES: env.HARNESS_NUGET_PACKAGES } : {}),
  };
}

/** The build arguments: `-warnaserror` always, so every analyzer finding of the generated code fails the combo (R-C28). */
export function dotnetBuildArgs() {
  return ['build', '--no-restore', '-warnaserror', '--disable-build-servers'];
}

/**
 * The arguments of one counted `dotnet test` run: `filter` (e.g. `Category=Smoke`) or none, the results (TRX and the
 * JUnit XML of the project's run settings) in `resultsDir`, and run settings overrides (`Playwright.BrowserName=firefox`)
 * after the double dash.
 */
export function dotnetTestArgs({ filter, resultsDir, settings = [] }) {
  return [
    'test', '--no-build', '--disable-build-servers',
    ...(filter ? ['--filter', filter] : []),
    '--results-directory', resultsDir,
    ...(settings.length > 0 ? ['--', ...settings] : []),
  ];
}

/**
 * Why a dotnet command failed, or undefined: any exit code but 0 fails, including -1 (a test host that aborted; Windows
 * reports it as 4294967295), and a command that did not start.
 */
export function dotnetExitProblem(outcome, run) {
  if (outcome.error) return `${run}: ${outcome.error instanceof Error ? outcome.error.message : outcome.error}`;
  if (outcome.code === 0) return undefined;
  const code = outcome.code === 4294967295 ? -1 : outcome.code;
  return `exit code ${code} (${run})`;
}

/** The JUnit XML files (`*.junit.xml`) of a results directory, sorted. */
export function junitReportsIn(dir, list = (d) => readdirSync(d)) {
  let names;
  try {
    names = list(dir);
  } catch {
    return [];
  }
  return names.filter((n) => n.endsWith('.junit.xml')).sort().map((n) => join(dir, n));
}

const EMPTY_TESTSUITES = /^\s*(<\?xml[^>]*\?>\s*)?<testsuites\b[^>]*\/>\s*$/;

/**
 * The executed tests of a run (tests minus skipped, summed over its JUnit reports, `reports`: their texts); throws on a
 * malformed report. VSTest exits with 0 when a filter matches no test, so a run without a report or with no test counts
 * 0, and `nodeCountProblem` fails it unless the combo expects none (`smokeTestsMax: 0`). The JUnit logger writes an empty
 * `<testsuites />` when no test ran; it counts 0 as well.
 */
export function csharpExecutedTests(reports) {
  let executed = 0;
  for (const xml of reports) {
    if (EMPTY_TESTSUITES.test(xml)) continue;
    executed += junitExecutedTests(junitCounts(xml));
  }
  return executed;
}

/** The target framework (`net10.0`) of Directory.Build.props, or undefined. */
export function targetFrameworkOf(props) {
  return /<TargetFramework>([^<]+)<\/TargetFramework>/.exec(props)?.[1]?.trim();
}

/** The project-relative folders of the test projects: the folders under tests/ with a *.csproj. */
export function testProjectDirs(projectDir, list = (d) => readdirSync(d, { withFileTypes: true })) {
  let entries;
  try {
    entries = list(join(projectDir, 'tests'));
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => `tests/${e.name}`)
    .filter((dir) => {
      try {
        return list(join(projectDir, dir)).some((f) => !f.isDirectory() && f.name.endsWith('.csproj'));
      } catch {
        return false;
      }
    })
    .sort();
}

/**
 * The `dotnet test --filter` of the smoke tests (plan 10b): MSTest's `[TestCategory("Smoke")]` is the property
 * TestCategory, NUnit's `[Category]` and xUnit's `[Trait("Category", ...)]` the property Category.
 */
export function csharpSmokeFilter(choices) {
  return (choices?.runner ?? []).includes('mstest') ? 'TestCategory=Smoke' : 'Category=Smoke';
}

/**
 * The counted run of the Docker tests (plan 10d, R-C252): NUnit's explicit `[Category("Docker")]` tests run under a
 * filter that names their category; xUnit v3's explicit tests also need `xUnit.Explicit=on`; MSTest's `[DockerRun]`
 * ignores them unless RUN_DOCKER_TESTS is 1.
 */
export function csharpDockerRun(choices) {
  const runner = choices?.runner ?? [];
  if (runner.includes('mstest')) return { filter: 'TestCategory=Docker', settings: [], env: { RUN_DOCKER_TESTS: '1' } };
  if (runner.includes('xunit-v3')) return { filter: 'Category=Docker', settings: ['xUnit.Explicit=on'], env: {} };
  return { filter: 'Category=Docker', settings: [], env: {} };
}

/**
 * The `dotnet test --filter` of the full run (R-C256): with Testcontainers the Docker category is left out by name.
 * JunitXml.TestLogger writes xUnit v3's explicit tests that did not run as plain test cases, without `<skipped>`, so an
 * unfiltered full run would count them as executed; NUnit's explicit tests and MSTest's ignored ones are excluded
 * either way. Undefined without Testcontainers (the full run stays unfiltered).
 */
export function csharpFullFilter(choices) {
  if (!(choices?.db ?? []).includes('testcontainers')) return undefined;
  return (choices?.runner ?? []).includes('mstest') ? 'TestCategory!=Docker' : 'Category!=Docker';
}
/** The web tests drive the browser through Selenium WebDriver (plan 10b). */
export function usesSelenium(choices) {
  return (choices?.web ?? []).includes('selenium');
}

/**
 * The BROWSER of the main runs of a Selenium combo (the variable DriverFactory reads): BROWSER when set, else the
 * installed browser of PW_CHANNEL (msedge: edge, chrome: chrome), else undefined (DriverFactory's default, the first
 * browser of the browsers step).
 */
export function seleniumBrowser(env) {
  if (env.BROWSER) return env.BROWSER;
  return { msedge: 'edge', chrome: 'chrome' }[env.PW_CHANNEL ?? ''];
}

/**
 * The Playwright browsers the harness installs for the browser runs of a combo (firefox, webkit: the browsers step's
 * choices without an installed channel). They are downloaded only on CI (CI=true) or with HARNESS_PLAYWRIGHT_INSTALL=1;
 * elsewhere the runs are skipped with a note: a developer machine runs the installed Edge only. A Selenium combo runs
 * Firefox (BROWSER=firefox) under the same rule: Selenium Manager downloads it when it is not installed.
 */
export function csharpBrowserRuns(choices) {
  const names = { firefox: 'firefox', webkit: 'webkit' };
  return (choices?.browsers ?? []).filter((id) => id in names).map((id) => names[id]);
}

export function playwrightDownloadsAllowed(env) {
  return env.CI === 'true' || env.HARNESS_PLAYWRIGHT_INSTALL === '1';
}

/**
 * Where the Firefox and WebKit runs find their downloaded browsers: HARNESS_PLAYWRIGHT_BROWSERS when set (CI caches the
 * C# browsers there, apart from the other languages), else `fallback`, the combo's own folder removed after its run.
 */
export function downloadedBrowsersPath(env, fallback) {
  return env.HARNESS_PLAYWRIGHT_BROWSERS || fallback;
}

/** The `pwsh` arguments that install `browsers` with the project's playwright.ps1 (into PLAYWRIGHT_BROWSERS_PATH). */
export function playwrightInstallArgs(script, browsers) {
  return ['-NoProfile', '-File', script, 'install', ...browsers];
}
