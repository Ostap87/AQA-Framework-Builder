import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openStep, renderWizard, stepNav, setupCleanWizard } from './helpers.tsx';

describe('option cards', () => {
  setupCleanWizard();

  it('uses radios in a radiogroup for a single step and checkboxes for a multi step', async () => {
    const { user } = renderWizard();
    const group = screen.getByRole('radiogroup', { name: 'Java version' });
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('name'))).toEqual(['build', 'build']);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('Choose one')).toBeTruthy();

    await openStep(user, /Reports/);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByText('Choose any')).toBeTruthy();
  });

  it('does not render a hidden option', async () => {
    const { user } = renderWizard();
    await openStep(user, /Web UI/);
    expect(screen.getByRole('radio', { name: /Ranorex/ })).toBeTruthy();
    expect(screen.queryByText(/Legacy Web/)).toBeNull();
  });

  it('gives every badge an accessible name', async () => {
    const { user } = renderWizard();
    expect(screen.getByRole('img', { name: 'Default' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Deprecated: Leaves free support soon.' })).toBeTruthy();
    await openStep(user, /Web UI/);
    expect(screen.getByRole('img', { name: 'Paid' })).toBeTruthy();
    await openStep(user, /Reports/);
    expect(screen.getByRole('img', { name: 'Freemium' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Restrictive license: Copyleft network clause.' })).toBeTruthy();
  });

  it('keeps details behind a disclosure with a safe external link', async () => {
    const { user } = renderWizard();
    // Learning mode, on for a first visit (plan y4a), opens the details; without it they start closed.
    await user.click(screen.getByRole('button', { name: 'Learning mode' }));
    const disclosure = screen.getAllByText('Why choose it')[0]!.closest('details')!;
    expect(disclosure.open).toBe(false);
    expect(within(disclosure).getByText('Java 21 details (en)')).toBeTruthy();
    const link = within(disclosure).getByRole('link', { name: /Documentation/ });
    expect(link.getAttribute('href')).toBe('https://example.org/java21');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('shows why an option is disabled and jumps to the fix step with its heading focused', async () => {
    const { user } = renderWizard();
    await openStep(user, /Reports/);
    const allure = screen.getByRole('checkbox', { name: /Allure/ });
    expect((allure as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Needs the TestNG runner in this fixture.')).toBeTruthy();
    expect(screen.getByText('Alternatives: Extent')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Go to step Test runner' }));
    const heading = screen.getByRole('heading', { level: 2, name: 'Test runner' });
    expect(document.activeElement).toBe(heading);
    const current = within(stepNav()).getByRole('button', { name: /Test runner/ });
    expect(current.getAttribute('aria-current')).toBe('step');
  });

  it('shows an unmet requiresAnyOf reason with a working "Go to step"', async () => {
    const { user } = renderWizard();
    await user.click(screen.getByRole('radio', { name: /Java 17/ }));
    await openStep(user, /Reports/);
    expect((screen.getByRole('checkbox', { name: /Extent/ }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Needs Java 21.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Go to step Java version' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Java version' }));
  });

  it('enables the option once the conflict is resolved', async () => {
    const { user } = renderWizard();
    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await openStep(user, /Reports/);
    const allure = screen.getByRole('checkbox', { name: /Allure/ }) as HTMLInputElement;
    expect(allure.disabled).toBe(false);
    await user.click(allure);
    expect(allure.checked).toBe(true);
  });

  it('keeps a selected option that became unavailable removable and flags its step', async () => {
    const { user } = renderWizard();
    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('checkbox', { name: /Allure/ }));
    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /JUnit/ }));

    const reports = () => within(stepNav()).getByRole('button', { name: /Reports/ });
    expect(reports().textContent).toContain('Needs attention');
    await openStep(user, /Reports/);
    const allure = screen.getByRole('checkbox', { name: /Allure/ }) as HTMLInputElement;
    expect(allure.checked).toBe(true);
    expect(allure.disabled).toBe(false);
    await user.click(allure);
    expect(allure.checked).toBe(false);
    expect(allure.disabled).toBe(true);
    expect(reports().textContent).toContain('Current step');
  });

  it('shows a warnWith caveat as an accessible warning badge, in the active language, and keeps the option usable', async () => {
    const { user } = renderWizard();
    await openStep(user, /Assertions/);
    expect(screen.queryByRole('img', { name: /Caveat/ })).toBeNull();

    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await openStep(user, /Assertions/);
    const hamcrest = screen.getByRole('checkbox', { name: /Hamcrest/ }) as HTMLInputElement;
    expect(hamcrest.disabled).toBe(false);
    expect(screen.getByRole('img', { name: 'Caveat: Not verified with TestNG in this fixture.' }).textContent).toContain('⚠');
    expect(screen.queryByText('Not available right now:')).toBeNull();
    await user.click(hamcrest);
    expect(hamcrest.checked).toBe(true);

    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(screen.getByRole('img', { name: 'Застереження: Не перевірено з TestNG у цій фікстурі.' })).toBeTruthy();
  });
});

