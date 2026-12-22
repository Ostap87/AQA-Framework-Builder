import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { complexity, defaultSelection, resolve } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { loadCatalogFromDir } from '../../../cli/src/fs-catalog.ts';
import { ComplexityPanel } from '../../src/components/ComplexityPanel.tsx';
import { LangContext } from '../../src/i18n/useT.ts';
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

  it('the complexity panel counts the NuGet packages and has no build plugins row (Java only)', async () => {
    const c = await loadCatalogFromDir(join(import.meta.dirname, '../../../../catalog/csharp'));
    const base = defaultSelection(c, {
      name: 'Demo', artifactId: 'demo', groupId: 'com.example', basePackage: 'com.example.demo',
      version: '0.1.0', description: 'd', environments: ['dev'], includeExamples: true,
    });
    const resolved = resolve(c, { ...base, language: 'csharp' });
    const expected = complexity(resolved);
    const { container } = render(
      <LangContext.Provider value="en">
        <ComplexityPanel resolved={resolved} stepTitle={(id) => id} />
      </LangContext.Provider>,
    );
    const section = within(container).getByRole('region', { name: 'Complexity' });
    expect(expected.dependencies).toBeGreaterThan(0);
    expect(within(section).getByText('Direct dependencies').nextElementSibling?.textContent).toBe(String(expected.dependencies));
    expect(within(section).queryByText('Build plugins and tools')).toBeNull();
  });
});
