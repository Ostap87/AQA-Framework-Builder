import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nothingToRun, parseShard, shardCombos } from '../../../harness/shard.mjs';

const HARNESS = join(import.meta.dirname, '..', '..', '..', 'harness');

describe('HARNESS_SHARD (plan 9i, R-P642)', () => {
  it('parses k/n and treats unset or empty as no shard', () => {
    expect(parseShard(undefined)).toBeUndefined();
    expect(parseShard('')).toBeUndefined();
    expect(parseShard(' 2/3 ')).toEqual({ index: 2, count: 3 });
    expect(parseShard('1/1')).toEqual({ index: 1, count: 1 });
  });

  it.each(['0/2', '3/2', '1/0', '2', '1/2/3', 'a/b', '-1/2', '1 / 2'])('rejects %s with a clear error', (value) => {
    expect(() => parseShard(value)).toThrow(`HARNESS_SHARD must be k/n with 1 <= k <= n (for example 1/2), got "${value}"`);
  });

  it('splits the sorted list round-robin, whatever the order of the names', () => {
    const names = ['e', 'a', 'd', 'c', 'b'];
    expect(shardCombos(names, { index: 1, count: 2 })).toEqual(['a', 'c', 'e']);
    expect(shardCombos(names, { index: 2, count: 2 })).toEqual(['b', 'd']);
    expect(shardCombos(names, undefined)).toBe(names);
  });

  it('covers every real combo exactly once and spreads every language over both shards', () => {
    const all = readdirSync(join(HARNESS, 'combos')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
    const shards = [1, 2].map((index) => shardCombos(all, { index, count: 2 }));
    expect([...shards[0]!, ...shards[1]!].sort()).toEqual(all);
    expect(Math.abs(shards[0]!.length - shards[1]!.length)).toBeLessThanOrEqual(1);
    for (const prefix of ['ts-', 'py-', 'py-preset-', 'py-starter-']) {
      const counts = shards.map((s) => s.filter((n) => n.startsWith(prefix)).length);
      expect(Math.abs(counts[0]! - counts[1]!), prefix).toBeLessThanOrEqual(1);
    }
  });

  it('makes run-harness exit 2 with a one-line error on an invalid HARNESS_SHARD before it runs anything (R-P662)', () => {
    const result = spawnSync(process.execPath, [join(HARNESS, 'run-harness.mjs'), 'defaults-multi'], {
      env: { ...process.env, HARNESS_SHARD: '3/2', HARNESS_COMBO_TIMEOUT_MINUTES: '', HARNESS_LOCK: 'off' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr.trim()).toBe('run-harness: HARNESS_SHARD must be k/n with 1 <= k <= n (for example 1/2), got "3/2"');
    expect(result.stdout).toBe('');
  });

  it('drops duplicate combo names before sharding and notes an empty shard with exit code 0 (R-P663)', () => {
    const result = spawnSync(process.execPath, [join(HARNESS, 'run-harness.mjs'), 'defaults-multi', 'defaults-multi'], {
      env: { ...process.env, HARNESS_SHARD: '2/2', HARNESS_COMBO_TIMEOUT_MINUTES: '', HARNESS_LOCK: 'off', HARNESS_REQUIRE_ALL: '' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('shard 2/2: 0 of 1 combos (HARNESS_SHARD)');
    expect(result.stdout).toContain('Nothing to run: shard 2/2 has no combo (more shards than combos)');
    expect(result.stdout).not.toContain('defaults-multi ...');
  });

  it('FAILs an empty combo list, and an empty shard with HARNESS_REQUIRE_ALL=1 (R-P668)', () => {
    const one = { index: 2, count: 2 };
    expect(nothingToRun([], [], undefined, false)).toEqual({ error: 'no combo to run: harness/combos has no combo file' });
    expect(nothingToRun([], [], one, false)).toEqual({ error: 'no combo to run: harness/combos has no combo file' });
    expect(nothingToRun(['a'], [], one, false)).toEqual({ note: 'Nothing to run: shard 2/2 has no combo (more shards than combos)' });
    expect(nothingToRun(['a'], [], one, true)).toEqual({
      error: 'shard 2/2 has no combo (more shards than combos); HARNESS_REQUIRE_ALL=1 makes this an error',
    });
    expect(nothingToRun(['a'], ['a'], undefined, true)).toBeUndefined();
    expect(nothingToRun(['a', 'b'], ['b'], one, true)).toBeUndefined();
    const result = spawnSync(process.execPath, [join(HARNESS, 'run-harness.mjs'), 'defaults-multi'], {
      env: { ...process.env, HARNESS_SHARD: '2/2', HARNESS_COMBO_TIMEOUT_MINUTES: '', HARNESS_LOCK: 'off', HARNESS_REQUIRE_ALL: '1' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe(
      'run-harness: shard 2/2 has no combo (more shards than combos); HARNESS_REQUIRE_ALL=1 makes this an error',
    );
  });
});
