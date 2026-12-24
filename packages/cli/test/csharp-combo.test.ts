import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CSHARP_EXPECT_KEYS,
  csharpBrowserRuns,
  csharpDockerRun,
  csharpExecutedTests,
  csharpExpectProblems,
  csharpFullFilter,
  csharpUnfilteredRunProblem,
  DOCKER_SYSTEM_TIME_ARGS,
  dockerSystemSeconds,
  dotnetEnvironment,
  dotnetExitProblem,
  dotnetTestArgs,
  downloadedBrowsersPath,
  junitReportsIn,
  playwrightDownloadsAllowed,
  targetFrameworkOf,
  testcontainersCreatedArgs,
  testProjectDirs,
} from '../../../harness/csharp-combo.mjs';
import { nodeCountProblem } from '../../../harness/node-combo.mjs';

// Plan 10a (section 5.3): the pure helpers of the harness for C# combos (run-harness.mjs `runCsharpCombo`).

// As JunitXml.TestLogger writes it for VSTest.
const DOTNET_JUNIT =
  '<?xml version="1.0" encoding="utf-8"?><testsuites><testsuite name="A.Tests.dll" tests="5" skipped="1" failures="0" ' +
  'errors="0" time="5.9" timestamp="2026-12-21T18:08:12" hostname="h" id="0" package="A.Tests.dll"><properties />' +
  '<testcase classname="A.Tests.Web.LoginTests" name="Opens" time="1.2" /></testsuite></testsuites>';

describe('harness/csharp-combo.mjs', () => {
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

  it('requires the exact count of the Docker run with docker, and only with it (10d-int expert)', () => {
    expect(csharpExpectProblems({ docker: true, dockerTests: 0 })).toEqual([]);
    expect(csharpExpectProblems({ docker: true })).toEqual(['"expect.dockerTests" is required with "expect.docker"']);
    expect(csharpExpectProblems({ dockerTests: 3 })).toEqual(['"expect.dockerTests" needs "expect.docker": true']);
    expect(csharpExpectProblems({ docker: true, dockerTests: 1.5 })).toEqual(['"expect.dockerTests" must be a non-negative integer']);
  });

  it('expects the unfiltered run to count the full run, plus the unrun explicit Docker tests the logger lists with xUnit v3', () => {
    expect(csharpUnfilteredRunProblem({ runner: ['nunit'] }, { executed: 9, full: 9, dockerTests: 3 })).toBeUndefined();
    expect(csharpUnfilteredRunProblem({ runner: ['mstest'] }, { executed: 9, full: 9, dockerTests: 3 })).toBeUndefined();
    expect(csharpUnfilteredRunProblem({ runner: ['xunit-v3'] }, { executed: 12, full: 9, dockerTests: 3 })).toBeUndefined();
    expect(csharpUnfilteredRunProblem({ runner: ['nunit'] }, { executed: 12, full: 9, dockerTests: 3 })).toBe(
      "the unfiltered run executed 12 tests, expected 9 (the full run's 9)",
    );
    expect(csharpUnfilteredRunProblem({ runner: ['xunit-v3'] }, { executed: 9, full: 9, dockerTests: 3 })).toBe(
      "the unfiltered run executed 9 tests, expected 12 (the full run's 9 and the 3 unrun explicit Docker tests the JUnit logger lists)",
    );
  });

  it("reads the Docker daemon's clock from docker info, for the docker events window (R-C270)", () => {
    expect(DOCKER_SYSTEM_TIME_ARGS).toEqual(['info', '--format', '{{.SystemTime}}']);
    expect(dockerSystemSeconds('2026-12-24T11:15:40.082467579Z\n')).toBe(1798110940);
    expect(dockerSystemSeconds('2026-12-24T13:15:40+02:00')).toBe(1798110940);
    expect(dockerSystemSeconds('')).toBeUndefined();
    expect(dockerSystemSeconds('Cannot connect to the Docker daemon')).toBeUndefined();
    expect(dockerSystemSeconds(undefined)).toBeUndefined();
  });

  it('asks docker events for the Testcontainers containers created in a time window', () => {
    expect(testcontainersCreatedArgs(100, 160)).toEqual([
      'events', '--since', '100', '--until', '160', '--filter', 'type=container', '--filter', 'event=create',
      '--filter', 'label=org.testcontainers=true', '--format', '{{.Actor.ID}}',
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

  it('runs the Docker tests of each runner: NUnit by category, xUnit v3 with explicit tests on, MSTest with RUN_DOCKER_TESTS', () => {
    expect(csharpDockerRun({ runner: ['nunit'] })).toEqual({ filter: 'Category=Docker', settings: [], env: {} });
    expect(csharpDockerRun(undefined)).toEqual({ filter: 'Category=Docker', settings: [], env: {} });
    expect(csharpDockerRun({ runner: ['xunit-v3'] })).toEqual({ filter: 'Category=Docker', settings: ['xUnit.Explicit=on'], env: {} });
    expect(csharpDockerRun({ runner: ['mstest'] })).toEqual({ filter: 'TestCategory=Docker', settings: [], env: { RUN_DOCKER_TESTS: '1' } });
  });

  it('leaves the Docker category out of the full run only with Testcontainers', () => {
    expect(csharpFullFilter({ runner: ['xunit-v3'], db: ['ado-net', 'testcontainers'] })).toBe('Category!=Docker');
    expect(csharpFullFilter({ db: ['testcontainers'] })).toBe('Category!=Docker');
    expect(csharpFullFilter({ runner: ['mstest'], db: ['testcontainers'] })).toBe('TestCategory!=Docker');
    expect(csharpFullFilter({ runner: ['xunit-v3'], db: ['ado-net'] })).toBeUndefined();
    expect(csharpFullFilter(undefined)).toBeUndefined();
  });

  it('runs firefox and webkit only, and downloads them only on CI or when asked', () => {
    expect(csharpBrowserRuns({ browsers: ['chrome', 'firefox', 'edge', 'webkit'] })).toEqual(['firefox', 'webkit']);
    expect(csharpBrowserRuns(undefined)).toEqual([]);
    expect(playwrightDownloadsAllowed({ CI: 'true' })).toBe(true);
    expect(playwrightDownloadsAllowed({ HARNESS_PLAYWRIGHT_INSTALL: '1' })).toBe(true);
    expect(playwrightDownloadsAllowed({})).toBe(false);
  });
});