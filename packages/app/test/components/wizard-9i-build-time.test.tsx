import { screen } from '@testing-library/react';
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
function withBuildTime(catalog: Catalog, packageManagers: CatalogBuildTime['packageManagers']): Catalog {
  return {
    ...catalog,
    buildTime: { measuredAt: '2026-12-20', command: 'install + smoke', host: 'test host', basis: { en: 'Basis.', uk: 'Основа.' }, levels: levels(10), packageManagers },
  };
}

/** The id of the buildtool option of `catalog` whose variant pins `tool` (`poetry@…`). */
function buildtoolOf(catalog: Catalog, tool: string): string {
  return catalog.options.find((o) => o.step === 'buildtool' && o.versions.some((v) => v.packageManager?.startsWith(`${tool}@`)))!.id;
}

/** Renders the wizard on its Project step (the complexity panel) with `selection`, and returns the panel's text. */
function complexityText(catalog: Catalog, edit: (selection: Selection) => Selection): string {
  const state = initialState(catalog);
  const selection = edit(state.selection);
  // The fixture times are the same on every level; resolving checks that the edited selection is valid.
  expect(complexity(resolve(catalog, selection)).level).toBeDefined();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, selection, lang: 'en', stepIndex: catalog.steps.length }));
  renderWizard({ catalog });
  return screen.getByRole('region', { name: 'Complexity' }).textContent ?? '';
}

const buildtool = (ids: string[]) => (s: Selection): Selection => ({ ...s, choices: { ...s.choices, buildtool: ids } });

describe('build-time estimate per Python package manager (plan 9i)', () => {
  setupCleanWizard();
  const python = withBuildTime(bundledCatalogFor('python')!, { uv: levels(20), poetry: levels(30), pip: levels(40) });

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
    expect(screen.getByRole('region', { name: 'Complexity' }).textContent).toContain('Measured with poetry.');
  });

  it('shows pip', () => {
    const text = complexityText(python, buildtool([buildtoolOf(python, 'pip')]));
    expect(text).toContain('about 40 s');
    expect(text).toContain('Measured with pip.');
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
