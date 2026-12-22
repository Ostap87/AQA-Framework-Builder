import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

/** The fixture with npm metrics (plan 7i2): Allure names its repository, ChainTest only has an npm package. */
const npmCompared: Catalog = {
  ...fixtureCatalog,
  // The dependencies column reads npm packages in an npm catalog only (audit P1-3: one function per language).
  language: 'typescript',
  options: fixtureCatalog.options.map((o) => {
    if (o.id === 'allure') {
      return { ...o, githubRepo: 'allure-framework/allure-js', versions: [{ label: 'current', version: '3.0.0', artifacts: [], packages: [{ name: 'allure-playwright', version: '3.0.0' }] }] };
    }
    if (o.id === 'chaintest') return { ...o, versions: [{ label: 'current', version: '1.0.0', artifacts: [], packages: [{ name: '@chain/test', version: '1.0.0' }] }] };
    return o;
  }),
  metrics: {
    collectedAt: '2026-12-14',
    source: 'https://docs.github.com/en/rest/repos/repos#get-a-repository',
    repositories: {
      'allure-framework/allure-js': {
        url: 'https://github.com/allure-framework/allure-js',
        stars: 321,
        archived: false,
        pushedAt: '2026-12-10',
        latestRelease: { tag: 'v3.0.0', publishedAt: '2026-12-01' },
      },
      'chain/test': { url: 'https://github.com/chain/test', stars: 9, archived: false, pushedAt: '2026-12-02', latestRelease: null },
    },
    downloadsSource: 'https://api.npmjs.org/downloads/point/last-week/',
    packages: {
      'allure-playwright': { weeklyDownloads: 1234567, repository: 'allure-framework/allure-js' },
      '@chain/test': { weeklyDownloads: 42, repository: 'chain/test' },
    },
  },
};

describe('npm metrics in the comparison (plan 7i2)', () => {
  setupCleanWizard();

  it("shows weekly downloads and the package's repository when the option names none", async () => {
    const { user } = renderWizard({ catalog: npmCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toContain('GitHub and npm (as of 2026-12-14)');
    const [allure, extent, chaintest] = within(table).getAllByRole('row').slice(1);
    expect(allure!.textContent).toContain('321 stars');
    expect(allure!.textContent).toContain('allure-playwright: 1,234,567 downloads a week');
    expect(extent!.textContent).toContain('not on GitHub');
    expect(within(chaintest!).getByRole('link', { name: /chain\/test/ }).getAttribute('href')).toBe('https://github.com/chain/test');
    expect(chaintest!.textContent).toContain('@chain/test: 42 downloads a week');
  });

  it('lists the npm packages of the default variant as the dependencies (audit P1-3)', async () => {
    const { user } = renderWizard({ catalog: npmCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    const column = within(table).getAllByRole('columnheader').findIndex((h) => h.textContent === 'Dependencies');
    expect(column).toBeGreaterThan(0);
    const [allure, , chaintest] = within(table).getAllByRole('row').slice(1);
    // Column 0 is the row header; the data cells start at column 1.
    expect(within(allure!).getAllByRole('cell')[column - 1]!.textContent).toBe('allure-playwright');
    expect(within(chaintest!).getAllByRole('cell')[column - 1]!.textContent).toBe('@chain/test');
  });
});
