import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
const text = (en: string) => ({ en, uk: `${en} (uk)` });

/** The wizard fixture with two domains: Retail pre-selects Extent and Hamcrest, recommends paid Ranorex and TestNG. */
const withPresets: Catalog = {
  ...fixtureCatalog,
  presets: [
    {
      id: 'retail',
      order: 1,
      title: text('Retail'),
      summary: text('Shops and checkouts.'),
      notes: [text('Never use real card numbers.')],
      recommends: [
        { option: 'extent', reason: text('Readable reports for the business.') },
        { option: 'hamcrest', reason: text('Matchers for prices.') },
        { option: 'ranorex', reason: text('Desktop point-of-sale apps.') },
        { option: 'testng', reason: text('Data providers for carts.') },
      ],
      harnessCombo: 'retail',
    },
    {
      id: 'bank',
      order: 2,
      title: text('Bank'),
      summary: text('Payments.'),
      notes: [],
      recommends: [{ option: 'chaintest', reason: text('Audit-friendly reports.') }],
      harnessCombo: 'bank',
    },
  ],
  starters: [
    {
      id: 'lean',
      order: 1,
      title: text('Lean TestNG'),
      summary: text('TestNG and AssertJ only.'),
      harnessCombo: 'lean',
      structure: 'single',
      choices: { build: ['java-21'], runner: ['testng'], assertions: ['assertj'] },
    },
  ],
};

const domainSelect = () => screen.getByRole('combobox', { name: 'Domain of the system under test' });

describe('domain presets (plan 3l)', () => {
  setupCleanWizard();

  it('is Generic by default and adds nothing', () => {
    renderWizard({ catalog: withPresets });
    expect((domainSelect() as HTMLSelectElement).value).toBe('');
    expect(screen.getByRole('option', { name: 'Generic (no domain)' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Recommended for/ })).toBeNull();
  });

  it('pre-selects the free recommendations, marks every recommendation with 💡 and shows the notes', async () => {
    const { user } = renderWizard({ catalog: withPresets });
    await user.selectOptions(domainSelect(), 'Retail');

    const selection = stored().selection;
    expect(selection.preset).toBe('retail');
    expect(selection.choices).toEqual({
      build: ['java-21'],
      runner: ['junit'],
      web: ['playwright'],
      assertions: ['assertj', 'hamcrest'],
      reports: ['extent'],
    });
    expect(stored().presetAdded).toEqual(['extent', 'hamcrest']);
    expect(screen.getByRole('status').textContent).toContain('Domain set: Retail. Pre-selected: Extent, Hamcrest.');
    const panel = screen.getByRole('region', { name: 'Domain' });
    expect(panel.textContent).toContain('Never use real card numbers.');
    expect(panel.textContent).toContain('Ranorex (not selected): Desktop point-of-sale apps.');

    await openStep(user, /Reports/);
    const extent = screen.getByRole('checkbox', { name: /Extent/ }) as HTMLInputElement;
    expect(extent.checked).toBe(true);
    expect(screen.getAllByRole('img', { name: 'Recommended for Retail' })).toHaveLength(1);
    expect(screen.getByText(/Readable reports for the business\./).textContent).toContain('Recommended for Retail:');

    await openStep(user, /Web UI/);
    expect((screen.getByRole('radio', { name: /Ranorex/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getAllByRole('img', { name: 'Recommended for Retail' })).toHaveLength(1);
  });

  it('switching to Generic withdraws what the domain added, but keeps an option the user toggled', async () => {
    const { user } = renderWizard({ catalog: withPresets });
    await user.selectOptions(domainSelect(), 'Retail');
    await openStep(user, /Assertions/);
    const hamcrest = screen.getByRole('checkbox', { name: /Hamcrest/ });
    await user.click(hamcrest);
    await user.click(hamcrest);
    await openStep(user, /Java version/);

    await user.selectOptions(domainSelect(), 'Generic (no domain)');
    const selection = stored().selection;
    expect('preset' in selection).toBe(false);
    expect(selection.choices.assertions).toEqual(['assertj', 'hamcrest']);
    expect(selection.choices.reports).toBeUndefined();
    expect(screen.getByRole('status').textContent).toContain(
      'Generic: no domain. Removed what the domain had pre-selected: Extent.',
    );

    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    expect(stored().selection.preset).toBe('retail');
    expect(stored().selection.choices.reports).toEqual(['extent']);
  });

  it('switching domains replaces the pre-selection; a restrictive recommendation is never pre-selected', async () => {
    const { user } = renderWizard({ catalog: withPresets });
    await user.selectOptions(domainSelect(), 'Retail');
    await user.selectOptions(domainSelect(), 'Bank');
    const selection = stored().selection;
    expect(selection.preset).toBe('bank');
    expect(selection.choices.reports).toBeUndefined();
    expect(selection.choices.assertions).toEqual(['assertj']);
    expect(screen.getByRole('status').textContent).toContain(
      'Domain set: Bank. Nothing new was pre-selected. Removed what the domain had pre-selected: Extent, Hamcrest.',
    );
  });

  it('a starter keeps the chosen domain and re-applies it', async () => {
    const { user } = renderWizard({ catalog: withPresets });
    await user.selectOptions(domainSelect(), 'Retail');
    const starters = screen.getByRole('region', { name: 'Start from a preset' });
    await user.click(within(starters).getByRole('button', { name: 'Use Lean TestNG' }));

    const selection = stored().selection;
    expect(selection.preset).toBe('retail');
    expect(selection.choices).toEqual({
      build: ['java-21'],
      runner: ['testng'],
      assertions: ['assertj', 'hamcrest'],
      reports: ['extent'],
    });
    expect(within(starters).getByText(/Matches your selection/)).toBeTruthy();
  });

  it('names the domain above the Project summary', async () => {
    const { user } = renderWizard({ catalog: withPresets });
    await user.selectOptions(domainSelect(), 'Retail');
    await openStep(user, /^Project/);
    expect(screen.getByText('Domain: Retail. The README gets its domain notes.')).toBeTruthy();
  });
});
