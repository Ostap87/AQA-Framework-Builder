import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

/** The fixture with PyPI metrics (plan 9i, N3): the downloads come from pypistats.org. */
const pypiCompared: Catalog = {
  ...fixtureCatalog,
  language: 'python',
  options: fixtureCatalog.options.map((o) =>
    o.id === 'allure'
      ? { ...o, githubRepo: 'allure-framework/allure-python', versions: [{ label: 'current', version: '2.15.0', artifacts: [], packages: [{ name: 'allure-pytest', version: '2.15.0' }] }] }
      : o,
  ),
  metrics: {
    collectedAt: '2026-12-17',
    source: 'https://docs.github.com/en/rest/repos/repos#get-a-repository',
    repositories: {
      'allure-framework/allure-python': {
        url: 'https://github.com/allure-framework/allure-python',
        stars: 765,
        archived: false,
        pushedAt: '2026-12-10',
        latestRelease: null,
      },
    },
    downloadsSource: 'https://pypistats.org/api/packages/',
    packages: { 'allure-pytest': { weeklyDownloads: 98765, repository: 'allure-framework/allure-python' } },
  },
};

describe('PyPI metrics in the comparison (plan 9i)', () => {
  setupCleanWizard();

  it('names PyPI in the column title and shows the weekly downloads', async () => {
    const { user } = renderWizard({ catalog: pypiCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toContain('GitHub and PyPI (as of 2026-12-17)');
    expect(within(table).getAllByRole('row')[1]!.textContent).toContain('allure-pytest: 98,765 downloads a week');
  });

  it('lists the PyPI packages of the default variant as the dependencies (audit P1-3)', async () => {
    const { user } = renderWizard({ catalog: pypiCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    const column = within(table).getAllByRole('columnheader').findIndex((h) => h.textContent === 'Dependencies');
    expect(within(within(table).getAllByRole('row')[1]!).getAllByRole('cell')[column - 1]!.textContent).toBe('allure-pytest');
  });
});
