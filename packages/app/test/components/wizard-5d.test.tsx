import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { LEARNING_KEY, STORAGE_KEY } from '../../src/model/persist.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { renderWizard, setupCleanWizard } from './helpers.tsx';

// Plan 5d: the first step explains itself in learning mode.
const learn = { en: 'The JDK your tests compile and run on.', uk: 'JDK, на якому компілюються й запускаються тести.' };
const catalog: Catalog = {
  ...fixtureCatalog,
  steps: fixtureCatalog.steps.map((s, i) => (i === 0 ? { ...s, learn } : s)),
};

const toggle = () => screen.getByRole('button', { name: /Learning mode|Режим навчання/ });
const detailsOf = (container: HTMLElement) => [...container.querySelectorAll<HTMLDetailsElement>('details.card-details')];

describe('learning mode (plan 5d)', () => {
  setupCleanWizard();

  it('when off: no step explanation, option details closed', () => {
    localStorage.setItem(LEARNING_KEY, 'off');
    const { container } = renderWizard({ catalog });
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(learn.en)).toBeNull();
    expect(detailsOf(container).every((d) => !d.open)).toBe(true);
  });

  it('shows the step explanation, leaves the option cards closed (plan w1) and remembers the choice outside the app state', async () => {
    localStorage.setItem(LEARNING_KEY, 'off');
    const { user, container } = renderWizard({ catalog });
    await user.click(toggle());
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(learn.en).closest('p')?.textContent).toContain('What is this step for');
    const details = detailsOf(container);
    expect(details.length).toBeGreaterThan(0);
    expect(details.some((d) => d.open)).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('learning');

    await user.click(toggle());
    expect(screen.queryByText(learn.en)).toBeNull();
    expect(detailsOf(container).every((d) => !d.open)).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('off');
  });

  it('starts on when it was saved on, and speaks Ukrainian in Ukrainian', async () => {
    localStorage.setItem(LEARNING_KEY, 'on');
    const { user } = renderWizard({ catalog });
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    await user.click(within(screen.getByRole('group', { name: 'Language' })).getByRole('button', { name: /УК/ }));
    expect(screen.getByText(learn.uk).closest('p')?.textContent).toContain('Навіщо цей крок');
    expect(toggle().textContent).toContain('Режим навчання');
  });

  it('shows nothing extra for a step without an explanation', async () => {
    localStorage.setItem(LEARNING_KEY, 'on');
    const { container } = renderWizard({ catalog: fixtureCatalog });
    expect(container.querySelector('.step-learn')).toBeNull();
  });
});
