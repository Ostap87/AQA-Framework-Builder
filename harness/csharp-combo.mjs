// Pure helpers of `runCsharpCombo` in harness/run-harness.mjs (plan 10a, section 5.3): the `expect` keys of a C# combo,
// the dotnet environment and commands, the JUnit reports of a run and the rule that fails a run.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { junitCounts, junitExecutedTests } from './python-combo.mjs';

/** `expect` keys a C# combo may use. */
export const CSHARP_EXPECT_KEYS = [
  'smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax', 'fullRunExceedsSmoke', 'container', 'docker', 'dockerTests',
];
const COUNT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax', 'dockerTests'];
const BOOLEAN_KEYS = ['fullRunExceedsSmoke', 'container', 'docker'];

/**
 * Problems with the `expect` block of a C# combo; empty when it is absent or valid. The `choices` of the combo make
 * `dockerTests` required with Testcontainers.
 */
export function csharpExpectProblems(expect, choices = undefined) {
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
  // The Docker run counts exactly with `dockerTests` (10d-int expert), else it needs one test (plan 10h).
  if ('dockerTests' in expect && expect.docker !== true) problems.push('"expect.dockerTests" needs "expect.docker": true');
  if (expect.docker === true && !('dockerTests' in expect) && (choices?.db ?? []).includes('testcontainers')) {
    problems.push('"expect.docker" needs the exact count "expect.dockerTests" with testcontainers');
  }
  return problems;
}

/** The dotnet SDK of the harness: HARNESS_DOTNET (resolved by the caller), else `dotnet` on PATH. */
export function dotnetExecutable(env) {
  return env.HARNESS_DOTNET || 'dotnet';
}

const REPORTER_VARIABLE = /^(RP|REPORTPORTAL|QASE|ALLURE)_/i;

/**
 * The environment of every dotnet command: no telemetry, banner or first-run experience, no XML docs unpacked, and the
 * shared packages folder of HARNESS_NUGET_PACKAGES when set (else NUGET_PACKAGES or ~/.nuget/packages as usual). The
 * reporter variables of the developer's shell (RP_*, REPORTPORTAL_*, QASE_*, ALLURE_*, in any case, RP__Server__Url
 * too) are dropped, so no run sends results to a real server; Snapshooter runs in strict mode, as in CI (a missing
 * snapshot fails instead of being written).
 */
export function dotnetEnvironment(env) {
  return {
    ...Object.fromEntries(Object.entries(env).filter(([key]) => !REPORTER_VARIABLE.test(key))),
    SNAPSHOOTER_STRICT_MODE: 'true',
    DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    DOTNET_NOLOGO: '1',
    DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
    NUGET_XMLDOC_MODE: 'skip',
    ...(env.HARNESS_NUGET_PACKAGES ? { NUGET_PACKAGES: env.HARNESS_NUGET_PACKAGES } : {}),
  };
}

const REGISTRY_ENVIRONMENTS = [
  'HKCU\\Environment',
  'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
];

/**
 * Why the tests of a project with ReportPortal must not run on this computer, or undefined: ReportPortal.Shared also
 * reads the user and machine variables of Windows from the registry, which dotnetEnvironment cannot drop. They override
 * ReportPortal.json, so any run could send results to the server they name. Only the names are reported, never the values.
 */
export function reportPortalRegistryProblem(
  platform = process.platform,
  query = (key) => execFileSync('reg', ['query', key], { encoding: 'utf8', windowsHide: true }),
) {
  if (platform !== 'win32') return undefined;
  const names = [];
  for (const key of REGISTRY_ENVIRONMENTS) {
    let output;
    try {
      output = query(key);
    } catch {
      return `the Windows variables of ${key} cannot be read, so the test runs could reach a real ReportPortal server`;
    }
    for (const [, name] of output.matchAll(/^\s+(\S+)\s+REG_\w+/gm)) if (/^(RP|REPORTPORTAL)_/i.test(name)) names.push(name);
  }
  if (names.length === 0) return undefined;
  return `the Windows user or machine variables ${names.join(', ')} could send the test runs to a real ReportPortal server: remove them first`;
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

/**
 * Why the ReportPortal load check failed, or undefined (plan 10e, R-C304). `log` is the output of a smoke run with
 * RP_ENABLED=true and no RP_SERVER_URL, which must name the missing Server:Url:
 * - `nunit` (ReportPortal.NUnit): the run must stop because ReportPortalListener cannot build its client, with exit code
 *   1 (VSTest reports the failed run) or -1 (an aborted test host, 4294967295 on Windows).
 * - the other runners (ReportPortal.VSTest.TestLogger, R-C301): VSTest catches the error of the logger, so the run must
 *   pass, and the logger must have printed it.
 * Any other outcome (a time-out, a build or test failure, no message) is a problem.
 */
export function reportPortalLoadProblem(outcome, log, runner = 'nunit') {
  if (outcome.error) return `the run with RP_ENABLED=true did not finish: ${outcome.error instanceof Error ? outcome.error.message : outcome.error}`;
  const noServerUrl = /Property 'Server:Url' not found/.test(log);
  if (runner !== 'nunit') {
    if (outcome.code !== 0) return `the run with RP_ENABLED=true and no RP_SERVER_URL failed with exit code ${outcome.code}: the logger must not fail the tests`;
    if (!noServerUrl || !/ReportPortalLogger/.test(log)) return 'ReportPortal.VSTest.TestLogger did not load: the smoke run with RP_ENABLED=true and no RP_SERVER_URL printed no Server:Url error';
    return undefined;
  }
  if (outcome.code === 0) return 'ReportPortal.NUnit did not load: the smoke run with RP_ENABLED=true and no RP_SERVER_URL passed';
  const code = outcome.code === 4294967295 ? -1 : outcome.code;
  const missingUrl = noServerUrl && /ReportPortalListener/.test(log);
  if (![1, -1].includes(code) || !missingUrl) {
    return `the run with RP_ENABLED=true and no RP_SERVER_URL failed with exit code ${code} but not because ReportPortalListener found no Server:Url`;
  }
  return undefined;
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
  return csharpCategoryFilter(choices, 'Smoke');
}

/** The `dotnet test --filter` of the tests of one category (Smoke, or Docker of plan 10h) for the runner of `choices`. */
export function csharpCategoryFilter(choices, category) {
  return `${(choices?.runner ?? []).includes('mstest') ? 'TestCategory' : 'Category'}=${category}`;
}

/**
 * The categories Directory.Build.props leaves out of a `dotnet test` without `--filter` (plan 10h, R-C100): the
 * `!=` terms of its VSTestTestCaseFilter (Docker, Cloud), none without one.
 */
export function csharpGatedCategories(props) {
  const filter = /<VSTestTestCaseFilter>([^<]*)<\/VSTestTestCaseFilter>/.exec(props)?.[1] ?? '';
  return [...filter.replaceAll('&amp;', '&').matchAll(/!=(\w+)/g)].map((m) => m[1]);
}

/**
 * The `dotnet test --filter` of the full run (R-C256, R-C277), the one of the generated CI: with Testcontainers the Docker
 * category is left out by name when it is the only gated one (`gated`: csharpGatedCategories). Undefined otherwise: the
 * filter of Directory.Build.props holds.
 */
export function csharpFullFilter(choices, gated) {
  if (!(choices?.db ?? []).includes('testcontainers') || gated.length !== 1) return undefined;
  return csharpCategoryFilter(choices, gated[0]).replace('=', '!=');
}

/**
 * Why the unfiltered run of a Testcontainers combo (what a plain `dotnet test` does) counted wrong, or undefined: it must
 * execute what the full run executed, so Directory.Build.props and the filter of the CI leave the same tests out.
 */
export function csharpUnfilteredRunProblem({ executed, full }) {
  return executed === full ? undefined : `the unfiltered run executed ${executed} tests, expected ${full} (the full run's)`;
}

/** The `docker info` arguments that print the Docker daemon's clock (RFC 3339 with nanoseconds). */
export const DOCKER_SYSTEM_TIME_ARGS = ['info', '--format', '{{.SystemTime}}'];

/**
 * Starts a container that does not exist (R-C285), before the harness reads the daemon's clock or its events: Docker
 * Desktop pauses an idle engine, and then answers `docker info` with the time of the pause and leaves `docker events`
 * without an answer. A request to start a container resumes the engine; the expected answer is "No such container".
 */
export const DOCKER_WAKE_ARGS = ['start', 'aqa-framework-builder-harness-no-such-container'];

/** Unix seconds of the `docker info` SystemTime `text`, or undefined when it is not one. */
export function dockerSystemSeconds(text) {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?(Z|[+-]\d\d:\d\d)$/.exec(String(text ?? '').trim());
  if (!match) return undefined;
  const millis = Date.parse(`${match[1]}${match[2]}`);
  return Number.isNaN(millis) ? undefined : Math.floor(millis / 1000);
}

/**
 * The `docker events` arguments that list the IDs of the Testcontainers containers (label org.testcontainers=true)
 * created between `since` and `until` (Unix seconds of the daemon's clock, R-C270: the command waits until the daemon's
 * clock passes `until`). Docker 29 has the ID of an event under `Actor` only.
 */
export function testcontainersCreatedArgs(since, until) {
  return [
    'events', '--since', String(since), '--until', String(until),
    '--filter', 'type=container', '--filter', 'event=create', '--filter', 'label=org.testcontainers=true',
    '--format', '{{.Actor.ID}}',
  ];
}

/** The web tests drive the browser through Selenium WebDriver (plan 10b): Selenium itself or Atata on it (plan 10g). */
export function usesSelenium(choices) {
  const web = choices?.web ?? [];
  return web.includes('selenium') || web.includes('atata');
}

/** BDD with Reqnroll (plan 10g): its Playwright hooks read the browser from BROWSER, not from the run settings. */
export function usesReqnroll(choices) {
  return (choices?.approach ?? []).includes('reqnroll');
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

/**
 * Review 10g item 9 (R-C191): a Selenium or Atata combo with Chrome in the browsers step also runs its smoke tests with
 * BROWSER=chrome when the main runs use another browser (Edge, from PW_CHANNEL=msedge). It needs Chrome itself: an
 * installed one (`chromeInstalled`) or, on CI or with HARNESS_PLAYWRIGHT_INSTALL=1, the one Selenium Manager downloads.
 */
export function seleniumChromeRun(choices, mainBrowser) {
  return usesSelenium(choices) && (choices?.browsers ?? []).includes('chrome') && mainBrowser !== 'chrome';
}

/** Whether Google Chrome is installed where Selenium Manager looks for it first (`exists`: a file check). */
export function chromeInstalled(platform, env, exists) {
  const paths = {
    win32: [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
      .filter(Boolean)
      .map((root) => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome'],
  }[platform] ?? [];
  return paths.some((path) => exists(path));
}

/**
 * Review 10g item 4 (R-C187): the failure-evidence check of a Reqnroll web combo with the examples. The harness adds
 * EVIDENCE_CHECK_FEATURE next to Features/Login.feature, rebuilds, runs only its tag (outside the counted runs) and
 * expects both rows to fail, each with its own evidence files in `folder` (relative to the test project) and attached
 * to its result in the TRX report. Undefined for a combo without Reqnroll or without a web engine.
 */
export function reqnrollEvidenceCheck(choices, tfm) {
  const web = choices?.web ?? [];
  if (!usesReqnroll(choices) || web.length === 0) return undefined;
  const playwright = web.includes('playwright');
  return {
    filter: (choices?.runner ?? []).includes('mstest') ? 'TestCategory=EvidenceCheck' : 'Category=EvidenceCheck',
    folder: join('bin', 'Debug', tfm, playwright ? 'playwright-traces' : 'screenshots'),
    extensions: playwright ? ['.png', '.zip'] : ['.png', '.html'],
    rows: EVIDENCE_CHECK_ROWS,
  };
}

const EVIDENCE_CHECK_ROWS = 2;

/** The feature of the evidence check: one Scenario Outline (one title) whose rows fail on purpose. */
export const EVIDENCE_CHECK_FEATURE = `@Web @EvidenceCheck
Feature: Harness evidence check
  Both rows fail on purpose: each must keep its own evidence files.

  Scenario Outline: A failed scenario keeps its evidence
    When a new user logs in with an empty password
    Then the message is "<message>"

    Examples:
      | message                |
      | not the message, row 1 |
      | not the message, row 2 |
`;

/**
 * Why the evidence check failed, or undefined. `files`: the file names in the evidence folder after the run; `failed`:
 * the failed tests of its JUnit reports; `attached`: the result files of each failed result of its TRX reports (review
 * 10g r2 NB3, R-C202: every failed row must carry its own file of each kind, not just enough files in total).
 */
export function evidenceCheckProblem(check, { files, failed, attached }) {
  if (failed !== check.rows) return `the evidence check failed ${failed} tests, expected its ${check.rows} rows`;
  for (const extension of check.extensions) {
    const kept = new Set(files.filter((file) => file.endsWith(extension))).size;
    if (kept !== check.rows) return `the evidence check kept ${kept} ${extension} files, expected one per failed row (${check.rows})`;
  }
  if (attached.length !== check.rows) {
    return `the evidence check found ${attached.length} failed results in the TRX reports, expected ${check.rows}`;
  }
  for (const [index, row] of attached.entries()) {
    const missing = check.extensions.filter((extension) => !row.some((file) => file.endsWith(extension)));
    if (missing.length > 0) return `the evidence check: failed row ${index + 1} has no ${missing.join(' + ')} attached in the TRX`;
  }
  return undefined;
}

/**
 * Plan v3 (R-C375): the secret check of a combo with Allure.Reqnroll. The harness adds SECRET_CHECK_FEATURE and
 * SECRET_CHECK_STEPS, runs only their tag (its row must fail) with `variable` set to a secret, and reads the Allure
 * results: no secret may be in `published`, and nothing may stay in `raw` (relative to the test project). Undefined
 * without Allure.Reqnroll.
 */
export function allureSecretCheck(choices, tfm) {
  if (!(choices?.reports ?? []).includes('allure-reqnroll')) return undefined;
  return {
    filter: csharpCategoryFilter(choices, 'SecretCheck'),
    published: join('bin', 'Debug', tfm, 'allure-results'),
    raw: join('bin', 'Debug', tfm, 'allure-raw'),
    variable: 'HARNESS_CHECK_PASSWORD',
    secrets: ['harness-table-4711', 'harness-example-4712', 'harness-json-4714', 'harness-variable-4713'],
  };
}

/** The feature of the secret check: a secret in a table, a doc string, an example, a step text and an error. */
export const SECRET_CHECK_FEATURE = `@SecretCheck
Feature: Harness secret check
  The scenario fails on purpose, with a secret in every place Allure reports.

  Scenario Outline: A failed scenario tells no secret
    Given a table with a secret
      | user | password           |
      | ada  | harness-table-4711 |
    And a note with a secret
      """
      The note repeats harness-table-4711.
      {"access_token": "harness-json-4714"}
      """
    When a step gets "<password>" and fails

    Examples:
      | password             |
      | harness-example-4712 |
`;

/** The step definitions of SECRET_CHECK_FEATURE; the error repeats the example and the variable of allureSecretCheck. */
export const SECRET_CHECK_STEPS = `using Reqnroll;

namespace HarnessSecretCheck;

[Binding]
public sealed class HarnessSecretCheckSteps
{
    [Given("a table with a secret")]
    public static void Table(Table table) => ArgumentNullException.ThrowIfNull(table);

    [Given("a note with a secret")]
    public static void Note(string note) => ArgumentNullException.ThrowIfNull(note);

    [When("a step gets {string} and fails")]
    public static void Fail(string value) =>
        throw new InvalidOperationException($"{value} and {Environment.GetEnvironmentVariable("HARNESS_CHECK_PASSWORD")}");
}
`;

/**
 * Why the secret check failed, or undefined. `files`: the published Allure results by name (their texts); `raw`: the
 * file names left in the raw folder. The masks must be there too: a result without the table, the example or the error
 * would hold no secret either.
 */
export function allureSecretProblem(check, { files, raw }) {
  if (raw.length > 0) return `the secret check left ${raw.length} files in allure-raw`;
  const names = Object.keys(files);
  const results = names.filter((name) => name.endsWith('-result.json'));
  if (results.length !== 1) return `the secret check published ${results.length} Allure results, expected 1`;
  for (const [index, secret] of check.secrets.entries()) {
    const leaks = names.filter((name) => files[name].includes(secret));
    if (leaks.length > 0) return `secret ${index + 1} of the secret check is in the Allure results: ${leaks.join(', ')}`;
  }
  const result = files[results[0]];
  if (!result.includes('*** and ***')) return 'the secret check: the error of the scenario is not in its Allure result';
  if (!/"name":"password","value":"\*\*\*"/.test(result)) return 'the secret check: the example is not in the Allure result';
  if (!names.some((name) => files[name].includes('ada,***'))) return 'the secret check: the table is not in the Allure results';
  if (!names.some((name) => files[name].includes('The note repeats ***.'))) return 'the secret check: the doc string is not in the Allure results';
  return undefined;
}

/**
 * The executed scenarios of a run: the test cases of the classes Reqnroll generates (`...Feature`) in its JUnit reports
 * (their texts), without the skipped ones. Allure.Reqnroll reports these and not the test classes next to them.
 */
export function reqnrollScenarios(reports) {
  let scenarios = 0;
  for (const xml of reports) {
    for (const [, attributes, body] of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      if (/\bclassname="[^"]*Feature"/.test(attributes) && !/<skipped\b/.test(body ?? '')) scenarios++;
    }
  }
  return scenarios;
}

/**
 * Why the evidence run of a combo with Allure.Reqnroll failed (it runs with ALLURE_TOKEN set, R-C376), or undefined: each
 * failed row has its screenshot, with Selenium also its page source, in the Allure results and no trace is there.
 * `files`: their names.
 */
export function allureEvidenceProblem(check, files) {
  for (const extension of check.extensions.filter((e) => e !== '.zip')) {
    const attached = files.filter((file) => file.endsWith(extension)).length;
    if (attached !== check.rows) return `the Allure results hold ${attached} ${extension} files, expected one per failed row (${check.rows})`;
  }
  const traces = files.filter((file) => file.endsWith('.zip'));
  if (traces.length > 0) return `the Allure results hold a Playwright trace with ALLURE_TOKEN set: ${traces.join(', ')}`;
  return undefined;
}

/** The result files (`<ResultFile path=...>`) of each failed `<UnitTestResult>` of the TRX reports `trx` (their texts). */
export function trxFailedResultFiles(trx) {
  const rows = [];
  for (const text of trx) {
    for (const [, attributes, body] of text.matchAll(/<UnitTestResult\b([^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g)) {
      if (!/\boutcome="Failed"/.test(attributes)) continue;
      rows.push([...(body ?? '').matchAll(/<ResultFile\b[^>]*\bpath="([^"]*)"/g)].map((match) => match[1]));
    }
  }
  return rows;
}

/** The failed tests (failures plus errors) of JUnit reports (their texts). */
export function junitFailedTests(reports) {
  return reports.reduce((sum, text) => {
    const counts = junitCounts(text);
    return sum + counts.failures + counts.errors;
  }, 0);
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
