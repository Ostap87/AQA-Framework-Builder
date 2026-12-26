import { join } from 'node:path';
import { screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateSelection } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { loadCatalogFromDir } from '../../../cli/src/fs-catalog.ts';
import { openShareLink } from '../../src/model/share-open.ts';
import { toShareHash } from '../../src/model/share.ts';
import { createReducer, initialState, toggleOutcome } from '../../src/model/state.ts';
import { exportJson, importJson } from '../../src/model/transfer.ts';
import { openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

/** Plan 10g review item 7 (R-C189): Allure, a default, yields to Reqnroll unless the user chose it. */
let csharp: Catalog;
beforeAll(async () => {
  csharp = await loadCatalogFromDir(join(import.meta.dirname, '../../../../catalog/csharp'));
});

const reports = (state: ReturnType<typeof initialState>) => state.selection.choices['reports'] ?? [];

describe('a default that yields to the approach (R-C189)', () => {
  it('deselects the untouched default Allure when Reqnroll is chosen, with the reason', () => {
    const start = initialState(csharp);
    expect(reports(start)).toContain('allure');
    const { state, deselected } = toggleOutcome(csharp, start, 'approach', 'reqnroll');
    expect(state.selection.choices['approach']).toEqual(['reqnroll']);
    expect(reports(state)).not.toContain('allure');
    expect(deselected.map((d) => d.optionId)).toEqual(['allure']);
    expect(deselected[0]!.reason.en).toMatch(/Reqnroll/);
    expect(validateSelection(csharp, state.selection).filter((i) => i.optionId === 'allure')).toEqual([]);
  });

  it('keeps Allure the user toggled: it blocks with its reason instead', () => {
    let state = initialState(csharp);
    state = toggleOutcome(csharp, state, 'reports', 'allure').state;
    state = toggleOutcome(csharp, state, 'reports', 'allure').state;
    const outcome = toggleOutcome(csharp, state, 'approach', 'reqnroll');
    expect(outcome.deselected).toEqual([]);
    expect(reports(outcome.state)).toContain('allure');
    expect(validateSelection(csharp, outcome.state.selection).map((i) => `${i.code}:${i.optionId}`)).toContain('SELECTED_DISABLED:allure');
  });

  it('does not deselect for a conflict without autoDeselectDefault (the runner)', () => {
    const { state, deselected } = toggleOutcome(csharp, initialState(csharp), 'runner', 'xunit-v3');
    expect(deselected).toEqual([]);
    expect(reports(state)).toContain('allure');
  });
});

describe('an imported or shared selection counts as chosen (R-C201)', () => {
  const exported = () => exportJson(initialState(csharp).selection, csharp.catalogVersion);

  it('keeps an imported Allure when Reqnroll is chosen after the import', () => {
    const imported = importJson(exported(), csharp);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    const state = createReducer(csharp)(initialState(csharp), { type: 'replaceSelection', selection: imported.selection, explicit: true });
    expect(state.userToggled).toContain('allure');
    const outcome = toggleOutcome(csharp, state, 'approach', 'reqnroll');
    expect(outcome.deselected).toEqual([]);
    expect(reports(outcome.state)).toContain('allure');
    expect(validateSelection(csharp, outcome.state.selection).map((i) => `${i.code}:${i.optionId}`)).toContain('SELECTED_DISABLED:allure');
  });

  it('keeps a shared Allure when Reqnroll is chosen after the link is opened', () => {
    const opened = openShareLink(csharp, initialState(csharp), toShareHash(initialState(csharp).selection), false);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const outcome = toggleOutcome(csharp, opened.state, 'approach', 'reqnroll');
    expect(outcome.deselected).toEqual([]);
    expect(reports(outcome.state)).toContain('allure');
  });

  it('still lets a starter-replaced default Allure yield', () => {
    const state = createReducer(csharp)(initialState(csharp), { type: 'replaceSelection', selection: initialState(csharp).selection });
    expect(toggleOutcome(csharp, state, 'approach', 'reqnroll').deselected.map((d) => d.optionId)).toEqual(['allure']);
  });
});

describe('the wizard (R-C189)', () => {
  setupCleanWizard();

  it('says why Allure was deselected when Reqnroll is chosen', async () => {
    const { user } = renderWizard({ catalog: csharp });
    await openStep(user, /Test approach/);
    await user.click(screen.getByRole('radio', { name: /Reqnroll/ }));
    expect(screen.getByText(/Allure Report \(Allure\.NUnit\) was deselected because it was only selected by default/)).toBeTruthy();
    await openStep(user, /Reports/);
    expect((screen.getByRole('checkbox', { name: /Allure\.NUnit/ }) as HTMLInputElement).checked).toBe(false);
    // Plan v3 (R-C371): Allure.Reqnroll is there instead, for the user to choose.
    const adapter = screen.getByRole('checkbox', { name: /Allure\.Reqnroll/ }) as HTMLInputElement;
    expect(adapter.checked).toBe(false);
    await user.click(adapter);
    expect(adapter.checked).toBe(true);
  });

  it('offers Remove for an Allure the user chose, on its card and in the issues', async () => {
    const { user } = renderWizard({ catalog: csharp });
    await openStep(user, /Reports/);
    const allure = () => screen.getByRole('checkbox', { name: /Allure\.NUnit/ }) as HTMLInputElement;
    await user.click(allure());
    await user.click(allure());
    await openStep(user, /Test approach/);
    await user.click(screen.getByRole('radio', { name: /Reqnroll/ }));
    expect(screen.queryByText(/was deselected because/)).toBeNull();

    await openStep(user, /Project/);
    const issues = screen.getByRole('region', { name: /fix|issue/i });
    expect(within(issues).getByRole('button', { name: 'Remove Allure Report (Allure.NUnit)' })).toBeTruthy();

    await openStep(user, /Reports/);
    expect(allure().checked).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Remove Allure Report (Allure.NUnit)' }));
    expect(allure().checked).toBe(false);
  });
});
