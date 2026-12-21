import { describe, expect, it } from 'vitest';
import {
  DEMO_SUT_BASE_PORT,
  defaultBrowserChannel,
  demoSutPort,
  gatlingSourcesFolder,
  harnessBrowserDownloads,
  harnessPackageManager,
  jestFormatExecutedTests,
  jestFormatTaggedExecuted,
  nodeCheckScripts,
  nodeCountProblem,
  nodeExpectProblems,
  retryingOnce,
  nodeHomeVar,
  nodeMajorOf,
  nodeReportArguments,
  nodeRunsProblem,
  nodeTaggedRuns,
  nodeTestRunner,
  playwrightExecutedTests,
  playwrightTaggedTests,
} from '../../../harness/node-combo.mjs';

// Plan 7a, Task 6: the pure helpers of the harness for TypeScript combos (run-harness.mjs `runNodeCombo`).

describe('harness/node-combo.mjs', () => {
  it('counts passed, failed and flaky tests of a Playwright JSON report, not skipped ones', () => {
    const report = { suites: [], errors: [], stats: { expected: 4, unexpected: 1, flaky: 2, skipped: 3, duration: 1 } };
    expect(playwrightExecutedTests(report)).toBe(7);
    expect(playwrightExecutedTests({ stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 0 } })).toBe(0);
  });

  it('rejects a report without stats counts', () => {
    expect(() => playwrightExecutedTests({})).toThrow(/stats/);
    expect(() => playwrightExecutedTests(undefined)).toThrow(/stats/);
    expect(() => playwrightExecutedTests({ stats: { expected: 1, unexpected: 0 } })).toThrow(/stats/);
  });

  it('counts the tests of a tag in a Playwright JSON report, skipped ones too (plan 7c3)', () => {
    const spec = (tags: string[], tests: number) => ({ tags, tests: Array.from({ length: tests }, () => ({ status: 'skipped' })) });
    const report = {
      suites: [
        { specs: [spec(['docker'], 2), spec(['smoke'], 1)], suites: [{ specs: [spec(['smoke', 'docker'], 1)] }] },
        { suites: [{ suites: [{ specs: [spec([], 3)] }] }] },
      ],
    };
    expect(playwrightTaggedTests(report, 'docker')).toBe(3);
    expect(playwrightTaggedTests(report, '@docker')).toBe(3);
    expect(playwrightTaggedTests(report, 'cloud')).toBe(0);
    expect(playwrightTaggedTests({ suites: [] }, 'docker')).toBe(0);
    expect(() => playwrightTaggedTests({}, 'docker')).toThrow(/suites/);
  });

  it('accepts the TypeScript expect keys and rejects Java-only or malformed ones', () => {
    expect(nodeExpectProblems(undefined)).toEqual([]);
    expect(
      nodeExpectProblems({ smokeTestsMin: 4, smokeTestsMax: 4, fullTestsMin: 7, fullTestsMax: 7, fullRunExceedsSmoke: true }),
    ).toEqual([]);
    expect(nodeExpectProblems({ docker: true })).toEqual([]);
    expect(nodeExpectProblems({ gitHook: true })).toEqual([]);
    expect(nodeExpectProblems({ gitHook: 'yes' })).toHaveLength(1);
    expect(nodeExpectProblems({ husky: true, gitHook: false })).toEqual([]);
    expect(nodeExpectProblems({ husky: 1 })).toHaveLength(1);
    expect(nodeExpectProblems({ mobile: true })).toEqual([expect.stringMatching(/"mobile" is not supported/)]);
    expect(nodeExpectProblems({ smokeTestsMin: -1, fullTestsMax: 1.5, fullRunExceedsSmoke: 'yes', docker: 1 })).toHaveLength(4);
    expect(nodeExpectProblems([])).toEqual(['"expect" must be an object']);
  });

  it('applies the smoke and full counts of expect', () => {
    const exact = { smokeTestsMin: 4, smokeTestsMax: 4, fullTestsMin: 7, fullTestsMax: 7, fullRunExceedsSmoke: true };
    expect(nodeCountProblem(exact, 4, 7)).toBeUndefined();
    expect(nodeCountProblem(exact, 3, 7)).toMatch(/smoke run executed 3 tests, expected at least 4/);
    expect(nodeCountProblem(exact, 5, 7)).toMatch(/smoke run executed 5 tests, expected at most 4/);
    expect(nodeCountProblem(exact, 4, 6)).toMatch(/full run executed 6 tests, expected at least 7/);
    expect(nodeCountProblem(exact, 4, 8)).toMatch(/full run executed 8 tests, expected at most 7/);
    expect(nodeCountProblem({ fullRunExceedsSmoke: true }, 4, 4)).toMatch(/not more than the smoke run/);
  });

  it('requires a smoke test unless expect allows an empty run', () => {
    expect(nodeCountProblem(undefined, 0, 0)).toBe('the smoke run executed no tests');
    expect(nodeCountProblem({ smokeTestsMin: 0 }, 0, 0)).toBe('the smoke run executed no tests');
    expect(nodeCountProblem({ smokeTestsMax: 0, fullTestsMax: 0 }, 0, 0)).toBeUndefined();
    expect(nodeCountProblem(undefined, 1, 1)).toBeUndefined();
  });

  it('uses Edge on Windows and Chrome elsewhere without PW_CHANNEL', () => {
    expect(defaultBrowserChannel('win32')).toBe('msedge');
    expect(defaultBrowserChannel('linux')).toBe('chrome');
  });

  it('gives every TypeScript combo its own demo port, independent of the order', () => {
    const names = ['ts-b', 'ts-a', 'ts-c'];
    expect(demoSutPort('ts-a', names)).toBe(DEMO_SUT_BASE_PORT);
    expect(demoSutPort('ts-c', names)).toBe(DEMO_SUT_BASE_PORT + 2);
    expect(new Set(names.map((n) => demoSutPort(n, names))).size).toBe(3);
    expect(DEMO_SUT_BASE_PORT).not.toBe(4310);
    expect(() => demoSutPort('ts-x', names)).toThrow(/not among/);
  });

  it('runs typecheck always and lint/format:check when package.json has them', () => {
    expect(nodeCheckScripts({ scripts: { test: 'x', typecheck: 'tsc' } })).toEqual(['typecheck']);
    expect(nodeCheckScripts({ scripts: { typecheck: 'tsc', 'format:check': 'p', lint: 'e' } })).toEqual([
      'typecheck',
      'lint',
      'format:check',
    ]);
    expect(nodeCheckScripts({})).toEqual(['typecheck']);
    // Plan 7c: the generated OpenAPI types must match the spec.
    expect(nodeCheckScripts({ scripts: { typecheck: 'tsc', lint: 'e', 'api:types:check': 'o', 'api:types': 'g' } })).toEqual([
      'typecheck',
      'lint',
      'api:types:check',
    ]);
    // Plan 7f1d2: Knip, after the formatter check.
    expect(nodeCheckScripts({ scripts: { knip: 'k', typecheck: 'tsc', lint: 'b', 'format:check': 'b' } })).toEqual([
      'typecheck',
      'lint',
      'format:check',
      'knip',
    ]);
  });

  it('reads the Node.js major of the build option and names its directory variable (plan 7b)', () => {
    expect(nodeMajorOf('node-26')).toBe(26);
    expect(nodeMajorOf('java-21')).toBeUndefined();
    expect(nodeMajorOf(undefined)).toBeUndefined();
    expect(nodeHomeVar(22)).toBe('HARNESS_NODE_22');
  });

  it('runs npm directly and pnpm or Yarn through Corepack, creating the lockfile (plan 7b)', () => {
    const npm = harnessPackageManager({ name: 'x' });
    expect(npm).toMatchObject({ name: 'npm', corepack: false, install: ['install', '--no-audit', '--no-fund'] });
    expect(npm.projectRootFile).toBeUndefined();
    expect(npm.run('test:smoke', ['--reporter=list,json'])).toEqual(['run', 'test:smoke', '--', '--reporter=list,json']);
    expect(npm.run('typecheck')).toEqual(['run', 'typecheck']);
    expect(npm.exec(['playwright', 'install', 'firefox'])).toEqual(['exec', '--', 'playwright', 'install', 'firefox']);
    const pnpm = harnessPackageManager({ packageManager: 'pnpm@12.29.0' });
    expect(pnpm).toMatchObject({ name: 'pnpm', corepack: true, install: ['install', '--no-frozen-lockfile'] });
    expect(pnpm.projectRootFile).toBeUndefined();
    expect(pnpm.run('test', ['--reporter=list,json'])).toEqual(['run', 'test', '--reporter=list,json']);
    expect(pnpm.exec(['playwright', 'install'])).toEqual(['exec', 'playwright', 'install']);
    const yarn = harnessPackageManager({ packageManager: 'yarn@4.19.0' });
    expect(yarn).toMatchObject({ name: 'yarn', install: ['install', '--no-immutable'], projectRootFile: 'yarn.lock' });
    expect(yarn.exec(['playwright', 'install'])).toEqual(['run', 'playwright', 'install']);
    expect(() => harnessPackageManager({ packageManager: 'bun@1.2.0' })).toThrow(/cannot run: "bun@1\.2\.0"/);
  });

  it('downloads Firefox and WebKit, not Chromium or Edge (plan 7b)', () => {
    expect(harnessBrowserDownloads({ browsers: ['chrome', 'edge', 'firefox', 'webkit'] })).toEqual(['firefox', 'webkit']);
    expect(harnessBrowserDownloads({ browsers: ['edge'] })).toEqual([]);
    expect(harnessBrowserDownloads({})).toEqual([]);
  });

  it('validates expect.taggedRuns and expect.scripts (plan 7f2)', () => {
    expect(nodeExpectProblems({ taggedRuns: { a11y: 2, visual: 0 }, scripts: ['perf:k6', 'audit'] })).toEqual([]);
    expect(nodeExpectProblems({ taggedRuns: { a11y: -1 } })).toEqual(['"expect.taggedRuns" must map each tag to a non-negative integer']);
    expect(nodeExpectProblems({ taggedRuns: [2] })).toEqual(['"expect.taggedRuns" must map each tag to a non-negative integer']);
    expect(nodeExpectProblems({ taggedRuns: { docker: 1 } })).toEqual([
      '"expect.taggedRuns" must not list docker or smoke (they have keys of their own)',
    ]);
    expect(nodeExpectProblems({ scripts: [] })).toEqual(['"expect.scripts" must be a non-empty list of script names']);
    expect(nodeExpectProblems({ scripts: ['audit', 1] })).toEqual(['"expect.scripts" must be a non-empty list of script names']);
  });

  it('finds the tagged runs of a package.json but smoke, docker, cloud and ai, and checks them against expect (plan 7f2)', () => {
    const packageJson = {
      scripts: {
        test: 'playwright test --grep-invert "@a11y|@docker|@visual"',
        'test:smoke': 'playwright test --grep @smoke --grep-invert "@a11y|@docker|@visual"',
        'test:visual': 'playwright test --grep @visual --workers=1',
        'test:docker': 'playwright test --grep @docker --workers=1',
        'test:a11y': 'playwright test --grep @a11y --workers=1 --pass-with-no-tests',
        'perf:k6': 'node tests/nonfunctional/k6/run.ts',
      },
    };
    expect(nodeTaggedRuns(packageJson)).toEqual(['a11y', 'visual']);
    expect(nodeTaggedRuns({ scripts: { test: 'playwright test', 'test:smoke': 'playwright test --grep @smoke' } })).toEqual([]);
    // test:ai (plan 7g: never run by the harness) and test:cloud (plan 7h: expect.cloud) are not tagged runs.
    expect(
      nodeTaggedRuns({ scripts: { 'test:ai': 'playwright test --grep @ai --workers=1', 'test:cloud': 'playwright test --grep @cloud --workers=1' } }),
    ).toEqual([]);
    expect(nodeRunsProblem({ taggedRuns: { a11y: 2, visual: 2 }, scripts: ['perf:k6'] }, packageJson)).toBeUndefined();
    expect(nodeRunsProblem({ taggedRuns: { a11y: 2 } }, packageJson)).toBe(
      'package.json has test:visual: set its count in "expect.taggedRuns"',
    );
    expect(nodeRunsProblem({ taggedRuns: { a11y: 2, visual: 2, perf: 1 } }, packageJson)).toBe(
      '"expect.taggedRuns" lists perf, but package.json has no such test:<tag> script',
    );
    expect(nodeRunsProblem({ taggedRuns: { a11y: 2, visual: 2 }, scripts: ['lighthouse'] }, packageJson)).toBe(
      '"expect.scripts" lists lighthouse, not in package.json',
    );
    expect(nodeRunsProblem(undefined, { scripts: { test: 'playwright test' } })).toBeUndefined();
  });

  it('reads the folder of the Gatling simulations from the perf:gatling launcher (review F3)', () => {
    expect(gatlingSourcesFolder({ scripts: { 'perf:gatling': 'node tests/nonfunctional/gatling/run.ts' } })).toBe('tests/nonfunctional/gatling');
    expect(gatlingSourcesFolder({ scripts: { 'perf:gatling': 'node tests/nonfunctional-tests/gatling/run.ts' } })).toBe(
      'tests/nonfunctional-tests/gatling',
    );
    expect(gatlingSourcesFolder({ scripts: { 'perf:k6': 'node tests/nonfunctional/k6/run.ts' } })).toBeUndefined();
    expect(gatlingSourcesFolder({ scripts: { 'perf:gatling': 'gatling run --sources-folder sims' } })).toBeUndefined();
    expect(gatlingSourcesFolder({})).toBeUndefined();
  });
});

// Plan 7g: the harness reads the JSON report of the runner of the generated project's test scripts.
describe('harness/node-combo.mjs runners (plan 7g)', () => {
  it('tells the runner from the test script of package.json', () => {
    expect(nodeTestRunner({ scripts: { test: 'playwright test --grep-invert @docker' } })).toBe('playwright');
    expect(nodeTestRunner({ scripts: { test: 'vitest run --tagsFilter "!docker"' } })).toBe('vitest');
    expect(
      nodeTestRunner({ scripts: { test: 'node --experimental-vm-modules node_modules/jest/bin/jest.js -t "^(?!.*@docker)"' } }),
    ).toBe('jest');
    expect(() => nodeTestRunner({ scripts: { test: 'mocha' } })).toThrow(/cannot tell the test runner/);
    expect(() => nodeTestRunner({})).toThrow(/cannot tell the test runner/);
  });

  it('asks each runner for a JSON report at the given path', () => {
    expect(nodeReportArguments('playwright', 'out/a.json')).toEqual({
      args: ['--reporter=list,json'],
      env: { PLAYWRIGHT_JSON_OUTPUT_NAME: 'out/a.json' },
    });
    expect(nodeReportArguments('vitest', 'out/a.json')).toEqual({
      args: ['--reporter=default', '--reporter=json', '--outputFile.json=out/a.json'],
      env: {},
    });
    expect(nodeReportArguments('jest', 'out/a.json')).toEqual({ args: ['--json', '--outputFile=out/a.json'], env: {} });
  });

  const report = {
    numPassedTests: 3,
    numFailedTests: 1,
    numPendingTests: 4,
    testResults: [
      {
        assertionResults: [
          { fullName: 'config is valid @smoke', status: 'passed', tags: [] },
          { fullName: 'containers db works', status: 'passed', tags: ['docker'] },
          { fullName: 'containers @docker db smoke @smoke', status: 'failed' },
          { fullName: 'containers @docker skipped one', status: 'pending' },
          { fullName: 'other db', status: 'skipped', tags: ['docker'] },
          { fullName: 'not @dockerish', status: 'passed' },
        ],
      },
    ],
  };

  it('counts passed and failed tests of a Jest-format report (Vitest, Jest), not skipped or pending ones', () => {
    expect(jestFormatExecutedTests(report)).toBe(4);
    expect(() => jestFormatExecutedTests({ numPassedTests: 1 })).toThrow(/numPassedTests\/numFailedTests/);
  });

  it('counts the executed tests with a tag: Vitest tags or the tag in a Jest title', () => {
    expect(jestFormatTaggedExecuted(report, 'docker')).toBe(2);
    expect(jestFormatTaggedExecuted(report, '@smoke')).toBe(2);
    expect(jestFormatTaggedExecuted(report, 'ai')).toBe(0);
    expect(() => jestFormatTaggedExecuted({}, 'docker')).toThrow(/testResults/);
  });

  it('shares one Corepack install, but retries a failed one once (R-P670)', async () => {
    const results = [undefined, undefined, 'never'];
    let calls = 0;
    const install = retryingOnce(async (log: string) => {
      calls += 1;
      expect(log).toMatch(/^combo-/);
      return results[calls - 1];
    });
    await expect(install('combo-1')).resolves.toBeUndefined();
    await expect(install('combo-2')).resolves.toBeUndefined();
    await expect(install('combo-3')).resolves.toBeUndefined();
    expect(calls).toBe(2);
    let made = 0;
    const once = retryingOnce(async () => {
      made += 1;
      if (made === 1) throw new Error('registry stall');
      return 'corepack.js';
    });
    await expect(once()).rejects.toThrow('registry stall');
    const [a, b] = await Promise.all([once(), once()]);
    expect([a, b, await once()]).toEqual(['corepack.js', 'corepack.js', 'corepack.js']);
    expect(made).toBe(2);
  });
});
