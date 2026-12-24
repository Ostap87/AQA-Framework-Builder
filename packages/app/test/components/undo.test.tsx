import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, Selection } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { bundledCatalogFor } from '../../src/data/catalog-bundle.ts';
import { LANGUAGES_KEY, LEARNING_KEY, STORAGE_KEY, UNDO_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { FIXTURE_TODAY, setupCleanWizard } from './helpers.tsx';

const java = bundledCatalogFor('java')!;
const ts = bundledCatalogFor('typescript')!;
const BRING_BACK = 'Bring back the replaced selection';
const DISCARD = 'Discard the replaced selection';

/** The defaults of `catalog` with the project called `name`. */
function named(catalog: Catalog, name: string, stepIndex = 0): AppState {
  const state = initialState(catalog);
  return { ...state, lang: 'en', stepIndex, selection: { ...state.selection, project: { ...state.selection.project, name } } };
}
const read = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? 'null');
const stored = () => read(STORAGE_KEY) as AppState;
const languages = () => read(LANGUAGES_KEY) as Record<string, AppState>;
const bar = () => screen.queryByRole('group', { name: 'Replaced selection' });
const notice = () => screen.getAllByRole('status')[0]!;
const bringBack = () => screen.getByRole('button', { name: BRING_BACK });

/** Saved work, as the app stores it. */
function seed(current: AppState, others: Record<string, unknown> = {}): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  localStorage.setItem(LANGUAGES_KEY, JSON.stringify({ [current.selection.language ?? 'java']: current, ...others }));
}
function open(hash = '') {
  history.replaceState(null, '', `/${hash}`);
  const user = userEvent.setup();
  return { user, ...render(<App today={FIXTURE_TODAY} />) };
}
/** What the browser does when a link is pasted into the address bar of the open tab. */
function pasteLink(selection: Selection): void {
  act(() => {
    history.replaceState(null, '', `/${toShareHash(selection)}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}
async function upload(user: ReturnType<typeof userEvent.setup>, selection: Selection): Promise<void> {
  const file = new File([exportJson(selection, 'x')], 's.json', { type: 'application/json' });
  await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, file);
  await screen.findByText(/The selection was imported\./);
}

describe('undo of a share link and an import (plan z2a)', () => {
  setupCleanWizard();
  beforeEach(() => history.replaceState(null, '', '/'));
  afterEach(() => {
    vi.restoreAllMocks();
    history.replaceState(null, '', '/');
  });

  const mine = named(java, 'Mine', 2);
  const link = named(java, 'Link').selection;
  const tsLink = named(ts, 'TS link').selection;

  it('a link over saved work: the bar outlives other notices and a reload, and brings the work back', async () => {
    seed(mine);
    const { user, unmount } = open(toShareHash(link));
    expect(bar()).not.toBeNull();
    expect(within(notice()).queryByRole('button', { name: BRING_BACK })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(bar()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(notice().textContent).toMatch(/link/));
    expect(bar()).not.toBeNull();
    unmount();

    open();
    expect(stored().selection.project.name).toBe('Link');
    expect(notice().textContent).toBe('');
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
    expect(stored().stepIndex).toBe(2);
    expect(bar()).toBeNull();
    expect(localStorage.getItem(UNDO_KEY)).toBeNull();
    await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: java.steps[2]!.title.en }));
  });

  it('the record holds the replaced state, the overwritten entries and what the link produced, also under StrictMode', () => {
    seed(mine, { typescript: { odd: 1 } });
    history.replaceState(null, '', `/${toShareHash(tsLink)}`);
    render(
      <StrictMode>
        <App today={FIXTURE_TODAY} />
      </StrictMode>,
    );
    const record = read(UNDO_KEY) as { state: AppState; languages: unknown; applied: string };
    expect(Object.keys(record).sort()).toEqual(['applied', 'languages', 'state']);
    expect(record.state.selection).toEqual(mine.selection);
    expect(record.languages).toEqual({ typescript: { odd: 1 } });
    expect(JSON.parse(record.applied)).toEqual(stored().selection);
  });

  it.each(['on load', 'in the open tab'])('a link in another language, opened %s: the overwritten entry comes back too', async (how) => {
    const myTs = named(ts, 'My TS', 3);
    seed(mine, { typescript: myTs });
    const { user } = open(how === 'on load' ? toShareHash(tsLink) : '');
    if (how !== 'on load') pasteLink(tsLink);
    expect(languages()['typescript']!.selection.project.name).toBe('TS link');

    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
    expect(languages()['typescript']).toEqual(myTs);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: java.steps[2]!.title.en }));
    // Unrelated to the bar: the picker now finds the user's own TypeScript state.
    await user.click(screen.getByRole('radio', { name: 'TypeScript' }));
    const confirm = screen.queryByRole('alertdialog');
    if (confirm !== null) await user.click(within(confirm).getAllByRole('button')[0]!);
    expect(stored().selection.project.name).toBe('My TS');
  });

  it('a language that had no entry has none after the undo', async () => {
    seed(mine);
    const { user } = open(toShareHash(tsLink));
    expect(Object.keys(languages()).sort()).toEqual(['java', 'typescript']);
    await user.click(bringBack());
    expect(Object.keys(languages())).toEqual(['java']);
  });

  it('an import can be undone, after another notice and a reload', async () => {
    seed(mine);
    const { user, unmount } = open();
    await upload(user, link);
    expect(stored().selection.project.name).toBe('Link');
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    unmount();
    open();
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
  });

  it('an import of the current selection offers nothing', async () => {
    seed(mine);
    const { user } = open();
    await upload(user, mine.selection);
    expect(bar()).toBeNull();
    expect(localStorage.getItem(UNDO_KEY)).toBeNull();
  });

  it('a second link over the untouched first one still brings back the own work; after an edit, the edited state', async () => {
    seed(mine);
    const { user } = open(toShareHash(tsLink));
    pasteLink(link);
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
    expect(Object.keys(languages())).toEqual(['java']);

    pasteLink(link);
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), ' edited');
    pasteLink(tsLink);
    await user.click(bringBack());
    expect(stored().selection.project.name).toBe('Link edited');
  });

  it('discard forgets the replaced state for good and keeps the current one', async () => {
    seed(mine);
    const { user, unmount } = open(toShareHash(link));
    await user.click(screen.getByRole('button', { name: DISCARD }));
    expect(bar()).toBeNull();
    expect(localStorage.getItem(UNDO_KEY)).toBeNull();
    expect(stored().selection.project.name).toBe('Link');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Project' }));
    unmount();
    open();
    expect(bar()).toBeNull();
  });

  it('a starter keeps its own restore button next to the bar', async () => {
    seed({ ...mine, stepIndex: 0 });
    const { user } = open();
    await upload(user, link);
    await user.click(screen.getByRole('button', { name: 'Use API only' }));
    expect(bar()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    expect(stored().selection).toEqual(link);
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
  });

  it('keeps the UI language of now, not of the replaced state', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(screen.getByRole('group', { name: 'Замінений вибір' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Повернути замінений вибір' }));
    expect(stored().lang).toBe('uk');
    expect(stored().selection).toEqual(mine.selection);
  });

  it('blocked storage: the bar works in memory', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    const { user } = open();
    pasteLink({ ...tsLink });
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'TypeScript' }).checked).toBe(true);
    await user.click(bringBack());
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Java' }).checked).toBe(true);
    expect(bar()).toBeNull();
  });

  it('a leftover record does not change the first visit, and a malformed one is ignored', () => {
    const learningOn = () => screen.getByRole('button', { name: 'Learning mode' }).getAttribute('aria-pressed') === 'true';
    seed(mine);
    open(toShareHash(link)).unmount();
    const record = localStorage.getItem(UNDO_KEY)!;
    // Only the record is left: still a first visit.
    localStorage.clear();
    localStorage.setItem(UNDO_KEY, record);
    open();
    expect(learningOn()).toBe(true);
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
    expect(bar()).not.toBeNull();
    cleanup();
    // A returning user with a malformed record: still returning, no bar.
    localStorage.clear();
    seed(mine);
    localStorage.setItem(UNDO_KEY, '{oops');
    open();
    expect(learningOn()).toBe(false);
    expect(localStorage.getItem(LEARNING_KEY)).toBeNull();
    expect(bar()).toBeNull();
  });
});
