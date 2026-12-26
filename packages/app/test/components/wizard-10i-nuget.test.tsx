import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option } from '@fb/engine';
import { mostPopular } from '../../src/model/popularity.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

const nuget = (o: Option, id: string): Option => ({ ...o, versions: [{ label: 'current', version: '1.0.0', artifacts: [], nuget: [{ id, version: '1.0.0' }] }] });
const reports = fixtureCatalog.options.filter((o) => o.step === 'reports' && o.status !== 'hidden');

/** The fixture as a C# catalog with NuGet metrics (plan 10i): totals, because nuget.org gives no weekly number. */
const nugetCompared: Catalog = {
  ...fixtureCatalog,
  language: 'csharp',
  steps: fixtureCatalog.steps.map((s) => (s.id === 'reports' ? { ...s, popularity: true } : s)),
  // The id of the first option in another case than in metrics.json: NuGet ids are case-insensitive.
  options: fixtureCatalog.options.map((o) => (reports.includes(o) ? nuget(o, o === reports[0] ? 'LIB.0' : `Lib.${reports.indexOf(o)}`) : o)),
  metrics: {
    collectedAt: '2026-12-26',
    source: 'https://docs.github.com/en/rest/repos/repos#get-a-repository',
    repositories: { 'acme/lib': { url: 'https://github.com/acme/lib', stars: 765, archived: false, pushedAt: '2026-12-10', latestRelease: null } },
    downloadsSource: 'https://azuresearch-usnc.nuget.org/query',
    packages: Object.fromEntries(reports.map((_, i) => [`Lib.${i}`, { totalDownloads: 9_876_543 - i, repository: 'acme/lib' }])),
  },
};

describe('NuGet metrics in the wizard (plan 10i)', () => {
  setupCleanWizard();

  it('names NuGet in the column title and calls the number a total', async () => {
    const { user } = renderWizard({ catalog: nugetCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toContain('GitHub and NuGet (as of 2026-12-26)');
    const row = within(table).getAllByRole('row')[1]!.textContent;
    expect(row).toContain('9,876,543 downloads in total');
    expect(row).toContain('765 stars');
    expect(table.textContent).not.toContain('downloads a week');
  });

  it('marks the most downloaded option with a badge that says the number is a total', async () => {
    expect(reports.length).toBeGreaterThan(1);
    const step = nugetCompared.steps.find((s) => s.id === 'reports')!;
    expect([...mostPopular(nugetCompared, step)]).toEqual([[reports[0]!.id, { measure: 'nuget', count: 9_876_543, compared: reports.length, collectedAt: '2026-12-26' }]]);
    const { user } = renderWizard({ catalog: nugetCompared });
    await openStep(user, /Reports/);
    expect(screen.getAllByRole('img', { name: /^Most NuGet downloads: 9,876,543 in total since the first release \(nuget\.org gives no weekly number\); compared options: \d+; data of 2026-12-26$/ })).toHaveLength(1);
  });
});
