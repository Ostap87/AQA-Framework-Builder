import { describe, expect, it } from 'vitest';
import {
  DEMO_SUT_BASE_PORT,
  defaultBrowserChannel,
  demoSutPort,
  nodeCheckScripts,
  nodeCountProblem,
  nodeExpectProblems,
  playwrightExecutedTests,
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

  it('accepts the TypeScript expect keys and rejects Java-only or malformed ones', () => {
    expect(nodeExpectProblems(undefined)).toEqual([]);
    expect(
      nodeExpectProblems({ smokeTestsMin: 4, smokeTestsMax: 4, fullTestsMin: 7, fullTestsMax: 7, fullRunExceedsSmoke: true }),
    ).toEqual([]);
    expect(nodeExpectProblems({ docker: true })).toEqual([expect.stringMatching(/"docker" is not supported/)]);
    expect(nodeExpectProblems({ smokeTestsMin: -1, fullTestsMax: 1.5, fullRunExceedsSmoke: 'yes' })).toHaveLength(3);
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
  });
});
