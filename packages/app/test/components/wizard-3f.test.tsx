import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { complexity, resolve } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

const withStarters: Catalog = {
  ...fixtureCatalog,
  starters: [
    {
      id: 'lean',
      order: 1,
      title: { en: 'Lean TestNG', uk: 'Легкий TestNG' },
      summary: { en: 'TestNG and AssertJ only.', uk: 'Лише TestNG і AssertJ.' },
      harnessCombo: 'lean',
      structure: 'single',
      choices: { build: ['java-21'], runner: ['testng'], assertions: ['assertj'] },
    },
  ],
};

describe('starters', () => {
  setupCleanWizard();

  it('applies a starter, keeps the project fields and offers the previous selection back', async () => {
    const { user } = renderWizard({ catalog: withStarters });
    const panel = screen.getByRole('region', { name: 'Start from a preset' });
    await user.click(within(panel).getByRole('button', { name: 'Use Lean TestNG' }));

    const selection = stored().selection;
    expect(selection.choices).toEqual({ build: ['java-21'], runner: ['testng'], assertions: ['assertj'] });
    expect(selection.project.name).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('The preset was applied: Lean TestNG');
    expect(within(panel).getByText(/Matches your selection/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    expect(stored().selection.choices.runner).toEqual(['junit']);
    expect(stored().selection.choices.web).toEqual(['playwright']);
  });

  it('is shown on the first step only and not at all without starters', async () => {
    const { user, unmount } = renderWizard({ catalog: withStarters });
    await openStep(user, /Reports/);
    expect(screen.queryByRole('region', { name: 'Start from a preset' })).toBeNull();
    unmount();
    renderWizard();
    expect(screen.queryByRole('region', { name: 'Start from a preset' })).toBeNull();
  });
});

describe('option comparison', () => {
  setupCleanWizard();

  it('shows the visible options of the step in a table behind an aria-expanded button', async () => {
    const { user } = renderWizard();
    await openStep(user, /Reports/);
    const toggle = screen.getByRole('button', { name: 'Compare options' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('table')).toBeNull();

    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const table = screen.getByRole('table', { name: 'Options of the step Reports' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['Allure', 'Extent', 'ChainTest']);
    const extent = rows[1]!;
    expect(extent.textContent).toContain('Freemium');
    expect(extent.textContent).toContain('Needs one of: Java 21');
    expect(rows[2]!.textContent).toContain('AGPL-3.0-only');
    expect(rows[0]!.textContent).toContain('Not with: JUnit');

    await user.click(toggle);
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('freshness', () => {
  setupCleanWizard();

  it('shows when the facts were verified and marks them stale after 90 days', async () => {
    const { unmount } = renderWizard({ today: '2027-03-01' });
    expect(screen.queryByRole('img', { name: /Check freshness/ })).toBeNull();
    expect(screen.getAllByText('Facts verified on 2026-12-01.').length).toBeGreaterThan(0);
    unmount();

    renderWizard({ today: '2027-03-02' });
    expect(screen.getAllByRole('img', { name: 'Check freshness: verified on 2026-12-01, 91 days ago' })).toHaveLength(2);
  });
});

describe('complexity', () => {
  setupCleanWizard();

  it('summarises the resolved default selection and the catalog freshness on the Project step', () => {
    const state = initialState(bundledCatalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: bundledCatalog.steps.length }));
    const expected = complexity(resolve(bundledCatalog, state.selection));
    renderWizard({ catalog: bundledCatalog, today: '2026-12-10' });

    const section = screen.getByRole('region', { name: 'Complexity' });
    const level = { lean: 'Lean', moderate: 'Moderate', heavy: 'Heavy' }[expected.level];
    expect(section.textContent).toContain(`Complexity: ${level} (score ${expected.score}:`);
    expect(within(section).getByText('Chosen options').nextElementSibling?.textContent).toBe(String(expected.chosen));
    expect(within(section).getByText('Direct Maven dependencies').nextElementSibling?.textContent).toBe(
      String(expected.dependencies),
    );
    expect(section.textContent).toContain('Paid or freemium: ');
    const catalog = screen.getByRole('region', { name: 'Catalog' });
    expect(catalog.textContent).toContain(`Catalog version ${bundledCatalog.catalogVersion}.`);
    expect(catalog.textContent).toContain('Every chosen option was verified in the last 90 days.');
  });

  it('counts the chosen options verified more than 90 days ago', () => {
    const state = initialState(bundledCatalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: bundledCatalog.steps.length }));
    renderWizard({ catalog: bundledCatalog, today: '2030-01-01' });
    const catalog = screen.getByRole('region', { name: 'Catalog' });
    const count = resolve(bundledCatalog, state.selection).options.length;
    expect(catalog.textContent).toContain(`${count} of the chosen options were verified more than 90 days ago`);
  });
});

describe("what's new in the catalog (plan 5b)", () => {
  setupCleanWizard();
  const onProjectStep = (catalog: Catalog) => {
    const state = initialState(catalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: catalog.steps.length }));
  };

  it('shows the newest release in a collapsed section of the Catalog panel', async () => {
    onProjectStep(bundledCatalog);
    const { user } = renderWizard({ catalog: bundledCatalog, today: '2026-12-10' });
    const latest = bundledCatalog.changelog!.entries[0]!;
    const catalog = screen.getByRole('region', { name: 'Catalog' });
    const summary = within(catalog).getByText(`What's new in catalog ${bundledCatalog.catalogVersion} (${latest.date})`);
    const details = summary.closest('details')!;
    expect(details.open).toBe(false);
    await user.click(summary);
    expect(details.open).toBe(true);
    expect(details.textContent).toContain(latest.summary.en);
    // The newest release (design patterns parity) added Loadable Component and changed the output of Page Factory.
    expect(within(details).getByText('New options').nextElementSibling?.textContent).toContain('Loadable Component');
    const output = within(details).getByText('Generated output changed (see the notes)').nextElementSibling?.textContent;
    expect(output).toContain('Page Factory');
    expect(output).toContain('Architecture decision records (ADRs)');
    expect(details.textContent).not.toContain('No options, steps or presets changed in this release.');
  });

  it('groups changes, skips "n/a" versions and says when a release changed nothing tracked', async () => {
    const entry = (changes: object) => ({
      catalogVersion: bundledCatalog.catalogVersion,
      date: '2026-12-01',
      source: 'test',
      summary: { en: 'Summary.', uk: 'Підсумок.' },
      notes: [{ en: 'A note.', uk: 'Примітка.' }],
      changes,
    });
    const changed: Catalog = {
      ...bundledCatalog,
      changelog: {
        entries: [
          entry({
            presets: { added: ['retail'] },
            options: {
              added: [{ id: 'x', name: 'X Tool', step: 'web', status: 'active', versions: ['n/a'] }],
              changed: [
                { id: 'allure', name: 'Allure', versions: { from: ['1.0'], to: ['2.0'] } },
                { id: 'extent', name: 'Extent', status: { from: 'active', to: 'deprecated' } },
              ],
              removed: [{ id: 'old', name: 'Old Tool', step: 'web' }],
            },
          }),
        ],
      },
    };
    onProjectStep(changed);
    const { unmount } = renderWizard({ catalog: changed });
    const details = screen.getByRole('region', { name: 'Catalog' }).querySelector('details')!;
    const row = (label: string) => within(details).getByText(label).nextElementSibling?.textContent;
    expect(row('New options')).toBe('X Tool');
    expect(row('New domain presets')).toBe('retail');
    expect(row('New versions')).toBe('Allure 1.0 → 2.0');
    expect(row('Deprecated')).toBe('Extent');
    expect(row('Removed options')).toBe('Old Tool');
    expect(details.textContent).toContain('A note.');
    unmount();

    const quiet: Catalog = { ...bundledCatalog, changelog: { entries: [entry({})] } };
    onProjectStep(quiet);
    renderWizard({ catalog: quiet });
    expect(screen.getByRole('region', { name: 'Catalog' }).textContent).toContain(
      'No options, steps or presets changed in this release.',
    );
  });

  it('is absent without a changelog entry for the current catalog version', () => {
    const none: Catalog = { ...bundledCatalog, changelog: { entries: [] } };
    onProjectStep(none);
    renderWizard({ catalog: none });
    expect(screen.getByRole('region', { name: 'Catalog' }).querySelector('details')).toBeNull();
  });
});