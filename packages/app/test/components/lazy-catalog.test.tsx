import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, Language } from '@fb/engine';
import { bundledCatalogs } from '../bundled-catalogs.ts';
import { CatalogLoader, SLOW_START_MS } from '../../src/components/CatalogLoader.tsx';
import { languageInfo } from '../../src/model/languages.ts';
import type { CatalogSource } from '../../src/model/catalog-source.ts';
import { LoadError } from '../../src/model/load-part.ts';
import { LANGUAGES_KEY, STORAGE_KEY, UNDO_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { FIXTURE_TODAY, languageButton, setupCleanWizard } from './helpers.tsx';

const by = (language: string): Catalog => bundledCatalogs.find((c) => c.language === language)!;
const ts = by('typescript');
const py = by('python');

/** Every request waits until the test answers it. */
function manualSource() {
  const waiting: { language: Language; answer: (ok: boolean) => Promise<void> }[] = [];
  const source: CatalogSource = {
    languages: bundledCatalogs.map(languageInfo),
    load: (language) =>
      new Promise((resolve, reject) => {
        waiting.push({
          language,
          answer: (ok) => act(async () => (ok ? resolve(by(language)) : reject(new LoadError('offline')))),
        });
      }),
  };
  return {
    source,
    pending: () => waiting.map((w) => w.language),
    /** Answers the oldest request, or the oldest one for `language`. */
    answer: (ok = true, language?: Language) =>
      waiting.splice(language === undefined ? 0 : waiting.findIndex((w) => w.language === language), 1)[0]!.answer(ok),
  };
}

const state = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppState;
const language = () => state().selection.language ?? 'java';
const status = () => screen.getByRole('status').textContent;
const named = (catalog: Catalog, name: string): AppState => {
  const base = initialState(catalog);
  return { ...base, lang: 'en', selection: { ...base.selection, project: { ...base.selection.project, name } } };
};

/** Opens the wizard; the first request is answered. */
async function open(requests = 1) {
  const net = manualSource();
  const user = userEvent.setup();
  render(<CatalogLoader source={net.source} today={FIXTURE_TODAY} />);
  await act(async () => {});
  for (let i = 0; i < requests; i++) await net.answer();
  return { net, user };
}

describe('the wizard loads a catalog when it needs it (plan w1)', () => {
  setupCleanWizard();
  beforeEach(() => history.replaceState(null, '', location.pathname));
  afterEach(() => vi.restoreAllMocks());

  it('says that it loads, then opens with only the first language there', async () => {
    const { net } = await open(0);
    expect(status()).toBe('Loading the wizard…');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AQA Framework Builder');
    expect(net.pending()).toEqual(['java']);
    await net.answer();
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');
    // The numbers of the other languages are known without their catalogs.
    expect(languageButton('Python')).toBeTruthy();
    expect(net.pending()).toEqual([]);
  });

  it('a start that fails says so, in the language of the browser; Try again repeats it', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('uk-UA');
    const { net, user } = await open(0);
    await net.answer(false);
    expect(screen.getByRole('alert').textContent).toContain('Майстер не завантажився');
    expect(document.documentElement.lang).toBe('uk');
    expect(screen.getByRole('button', { name: 'Перезавантажити сторінку' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
    await net.answer();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('navigation')).toBeTruthy();
  });

  it('a switch waits for the catalog; the wizard stays usable and keeps what is chosen meanwhile', async () => {
    const { net, user } = await open();
    await user.click(languageButton('TypeScript'));
    expect(net.pending()).toEqual(['typescript']);
    await waitFor(() => expect(status()).toContain('Loading: TypeScript'));
    expect(language()).toBe('java');
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await net.answer();
    expect(language()).toBe('typescript');
    await waitFor(() => expect(status()).toContain('The wizard now builds a framework in: TypeScript'));
    const saved = JSON.parse(localStorage.getItem(LANGUAGES_KEY)!) as Record<string, AppState>;
    expect(Object.values(saved['java']!.selection.choices).flat()).toContain('java-25');
    // Back and forth again: nothing more to load.
    await user.click(languageButton('Java'));
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    expect(net.pending()).toEqual([]);
    expect(language()).toBe('typescript');
  });

  it('after a confirmed switch the focus is on the heading, while it loads and after', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: by('java').steps[0]!.title.en }));
    await net.answer();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: ts.steps[0]!.title.en }));
  });

  it('a switch that fails changes nothing and can be repeated', async () => {
    const { net, user } = await open();
    await user.click(languageButton('Python'));
    await net.answer(false);
    await waitFor(() => expect(status()).toContain('Could not load: Python'));
    expect(language()).toBe('java');
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await net.answer();
    expect(language()).toBe('python');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('the last choice wins: another language, or staying with the current one', async () => {
    const { net, user } = await open();
    await user.click(languageButton('TypeScript'));
    await user.click(languageButton('Python'));
    await net.answer();
    expect(language()).toBe('java');
    await net.answer();
    expect(language()).toBe('python');
    await user.click(languageButton('C#'));
    await user.click(languageButton('Python'));
    await net.answer();
    expect(language()).toBe('python');
    await waitFor(() => expect(status()).not.toContain('Loading'));
  });

  it('an import in another language waits for its catalog; what it replaces can be brought back', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(by('java'), 'Mine')));
    const { net, user } = await open();
    const file = new File([exportJson(named(ts, 'Theirs').selection, ts.catalogVersion)], 'x.json', { type: 'application/json' });
    await user.upload(screen.getByLabelText('Selection file to import'), file);
    await waitFor(() => expect(net.pending()).toEqual(['typescript']));
    expect(state().selection.project.name).toBe('Mine');
    await net.answer();
    expect(state().selection.project.name).toBe('Theirs');
    await user.click(screen.getByRole('button', { name: /^Bring back/ }));
    expect(state().selection.project.name).toBe('Mine');
    expect(language()).toBe('java');
  });

  it('a link opened in the running wizard waits too, and stays in the address until it is open', async () => {
    const { net, user } = await open();
    const hash = toShareHash(named(py, 'Shared').selection);
    location.hash = hash;
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    await net.answer(false);
    // A reload would open it: the advice to reload loses nothing.
    expect(location.hash).toBe(hash);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await net.answer();
    expect(state().selection.project.name).toBe('Shared');
    expect(location.hash).toBe('');
  });

  it('dismissing the failure of a link gives the link up', async () => {
    const { net, user } = await open();
    location.hash = toShareHash(named(py, 'Shared').selection);
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    await net.answer(false);
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(location.hash).toBe('');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a replaced selection of a language that is not loaded is offered, and brought back after its catalog came', async () => {
    const record = { id: 'r', state: named(ts, 'Older'), languages: { python: named(py, 'Oldest') }, applied: null };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(by('java'), 'Mine')));
    localStorage.setItem(LANGUAGES_KEY, JSON.stringify({ java: named(by('java'), 'Mine'), python: named(py, 'Newer') }));
    localStorage.setItem(UNDO_KEY, JSON.stringify([record]));
    const { net, user } = await open();
    expect(net.pending()).toEqual([]);
    const bringBack = screen.getByRole('button', { name: /^Bring back/ });
    expect(bringBack.getAttribute('aria-label')).toMatch(/Older \(TypeScript\).*Python/);
    await user.click(bringBack);
    expect(net.pending().sort()).toEqual(['python', 'typescript']);
    expect(state().selection.project.name).toBe('Mine');
    await net.answer();
    await net.answer();
    expect(state().selection.project.name).toBe('Older');
    const names = () =>
      Object.fromEntries(
        Object.entries(JSON.parse(localStorage.getItem(LANGUAGES_KEY)!) as Record<string, AppState>).map(([l, s]) => [l, s.selection.project.name]),
      );
    expect(names()).toMatchObject({ typescript: 'Older', python: 'Oldest', java: 'Mine' });
    // What that overwrote is kept as well, with the entry of the third language.
    await user.click(screen.getByRole('button', { name: /^Bring back/ }));
    expect(names()).toMatchObject({ java: 'Mine', python: 'Newer' });
  });

  it('work saved by another tab in a language that is not loaded here is not lost by a replacement', async () => {
    const { net, user } = await open();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(ts, 'Other tab')));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(net.pending()).toEqual(['typescript']);
    await net.answer();
    const undo = JSON.parse(localStorage.getItem(UNDO_KEY)!) as { state: AppState }[];
    expect(undo.map((r) => r.state.selection.project.name)).toEqual(['Other tab']);
  });

  it('a language that comes late is not applied under the question about another one', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    await user.click(languageButton('Python'));
    await net.answer();
    expect(language()).toBe('java');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Switch to Python' }));
    await user.click(screen.getByRole('button', { name: 'Stay with Java' }));
    expect(language()).toBe('java');
  });

  it('a link that comes while a language question is open closes the question', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await user.click(languageButton('TypeScript'));
    location.hash = toShareHash(named(py, 'Shared').selection);
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    await net.answer();
    expect(state().selection.project.name).toBe('Shared');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('Try again at the start keeps the focus: while it loads, after another failure and in the wizard', async () => {
    const { net, user } = await open(0);
    await net.answer(false);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(document.activeElement).toBe(screen.getByRole('status'));
    await net.answer(false);
    expect(document.activeElement).toBe(screen.getByRole('status'));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await net.answer();
    // The top of the page, as after any start: the step is far below on a phone.
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('Try again and Dismiss in the notice keep the focus there', async () => {
    const { net, user } = await open();
    const region = screen.getByRole('status');
    await user.click(languageButton('Python'));
    await net.answer(false);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(document.activeElement).toBe(region);
    await net.answer(false);
    expect(document.activeElement).toBe(region);
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(document.activeElement).toBe(region);
  });

  it('dismissing the loading notice gives the task up; dismissing another notice does not', async () => {
    const { net, user } = await open();
    await user.click(languageButton('Python'));
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await net.answer();
    expect(language()).toBe('java');
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(status()).not.toContain('Loading'));
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await net.answer();
    expect(language()).toBe('typescript');
  });

  it.each([
    ['a copied link', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Copy link' }))],
    ['a starter', (user: ReturnType<typeof userEvent.setup>) => applyStarter(user)],
  ])('a failed link leaves the address with its offer to try again: %s', async (_name, act) => {
    const { net, user } = await open();
    location.hash = toShareHash(named(py, 'Shared').selection);
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    await net.answer(false);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    await act(user);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull());
    expect(location.hash).toBe('');
  });

  it('a failed restore keeps the focus in the notice', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await applyStarter(user);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(py, 'Other tab')));
    await user.click(await screen.findByRole('button', { name: 'Restore my previous selection' }));
    expect(net.pending()).toEqual(['python']);
    await net.answer(false);
    await screen.findByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(screen.getByRole('status'));
  });

  it('Start over leaves no failed link in the address, also after another notice', async () => {
    const { net, user } = await open();
    location.hash = toShareHash(named(py, 'Shared').selection);
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    await net.answer(false);
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(location.hash).toBe('');
  });

  it('a link whose catalog does not load can be left aside for the saved work', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(by('java'), 'Mine')));
    location.hash = toShareHash(named(py, 'Shared').selection);
    const { net, user } = await open(0);
    expect(net.pending()).toEqual(['python', 'java']);
    await net.answer(false);
    await net.answer();
    await user.click(screen.getByRole('button', { name: 'Open without the link' }));
    expect(location.hash).toBe('');
    expect(net.pending()).toEqual(['java']);
    await net.answer();
    expect(state().selection.project.name).toBe('Mine');
  });

  it('a start with a link that fails for another reason does not offer to leave the link aside', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(named(by('java'), 'Mine')));
    location.hash = toShareHash(named(py, 'Shared').selection);
    const { net } = await open(0);
    await net.answer();
    await net.answer(false);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open without the link' })).toBeNull();
  });

  it('a start that takes long offers to leave the link aside only when the saved work is there', async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(named(by('java'), 'Mine')));
      location.hash = toShareHash(named(py, 'Shared').selection);
      const { net } = await open(0);
      expect(net.pending()).toEqual(['python', 'java']);
      act(() => vi.advanceTimersByTime(SLOW_START_MS));
      expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Open without the link' })).toBeNull();
      await net.answer(true, 'java');
      expect(screen.getByRole('button', { name: 'Open without the link' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a catalog that comes late takes the focus from the buttons to the heading', async () => {
    vi.useFakeTimers();
    try {
      const { net } = await open(0);
      act(() => vi.advanceTimersByTime(SLOW_START_MS));
      screen.getByRole('button', { name: 'Reload the page' }).focus();
      await net.answer();
      expect(screen.getByRole('navigation')).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a start that fails without a link offers no way around one', async () => {
    const { net } = await open(0);
    await net.answer(false);
    expect(screen.queryByRole('button', { name: 'Open without the link' })).toBeNull();
  });

  /** Applies the first starter that is not the current selection. */
  const applyStarter = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(document.querySelector<HTMLElement>('.starter:not(.is-current) button')!);
  };
  const chosen = () => Object.values(state().selection.choices).flat();

  it('a failed switch keeps the offer to restore what a starter replaced', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    const before = chosen();
    await applyStarter(user);
    expect(chosen()).not.toEqual(before);
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    expect(await screen.findByRole('button', { name: 'Restore my previous selection' })).toBeTruthy();
    await net.answer(false);
    await screen.findByRole('button', { name: 'Try again' });
    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    expect(chosen()).toEqual(before);
  });

  it('giving a switch up shows that offer again', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    const before = chosen();
    await applyStarter(user);
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    await user.click(languageButton('Java'));
    await waitFor(() => expect(status()).not.toContain('Loading'));
    await user.click(await screen.findByRole('button', { name: 'Restore my previous selection' }));
    expect(chosen()).toEqual(before);
  });

  it('what a starter replaced while a language loads goes to the undo bar, when the switch takes its offer away', async () => {
    const { net, user } = await open();
    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    const before = chosen();
    await applyStarter(user);
    await net.answer();
    expect(language()).toBe('typescript');
    await user.click(await screen.findByRole('button', { name: /^Bring back/ }));
    expect(language()).toBe('java');
    expect(chosen()).toEqual(before);
  });

  it('an import that closes the language question does not lose the focus', async () => {
    const { net, user } = await open();
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await user.click(languageButton('TypeScript'));
    const file = new File([exportJson(named(py, 'Theirs').selection, py.catalogVersion)], 'x.json', { type: 'application/json' });
    await user.upload(screen.getByLabelText('Selection file to import'), file);
    await waitFor(() => expect(net.pending()).toEqual(['python']));
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stay with Java' }).focus();
    await net.answer();
    expect(state().selection.project.name).toBe('Theirs');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('a start that takes long offers to try again or to reload, and still opens when the catalog comes', async () => {
    vi.useFakeTimers();
    try {
      const { net } = await open(0);
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      act(() => vi.advanceTimersByTime(SLOW_START_MS));
      expect(status()).toContain('still loading');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(status()).toBe('Loading the wizard…');
      await act(async () => {});
      expect(net.pending()).toEqual(['java', 'java']);
      await net.answer();
      await net.answer();
      expect(screen.getByRole('navigation')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaving the page while a catalog loads causes no error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { net } = await open(0);
    cleanup();
    await net.answer();
    expect(error).not.toHaveBeenCalled();
  });
});
