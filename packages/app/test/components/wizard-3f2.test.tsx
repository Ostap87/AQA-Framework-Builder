import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildTimeFor, complexity, resolve } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

const checked = { source: 'https://example.org/allure-docs', verifiedAt: '2026-12-07' };

/** The fixture with tier-2 metrics and tier-3 criteria on the Reports step (plan 3f2). */
const compared: Catalog = {
  ...fixtureCatalog,
  steps: fixtureCatalog.steps.map((s) =>
    s.id === 'reports'
      ? {
          ...s,
          criteria: [
            { id: 'serverNeeded', label: { en: 'Needs a server', uk: 'Потрібен сервер' }, kind: 'boolean' },
            { id: 'output', label: { en: 'Report output', uk: 'Результат звіту' }, kind: 'text' },
          ],
        }
      : s,
  ),
  options: fixtureCatalog.options.map((o) => {
    if (o.id === 'allure') {
      return {
        ...o,
        githubRepo: 'allure-framework/allure-java',
        criteria: {
          serverNeeded: { value: false, note: { en: 'Local preview only', uk: 'Лише локальний перегляд' }, ...checked },
          output: { value: { en: 'Static HTML', uk: 'Статичний HTML' }, ...checked },
        },
      };
    }
    if (o.id === 'extent') return { ...o, githubRepo: 'extent-framework/extentreports-java' };
    return o;
  }),
  metrics: {
    collectedAt: '2026-12-07',
    source: 'https://docs.github.com/en/rest/repos/repos#get-a-repository',
    repositories: {
      'allure-framework/allure-java': {
        url: 'https://github.com/allure-framework/allure-java',
        stars: 12345,
        archived: false,
        pushedAt: '2026-12-01',
        latestRelease: { tag: '2.35.0', publishedAt: '2026-11-20' },
      },
      'extent-framework/extentreports-java': {
        url: 'https://github.com/extent-framework/extentreports-java',
        stars: 700,
        archived: true,
        pushedAt: '2025-01-01',
        latestRelease: null,
      },
    },
  },
};

describe('option comparison tiers 2 and 3 (plan 3f2)', () => {
  setupCleanWizard();

  it('shows sourced criteria and GitHub metrics as of their collection date', async () => {
    const { user } = renderWizard({ catalog: compared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toContain('Needs a server');
    expect(headers).toContain('Report output');
    expect(headers).toContain('GitHub (as of 2026-12-07)');

    const [allure, extent, chaintest] = within(table).getAllByRole('row').slice(1);
    expect(allure!.textContent).toContain('NoLocal preview only');
    expect(allure!.textContent).toContain('Static HTML');
    expect(allure!.textContent).toContain('checked 2026-12-07');
    const sources = within(allure!).getAllByRole('link', { name: /^Source Allure, / });
    expect(sources.map((a) => a.getAttribute('href'))).toEqual([checked.source, checked.source]);
    expect(allure!.textContent).toContain('12,345 stars');
    expect(allure!.textContent).toContain('Release 2.35.0 (2026-11-20)');
    expect(within(allure!).getByRole('link', { name: /allure-framework\/allure-java/ }).getAttribute('href')).toBe(
      'https://github.com/allure-framework/allure-java',
    );

    expect(extent!.textContent).toContain('not compared');
    expect(extent!.textContent).toContain('No GitHub releases');
    expect(extent!.textContent).toContain('Archived');
    expect(chaintest!.textContent).toContain('not on GitHub');
  });

  it('has no extra columns without criteria and metrics', async () => {
    const { user } = renderWizard();
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const headers = within(screen.getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent ?? '');
    expect(headers.some((h) => h.startsWith('GitHub'))).toBe(false);
    expect(headers).toHaveLength(10);
  });
});

describe('approximate build time (plan 3f2)', () => {
  setupCleanWizard();

  it('shows the measured smoke-run time of the selection level with its basis', () => {
    const state = initialState(bundledCatalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: bundledCatalog.steps.length }));
    const { level } = complexity(resolve(bundledCatalog, state.selection));
    const time = buildTimeFor(bundledCatalog.buildTime, level);
    expect(time).toBeDefined();
    renderWizard({ catalog: bundledCatalog });
    const section = screen.getByRole('region', { name: 'Complexity' });
    expect(section.textContent).toContain(
      `Approximate build time: about ${time!.medianSeconds} s (measured ${time!.minSeconds} to ${time!.maxSeconds} s on ${time!.combos} harness combos of this level).`,
    );
    expect(section.textContent).toContain(`Measured ${bundledCatalog.buildTime!.measuredAt} on ${bundledCatalog.buildTime!.host}.`);
  });

  it('is left out when the catalog has no build-time data', () => {
    const { buildTime: _unused, ...withoutBuildTime } = bundledCatalog;
    const state = initialState(withoutBuildTime);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: bundledCatalog.steps.length }));
    renderWizard({ catalog: withoutBuildTime });
    expect(screen.getByRole('region', { name: 'Complexity' }).textContent).not.toContain('Approximate build time');
  });
});
