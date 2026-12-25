import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach } from 'vitest';
import { App } from '../../src/App.tsx';
import type { Catalog } from '@fb/engine';
import { fixtureCatalog } from '../fixtures/catalog.ts';

/** The date the component tests run "on": the fixture facts (verified 2026-12-01) are fresh then. */
export const FIXTURE_TODAY = '2026-12-10';

/** Fresh storage and DOM for every test in the calling file. */
export function setupCleanWizard(): void {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
}

export function renderWizard({ catalog = fixtureCatalog, today = FIXTURE_TODAY }: { catalog?: Catalog; today?: string } = {}) {
  const user = userEvent.setup();
  const view = render(<App catalog={catalog} today={today} />);
  return { user, ...view };
}

/** The button of a programming language in the header's picker: "<name> <count> options". */
export const languageButton = (name: string) =>
  within(screen.getByRole('group', { name: 'Programming language' })).getByRole('button', { name: new RegExp(`^${name} \\d+ options$`) });

export const stepNav = () => screen.getByRole('navigation', { name: 'Wizard steps' });

/** Clicks the step called `title` in the step navigation. */
export async function openStep(user: ReturnType<typeof userEvent.setup>, title: string | RegExp): Promise<void> {
  await user.click(within(stepNav()).getByRole('button', { name: title }));
}
