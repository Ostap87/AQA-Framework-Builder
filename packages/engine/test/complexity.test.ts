import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, ProjectInfo, Selection } from '../src/types.ts';
import { defaultSelection } from '../src/evaluate.ts';
import { resolve } from '../src/resolve.ts';
import { COMPLEXITY_LIMITS, complexity } from '../src/complexity.ts';
import { STALE_AFTER_DAYS, staleness, verifiedRange } from '../src/staleness.ts';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';

const project: ProjectInfo = {
  name: 'Demo',
  artifactId: 'demo',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'demo',
  environments: ['dev'],
  includeExamples: true,
};

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
});

function sel(choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}

const MINIMAL = { web: [], api: [], data: [], config: [], reports: [], utilities: [], patterns: [], ci: [], quality: [] };

describe('complexity (plan 3f, R-P8)', () => {
  it('a minimal selection is lean: score = options + distinct dependencies', () => {
    const c = complexity(resolve(catalog, sel(MINIMAL)));
    expect(c.level).toBe('lean');
    expect(c.score).toBe(c.chosen + c.auto + c.dependencies);
    expect(c.score).toBeLessThanOrEqual(COMPLEXITY_LIMITS.lean);
    expect(c.modules).toBe(1);
    expect(c.overloads).toEqual([]);
  });

  it('the multi-module defaults are moderate, count every module and only the plugin artifacts as plugins', () => {
    const c = complexity(resolve(catalog, sel({}, 'multi')));
    expect(c.level).toBe('moderate');
    expect(c.modules).toBeGreaterThan(1);
    expect(c.plugins).toBe(1);
    // GitHub and GitHub Actions are freemium: free for public repositories, paid beyond the free minutes.
    expect(c.paid).toEqual(['github', 'github-actions']);
    expect(c.deprecated).toEqual([]);
  });

  it('flags a step with overloadAt standalone options; an add-on of the same step does not count', () => {
    const c = complexity(resolve(catalog, sel({ web: ['playwright', 'selenium', 'selenide'] })));
    expect(c.overloads).toEqual([{ stepId: 'web', count: 3, limit: 3 }]);
    // WebDriverManager requires Selenium or Selenide, so it extends them and two engines stay below the limit.
    const addOn = complexity(resolve(catalog, sel({ web: ['selenium', 'selenide', 'webdrivermanager'] })));
    expect(addOn.overloads).toEqual([]);
  });

  it('lists deprecated and paid options', () => {
    const c = complexity(resolve(catalog, sel({ web: ['playwright', 'stagehand'], tms: ['allure-testops'] })));
    expect(c.deprecated).toEqual(['stagehand']);
    expect(c.paid).toContain('allure-testops');
  });
});

describe('staleness (plan 3f, R-P9)', () => {
  it('counts whole calendar days and is stale only after the limit', () => {
    expect(staleness('2026-12-06', '2026-12-06')).toEqual({ ageDays: 0, stale: false });
    expect(staleness('2026-12-06', '2027-03-06')).toEqual({ ageDays: STALE_AFTER_DAYS, stale: false });
    expect(staleness('2026-12-06', '2027-03-07')).toEqual({ ageDays: 91, stale: true });
    expect(staleness('2024-02-28', '2024-03-01', 1)).toEqual({ ageDays: 2, stale: true });
  });

  it('rejects a date that is not YYYY-MM-DD', () => {
    expect(() => staleness('2026-12-6', '2026-12-06')).toThrow(/YYYY-MM-DD/);
  });

  it('verifiedRange gives the earliest and the latest date', () => {
    expect(verifiedRange(['2026-12-05', '2026-12-03', '2026-12-06'])).toEqual({ from: '2026-12-03', to: '2026-12-06' });
    expect(verifiedRange([])).toBeNull();
  });
});
