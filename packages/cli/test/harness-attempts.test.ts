import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  combineAttempts, comboRetries, countResults, reportToGitHub, resultsDocument, retryBudget, withCommandTimeouts,
} from '../../../harness/attempts.mjs';
import type { Attempt, Row } from '../../../harness/attempts.mjs';

const pass: Attempt = { result: 'PASS', note: 'smoke: 3 tests', seconds: '10.0' };
const fail: Attempt = { result: 'FAIL', note: 'exit code 1 (smoke run)', seconds: '20.5' };
const row = (name: string, ...attempts: Attempt[]): Row => ({ name, ...combineAttempts(attempts) }) as Row;

describe('the retry of a failed combo (W5)', () => {
  it('is on by default, off with HARNESS_RETRIES=0, and rejects anything else', () => {
    expect(comboRetries({})).toBe(1);
    expect(comboRetries({ HARNESS_RETRIES: '0' })).toBe(0);
    for (const value of ['2', 'yes', '-1']) expect(() => comboRetries({ HARNESS_RETRIES: value })).toThrow(/HARNESS_RETRIES must be 0 or 1/);
  });

  it('retries only failures, and stops retrying when many combos fail', () => {
    const budget = retryBudget(1, 2);
    expect(budget.take(pass)).toBe(false);
    expect(budget.take({ result: 'SKIP' })).toBe(false);
    expect([budget.take(fail), budget.take(fail), budget.take(fail)]).toEqual([true, true, false]);
    expect(retryBudget(0).take(fail)).toBe(false);
    const standard = retryBudget(1);
    expect([1, 2, 3, 4, 5, 6].map(() => standard.take(fail))).toEqual([true, true, true, true, true, false]);
  });

  it('never retries a combo that hung: a retry would hide the cause', () => {
    const budget = retryBudget(1, 1);
    expect(budget.take({ ...fail, hung: true })).toBe(false);
    // It does not use up the budget either.
    expect(budget.take(fail)).toBe(true);
    expect(resultsDocument([row('a', { ...fail, hung: true }), row('b', fail)], { planned: 2, complete: true }).combos.map((c) => c.attempts[0]!.hung)).toEqual([true, false]);
  });

  it('calls a combo that fails and then passes FLAKY, with the reason of the failure', () => {
    const flaky = row('a', { ...fail }, { ...pass });
    expect(flaky.result).toBe('FLAKY');
    expect(flaky.note).toContain('first attempt: exit code 1 (smoke run)');
    expect(flaky.seconds).toBe('30.5');
    expect(flaky.attempts.map((a) => a.result)).toEqual(['FAIL', 'PASS']);
  });

  it('never hides a failure that repeats, nor one whose retry could not run', () => {
    expect(row('a', fail, { ...fail, note: 'exit code 1 (full run)' })).toMatchObject({
      result: 'FAIL',
      note: 'failed twice; first attempt: exit code 1 (smoke run); retry: exit code 1 (full run)',
    });
    expect(row('a', fail, { result: 'SKIP', note: 'no JDK', seconds: '0.1' }).result).toBe('FAIL');
  });

  it('leaves a single attempt as it is', () => {
    expect(row('a', pass)).toMatchObject({ result: 'PASS', note: 'smoke: 3 tests', seconds: '10.0' });
    expect(row('a', fail)).toMatchObject({ result: 'FAIL', note: 'exit code 1 (smoke run)' });
  });

  it('fails a combo with a timed-out command, also when the combo expected that command to fail', () => {
    expect(withCommandTimeouts(pass, [])).toBe(pass);
    expect(withCommandTimeouts(pass, ['timeout: git did not finish'])).toMatchObject({ result: 'FAIL', note: 'timeout: git did not finish; smoke: 3 tests' });
    // The note of a combo that already names the time-out is not doubled.
    expect(withCommandTimeouts({ result: 'FAIL', note: 'Error: timeout: x' }, ['timeout: x']).note).toBe('timeout: x');
  });
});

describe('the machine-readable results of a harness run (W5)', () => {
  const rows = [row('a', pass), row('b', fail, pass), row('c', fail, fail), row('d', { result: 'SKIP', note: 'no JDK', seconds: '0.1' })];

  it('counts FLAKY apart from PASS and FAIL', () => {
    expect(countResults(rows)).toEqual({ PASS: 1, FLAKY: 1, FAIL: 1, SKIP: 1 });
    expect(countResults([])).toEqual({ PASS: 0, FLAKY: 0, FAIL: 0, SKIP: 0 });
  });

  it('holds every attempt, the shard and whether the run is complete', () => {
    const document = resultsDocument(rows, { planned: 9, shard: { index: 1, count: 3 }, complete: false });
    expect(document).toMatchObject({ schemaVersion: 1, shard: '1/3', complete: false, planned: 9, totals: { FLAKY: 1 } });
    expect(document.combos[1]).toMatchObject({
      name: 'b',
      result: 'FLAKY',
      seconds: 30.5,
      attempts: [
        { result: 'FAIL', note: 'exit code 1 (smoke run)', seconds: 20.5 },
        { result: 'PASS', note: 'smoke: 3 tests', seconds: 10 },
      ],
    });
    expect(resultsDocument([], { planned: 0, complete: true }).shard).toBeNull();
  });

  it('warns on GitHub about every FLAKY combo and lists it in the summary; a note cannot break either', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fb-attempts-'));
    try {
      const summary = join(dir, 'summary');
      writeFileSync(summary, '');
      const lines: string[] = [];
      const hostile = row('b', { ...fail, note: 'a | b\n::error::x 100%' }, pass);
      reportToGitHub([rows[0]!, hostile, rows[2]!], { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary }, (line) => lines.push(line));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^::warning title=FLAKY b::.*100%25$/);
      const text = readFileSync(summary, 'utf8');
      expect(text).toMatch(/^\| b \| FLAKY \| .*a \\\| b/m);
      expect(text).toMatch(/^\| c \| FAIL \|/m);
      expect(text).not.toMatch(/^\| a \|/m);
      reportToGitHub(rows, {}, (line) => lines.push(line));
      expect(lines).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
