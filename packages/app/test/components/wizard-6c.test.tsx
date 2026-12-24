import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option } from '@fb/engine';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

// Plan 6c: an option's or step's `textsWith` override is shown while its key option is selected. The key here is the
// fixture's TestNG (the real catalog keys by `gradle`; the wizard knows no option id).
const hamcrest = fixtureCatalog.options.find((o) => o.id === 'hamcrest')!;
const withTexts: Option = {
  ...hamcrest,
  textsWith: {
    testng: {
      summary: { en: 'Hamcrest as TestNG projects use it (en)', uk: 'Hamcrest так, як його використовують проєкти TestNG (uk)' },
      details: { en: 'Hamcrest details with TestNG (en)', uk: 'Подробиці Hamcrest з TestNG (uk)' },
    },
  },
  constraints: [
    {
      type: 'warnWith',
      options: ['testng'],
      reason: { en: 'Not verified with TestNG in this fixture.', uk: 'Не перевірено з TestNG у цій фікстурі.' },
      textsWith: { testng: { reason: { en: 'TestNG wording of the caveat.', uk: 'Застереження словами TestNG.' } } },
    },
  ],
};
const learn = { en: 'Assertions check the results.', uk: 'Перевірки звіряють результати.' };
const catalog: Catalog = {
  ...fixtureCatalog,
  steps: fixtureCatalog.steps.map((s) =>
    s.id === 'assertions'
      ? { ...s, learn, textsWith: { testng: { learn: { en: 'Assertions check TestNG results.', uk: 'Перевірки звіряють результати TestNG.' } } } }
      : s,
  ),
  options: fixtureCatalog.options.map((o) => (o.id === 'hamcrest' ? withTexts : o)),
};

describe('texts that depend on the selection (plan 6c)', () => {
  setupCleanWizard();

  it('shows the catalog texts until the key option is selected, then its override', async () => {
    const { user } = renderWizard({ catalog });
    // A first visit has learning mode on (plan y4a), so the step explanation shows.
    expect(screen.getByRole('button', { name: /Learning mode/ }).getAttribute('aria-pressed')).toBe('true');
    await openStep(user, /Assertions/);
    expect(screen.getByText('Hamcrest summary (en)')).toBeTruthy();
    expect(screen.getByText(learn.en)).toBeTruthy();
    expect(screen.queryByText('Hamcrest as TestNG projects use it (en)')).toBeNull();

    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await openStep(user, /Assertions/);
    expect(screen.getByText('Hamcrest as TestNG projects use it (en)')).toBeTruthy();
    expect(screen.getByText('Hamcrest details with TestNG (en)')).toBeTruthy();
    expect(screen.queryByText('Hamcrest summary (en)')).toBeNull();
    expect(screen.getByText('Assertions check TestNG results.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Caveat: TestNG wording of the caveat.' })).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Hamcrest/ }));
    expect(screen.getByRole('img', { name: 'Caveat: TestNG wording of the caveat.' })).toBeTruthy();
    expect(screen.queryByText(/Not verified with TestNG/)).toBeNull();
  });

  it('with the bundled catalog, Gradle switches a card, the step explanation and the summary to the Gradle setup', async () => {
    const { user } = renderWizard({ catalog: bundledCatalog });
    await openStep(user, /Code quality/);
    const card = () => screen.getByRole('checkbox', { name: /SonarQube Server/ }).closest('.card')!;
    expect(card().textContent).toContain('SonarScanner for Maven');

    await openStep(user, /Build tool/);
    await user.click(screen.getByRole('radio', { name: /Gradle/ }));
    await openStep(user, /Code quality/);
    expect(card().textContent).toContain('SonarScanner for Gradle');
    expect(card().textContent).not.toContain('SonarScanner for Maven');
    await user.click(screen.getByRole('checkbox', { name: /SonarQube Server/ }));

    await openStep(user, /Project/);
    const row = screen.getByRole('rowheader', { name: /SonarQube Server/ }).closest('tr')!;
    expect(within(row).getAllByRole('cell')[0]!.textContent).toBe(gradlePluginVersion('sonar', 'org.sonarqube'));
  });
});

/** The catalog's version of a Gradle plugin of an option's current variant (the single source of truth). */
function gradlePluginVersion(optionId: string, pluginId: string): string | undefined {
  const option = bundledCatalog.options.find((o) => o.id === optionId)!;
  return option.versions.find((v) => v.label === 'current')?.gradlePlugins?.find((p) => p.id === pluginId)?.version;
}
