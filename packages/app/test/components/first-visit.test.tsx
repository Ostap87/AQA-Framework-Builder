import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App.tsx';
import { LANGUAGES_KEY, LEARNING_KEY, STORAGE_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { FIXTURE_TODAY, renderWizard, setupCleanWizard } from './helpers.tsx';

// Plan y4a (P2-3): on a first visit learning mode is on.
const learningOn = () => screen.getByRole('button', { name: 'Learning mode' }).getAttribute('aria-pressed') === 'true';
const shareHash = toShareHash(initialState(fixtureCatalog).selection);
const openAt = (hash: string) => history.replaceState(null, '', `/${hash}`);
const saveState = () => localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(fixtureCatalog), lang: 'en' }));

describe('learning mode on a first visit (plan y4a)', () => {
  setupCleanWizard();
  beforeEach(() => openAt(''));
  afterEach(() => {
    vi.restoreAllMocks();
    openAt('');
  });

  it('an empty browser: on, recorded, and still on after a reload', () => {
    const { container, unmount } = renderWizard();
    expect(learningOn()).toBe(true);
    expect([...container.querySelectorAll<HTMLDetailsElement>('details.card-details')].every((d) => d.open)).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
    unmount();
    renderWizard();
    expect(learningOn()).toBe(true);
  });

  it('works the same under StrictMode, which mounts twice', () => {
    render(
      <StrictMode>
        <App catalog={fixtureCatalog} today={FIXTURE_TODAY} />
      </StrictMode>,
    );
    expect(learningOn()).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
  });

  it('switching it off on the first visit survives a reload', async () => {
    const { user, unmount } = renderWizard();
    await user.click(screen.getByRole('button', { name: 'Learning mode' }));
    expect(localStorage.getItem(LEARNING_KEY)).toBe('off');
    unmount();
    renderWizard();
    expect(learningOn()).toBe(false);
  });

  it('a returning user without a preference: off, nothing recorded', () => {
    saveState();
    renderWizard();
    expect(learningOn()).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBeNull();
  });

  it('a saved state that cannot be read still means a returning user', () => {
    localStorage.setItem(STORAGE_KEY, '{oops');
    renderWizard();
    expect(learningOn()).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBeNull();
  });

  it.each([
    ['on', true],
    ['off', false],
  ])('a stored "%s" always wins: new or returning, with or without a link', (stored, expected) => {
    for (const returning of [false, true]) {
      for (const hash of ['', shareHash, '#cfg=damaged']) {
        localStorage.clear();
        localStorage.setItem(LEARNING_KEY, stored);
        if (returning) saveState();
        openAt(hash);
        renderWizard();
        expect(learningOn(), `returning ${returning}, hash ${hash.slice(0, 12)}`).toBe(expected);
        expect(localStorage.getItem(LEARNING_KEY)).toBe(stored);
        cleanup();
      }
    }
  });

  it('any other stored value counts as no preference', () => {
    localStorage.setItem(LEARNING_KEY, 'true');
    const { unmount } = renderWizard();
    expect(learningOn()).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
    unmount();
    localStorage.clear();
    localStorage.setItem(LEARNING_KEY, 'true');
    saveState();
    renderWizard();
    expect(learningOn()).toBe(false);
  });

  it('a readable share link on an empty browser: off, nothing recorded, and off after a reload', () => {
    openAt(shareHash);
    const { unmount } = renderWizard();
    expect(screen.getByText('The selection from the link was opened.')).toBeTruthy();
    expect(learningOn()).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBeNull();
    unmount();
    renderWizard();
    expect(learningOn()).toBe(false);
  });

  it('a damaged share link on an empty browser is a first visit', () => {
    openAt('#cfg=damaged');
    renderWizard();
    expect(screen.getByRole('status').textContent).toContain('could not be opened');
    expect(learningOn()).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
  });

  it('blocked storage: every opening is a first visit and nothing throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { user, unmount } = renderWizard();
    expect(learningOn()).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Learning mode' }));
    expect(learningOn()).toBe(false);
    unmount();
    renderWizard();
    expect(learningOn()).toBe(true);
  });

  it('an import does not touch the preference', async () => {
    saveState();
    const user = userEvent.setup();
    const { container } = render(<App catalog={fixtureCatalog} today={FIXTURE_TODAY} />);
    const file = new File([exportJson(initialState(fixtureCatalog).selection, 'fixture-1')], 's.json', { type: 'application/json' });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
    await screen.findByText(/The selection was imported\./);
    expect(learningOn()).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBeNull();
  });

  it('uses no storage key besides the three existing ones', async () => {
    const { user } = renderWizard();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(Object.keys(localStorage).sort()).toEqual([LANGUAGES_KEY, LEARNING_KEY, STORAGE_KEY].sort());
  });
});
