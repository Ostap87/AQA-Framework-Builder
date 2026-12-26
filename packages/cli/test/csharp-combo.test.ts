import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  allureEvidenceProblem,
  allureSecretCheck,
  allureSecretProblem,
  CSHARP_EXPECT_KEYS,
  chromeInstalled,
  csharpBrowserRuns,
  csharpCategoryFilter,
  csharpExecutedTests,
  csharpExpectProblems,
  csharpFullFilter,
  csharpGatedCategories,
  csharpUnfilteredRunProblem,
  DOCKER_SYSTEM_TIME_ARGS,
  DOCKER_WAKE_ARGS,
  dockerSystemSeconds,
  dotnetEnvironment,
  dotnetExitProblem,
  dotnetTestArgs,
  downloadedBrowsersPath,
  EVIDENCE_CHECK_FEATURE,
  evidenceCheckProblem,
  junitFailedTests,
  junitReportsIn,
  playwrightDownloadsAllowed,
  reqnrollEvidenceCheck,
  reqnrollScenarios,
  SECRET_CHECK_FEATURE,
  SECRET_CHECK_STEPS,
  seleniumChromeRun,
  reportPortalLoadProblem,
  reportPortalRegistryProblem,
  targetFrameworkOf,
  trxFailedResultFiles,
  testcontainersCreatedArgs,
  testProjectDirs,
  usesReqnroll,
  usesSelenium,
} from '../../../harness/csharp-combo.mjs';
import { nodeCountProblem } from '../../../harness/node-combo.mjs';

// Plan 10a (section 5.3): the pure helpers of the harness for C# combos (run-harness.mjs `runCsharpCombo`).

// As JunitXml.TestLogger writes it for VSTest.
const DOTNET_JUNIT =
  '<?xml version="1.0" encoding="utf-8"?><testsuites><testsuite name="A.Tests.dll" tests="5" skipped="1" failures="0" ' +
  'errors="0" time="5.9" timestamp="2026-12-21T18:08:12" hostname="h" id="0" package="A.Tests.dll"><properties />' +
  '<testcase classname="A.Tests.Web.LoginTests" name="Opens" time="1.2" /></testsuite></testsuites>';

describe('harness/csharp-combo.mjs', () => {
  it('finds a secret in the Allure results of Allure.Reqnroll, and a result that reports too little (plan v3, R-C375)', () => {
    expect(allureSecretCheck({ reports: ['allure'], runner: ['nunit'] }, 'net10.0')).toBeUndefined();
    const check = allureSecretCheck({ reports: ['allure-reqnroll'], runner: ['mstest'] }, 'net10.0')!;
    expect(check.filter).toBe('TestCategory=SecretCheck');
    expect(check.published).toBe(join('bin', 'Debug', 'net10.0', 'allure-results'));
    const [table, example, json] = check.secrets;
    expect(SECRET_CHECK_FEATURE.split(table!).length - 1).toBe(2);
    expect(SECRET_CHECK_FEATURE).toContain(example);
    expect(SECRET_CHECK_FEATURE).toContain(`"access_token": "${json}"`);
    expect(SECRET_CHECK_STEPS).toContain(`GetEnvironmentVariable("${check.variable}")`);
    const files = {
      'a-result.json': '{"message":"*** and ***","parameters":[{"name":"password","value":"***"}]}',
      'b-attachment.csv': 'user,password\nada,***\n',
      'c-attachment.txt': 'The note repeats ***.',
    };
    expect(allureSecretProblem(check, { files, raw: [] })).toBeUndefined();
    expect(allureSecretProblem(check, { files, raw: ['a-result.json'] })).toMatch(/left 1 files in allure-raw/);
    expect(allureSecretProblem(check, { files: {}, raw: [] })).toMatch(/published 0 Allure results/);
    for (const secret of check.secrets) {
      const leak = allureSecretProblem(check, { files: { ...files, 'd-attachment.txt': `x ${secret}` }, raw: [] });
      expect(leak).toMatch(/is in the Allure results: d-attachment\.txt/);
      expect(leak).not.toContain(secret);
    }
    const without = (name: keyof typeof files, value = '') => allureSecretProblem(check, { files: { ...files, [name]: value }, raw: [] });
    expect(without('a-result.json', '{}')).toMatch(/the error/);
    expect(without('a-result.json', '*** and ***')).toMatch(/the example/);
    expect(without('b-attachment.csv')).toMatch(/the table/);
    expect(without('c-attachment.txt')).toMatch(/the doc string/);
  });

  it('counts the executed scenarios apart from the test classes, and rejects a trace in the Allure results (plan v3)', () => {
    const report =
      '<testsuites><testsuite><testcase classname="A.Tests.Features.LoginFeature" name="Opens" />' +
      '<testcase classname="A.Tests.Features.LoginFeature" name="Fails"><failure message="x" /></testcase>' +
      '<testcase classname="A.Tests.Features.LoginFeature" name="Skipped"><skipped /></testcase>' +
      '<testcase classname="A.Tests.DataTests" name="Reads" /></testsuite></testsuites>';
    expect(reqnrollScenarios([report, DOTNET_JUNIT])).toBe(2);
    const playwright = { extensions: ['.png', '.zip'], rows: 2 };
    expect(allureEvidenceProblem(playwright, ['a.png', 'b.png', 'c-result.json'])).toBeUndefined();
    expect(allureEvidenceProblem(playwright, ['a.png'])).toMatch(/hold 1 \.png files/);
    expect(allureEvidenceProblem(playwright, ['a.png', 'b.png', 'a.zip'])).toMatch(/hold a Playwright trace/);
    const selenium = { extensions: ['.png', '.html'], rows: 2 };
    expect(allureEvidenceProblem(selenium, ['a.png', 'b.png', 'a.html', 'b.html'])).toBeUndefined();
    expect(allureEvidenceProblem(selenium, ['a.png', 'b.png', 'a.html'])).toMatch(/hold 1 \.html files/);
  });

  it('checks the failure evidence of a Reqnroll web combo: one file per failed row and kind, attached (review 10g, R-C187)', () => {
    expect(reqnrollEvidenceCheck({ approach: ['classic'], web: ['playwright'] }, 'net10.0')).toBeUndefined();
    expect(reqnrollEvidenceCheck({ approach: ['reqnroll'], web: [] }, 'net10.0')).toBeUndefined();
    const playwright = reqnrollEvidenceCheck({ approach: ['reqnroll'], web: ['playwright'], runner: ['nunit'] }, 'net10.0')!;
    expect(playwright).toEqual({
      filter: 'Category=EvidenceCheck',
      folder: join('bin', 'Debug', 'net10.0', 'playwright-traces'),
      extensions: ['.png', '.zip'],
      rows: 2,
    });
    const atata = reqnrollEvidenceCheck({ approach: ['reqnroll'], web: ['atata'], runner: ['mstest'] }, 'net10.0')!;
    expect(atata.filter).toBe('TestCategory=EvidenceCheck');
    expect(atata.extensions).toEqual(['.png', '.html']);
    expect(EVIDENCE_CHECK_FEATURE).toMatch(/@EvidenceCheck[\s\S]*Scenario Outline:[\s\S]*row 1 \|\n[\s\S]*row 2 \|/);

    const kept = ['a-1.png', 'a-1.zip', 'a-2.png', 'a-2.zip'];
    const attached = [['a-1.png', 'a-1.zip'], ['a-2.zip', 'a-2.png']];
    expect(evidenceCheckProblem(playwright, { files: kept, failed: 2, attached })).toBeUndefined();
    // Two rows of one title that overwrite each other's files keep one file per kind.
    expect(evidenceCheckProblem(playwright, { files: ['a.png', 'a.zip'], failed: 2, attached })).toMatch(/kept 1 \.png files/);
    expect(evidenceCheckProblem(playwright, { files: kept, failed: 1, attached })).toMatch(/failed 1 tests/);
    // Review 10g r2 NB3 (R-C202): enough files in total is not enough, each failed row needs its own of each kind.
    const lopsided = [['a-1.png', 'a-1.zip', 'a-2.png', 'a-2.zip'], []];
    expect(evidenceCheckProblem(playwright, { files: kept, failed: 2, attached: lopsided })).toMatch(/failed row 2 has no \.png \+ \.zip/);
    expect(evidenceCheckProblem(playwright, { files: kept, failed: 2, attached: [['a-1.png', 'a-1.zip'], ['a-2.png']] })).toMatch(/row 2 has no \.zip/);
    expect(evidenceCheckProblem(playwright, { files: kept, failed: 2, attached: [attached[0]!] })).toMatch(/found 1 failed results/);
  });

  it('counts the failed tests of JUnit reports and the result files of TRX reports', () => {
    const failing = DOTNET_JUNIT.replace('failures="0" errors="0"', 'failures="2" errors="1"');
    expect(junitFailedTests([failing, DOTNET_JUNIT])).toBe(3);
    const trx =
      '<Results><UnitTestResult testName="t1" outcome="Failed"><ResultFiles><ResultFile path="h\\a.png" />' +
      '<ResultFile path="h\\a.zip" /></ResultFiles></UnitTestResult><UnitTestResult testName="t2" outcome="Passed">' +
      '<ResultFiles><ResultFile path="b.png" /></ResultFiles></UnitTestResult>' +
      '<UnitTestResult testName="t3" outcome="Failed" /></Results>';
    expect(trxFailedResultFiles([trx, '<x/>'])).toEqual([['h\\a.png', 'h\\a.zip'], []]);
  });

  it('runs a Selenium or Atata combo with Chrome once more in Chrome, when installed (review 10g, R-C191)', () => {
    expect(seleniumChromeRun({ web: ['atata'], browsers: ['chrome'] }, 'edge')).toBe(true);
    expect(seleniumChromeRun({ web: ['atata'], browsers: ['chrome'] }, 'chrome')).toBe(false);
    expect(seleniumChromeRun({ web: ['selenium'], browsers: ['edge'] }, 'edge')).toBe(false);
    expect(seleniumChromeRun({ web: ['playwright'], browsers: ['chrome'] }, undefined)).toBe(false);
    const chrome = join('C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
    expect(chromeInstalled('win32', { ProgramFiles: 'C:\\Program Files' }, (path: string) => path === chrome)).toBe(true);
    expect(chromeInstalled('win32', {}, () => true)).toBe(false);
    expect(chromeInstalled('linux', {}, (path: string) => path === '/usr/bin/google-chrome')).toBe(true);
    expect(chromeInstalled('sunos', {}, () => true)).toBe(false);
  });

  it('stops the ReportPortal check when Windows user or machine variables name a server (R-C304)', () => {
    const query = (machine: string) => (key: string) =>
      `\r\n${key}\r\n    Path    REG_EXPAND_SZ    C:\\RP_tools\r\n${key.startsWith('HKLM') ? machine : ''}\r\n`;
    expect(reportPortalRegistryProblem('win32', query(''))).toBeUndefined();
    for (const name of ['RP_SERVER_URL', 'reportportal_server_apikey']) {
      const problem = reportPortalRegistryProblem('win32', query(`    ${name}    REG_SZ    secret-value`));
      expect(problem).toContain(name);
      expect(problem).not.toContain('secret-value');
    }
    const unreadable = () => {
      throw new Error('access denied');
    };
    expect(reportPortalRegistryProblem('win32', unreadable)).toMatch(/cannot be read/);
    expect(reportPortalRegistryProblem('linux', unreadable)).toBeUndefined();
  });

  it('counts the executed tests of the JUnit reports of a run without the skipped ones', () => {
    expect(csharpExecutedTests([DOTNET_JUNIT, DOTNET_JUNIT])).toBe(8);
    expect(csharpExecutedTests([])).toBe(0);
  });

  it('counts the empty <testsuites /> the logger writes for a run without tests as 0 and still throws on a malformed report', () => {
    expect(csharpExecutedTests(['<?xml version="1.0" encoding="utf-8"?>\n<testsuites />\n'])).toBe(0);
    expect(() => csharpExecutedTests(['<testsuites><nothing/></testsuites>'])).toThrow();
  });

  it('fails a smoke run that found no test (VSTest exits 0) unless the combo expects none', () => {
    expect(nodeCountProblem({ fullRunExceedsSmoke: true }, 0, 10)).toMatch(/smoke run executed no tests/);
    expect(nodeCountProblem({ smokeTestsMin: 0, smokeTestsMax: 0, fullTestsMin: 0, fullTestsMax: 0 }, 0, 0)).toBeUndefined();
  });

  it('fails every exit code but 0, the -1 of an aborted test host (4294967295 on Windows) included', () => {
    expect(dotnetExitProblem({ code: 0 }, 'dotnet test')).toBeUndefined();
    expect(dotnetExitProblem({ code: 1 }, 'dotnet test')).toBe('exit code 1 (dotnet test)');
    expect(dotnetExitProblem({ code: -1 }, 'dotnet test')).toBe('exit code -1 (dotnet test)');
    expect(dotnetExitProblem({ code: 4294967295 }, 'dotnet test')).toBe('exit code -1 (dotnet test)');
    expect(dotnetExitProblem({ code: null, error: new Error('spawn dotnet ENOENT') }, 'dotnet build')).toBe(
      'dotnet build: spawn dotnet ENOENT',
    );
  });

  it('counts the ReportPortal load check only when the listener stopped the run for the missing Server:Url (R-C304)', () => {
    const log = "System.Collections.Generic.KeyNotFoundException: Property 'Server:Url' not found in the configuration.\n   at ReportPortal.NUnitExtension.ReportPortalListener..ctor()";
    expect(reportPortalLoadProblem({ code: 1 }, log)).toBeUndefined();
    expect(reportPortalLoadProblem({ code: 4294967295 }, log)).toBeUndefined();
    expect(reportPortalLoadProblem({ code: 0 }, '')).toMatch(/did not load/);
    expect(reportPortalLoadProblem({ code: 1 }, 'Failed!  - Failed:     1')).toMatch(/exit code 1 but not because/);
    expect(reportPortalLoadProblem({ code: 2 }, log)).toMatch(/exit code 2 but not because/);
    expect(reportPortalLoadProblem({ code: 1, error: new Error('the combo ran out of time') }, log)).toMatch(/did not finish: the combo ran out of time/);
  });

  it('wants the VSTest logger of xUnit v3 and MSTest to print the missing server and to leave the run green (R-C301)', () => {
    const log = "Unexpected exception in Events_TestRunStart: Property 'Server:Url' not found in the configuration.\n   at ReportPortal.VSTest.TestLogger.ReportPortalLogger.Events_TestRunStart";
    for (const runner of ['xunit-v3', 'mstest']) {
      expect(reportPortalLoadProblem({ code: 0 }, log, runner)).toBeUndefined();
      expect(reportPortalLoadProblem({ code: 0 }, 'Passed!', runner)).toMatch(/TestLogger did not load/);
      expect(reportPortalLoadProblem({ code: 1 }, log, runner)).toMatch(/exit code 1: the logger must not fail the tests/);
      expect(reportPortalLoadProblem({ error: new Error('the combo ran out of time') }, log, runner)).toMatch(/did not finish/);
    }
  });

  it('validates the expect block', () => {
    expect(csharpExpectProblems(undefined)).toEqual([]);
    expect(csharpExpectProblems({ smokeTestsMin: 4, fullRunExceedsSmoke: true, container: false })).toEqual([]);
    expect(csharpExpectProblems([])).toEqual(['"expect" must be an object']);
    expect(csharpExpectProblems({ smokeTestsMin: -1, container: 'yes', allureResults: true })).toEqual([
      `"expect" key "allureResults" is not supported for C# combos (allowed: ${CSHARP_EXPECT_KEYS.join(', ')})`,
      '"expect.smokeTestsMin" must be a non-negative integer',
      '"expect.container" must be true or false',
    ]);
  });

  it('takes the exact count of the Docker run only with docker (10d-int expert)', () => {
    expect(csharpExpectProblems({ docker: true, dockerTests: 0 })).toEqual([]);
    expect(csharpExpectProblems({ docker: true }, { infrastructure: ['keycloak'] })).toEqual([]);
    expect(csharpExpectProblems({ docker: true }, { db: ['postgresql', 'testcontainers'] })).toEqual([
      '"expect.docker" needs the exact count "expect.dockerTests" with testcontainers',
    ]);
    expect(csharpExpectProblems({ docker: true, dockerTests: 4 }, { db: ['postgresql', 'testcontainers'] })).toEqual([]);
    expect(csharpExpectProblems({ dockerTests: 3 })).toEqual(['"expect.dockerTests" needs "expect.docker": true']);
    expect(csharpExpectProblems({ docker: true, dockerTests: 1.5 })).toEqual(['"expect.dockerTests" must be a non-negative integer']);
  });

  it('expects the unfiltered run to count the full run', () => {
    expect(csharpUnfilteredRunProblem({ executed: 9, full: 9 })).toBeUndefined();
    expect(csharpUnfilteredRunProblem({ executed: 12, full: 9 })).toBe("the unfiltered run executed 12 tests, expected 9 (the full run's)");
  });

  it("reads the Docker daemon's clock from docker info, for the docker events window (R-C270)", () => {
    expect(DOCKER_SYSTEM_TIME_ARGS).toEqual(['info', '--format', '{{.SystemTime}}']);
    expect(dockerSystemSeconds('2026-12-24T11:15:40.082467579Z\n')).toBe(1798110940);
    expect(dockerSystemSeconds('2026-12-24T13:15:40+02:00')).toBe(1798110940);
    expect(dockerSystemSeconds('')).toBeUndefined();
    expect(dockerSystemSeconds('Cannot connect to the Docker daemon')).toBeUndefined();
    expect(dockerSystemSeconds(undefined)).toBeUndefined();
  });

  it('resumes a paused Docker engine before it reads the clock of the daemon (R-C285)', () => {
    expect(DOCKER_WAKE_ARGS[0]).toBe('start');
    const harness = readFileSync(new URL('../../../harness/run-harness.mjs', import.meta.url), 'utf8');
    const wake = harness.indexOf("probeSync('docker', DOCKER_WAKE_ARGS");
    expect(wake).toBeGreaterThan(-1);
    expect(harness.indexOf("probeSync('docker', DOCKER_SYSTEM_TIME_ARGS")).toBeGreaterThan(wake);
  });

  it('asks docker events for the Testcontainers containers created in a time window', () => {
    expect(testcontainersCreatedArgs(100, 160)).toEqual([
      'events', '--since', '100', '--until', '160', '--filter', 'type=container', '--filter', 'event=create',
      '--filter', 'label=org.testcontainers=true', '--format', '{{.Actor.ID}}',
    ]);
  });

  it('filters a category by the property of the runner and reads the categories Directory.Build.props leaves out', () => {
    expect(csharpCategoryFilter({ runner: ['nunit'] }, 'Docker')).toBe('Category=Docker');
    expect(csharpCategoryFilter({ runner: ['mstest'] }, 'Docker')).toBe('TestCategory=Docker');
    const props = (filter: string) => `<Project><PropertyGroup><VSTestTestCaseFilter>${filter}</VSTestTestCaseFilter></PropertyGroup></Project>`;
    expect(csharpGatedCategories(props('TestCategory!=Docker&amp;TestCategory!=Cloud'))).toEqual(['Docker', 'Cloud']);
    expect(csharpGatedCategories(props('Category!=Cloud'))).toEqual(['Cloud']);
    expect(csharpGatedCategories('<Project />')).toEqual([]);
    expect(csharpExpectProblems({ docker: 'yes' })).toEqual(['"expect.docker" must be true or false']);
  });

  it('puts the run settings overrides after the double dash and the results in the given folder', () => {
    expect(dotnetTestArgs({ filter: 'Category=Smoke', resultsDir: 'out/x.smoke', settings: ['Playwright.BrowserName=firefox'] })).toEqual([
      'test', '--no-build', '--disable-build-servers', '--filter', 'Category=Smoke', '--results-directory', 'out/x.smoke',
      '--', 'Playwright.BrowserName=firefox',
    ]);
    expect(dotnetTestArgs({ resultsDir: 'r' })).toEqual(['test', '--no-build', '--disable-build-servers', '--results-directory', 'r']);
  });

  it('uses the shared packages folder of HARNESS_NUGET_PACKAGES and turns telemetry off', () => {
    const env = dotnetEnvironment({ HARNESS_NUGET_PACKAGES: '/cache/nuget', NUGET_PACKAGES: '/other' });
    expect(env).toMatchObject({ NUGET_PACKAGES: '/cache/nuget', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' });
    expect(dotnetEnvironment({ NUGET_PACKAGES: '/other' }).NUGET_PACKAGES).toBe('/other');
    const reporters = dotnetEnvironment({
      RP_ENABLED: 'true', rp_server_url: 'http://rp', RP__Server__Url: 'http://rp', REPORTPORTAL_ENABLED: 'true',
      Qase_Mode: 'testops', ALLURE_TOKEN: 't', RPM_HOME: '/rpm', PATH: '/bin',
    });
    expect(Object.keys(reporters).filter((k) => /^(rp|reportportal|qase|allure)_/i.test(k))).toEqual([]);
    expect(reporters).toMatchObject({ RPM_HOME: '/rpm', PATH: '/bin', SNAPSHOOTER_STRICT_MODE: 'true' });
    expect(downloadedBrowsersPath({ HARNESS_PLAYWRIGHT_BROWSERS: '/cache/pw' }, '/out/x.browsers')).toBe('/cache/pw');
    expect(downloadedBrowsersPath({ HARNESS_PLAYWRIGHT_BROWSERS: '' }, '/out/x.browsers')).toBe('/out/x.browsers');
  });

  it('finds the JUnit reports, the target framework and the test projects', () => {
    expect(junitReportsIn('r', () => ['b.junit.xml', 'x.trx', 'a.junit.xml'])).toEqual([join('r', 'a.junit.xml'), join('r', 'b.junit.xml')]);
    expect(junitReportsIn('missing', () => { throw new Error('ENOENT'); })).toEqual([]);
    expect(targetFrameworkOf('<Project><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>')).toBe('net10.0');
    expect(targetFrameworkOf('<Project />')).toBeUndefined();
    const entry = (name: string, dir: boolean) => ({ name, isDirectory: () => dir });
    const tree: Record<string, { name: string; isDirectory(): boolean }[]> = {
      tests: [entry('B.Tests', true), entry('A.Tests', true), entry('Shared', true), entry('readme.md', false)],
      'B.Tests': [entry('B.Tests.csproj', false)],
      'A.Tests': [entry('A.Tests.csproj', false)],
      Shared: [entry('x.cs', false)],
    };
    const list = (dir: string) => {
      const key = dir.split(/[\\/]/).at(-1) ?? '';
      if (!(key in tree)) throw new Error('ENOENT');
      return tree[key]!;
    };
    expect(testProjectDirs('p', list)).toEqual(['tests/A.Tests', 'tests/B.Tests']);
  });

  it('leaves the Docker category out of the full run by name only with Testcontainers and no other gated category', () => {
    expect(csharpFullFilter({ runner: ['xunit-v3'], db: ['ado-net', 'testcontainers'] }, ['Docker'])).toBe('Category!=Docker');
    expect(csharpFullFilter({ runner: ['mstest'], db: ['testcontainers'] }, ['Docker'])).toBe('TestCategory!=Docker');
    expect(csharpFullFilter({ runner: ['nunit'], db: ['testcontainers'] }, ['Docker', 'Cloud'])).toBeUndefined();
    expect(csharpFullFilter({ runner: ['xunit-v3'], db: ['ado-net'] }, ['Docker'])).toBeUndefined();
    expect(csharpFullFilter(undefined, [])).toBeUndefined();
  });

  it('runs firefox and webkit only, and downloads them only on CI or when asked', () => {
    expect(csharpBrowserRuns({ browsers: ['chrome', 'firefox', 'edge', 'webkit'] })).toEqual(['firefox', 'webkit']);
    expect(csharpBrowserRuns(undefined)).toEqual([]);
    expect(playwrightDownloadsAllowed({ CI: 'true' })).toBe(true);
    expect(playwrightDownloadsAllowed({ HARNESS_PLAYWRIGHT_INSTALL: '1' })).toBe(true);
    expect(playwrightDownloadsAllowed({})).toBe(false);
  });

  it('drives Atata through Selenium WebDriver and tells Reqnroll combos apart (plan 10g)', () => {
    expect(usesSelenium({ web: ['atata'] })).toBe(true);
    expect(usesSelenium({ web: ['playwright'] })).toBe(false);
    expect(usesReqnroll({ approach: ['reqnroll'], web: ['playwright'] })).toBe(true);
    expect(usesReqnroll({ approach: ['classic'] })).toBe(false);
    expect(usesReqnroll(undefined)).toBe(false);
  });
});
