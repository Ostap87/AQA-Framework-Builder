import { describe, expect, it } from 'vitest';
import { buildTimeFor, pairedBuildTimes, summarizeBuildTimes } from '../src/build-time.ts';
import type { PackageManagerSample } from '../src/build-time.ts';
import type { CatalogBuildTime } from '../src/types.ts';

describe('summarizeBuildTimes', () => {
  it('computes min, median and max per level in whole seconds and leaves out empty levels', () => {
    const levels = summarizeBuildTimes([
      { level: 'lean', seconds: 20.4 },
      { level: 'lean', seconds: 31.6 },
      { level: 'lean', seconds: 25.1 },
      { level: 'heavy', seconds: 90 },
      { level: 'heavy', seconds: 61 },
    ]);
    expect(levels).toEqual({
      lean: { combos: 3, minSeconds: 20, medianSeconds: 25, maxSeconds: 32 },
      heavy: { combos: 2, minSeconds: 61, medianSeconds: 76, maxSeconds: 90 },
    });
  });

  it('returns no levels without samples', () => {
    expect(summarizeBuildTimes([])).toEqual({});
  });
});

describe('buildTimeFor', () => {
  const buildTime: CatalogBuildTime = {
    measuredAt: '2026-12-07',
    command: 'mvnw test',
    host: 'test',
    basis: { en: 'b', uk: 'b' },
    levels: { lean: { combos: 1, minSeconds: 1, medianSeconds: 1, maxSeconds: 1 } },
  };

  it('finds the level, or nothing for a missing level or catalog', () => {
    expect(buildTimeFor(buildTime, 'lean')?.medianSeconds).toBe(1);
    expect(buildTimeFor(buildTime, 'heavy')).toBeUndefined();
    expect(buildTimeFor(undefined, 'lean')).toBeUndefined();
  });
});

describe('buildTimeFor per package manager (plan 7i2)', () => {
  const level = (median: number) => ({ combos: 1, minSeconds: median, medianSeconds: median, maxSeconds: median });
  const buildTime: CatalogBuildTime = {
    measuredAt: '2026-12-14',
    command: '<package manager> install + <package manager> run test:smoke',
    host: 'test',
    basis: { en: 'b', uk: 'b' },
    levels: { lean: level(30), moderate: level(60) },
    packageManagers: { npm: { lean: level(20) }, pnpm: { lean: level(10), moderate: level(40) } },
  };

  it("prefers the package manager's own level, else the level over every package manager", () => {
    expect(buildTimeFor(buildTime, 'lean', 'pnpm')?.medianSeconds).toBe(10);
    expect(buildTimeFor(buildTime, 'moderate', 'npm')?.medianSeconds).toBe(60);
    expect(buildTimeFor(buildTime, 'lean', 'yarn')?.medianSeconds).toBe(30);
    expect(buildTimeFor(buildTime, 'lean')?.medianSeconds).toBe(30);
    expect(buildTimeFor(buildTime, 'heavy', 'pnpm')).toBeUndefined();
  });
});

describe('pairedBuildTimes (plan 9i)', () => {
  const run = (combo: string, packageManager: PackageManagerSample['packageManager'], seconds: number, level: PackageManagerSample['level'] = 'lean') =>
    ({ combo, packageManager, seconds, level }) satisfies PackageManagerSample;
  const FACTOR = { poetry: 'factor', pip: 'factor' } as const;

  it('takes the median of repeated runs and the base levels over every combo timed with the base', () => {
    const result = pairedBuildTimes(
      [run('a', 'uv', 10), run('a', 'uv', 30), run('a', 'uv', 14), run('b', 'uv', 40, 'moderate'), run('c', 'uv', 20)],
      'uv',
      FACTOR,
    );
    expect(result.levels).toEqual({
      lean: { combos: 2, minSeconds: 14, medianSeconds: 17, maxSeconds: 20 },
      moderate: { combos: 1, minSeconds: 40, medianSeconds: 40, maxSeconds: 40 },
    });
    expect(result.packageManagers).toEqual({ uv: result.levels });
    expect(result.estimates).toEqual({});
  });

  it('scales the base samples by the median ratio over the paired combos, leaving out a manager without a pair', () => {
    const result = pairedBuildTimes(
      [
        run('a', 'uv', 10), run('b', 'uv', 20), run('c', 'uv', 40, 'heavy'),
        run('a', 'poetry', 15), run('a', 'poetry', 25), run('b', 'poetry', 30), run('c', 'poetry', 80, 'heavy'),
        run('a', 'pip', 30), run('z', 'pip', 99),
        run('y', 'npm', 5),
      ],
      'uv',
      { ...FACTOR, npm: 'factor' },
    );
    // poetry: a 20/10 = 2, b 30/20 = 1.5, c 80/40 = 2 -> median 2; pip: only a pairs (3); npm has no uv pair.
    expect(result.estimates).toEqual({
      poetry: { from: 'uv', model: 'factor', factor: 2, pairs: 3 },
      pip: { from: 'uv', model: 'factor', factor: 3, pairs: 1 },
    });
    expect(result.packageManagers.poetry).toEqual({
      lean: { combos: 2, minSeconds: 20, medianSeconds: 30, maxSeconds: 40 },
      heavy: { combos: 1, minSeconds: 80, medianSeconds: 80, maxSeconds: 80 },
    });
    expect(result.packageManagers.pip?.heavy).toEqual({ combos: 1, minSeconds: 120, medianSeconds: 120, maxSeconds: 120 });
    expect(result.packageManagers.npm).toBeUndefined();
    expect(result.levels.lean).toEqual({ combos: 2, minSeconds: 10, medianSeconds: 15, maxSeconds: 20 });
  });

  it('adds the median difference for an offset model instead of scaling (Poetry, R-P577)', () => {
    const result = pairedBuildTimes(
      [
        run('a', 'uv', 10), run('b', 'uv', 20), run('c', 'uv', 200, 'heavy'),
        // Differences 35, 34.4 (b's median 54.4) and 40 -> median 35; a factor (ratios 4.5, 2.72, 1.2) would give lean 27 to 54.
        run('a', 'poetry', 45), run('b', 'poetry', 52), run('b', 'poetry', 56.8), run('z', 'poetry', 500),
        run('a', 'pip', 30), run('c', 'poetry', 240, 'heavy'),
      ],
      'uv',
      { poetry: 'offset', pip: 'factor' },
    );
    expect(result.estimates).toEqual({
      poetry: { from: 'uv', model: 'offset', seconds: 35, pairs: 3 },
      pip: { from: 'uv', model: 'factor', factor: 3, pairs: 1 },
    });
    expect(result.packageManagers.poetry).toEqual({
      lean: { combos: 2, minSeconds: 45, medianSeconds: 50, maxSeconds: 55 },
      heavy: { combos: 1, minSeconds: 235, medianSeconds: 235, maxSeconds: 235 },
    });
    expect(result.packageManagers.pip?.heavy?.maxSeconds).toBe(600);
  });

  it('rounds the factor to two decimals and the offset to whole seconds, leaves out a manager without a model and returns nothing without base samples', () => {
    const result = pairedBuildTimes([run('a', 'uv', 3), run('a', 'pip', 4), run('a', 'poetry', 15.6), run('a', 'npm', 9)], 'uv', { pip: 'factor', poetry: 'offset' });
    expect(result.estimates).toEqual({ pip: { from: 'uv', model: 'factor', factor: 1.33, pairs: 1 }, poetry: { from: 'uv', model: 'offset', seconds: 13, pairs: 1 } });
    expect(result.packageManagers.npm).toBeUndefined();
    expect(pairedBuildTimes([run('a', 'pip', 4)], 'uv', FACTOR)).toEqual({ levels: {}, packageManagers: {}, estimates: {} });
  });

  it('throws on an unknown model instead of treating it as a factor', () => {
    const models = { pip: 'factor', poetry: 'bogus' } as unknown as Parameters<typeof pairedBuildTimes>[2];
    expect(() => pairedBuildTimes([run('a', 'uv', 3), run('a', 'poetry', 6)], 'uv', models)).toThrow(/unknown model "bogus" for poetry/);
    expect(() => pairedBuildTimes([], 'uv', models)).toThrow(/unknown model "bogus" for poetry/);
  });
});
describe('buildTimeFor with Python package managers (plan 9i)', () => {
  const level = (median: number) => ({ combos: 1, minSeconds: median, medianSeconds: median, maxSeconds: median });
  const buildTime: CatalogBuildTime = {
    measuredAt: '2026-12-20',
    command: 'install + pytest -m smoke',
    host: 'test',
    basis: { en: 'b', uk: 'b' },
    levels: { lean: level(30) },
    packageManagers: { uv: { lean: level(30) }, poetry: { lean: level(45) }, pip: { lean: level(60) } },
  };

  it("finds uv's, Poetry's and pip's own level", () => {
    expect(buildTimeFor(buildTime, 'lean', 'uv')?.medianSeconds).toBe(30);
    expect(buildTimeFor(buildTime, 'lean', 'poetry')?.medianSeconds).toBe(45);
    expect(buildTimeFor(buildTime, 'lean', 'pip')?.medianSeconds).toBe(60);
  });
});
