import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { freshnessShards } from '../../../harness/freshness-shards.mjs';

const names = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);

describe('the harness shards of the weekly catalog check (W5)', () => {
  const combos = [...names('defaults-', 10), ...names('ts-', 70), ...names('py-', 20), ...names('cs-', 5)];

  it('runs every combo in three shards after a Java bump, whatever else changed', () => {
    for (const other of [false, true]) {
      const { combos: list, matrix } = freshnessShards({ java: true, typescript: other, python: other, csharp: other }, combos);
      // Empty means every combo for the harness (HARNESS_COMBOS).
      expect(list).toEqual([]);
      expect(matrix.include).toEqual([
        { shard: '1/3', 'shard-id': '1-of-3' },
        { shard: '2/3', 'shard-id': '2-of-3' },
        { shard: '3/3', 'shard-id': '3-of-3' },
      ]);
    }
  });

  it('runs the combos of the bumped languages only when Java did not change', () => {
    const ts = freshnessShards({ java: false, typescript: true, python: false, csharp: false }, combos);
    expect(ts.combos).toEqual(names('ts-', 70));
    expect(ts.matrix.include).toHaveLength(3);
    const py = freshnessShards({ java: false, typescript: false, python: true, csharp: false }, combos);
    expect(py.combos).toEqual(names('py-', 20));
    expect(py.matrix.include).toEqual([{ shard: '1/1', 'shard-id': '1-of-1' }]);
    expect(freshnessShards({ java: false, typescript: true, python: true, csharp: false }, combos).combos).toHaveLength(90);
    // Plan 10i: a C# bump runs the cs-* combos alone.
    const cs = freshnessShards({ java: false, typescript: false, python: false, csharp: true }, combos);
    expect(cs.combos).toEqual(names('cs-', 5));
    expect(cs.matrix.include).toEqual([{ shard: '1/1', 'shard-id': '1-of-1' }]);
    expect(freshnessShards({ java: false, typescript: true, python: true, csharp: true }, combos).combos).toHaveLength(95);
  });

  it('refuses a selection without a combo: an empty list would mean every combo, or none at all', () => {
    expect(() => freshnessShards({ java: false, typescript: false, python: false, csharp: false }, combos)).toThrow(/no catalog versions changed/);
    expect(() => freshnessShards({ java: false, typescript: true, python: false, csharp: false }, ['py-a'])).toThrow(/no combo/);
    expect(() => freshnessShards({ java: true, typescript: false, python: false, csharp: false }, [])).toThrow(/no combo/);
  });

  it('writes the outputs of the step for the combos of this repository', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fb-shards-'));
    try {
      const output = join(dir, 'out');
      const script = join(import.meta.dirname, '..', '..', '..', 'harness', 'freshness-shards.mjs');
      const run = (env: Record<string, string>) => spawnSync(process.execPath, [script], { env: { ...process.env, GITHUB_OUTPUT: output, ...env }, encoding: 'utf8' });
      const done = run({ JAVA: 'false', TYPESCRIPT: 'false', PYTHON: 'true', CSHARP: 'false' });
      expect(done.status, done.stderr).toBe(0);
      const text = readFileSync(output, 'utf8');
      expect(text).toMatch(/^combos=py-\S+( py-\S+)+$/m);
      expect(JSON.parse(/^matrix=(.*)$/m.exec(text)![1]!).include[0]).toHaveProperty('shard');
      expect(run({ JAVA: 'false', TYPESCRIPT: 'false', PYTHON: 'false', CSHARP: 'true' }).status).toBe(0);
      expect(readFileSync(output, 'utf8')).toMatch(/^combos=cs-\S+( cs-\S+)+$/m);
      expect(run({ JAVA: '', TYPESCRIPT: '', PYTHON: '', CSHARP: '' }).status).not.toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
