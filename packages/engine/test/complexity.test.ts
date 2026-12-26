import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, ProjectInfo, Selection } from '../src/types.ts';
import { defaultSelection } from '../src/evaluate.ts';
import { resolve } from '../src/resolve.ts';
import { applyPreset } from '../src/preset.ts';
import { COMPLEXITY_LIMITS, COMPLEXITY_LIMITS_BY_LANGUAGE, complexity } from '../src/complexity.ts';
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

describe('complexity of npm and PyPI selections (audit P1-3)', () => {
  const load = (language: string) => loadCatalogFromDir(join(import.meta.dirname, '../../../catalog', language));
  const resolveIn = (c: Catalog, choices?: Record<string, string[]>) => {
    const base = defaultSelection(c, project);
    return resolve(c, { ...base, language: c.language, choices: choices ?? base.choices });
  };
  const combo = (name: string): Record<string, string[]> =>
    JSON.parse(readFileSync(join(import.meta.dirname, '../../../harness/combos', `${name}.json`), 'utf8')).choices;

  it.each(['typescript', 'python', 'csharp'])('%s: counts the distinct packages, dev packages included', async (language) => {
    const c = await load(language);
    const resolved = resolveIn(c);
    const names = new Set(
      resolved.options.flatMap(({ variant }) => [...(variant.packages ?? []).map((p) => p.name), ...(variant.nuget ?? []).map((p) => p.id.toLowerCase())]),
    );
    const result = complexity(resolved);
    expect(result.dependencies).toBe(names.size);
    expect(result.dependencies).toBeGreaterThan(0);
    expect(result.score).toBe(result.chosen + result.auto + result.dependencies);
  });

  it.each([
    ['typescript', 'ts'],
    ['python', 'py'],
  ])('%s: the minimal starter is lean, the defaults moderate, the gaming preset heavy', async (language, prefix) => {
    const c = await load(language);
    const minimal = complexity(resolveIn(c, c.starters!.find((s) => s.id === 'minimal')!.choices));
    const defaults = complexity(resolveIn(c));
    const gaming = complexity(resolveIn(c, combo(`${prefix}-preset-gaming-single`)));
    expect([minimal.level, defaults.level, gaming.level]).toEqual(['lean', 'moderate', 'heavy']);
    // The Java limits would call the gaming preset moderate.
    expect(gaming.score).toBeLessThanOrEqual(COMPLEXITY_LIMITS.moderate);
  });

  it.each([
    ['java', 'preset-', ''],
    ['typescript', 'ts-preset-', '-single'],
    ['python', 'py-preset-', '-single'],
    ['csharp', 'cs-preset-', '-single'],
  ])('%s: the defaults keep a fifth of headroom and the domain presets split around the moderate limit', async (language, prefix, suffix) => {
    const c = await load(language);
    const limits = COMPLEXITY_LIMITS_BY_LANGUAGE[c.language];
    const defaults = complexity(resolveIn(c));
    expect(defaults.level).toBe('moderate');
    expect(defaults.score * 1.2).toBeLessThanOrEqual(limits.moderate);
    expect(limits.lean).toBe(Math.floor(defaults.score / 2));
    const presets = c.presets!.map((p) => complexity(resolveIn(c, combo(`${prefix}${p.id}${suffix}`))));
    expect(presets.every((p) => p.level !== 'lean')).toBe(true);
    const moderate = presets.filter((p) => p.level === 'moderate').length;
    expect(moderate / presets.length).toBeGreaterThanOrEqual(0.4);
    expect(moderate / presets.length).toBeLessThanOrEqual(0.6);
  });
});
describe('complexity of C# selections (plan 10a, R-T621; plan v4, R-C418)', () => {
  it('lean is half the defaults, moderate the median of the domain presets', async () => {
    const c = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/csharp'));
    const limits = COMPLEXITY_LIMITS_BY_LANGUAGE.csharp;
    const base = defaultSelection(c, project);
    const score = (choices: Record<string, string[]>) => complexity(resolve(c, { ...base, language: 'csharp', choices }));
    const defaults = score(base.choices);
    expect(limits.lean).toBe(Math.floor(defaults.score / 2));
    const presets = c.presets!.map((p) => complexity(resolve(c, { ...applyPreset(c, base, p.id).selection, language: 'csharp' })).score).sort((a, b) => a - b);
    expect(presets).toHaveLength(14);
    expect(limits.moderate).toBe(Math.floor((presets[6]! + presets[7]!) / 2));
    expect(defaults.level).toBe('moderate');
    expect(score(c.starters!.find((s) => s.id === 'minimal')!.choices).level).toBe('lean');
    // Every option the single-choice steps and the 10b and 10g incompatibilities allow, one tutorial language: heavy, and so is
    // the same without the options of plan 10c (several CI systems, retries); the web-api starter stays moderate.
    const all: Record<string, string[]> = {};
    for (const o of c.options) (all[o.step] ??= []).push(o.id);
    Object.assign(all, { build: ['dotnet-10'], runner: ['nunit'], approach: ['classic'], vcs: ['github'], logging: ['serilog'], tms: ['xray'], learning: ['tutorial-en'] });
    all['web'] = all['web']!.filter((id) => id !== 'selenium' && id !== 'atata');
    all['config'] = all['config']!.filter((id) => id !== 'reqnroll-di');
    all['mobile'] = all['mobile']!.filter((id) => id !== 'sauce-labs');
    // Plan v3: Allure.Reqnroll needs Reqnroll, like reqnroll-di.
    all['reports'] = all['reports']!.filter((id) => id !== 'allure-reqnroll');
    all['ci'] = all['ci']!.filter((id) => id !== 'gitlab-ci' && id !== 'bitbucket-pipelines');
    // 10h: Podman conflicts with Docker, Selenium Grid needs Selenium.
    all['infrastructure'] = all['infrastructure']!.filter((id) => id !== 'podman' && id !== 'selenium-grid');
    // The databases (10d) add a heavy kind of their own (a database driver, migrations and containers) and hidden options
    // the resolver picks by driver.
    delete all['db'];
    // 10f: Loadable Component and axe-core for Selenium need Selenium, Renovate conflicts with Dependabot.
    all['patterns'] = all['patterns']!.filter((id) => id !== 'loadable-component');
    all['nonfunctional'] = all['nonfunctional']!.filter((id) => id !== 'axe-selenium');
    all['quality'] = all['quality']!.filter((id) => id !== 'renovate');
    expect(score(all).level).toBe('heavy');
    expect(score({ ...all, api: ['playwright-api', 'restsharp'], protocols: [], utilities: [] }).level).toBe('heavy');
    const webApi = c.starters!.find((s) => s.id === 'web-api')!.choices;
    expect(score(webApi).level).toBe('moderate');
    // Plan 10c adds no defaults: one more API client keeps the web-api starter moderate, every protocol goes beyond the
    // typical project, as in the other languages.
    expect(score({ ...webApi, api: [...(webApi['api'] ?? []), 'httpclient'] }).level).toBe('moderate');
    expect(score({ ...base.choices, protocols: all['protocols']! }).level).toBe('heavy');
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
