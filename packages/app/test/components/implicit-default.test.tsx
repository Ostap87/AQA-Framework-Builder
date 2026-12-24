import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog, Language, Step } from '@fb/engine';
import { bundledCatalogs } from '../../src/data/catalog-bundle.ts';
import { StepView } from '../../src/components/StepView.tsx';
import { LangContext } from '../../src/i18n/useT.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

// Plan y4b: a step with `implicitDefault` shows what an empty step generates as its first, checked radio card.
const implicitDefault: NonNullable<Step['implicitDefault']> = {
  title: { en: 'Plain browser', uk: 'Звичайний браузер' },
  summary: { en: 'The project uses the plain browser.', uk: 'Проєкт використовує звичайний браузер.' },
  license: { spdx: 'Apache-2.0' },
  docsUrl: 'https://example.com/plain',
};
const withDefault = (over: Partial<typeof implicitDefault> = {}): Catalog => ({
  ...fixtureCatalog,
  steps: fixtureCatalog.steps.map((s) => (s.id === 'web' ? { ...s, implicitDefault: { ...implicitDefault, ...over } } : s)),
  // The validation allows no pre-selected option next to an implicit default.
  options: fixtureCatalog.options.map((o) => (o.step === 'web' ? { ...o, default: false } : o)),
});
const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>('radio', { name });
const stored = () => JSON.parse(localStorage.getItem('fb.state.v1')!) as { selection: { choices: Record<string, string[]> } };

describe('implicit default card (plan y4b)', () => {
  setupCleanWizard();

  it('replaces "None", comes first and is checked while nothing in the step is chosen', async () => {
    const { user } = renderWizard({ catalog: withDefault() });
    await openStep(user, /Web UI/);
    const radios = within(screen.getByRole('radiogroup', { name: 'Web UI' })).getAllByRole<HTMLInputElement>('radio');
    expect(radios.length).toBeGreaterThan(1);
    expect(radios[0]).toBe(radio(/^Plain browser\s*Default$/));
    expect(radios.map((r) => r.checked)).toEqual(radios.map((_, i) => i === 0));
    expect(radios[0]!.closest('.card')!.className).toContain('is-selected');
    expect(screen.queryByRole('radio', { name: /None/ })).toBeNull();
    expect(screen.queryByText('Choose one or none')).toBeNull();
    expect(screen.getByText('Choose one')).toBeTruthy();
  });

  it('describes the radio with the summary, and shows the licence and a documentation link outside the label', async () => {
    const { user } = renderWizard({ catalog: withDefault() });
    await openStep(user, /Web UI/);
    const input = radio(/^Plain browser/);
    expect(document.getElementById(input.getAttribute('aria-describedby')!)!.textContent).toBe('The project uses the plain browser.');
    const card = input.closest<HTMLElement>('.card')!;
    expect(card.textContent).toContain('License: Apache-2.0');
    const link = within(card).getByRole('link', { name: /^Documentation.*\(opens in a new tab\)$/ });
    expect(link.getAttribute('href')).toBe('https://example.com/plain');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.closest('label')).toBeNull();
  });

  it('choosing an option clears the card; choosing the card clears the option and writes no id', async () => {
    const { user } = renderWizard({ catalog: withDefault() });
    await openStep(user, /Web UI/);
    expect(stored().selection.choices).not.toHaveProperty('web');
    await user.click(radio(/Playwright/));
    expect(radio(/^Plain browser/).checked).toBe(false);
    expect(stored().selection.choices['web']).toEqual(['playwright']);
    await user.click(radio(/^Plain browser/));
    expect(radio(/^Plain browser/).checked).toBe(true);
    expect(radio(/Playwright/).checked).toBe(false);
    expect(stored().selection.choices).not.toHaveProperty('web');
  });

  it('renders no link that is not https', async () => {
    const { user } = renderWizard({ catalog: withDefault({ docsUrl: 'javascript:alert(1)' }) });
    await openStep(user, /Web UI/);
    expect(within(radio(/^Plain browser/).closest<HTMLElement>('.card')!).queryByRole('link')).toBeNull();
  });

  it('comes before the groups of a grouped step, in Ukrainian too', () => {
    const base = fixtureCatalog.steps.find((s) => s.id === 'web')!;
    const option = fixtureCatalog.options.find((o) => o.step === 'web')!;
    const step: Step = { ...base, groups: [{ id: 'a', title: { en: 'Group', uk: 'Група' } }], implicitDefault };
    const { container } = render(
      <LangContext.Provider value="uk">
        <StepView
          catalog={{ ...fixtureCatalog, steps: [step], options: [{ ...option, group: 'a' }] }}
          step={step}
          chosen={[]}
          states={{ [option.id]: { state: 'enabled', warnings: [] } }}
          headingRef={() => {}}
          onToggle={() => {}}
          onGoToStep={() => {}}
          stepTitle={(id) => id}
        />
      </LangContext.Provider>,
    );
    expect([...container.querySelectorAll('.card-name')].map((n) => n.textContent)).toEqual(['Звичайний браузер', option.name]);
    expect(radio(/^Звичайний браузер\s*За замовчуванням$/).checked).toBe(true);
    expect(container.textContent).toContain('Проєкт використовує звичайний браузер.');
    expect(container.textContent).toContain('Ліцензія: Apache-2.0');
  });
});

describe('implicit default in the bundled catalogs (plan y4b)', () => {
  setupCleanWizard();
  const cardsOf = (language: Language) =>
    bundledCatalogs.find((c) => c.language === language)!.steps.flatMap((s) => (s.implicitDefault === undefined ? [] : [s]));

  it('Java, TypeScript and Python have one, on the build tool step', () => {
    for (const language of ['java', 'typescript', 'python'] as const) {
      expect(cardsOf(language).map((s) => s.id), language).toEqual(['buildtool']);
    }
  });

  it.each(['java', 'typescript', 'python'] as const)('%s: the card is checked in a fresh wizard and there is no always-included list', async (language) => {
    const step = cardsOf(language)[0]!;
    const { user } = renderWizard({ catalog: bundledCatalogs.find((c) => c.language === language)! });
    await openStep(user, new RegExp(`^${step.title.en}`));
    expect(radio(new RegExp(`^${step.implicitDefault!.title.en}\\s*Default$`)).checked).toBe(true);
    expect(screen.queryByRole('region', { name: /Always included/ })).toBeNull();
    expect(screen.queryByRole('radio', { name: /None/ })).toBeNull();
  });
});
