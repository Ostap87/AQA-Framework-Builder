import { describe, expect, it } from 'vitest';
import { buildTimeFor, summarizeBuildTimes } from '../src/build-time.ts';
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
