import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CSHARP_EXPECT_KEYS,
  chromeInstalled,
  csharpBrowserRuns,
  csharpExecutedTests,
  csharpExpectProblems,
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
  seleniumChromeRun,
  targetFrameworkOf,
  trxFailedResultFiles,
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
