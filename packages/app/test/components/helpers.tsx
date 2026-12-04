import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach } from 'vitest';
import { App } from '../../src/App.tsx';
import { fixtureCatalog } from '../fixtures/catalog.ts';

/** Fresh storage and DOM for every test in the calling file. */
export function setupCleanWizard(): void {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
}

export function renderWizard() {
  const user = userEvent.setup();
  const view = render(<App catalog={fixtureCatalog} />);
  return { user, ...view };
}

export const stepNav = () => screen.getByRole('navigation', { name: 'Wizard steps' });

/** Clicks the step called `title` in the step navigation. */
export async function openStep(user: ReturnType<typeof userEvent.setup>, title: string | RegExp): Promise<void> {
  await user.click(within(stepNav()).getByRole('button', { name: title }));
}
