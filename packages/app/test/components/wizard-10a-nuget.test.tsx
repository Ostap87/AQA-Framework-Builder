import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

/** The fixture as a C# catalog: Allure adds the NuGet package Allure.NUnit (plan 10a, M-3). */
const nugetCompared: Catalog = {
  ...fixtureCatalog,
  language: 'csharp',
  options: fixtureCatalog.options.map((o) =>
    o.id === 'allure' ? { ...o, versions: [{ label: 'current', version: '2.14.1', artifacts: [], nuget: [{ id: 'Allure.NUnit', version: '2.14.1' }] }] } : o,
  ),
};

describe('NuGet packages in the comparison (plan 10a, M-3)', () => {
  setupCleanWizard();

  it('lists the NuGet packages of the default variant as the dependencies', async () => {
    const { user } = renderWizard({ catalog: nugetCompared });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    const column = within(table).getAllByRole('columnheader').findIndex((h) => h.textContent === 'Dependencies');
    expect(within(within(table).getAllByRole('row')[1]!).getAllByRole('cell')[column - 1]!.textContent).toBe('Allure.NUnit');
  });
});
