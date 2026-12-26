import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, Selection } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { bundledCatalogFor, bundledCatalogs } from '../bundled-catalogs.ts';
import { LANGUAGES_KEY, LEARNING_KEY, STORAGE_KEY, UNDO_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState, visitedSteps } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { selectionKey } from '../../src/model/undo.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { FIXTURE_TODAY, languageButton, setupCleanWizard } from './helpers.tsx';

const java = bundledCatalogFor('java')!;
const ts = bundledCatalogFor('typescript')!;
const py = bundledCatalogFor('python')!;
const DISCARD = 'Discard the replaced selection';

/** The defaults of `catalog` with the project called `name`. */
function named(catalog: Catalog, name: string, stepIndex = 0): AppState {
  const state = initialState(catalog);
  return { ...state, lang: 'en', stepIndex, visited: visitedSteps(catalog, [], stepIndex), selection: { ...state.selection, project: { ...state.selection.project, name } } };
}
const read = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? 'null');
const stored = () => read(STORAGE_KEY) as AppState;
const languages = () => read(LANGUAGES_KEY) as Record<string, AppState>;
const bar = () => screen.queryByRole('group', { name: 'Replaced selection' });
const notice = () => screen.getAllByRole('status')[0]!;
/** The labels of the rows, newest first. */
const rows = () => within(bar()!).queryAllByRole('listitem').map((row) => row.querySelector('.undo-name')!.textContent);
/** The button of the row `n` (1: the newest). */
const bringBack = (n = 1) => screen.getByRole('button', { name: new RegExp(`^Bring back: ${n}\\. `) });

/** Saved work, as the app stores it. */
function seed(current: AppState, others: Record<string, unknown> = {}): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  localStorage.setItem(LANGUAGES_KEY, JSON.stringify({ [current.selection.language ?? 'java']: current, ...others }));
}
function open(hash = '') {
  history.replaceState(null, '', `/${hash}`);
  const user = userEvent.setup();
  return { user, ...render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />) };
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

interface StoredRecord {
  state: AppState;
  languages: Record<string, AppState | null>;
  applied: string | null;
}
const stack = () => read(UNDO_KEY) as StoredRecord[] | null;
const names = () => stack()?.map((r) => r.state.selection.project.name);
const nameBox = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Project name' });
const shownName = () => stored().selection.project.name;
async function rename(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.clear(nameBox());
  await user.type(nameBox(), name);
}
/** Chooses `name` in the language picker and confirms if asked. */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.click(languageButton(name));
  const confirm = screen.queryByRole('alertdialog');
  if (confirm !== null) await user.click(within(confirm).getAllByRole('button')[0]!);
}
/** Makes writes of `key` fail while `denied()` is true. */
function denyWrites(denied: (key: string, value: string) => boolean): void {
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (denied(key, value)) throw new Error('quota');
    setItem.call(this, key, value);
  });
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
    expect(within(notice()).queryByRole('button', { name: /^Bring back/ })).toBeNull();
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
    const myTs = named(ts, 'My TS');
    seed(mine, { typescript: myTs });
    history.replaceState(null, '', `/${toShareHash(tsLink)}`);
    render(
      <StrictMode>
        <App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />
      </StrictMode>,
    );
    expect(stack()).toHaveLength(1);
    const record = stack()![0]!;
    expect(Object.keys(record).sort()).toEqual(['applied', 'id', 'languages', 'state']);
    expect(record.state.selection).toEqual(mine.selection);
    expect(record.languages).toEqual({ typescript: myTs });
    expect(JSON.parse(record.applied!)).toEqual(stored().selection);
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
    await user.click(languageButton('TypeScript'));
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
    expect(shownName()).toBe('Link edited');
    // The first replaced state is still below it.
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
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
    await user.click(screen.getByRole('button', { name: 'Повернути: 1. Mine (Java)' }));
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
    expect(languageButton('TypeScript').getAttribute('aria-pressed')).toBe('true');
    await user.click(bringBack());
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');
    expect(bar()).toBeNull();
  });

  it('R1: bringing back keeps the work done since the link, and bringing back again returns to it', async () => {
    seed(mine);
    const { user, unmount } = open(toShareHash(link));
    await rename(user, 'Weeks of work');
    await user.click(bringBack());
    expect(shownName()).toBe('Mine');
    expect(bar(), 'the work done since is offered').not.toBeNull();
    expect(names()).toEqual(['Weeks of work']);
    unmount();
    const again = open();
    await again.user.click(bringBack());
    expect(shownName()).toBe('Weeks of work');
    expect(names()).toEqual(['Mine']);
    // The restored state is own work too: a link over it does not lose it.
    pasteLink(link);
    await again.user.click(bringBack());
    expect(shownName()).toBe('Weeks of work');
    expect(names()).toEqual(['Mine']);
  });

  it('D1a: a link, a language switch without an edit, a link in that language: the first work is kept', async () => {
    seed(named(java, 'JAVA0'), { typescript: named(ts, 'TS0') });
    const { user } = open(toShareHash(link));
    await pick(user, 'Python');
    pasteLink(named(py, 'PY link').selection);
    // The Python state the switch made carried the project name of the link; its record comes first.
    expect(names()).toEqual(['JAVA0', 'Link']);
    await user.click(bringBack());
    expect([shownName(), stored().selection.language]).toEqual(['Link', 'python']);
    await user.click(bringBack());
    expect(shownName()).toBe('JAVA0');
    expect(languages()['typescript']!.selection.project.name).toBe('TS0');
  });

  it('D1b: a TypeScript link, a switch back to Java, a Java import: the overwritten TypeScript entry is kept', async () => {
    seed(named(java, 'JAVA0'), { typescript: named(ts, 'TS0') });
    const { user } = open(toShareHash(tsLink));
    await pick(user, 'Java');
    await upload(user, link);
    await user.click(bringBack());
    expect(shownName()).toBe('JAVA0');
    await user.click(bringBack());
    expect(languages()['typescript']!.selection.project.name).toBe('TS0');
  });

  it('R3: a link in another language, one edit, another link: the overwritten entry is kept', async () => {
    seed(mine, { typescript: named(ts, 'TS0') });
    const { user } = open(toShareHash(tsLink));
    await user.type(nameBox(), '!');
    pasteLink(link);
    await user.click(bringBack());
    expect(shownName()).toBe('TS link!');
    await user.click(bringBack());
    expect(shownName()).toBe('Mine');
    expect(languages()['typescript']!.selection.project.name).toBe('TS0');
    // And the edited link is not lost either.
    expect(names()).toEqual(['TS link!']);
  });

  it('D2: a stack that cannot be written leaves the stored one as it is; the bar says not everything will survive a reload', async () => {
    seed(named(java, 'ANCIENT'));
    const { user, unmount } = open(toShareHash(link));
    await rename(user, 'RECENT');
    const before = localStorage.getItem(UNDO_KEY);
    denyWrites((key) => key === UNDO_KEY);
    pasteLink(named(java, 'Link 2').selection);
    expect(localStorage.getItem(UNDO_KEY)).toBe(before);
    expect(rows()).toEqual(['1. RECENT (Java)', '2. ANCIENT (Java)']);
    expect(bar()!.textContent).toMatch(/will survive a reload/);
    unmount();
    open();
    expect(rows()).toEqual(['1. ANCIENT (Java)']);
  });

  it('D2: the stack kept in memory still brings the work back', async () => {
    seed(mine);
    denyWrites((key) => key === UNDO_KEY);
    const { user } = open(toShareHash(link));
    expect(bar()!.textContent).toMatch(/will survive a reload/);
    await user.click(bringBack());
    expect(stored().selection).toEqual(mine.selection);
    expect(bar()).toBeNull();
  });

  it('D3: a restore that cannot be written changes nothing and says so', async () => {
    seed(mine, { typescript: named(ts, 'TS0') });
    const { user } = open(toShareHash(tsLink));
    const before = [STORAGE_KEY, LANGUAGES_KEY, UNDO_KEY].map((key) => localStorage.getItem(key));
    let full = true;
    denyWrites((key, value) => full && key === LANGUAGES_KEY && value.includes('TS0'));
    await user.click(bringBack());
    await waitFor(() => expect(notice().textContent).toContain('could not be brought back'));
    expect(notice().textContent).not.toContain('restored');
    expect(nameBox().value).toBe('TS link');
    expect([STORAGE_KEY, LANGUAGES_KEY, UNDO_KEY].map((key) => localStorage.getItem(key))).toEqual(before);
    full = false;
    await user.click(bringBack());
    expect(shownName()).toBe('Mine');
    expect(languages()['typescript']!.selection.project.name).toBe('TS0');
  });

  it('a state that could not be saved is kept from memory, not from the stale storage', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    let full = true;
    denyWrites((key) => full && key === STORAGE_KEY);
    await rename(user, 'Only in memory');
    pasteLink(named(java, 'Link 2').selection);
    full = false;
    await user.click(bringBack());
    expect(nameBox().value).toBe('Only in memory');
  });

  /** Five links, each over new work: the records Work 0 to Work 4, and `Work 5` on the screen. */
  async function fiveRecords(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    for (let i = 1; i <= 5; i++) {
      pasteLink(named(java, `Link ${i}`).selection);
      await rename(user, `Work ${i}`);
    }
  }

  it('B1: a link, an edit, a link, an edit: every record can be brought back, in any order', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    await rename(user, 'L1 edited');
    pasteLink(tsLink);
    await rename(user, 'L2 edited');
    expect(names()).toEqual(['Mine', 'L1 edited']);
    await user.click(bringBack(2));
    expect(stored().selection).toEqual(mine.selection);
    expect(rows()).toEqual(['1. L2 edited (TypeScript) · also your Java choices', '2. L1 edited (Java)']);
    expect(names()).toEqual(['L1 edited', 'L2 edited']);
    await user.click(bringBack(2));
    expect(shownName()).toBe('L1 edited');
    expect(names()).toEqual(['L2 edited', 'Mine']);
    await user.click(bringBack(2));
    expect(shownName()).toBe('L2 edited');
    expect(names()).toEqual(['Mine', 'L1 edited']);
  });

  it('B1: five records and an edit: the oldest one can be brought back, and nothing is pushed out', async () => {
    seed(named(java, 'Work 0'));
    const { user } = open();
    await fiveRecords(user);
    await user.click(bringBack(5));
    expect(shownName()).toBe('Work 0');
    expect(names()).toEqual(['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Work 5']);
  }, 20_000);

  it('B1: every row names its project and language as text; the button names are distinct', () => {
    seed(mine);
    const records = [
      { state: named(java, ' '), languages: {}, applied: null },
      { state: named(py, 'Same'), languages: {}, applied: null },
      { state: named(py, 'Same'), languages: {}, applied: null },
      { state: named(ts, '<b>{n}</b>'), languages: {}, applied: null },
    ];
    localStorage.setItem(UNDO_KEY, JSON.stringify(records));
    open();
    const labels = ['1. <b>{n}</b> (TypeScript)', '2. Same (Python)', '3. Same (Python)', '4. Project without a name (Java)'];
    expect(rows()).toEqual(labels);
    expect(bar()!.querySelector('b')).toBeNull();
    const buttons = within(bar()!).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(buttons).toEqual([...labels.map((label) => `Bring back: ${label}`), 'Discard all replaced selections (4)']);
  });

  it('m1: the untouched state of an older link takes no slot after a starter was tried and taken back', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    const nav = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name });
    await user.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getAllByRole('listitem')[0]!.querySelector('button')!);
    await user.click(screen.getByRole('button', { name: 'Use API only' }));
    await user.click(nav(/^Project/));
    await rename(user, 'Starter edited');
    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    pasteLink(tsLink);
    expect(names()).toEqual(['Mine', 'Starter edited']);
  });

  it('m2: records that do not fit into the storage stay in memory, and the bar warns', async () => {
    seed(named(java, 'Work 0'));
    const { user, unmount } = open();
    const fits = (value: string) => (JSON.parse(value) as unknown[]).length <= 2;
    denyWrites((key, value) => key === UNDO_KEY && !fits(value));
    await fiveRecords(user);
    expect(names()).toEqual(['Work 3', 'Work 4']);
    expect(bar()!.textContent).toContain('Discard all replaced selections (5)');
    expect(bar()!.textContent).toMatch(/will survive a reload/);
    // Bringing one back needs room for the replaced state too, and never at the cost of a stored record.
    const before = localStorage.getItem(UNDO_KEY);
    await user.click(bringBack(5));
    await waitFor(() => expect(notice().textContent).toContain('"Work 0 (Java)" could not be brought back: the browser storage is full. Nothing was changed.'));
    expect(shownName()).toBe('Work 5');
    expect(localStorage.getItem(UNDO_KEY)).toBe(before);
    expect(bar()!.textContent).toContain('Discard all replaced selections (5)');
    unmount();
    open();
    expect(names()).toEqual(['Work 3', 'Work 4']);
    expect(bar()!.textContent).not.toMatch(/will survive a reload/);
  }, 20_000);

  it('m3: storage that accepts nothing: the replaced work is brought back in memory, with the warning', async () => {
    seed(named(java, 'Old stored'), { typescript: named(ts, 'TS0') });
    denyWrites(() => true);
    const { user } = open();
    await user.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name: /^Project/ }));
    await rename(user, 'Unsaved work');
    pasteLink(tsLink);
    await rename(user, 'Unsaved TS');
    await user.click(bringBack());
    expect(nameBox().value).toBe('Unsaved work');
    await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
    expect(notice().textContent).toContain('not everything you do here will survive a reload');
    await user.click(bringBack());
    expect(nameBox().value).toBe('Unsaved TS');
    await user.click(bringBack());
    await pick(user, 'TypeScript');
    await user.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name: /^Project/ }));
    expect(nameBox().value).toBe('TS0');
  });

  it('m4: a restore whose replaced work cannot be stored first changes nothing and says so', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    await rename(user, 'Weeks of work');
    const before = [STORAGE_KEY, LANGUAGES_KEY, UNDO_KEY].map((key) => localStorage.getItem(key));
    let full = true;
    denyWrites((key) => full && key === UNDO_KEY);
    await user.click(bringBack());
    await waitFor(() => expect(notice().textContent).toContain('could not be brought back'));
    expect(nameBox().value).toBe('Weeks of work');
    expect([STORAGE_KEY, LANGUAGES_KEY, UNDO_KEY].map((key) => localStorage.getItem(key))).toEqual(before);
    full = false;
    await user.click(bringBack());
    expect(shownName()).toBe('Mine');
    expect(names()).toEqual(['Weeks of work']);
  });

  it('m4: at every write of a restore, storage holds both the chosen and the replaced selection', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    await rename(user, 'Weeks of work');
    const held: boolean[] = [];
    denyWrites(() => {
      const all = [STORAGE_KEY, UNDO_KEY].map((key) => localStorage.getItem(key)).join();
      held.push(all.includes('"Mine"') && all.includes('"Weeks of work"'));
      return false;
    });
    await user.click(bringBack());
    expect(shownName()).toBe('Mine');
    expect(held.length).toBeGreaterThan(2);
    expect(held).not.toContain(false);
  });

  const everything = () => Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]));
  const goToProject = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name: /^Project/ }));

  it('nearly full storage: a restore that fails leaves every key as it was and says which selection and why', async () => {
    const padded = (name: string, length: number) => {
      const state = named(java, name);
      return { ...state, selection: { ...state.selection, project: { ...state.selection.project, description: 'x'.repeat(length) } } };
    };
    seed(padded('Oldest', 2500));
    const { user } = open(toShareHash(link));
    await rename(user, 'In between');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(padded('Chosen', 2000)));
    pasteLink(named(java, 'Link 2').selection);
    await rename(user, 'Weeks of work');
    expect(names()).toEqual(['Oldest', 'Chosen']);
    // A quota on the size of all keys and values, 100 characters above what is stored.
    const size = () => Object.entries(everything()).reduce((sum, [key, value]) => sum + key.length + value!.length, 0);
    const quota = size() + 100;
    denyWrites((key, value) => size() - (localStorage.getItem(key)?.length ?? -key.length) + value.length > quota);
    const before = everything();
    await user.click(bringBack());
    expect(everything()).toEqual(before);
    await waitFor(() => expect(notice().textContent).toContain('"Chosen (Java)" could not be brought back: the browser storage is full. Nothing was changed.'));
    expect(notice().textContent).not.toContain('restored');
    expect(nameBox().value).toBe('Weeks of work');
    expect(rows()).toEqual(['1. Chosen (Java)', '2. Oldest (Java)']);
  });

  it.each(['bring back', 'a language switch', 'a link'])('storage that accepts nothing keeps the stored records: %s', async (how) => {
    seed(mine);
    open(toShareHash(link)).unmount();
    const before = everything();
    expect(names()).toEqual(['Mine']);
    denyWrites(() => true);
    const { user, unmount } = open();
    if (how === 'bring back') await user.click(bringBack());
    else if (how === 'a language switch') await pick(user, 'TypeScript');
    else pasteLink(tsLink);
    if (how === 'bring back') expect(screen.getByRole('heading', { level: 2, name: java.steps[2]!.title.en })).toBeTruthy();
    expect(everything()).toEqual(before);
    unmount();
    open();
    expect(rows()).toEqual(['1. Mine (Java)']);
  });

  it('the bar follows its records, not their positions: a record added by another tab does not change the focused button', async () => {
    seed(mine);
    const { user } = open(toShareHash(link));
    act(() => bringBack().focus());
    const newer = { state: named(java, 'Newer, from tab B'), languages: {}, applied: null };
    localStorage.setItem(UNDO_KEY, JSON.stringify([...stack()!, newer]));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: UNDO_KEY })));
    expect(rows()).toEqual(['1. Newer, from tab B (Java)', '2. Mine (Java)']);
    expect(document.activeElement).toBe(bringBack(2));
    await user.keyboard('{Enter}');
    expect(shownName()).toBe('Mine');
  });

  it('a row says that it also holds the saved choices of another language', async () => {
    seed(named(java, 'JAVA0'), { typescript: named(ts, 'TS0') });
    const { user } = open(toShareHash(tsLink));
    await pick(user, 'Java');
    // The state of the row is what is on the screen; the TypeScript choices are the difference.
    expect(shownName()).toBe('JAVA0');
    expect(rows()).toEqual(['1. JAVA0 (Java) · also your TypeScript choices']);
    expect(screen.getByRole('button', { name: 'Bring back: 1. JAVA0 (Java) · also your TypeScript choices' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(screen.getByRole('button', { name: 'Повернути: 1. JAVA0 (Java) · також ваш вибір для TypeScript' })).toBeTruthy();
  });

  it('a row names every other language it holds, but not one that had no saved choices', () => {
    seed(mine);
    const record = { state: named(java, 'Old'), languages: { python: named(py, 'P'), typescript: named(ts, 'T') }, applied: null };
    localStorage.setItem(UNDO_KEY, JSON.stringify([record, { ...record, languages: { typescript: null } }]));
    open();
    expect(rows()[0]).toBe('1. Old (Java)');
    expect(rows()[1]).toMatch(/^2\. Old \(Java\) · also your (TypeScript, Python|Python, TypeScript) choices$/);
  });

  it('the storage warning of the bar is in a live region', () => {
    seed(mine);
    denyWrites((key) => key === UNDO_KEY);
    open(toShareHash(link));
    expect(within(bar()!).getByRole('status').textContent).toMatch(/will survive a reload/);
  });

  describe('two tabs', () => {
    const fromOtherTab = (records: object[] | null) => {
      if (records === null) localStorage.removeItem(UNDO_KEY);
      else localStorage.setItem(UNDO_KEY, JSON.stringify(records));
    };
    const storageEvent = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: UNDO_KEY })));
    const newer = { state: named(java, 'Newer, from tab B'), languages: {}, applied: null };

    it('the bar follows the storage event', () => {
      seed(mine);
      open();
      expect(bar()).toBeNull();
      fromOtherTab([newer]);
      storageEvent();
      expect(bar()).not.toBeNull();
      fromOtherTab(null);
      storageEvent();
      expect(bar()).toBeNull();
    });

    it.each([[true, 'moves to the step heading'], [false, 'elsewhere stays']])('a discard in the other tab: focus on a row (%s) %s', (inBar) => {
      seed(mine);
      open(toShareHash(link));
      const focused = inBar ? bringBack() : nameBox();
      act(() => focused.focus());
      fromOtherTab(null);
      storageEvent();
      expect(bar()).toBeNull();
      expect(document.activeElement).toBe(inBar ? screen.getByRole('heading', { level: 2, name: 'Project' }) : focused);
    });

    it.each(['bring back', 'discard'])('a click on a stale bar only refreshes it: %s', async (how) => {
      seed(mine);
      const { user } = open(toShareHash(link));
      const records = [...stack()!, newer];
      fromOtherTab(records);
      await user.click(how === 'discard' ? screen.getByRole('button', { name: DISCARD }) : bringBack());
      expect(shownName()).toBe('Link');
      expect(stack()).toEqual(records);
      expect(bar()!.textContent).toContain('(2)');
      await user.click(bringBack());
      expect(shownName()).toBe('Newer, from tab B');
    });

    it('a stale bar over a stack discarded elsewhere disappears and restores nothing', async () => {
      seed(mine);
      const { user } = open(toShareHash(link));
      fromOtherTab(null);
      await user.click(bringBack());
      expect(bar()).toBeNull();
      expect(shownName()).toBe('Link');
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Project' }));
    });

    it('a link and a restore keep what the other tab saved last', async () => {
      seed(mine);
      const { user } = open();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(named(java, 'Edited in tab B')));
      pasteLink(link);
      expect(names()).toEqual(['Edited in tab B']);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(named(java, 'Edited again in tab B')));
      await user.click(bringBack());
      expect(shownName()).toBe('Edited in tab B');
      expect(names()).toEqual(['Edited again in tab B']);
    });
  });

  it('hostile entries never reach the saved languages', async () => {
    seed(mine);
    const old = named(java, 'Old');
    localStorage.setItem(
      UNDO_KEY,
      JSON.stringify([
        { state: old, languages: { cobol: 'junk' }, applied: '' },
        { state: named(java, 'Bad'), languages: { typescript: [1] }, applied: '' },
        { state: named(java, 'Bad too'), languages: { typescript: 'junk' }, applied: '' },
      ]),
    );
    const { user } = open();
    await user.click(bringBack());
    expect(shownName()).toBe('Old');
    expect(Object.keys(languages())).toEqual(['java']);
  });

  it.each([{}, { choices: null }, { choices: { build: null } }, { choices: 'junk', project: 7 }])('a stored selection of a wrong shape does no harm: %j', async (selection) => {
    seed(mine);
    localStorage.setItem(UNDO_KEY, JSON.stringify([{ state: { selection }, languages: {}, applied: null }]));
    const { user } = open();
    await user.click(bringBack());
    await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
    expect(names()).toEqual(['Mine']);
  });

  it('m4: the notice after a restore names the options the catalog no longer has', async () => {
    seed(mine);
    const old = named(java, 'Old');
    const stale = { ...old, selection: { ...old.selection, choices: { ...old.selection.choices, reports: ['ghost'] } } };
    localStorage.setItem(UNDO_KEY, JSON.stringify([{ state: stale, languages: {}, applied: null }]));
    const { user } = open();
    await user.click(bringBack());
    await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
    expect(notice().textContent).toContain('reports/ghost');
  });

  it('keeps the last five replaced selections, also after a reload, and says so', async () => {
    seed(named(java, 'Work 0'));
    const { user, unmount } = open();
    expect(screen.queryByText(/Only the last 5/)).toBeNull();
    for (let i = 0; i <= 5; i++) {
      pasteLink(named(java, `Link ${i}`).selection);
      if (i < 5) await rename(user, `Work ${i + 1}`);
    }
    const kept = ['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Work 5'];
    expect(names()).toEqual(kept);
    unmount();
    const again = open();
    expect(bar()!.textContent).toContain('Only the last 5 replaced selections are kept');
    expect(names()).toEqual(kept);
    await again.user.click(screen.getByRole('button', { name: 'Discard all replaced selections (5)' }));
    expect(bar()).toBeNull();
    expect(localStorage.getItem(UNDO_KEY)).toBeNull();
  }, 20_000);

  it('a value of another build is left alone until the next replacement', () => {
    seed(mine);
    const other = JSON.stringify({ version: 2 });
    localStorage.setItem(UNDO_KEY, other);
    open();
    expect(bar()).toBeNull();
    expect(localStorage.getItem(UNDO_KEY)).toBe(other);
    pasteLink(link);
    expect(names()).toEqual(['Mine']);
  });

  describe('storage that cannot be written (Z2-A)', () => {
    const WARNING = 'not everything you do here will survive a reload';
    const buildTool = () => within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name: /^Build tool/ });
    const gradle = () => screen.getByRole<HTMLInputElement>('radio', { name: /^Gradle/ });
    const block = () => {
      for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new Error('blocked');
        });
      }
    };

    it.each(['blocked', 'full'])('a language switch and back keeps the selection: storage %s', async (how) => {
      if (how === 'blocked') block();
      else denyWrites((key) => key === LANGUAGES_KEY);
      const { user } = open();
      await user.click(buildTool());
      await user.click(gradle());
      await pick(user, 'TypeScript');
      await pick(user, 'Java');
      await user.click(buildTool());
      expect(gradle().checked).toBe(true);
    });

    it('blocked: bringing back a selection also brings back the entry of the link language', async () => {
      block();
      const { user } = open();
      await user.click(buildTool());
      await user.click(gradle());
      await pick(user, 'TypeScript');
      pasteLink(link);
      await user.click(bringBack());
      await pick(user, 'Java');
      await user.click(buildTool());
      expect(gradle().checked).toBe(true);
    });

    it('warns once, next to the message of the moment', async () => {
      seed(mine);
      denyWrites(() => true);
      const { user } = open(toShareHash(named(java, 'Mine', 2).selection));
      await waitFor(() => expect(notice().textContent).toContain(WARNING));
      expect(notice().textContent).toContain('The selection from the link was opened.');
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      await user.type(nameBox(), '!');
      expect(notice().textContent).toBe('');
    });
  });

  describe('the restore button of a starter or a domain (Z2-B)', () => {
    const RESTORE = 'Restore my previous selection';

    it('keeps the edits made since the starter was applied', async () => {
      seed({ ...mine, stepIndex: 0 });
      const { user } = open();
      await user.click(screen.getByRole('button', { name: 'Use API only' }));
      await user.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name: /^Project/ }));
      await rename(user, 'Edited since');
      const edited = selectionKey(stored().selection);
      await user.click(screen.getByRole('button', { name: RESTORE }));
      expect(stored().selection).toEqual(mine.selection);
      expect(bar(), 'the edits are offered').not.toBeNull();
      expect(names()).toEqual(['Edited since']);
      await user.click(bringBack());
      expect(selectionKey(stored().selection)).toBe(edited);
      expect(names()).toEqual(['Mine']);
    });

    it.each(['full for the stack', 'accepting nothing'])('the edits cannot be stored: storage %s', async (how) => {
      seed({ ...mine, stepIndex: 0 });
      const { user } = open();
      await user.click(screen.getByRole('button', { name: 'Use API only' }));
      await goToProject(user);
      await rename(user, 'Edited since');
      let full = true;
      denyWrites((key) => full && (how === 'accepting nothing' || key === UNDO_KEY));
      const before = everything();
      await user.click(screen.getByRole('button', { name: RESTORE }));
      expect(everything()).toEqual(before);
      if (how === 'accepting nothing') {
        await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
        expect(notice().textContent).toMatch(/will survive a reload/);
        expect(rows()).toEqual(['1. Edited since (Java)']);
        expect(bar()!.textContent).toMatch(/will survive a reload/);
        return;
      }
      await waitFor(() => expect(notice().textContent).toContain('"Mine (Java)" could not be brought back: the browser storage is full.'));
      expect(nameBox().value).toBe('Edited since');
      expect(bar()).toBeNull();
      // The button stays for another try.
      full = false;
      await user.click(screen.getByRole('button', { name: RESTORE }));
      expect(shownName()).toBe('Mine');
      expect(names()).toEqual(['Edited since']);
    });

    it('a starter without later edits is taken back as before, with nothing to keep', async () => {
      seed({ ...mine, stepIndex: 0 });
      const { user } = open();
      await user.click(screen.getByRole('button', { name: 'Use API only' }));
      await user.click(screen.getByRole('button', { name: RESTORE }));
      expect(stored().selection).toEqual(mine.selection);
      expect(bar()).toBeNull();
    });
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
