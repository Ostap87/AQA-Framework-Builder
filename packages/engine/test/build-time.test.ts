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
