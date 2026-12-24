import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, stepNav, setupCleanWizard } from './helpers.tsx';

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

describe('wizard', () => {
  setupCleanWizard();
  afterEach(() => vi.restoreAllMocks());

  it('collapses the step list behind a "Step N of M" toggle', async () => {
    const { user } = renderWizard();
    const toggle = screen.getByRole('button', { name: /Step 1 of 6: Java version/ });
    // Plan y4a: "Step 1 of 6" already says that it is the current step.
    expect(toggle.querySelector('.step-status')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(stepNav().id);
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await openStep(user, /Reports/);
    const after = screen.getByRole('button', { name: /Step 5 of 6: Reports/ });
    expect(after.getAttribute('aria-expanded')).toBe('false');
  });

  it('returns focus to the toggle when the open list closes on the current step', async () => {
    const { user } = renderWizard();
    const toggle = screen.getByRole('button', { name: /Step 1 of 6: Java version/ });
    await user.click(toggle);
    await user.click(within(stepNav()).getByRole('button', { name: /Java version/ }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    // Another step still moves focus to that step's heading.
    await user.click(toggle);
    await openStep(user, /Reports/);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Reports' }));
  });

  it.each([
    ['uk-UA', 'uk', 'Версія Java'],
    ['en-US', 'en', 'Java version'],
  ])('starts in the browser language %s when nothing is saved', (browser, lang, heading) => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(browser);
    renderWizard();
    expect(screen.getByRole('heading', { level: 2, name: heading })).toBeTruthy();
    expect(document.documentElement.lang).toBe(lang);
  });

  it('falls back to the browser language when the saved state has no language', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    const { lang: _lang, ...state } = initialState(fixtureCatalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, stepIndex: 1 }));
    renderWizard();
    expect(screen.getByRole('heading', { level: 2, name: 'Test runner' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
  });

  it('lists every step plus Project and marks the current one', () => {
    renderWizard();
    const items = within(stepNav()).getAllByRole('listitem');
    expect(items).toHaveLength(fixtureCatalog.steps.length + 1);
    expect(items.at(-1)!.textContent).toContain('Project');
    const first = within(stepNav()).getByRole('button', { name: /Java version/ });
    expect(first.getAttribute('aria-current')).toBe('step');
  });

  it('"None" clears a non-required single step', async () => {
    const { user } = renderWizard();
    await openStep(user, /Web UI/);
    expect((screen.getByRole('radio', { name: /Playwright/ }) as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole('radio', { name: /None/ }));
    expect((screen.getByRole('radio', { name: /Playwright/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('radio', { name: /None/ }) as HTMLInputElement).checked).toBe(true);
    expect(stored().selection.choices.web).toBeUndefined();
  });

  it('offers no "None" choice on a required single step', () => {
    renderWizard();
    expect(screen.queryByRole('radio', { name: /None/ })).toBeNull();
  });

  it('shows the required-empty status after clearing a required step', async () => {
    const { user } = renderWizard();
    const assertions = () => within(stepNav()).getByRole('button', { name: /Assertions/ });
    expect(assertions().textContent).toContain('Not visited');
    await openStep(user, /Assertions/);
    await user.click(screen.getByRole('checkbox', { name: /AssertJ/ }));
    expect(assertions().textContent).toContain('Required, not chosen');
  });

  it('switches catalog and UI text to Ukrainian', async () => {
    const { user } = renderWizard();
    expect(screen.getByText('Java 21 summary (en)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(screen.getByText('Java 21 опис (uk)')).toBeTruthy();
    expect(screen.queryByText('Java 21 summary (en)')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Версія Java' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('uk');
    expect(stored().lang).toBe('uk');
  });

  it('moves with Back and Next, and Next on the last catalog step opens Project', async () => {
    const { user } = renderWizard();
    expect((screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 1; i < fixtureCatalog.steps.length; i++) await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Reports' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const project = screen.getByRole('heading', { level: 2, name: 'Project' });
    expect(document.activeElement).toBe(project);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Reports' })).toBeTruthy();
  });

  it('restores saved progress', async () => {
    const first = renderWizard();
    await openStep(first.user, /Test runner/);
    await first.user.click(screen.getByRole('radio', { name: /TestNG/ }));
    first.unmount();
    renderWizard();
    expect(screen.getByRole('heading', { level: 2, name: 'Test runner' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: /TestNG/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('lists at most 20 dropped items and can be dismissed', async () => {
    const state = initialState(fixtureCatalog);
    const ghosts = Array.from({ length: 25 }, (_, i) => `ghost-${i + 1}`);
    const selection = { ...state.selection, choices: { ...state.selection.choices, reports: ghosts } };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', selection }));
    const { user } = renderWizard();
    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain('reports/ghost-20');
    expect(notice.textContent).not.toContain('reports/ghost-21');
    expect(notice.textContent).toContain('and 5 more');
    await user.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/reports\/ghost-1/)).toBeNull();
    // The live region stays in the DOM, empty, ready for the next message.
    expect(screen.getByRole('status')).toBe(notice);
    expect(notice.textContent).toBe('');
  });
});
