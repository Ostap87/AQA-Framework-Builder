import { cleanup, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { complexity, resolve } from '@fb/engine';
import type { Catalog, CatalogBuildTime, Selection } from '@fb/engine';
import { bundledCatalogFor } from '../../src/data/catalog-bundle.ts';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState } from '../../src/model/state.ts';
import { renderWizard, setupCleanWizard } from './helpers.tsx';

const level = (median: number) => ({ combos: 3, minSeconds: median - 1, medianSeconds: median, maxSeconds: median + 1 });
const levels = (median: number) => ({ lean: level(median), moderate: level(median), heavy: level(median) });

/** The bundled catalog with made-up per-package-manager times, so the test does not follow the measured numbers. */
function withBuildTime(catalog: Catalog, packageManagers: CatalogBuildTime['packageManagers'], estimates?: CatalogBuildTime['estimates']): Catalog {
  return {
    ...catalog,
    buildTime: { measuredAt: '2026-12-20', command: 'install + smoke', host: 'test host', basis: { en: 'Basis.', uk: 'Основа.' }, levels: levels(10), packageManagers, ...(estimates && { estimates }) },
  };
}

/** The id of the buildtool option of `catalog` whose variant pins `tool` (`poetry@…`). */
function buildtoolOf(catalog: Catalog, tool: string): string {
  return catalog.options.find((o) => o.step === 'buildtool' && o.versions.some((v) => v.packageManager?.startsWith(`${tool}@`)))!.id;
}

/** Renders the wizard on its Project step (the complexity panel) with `selection`, and returns the panel's text. */
function complexityText(catalog: Catalog, edit: (selection: Selection) => Selection, lang: 'en' | 'uk' = 'en'): string {
  const state = initialState(catalog);
  const selection = edit(state.selection);
  // The fixture times are the same on every level; resolving checks that the edited selection is valid.
  expect(complexity(resolve(catalog, selection)).level).toBeDefined();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, selection, lang, stepIndex: catalog.steps.length }));
  renderWizard({ catalog });
  return screen.getByRole('region', { name: lang === 'en' ? 'Complexity' : 'Складність' }).textContent ?? '';
}

const buildtool = (ids: string[]) => (s: Selection): Selection => ({ ...s, choices: { ...s.choices, buildtool: ids } });

describe('build-time estimate per Python package manager (plan 9i)', () => {
  setupCleanWizard();
  const python = withBuildTime(
    bundledCatalogFor('python')!,
    { uv: levels(20), poetry: levels(30), pip: levels(40) },
    { poetry: { from: 'uv', model: 'offset', seconds: 10, pairs: 5 }, pip: { from: 'uv', model: 'factor', factor: 2, pairs: 5 } },
  );

  it('shows uv when no buildtool option is chosen (the build option pins uv)', () => {
    const text = complexityText(python, buildtool([]));
    expect(text).toContain('about 20 s (measured 19 to 21 s on 3 harness combos of this level). Measured with uv.');
  });

  it('falls back to uv, not npm, when no Python option pins a package manager', () => {
    const unpinned = { ...python, options: python.options.map((o) => ({ ...o, versions: o.versions.map(({ packageManager: _unused, ...v }) => v) })) };
    const text = complexityText(unpinned, buildtool([]));
    expect(text).toContain('about 20 s');
    expect(text).toContain('Measured with uv.');
  });

  it('shows Poetry and pip, not the uv of the build option, when the buildtool step chooses them', () => {
    expect(complexityText(python, buildtool([buildtoolOf(python, 'poetry')]))).toContain('about 30 s');
    const text = screen.getByRole('region', { name: 'Complexity' }).textContent;
    // Plan 9i (R-P578): Poetry and pip are estimated from uv, not measured with them.
    expect(text).toContain('about 30 s (measured 29 to 31 s on 3 harness combos of this level). Estimated from uv measurements.');
    expect(text).not.toContain('Measured with');
  });

  it('shows pip', () => {
    const text = complexityText(python, buildtool([buildtoolOf(python, 'pip')]));
    expect(text).toContain('about 40 s');
    expect(text).toContain('Estimated from uv measurements.');
    expect(text).not.toContain('Measured with pip.');
  });

  it('labels the estimate in Ukrainian', () => {
    expect(complexityText(python, buildtool([buildtoolOf(python, 'poetry')]), 'uk')).toContain('Оцінка на основі вимірів uv.');
  });

  it('writes the measuring host and the combos in Ukrainian, not "22 CPUs" and "harness"', () => {
    const hosted = { ...python, buildTime: { ...python.buildTime!, host: 'win32-x64, 22 CPUs, Node.js v24.24.0' } };
    const text = complexityText(hosted, buildtool([]), 'uk');
    expect(text).toContain('на 3 контрольних комбінаціях цього рівня');
    expect(text).toContain('на win32-x64, 22 ядра, Node.js v24.24.0.');
    expect(text).not.toMatch(/harness|CPUs/);
    cleanup();
    expect(complexityText({ ...hosted, buildTime: { ...hosted.buildTime, host: 'linux-x64, 21 CPUs' } }, buildtool([]), 'uk')).toContain('21 ядро');
    cleanup();
    expect(complexityText({ ...hosted, buildTime: { ...hosted.buildTime, host: 'linux-x64, 16 CPUs' } }, buildtool([]), 'uk')).toContain('16 ядер');
    cleanup();
    expect(complexityText(hosted, buildtool([]))).toContain('on win32-x64, 22 CPUs, Node.js v24.24.0.');
  });

  it('keeps \"Measured with poetry.\" for a catalog that measured Poetry itself (no estimates)', () => {
    const measured = withBuildTime(bundledCatalogFor('python')!, { uv: levels(20), poetry: levels(30) });
    expect(complexityText(measured, buildtool([buildtoolOf(measured, 'poetry')]))).toContain('Measured with poetry.');
  });

  it('keeps the TypeScript estimate: npm without a buildtool option, pnpm with it', () => {
    const ts = withBuildTime(bundledCatalogFor('typescript')!, { npm: levels(50), pnpm: levels(60) });
    expect(complexityText(ts, buildtool([]))).toContain('about 50 s');
    expect(screen.getByRole('region', { name: 'Complexity' }).textContent).toContain('Measured with npm.');
  });

  it('keeps pnpm for TypeScript', () => {
    const ts = withBuildTime(bundledCatalogFor('typescript')!, { npm: levels(50), pnpm: levels(60) });
    const text = complexityText(ts, buildtool([buildtoolOf(ts, 'pnpm')]));
    expect(text).toContain('about 60 s');
    expect(text).toContain('Measured with pnpm.');
  });
});
