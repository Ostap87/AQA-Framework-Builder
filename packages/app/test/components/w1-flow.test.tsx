import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, Option, Preset, Selection, Starter } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { bundledCatalogs } from '../bundled-catalogs.ts';
import { buildZip } from '../../src/model/build.ts';
import { downloadBytes } from '../../src/model/download.ts';
import type { AppState } from '../../src/model/state.ts';
import { LoadError } from '../../src/model/load-part.ts';
import { LEARNING_KEY, STORAGE_KEY, UNDO_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { FIXTURE_TODAY, openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

// Plan w1, PR 1: the flow and the texts of the wizard.
vi.mock('../../src/model/download.ts', () => ({ downloadBytes: vi.fn() }));
vi.mock('../../src/model/build.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/model/build.ts')>();
  return { buildZip: vi.fn(real.buildZip) };
});

const text = (en: string, uk = `${en} (uk)`) => ({ en, uk });
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as { selection: Selection; stepIndex: number };
const notice = () => screen.getAllByRole('status')[0]!;
const picker = () => screen.getByRole('group', { name: 'Programming language' });
const languageButton = (name: string) => within(picker()).getByRole('button', { name: new RegExp(`^${name.replace('#', '\\#')}(\\s|$)`) });
const downloadButton = () => screen.getByRole('button', { name: 'Download project (.zip)' });
const java = bundledCatalogs.find((c) => c.language === 'java')!;

const starter = (id: string, choices: Record<string, string[]>): Starter => ({
  id, order: 1, title: text(id), summary: text(`${id} summary`), harnessCombo: id, structure: 'single', choices,
});
const preset = (id: string, options: string[]): Preset => ({
  id, order: 1, title: text(id), summary: text(`${id} summary`), notes: [text('Note.')], recommends: options.map((option) => ({ option, reason: text('Because.') })),
}) as unknown as Preset;
/** The fixture with a starter that leaves a step empty on purpose and two domains that share a recommendation. */
const rich: Catalog = {
  ...fixtureCatalog,
  starters: [starter('Lean', { build: ['java-21'], runner: ['testng'], web: [], assertions: ['assertj'], reports: [] })],
  presets: [preset('Retail', ['extent', 'hamcrest']), preset('Bank', ['hamcrest'])],
};

describe('the way to the summary (R-U200)', () => {
  setupCleanWizard();

  it('a preset and a domain offer it in their notice', async () => {
    const { user } = renderWizard({ catalog: rich });
    expect(within(notice()).queryByRole('button', { name: 'Go to summary' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Use Lean' }));
    await user.click(within(notice()).getByRole('button', { name: 'Go to summary' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Project' }));
    expect(within(notice()).queryByRole('button', { name: 'Go to summary' })).toBeNull();
    await openStep(user, /Java version/);
    await user.selectOptions(screen.getByRole('combobox'), 'Bank');
    expect(within(notice()).getByRole('button', { name: 'Go to summary' })).toBeTruthy();
  });

  it('the panels offer it where the choice was made: the notice may be off a small screen', async () => {
    const { user } = renderWizard({ catalog: rich });
    const starters = () => within(screen.getByRole('region', { name: 'Start from a preset' }));
    const domain = () => within(screen.getByRole('region', { name: 'Domain' }));
    expect(starters().queryByRole('button', { name: 'Go to summary' })).toBeNull();
    expect(domain().queryByRole('button', { name: 'Go to summary' })).toBeNull();
    await user.selectOptions(screen.getByRole('combobox'), 'Bank');
    expect(domain().getByRole('button', { name: 'Go to summary' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Use Lean' }));
    await user.click(starters().getByRole('button', { name: 'Go to summary' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Project' }));
  });

  it('every step offers it next to Next, except the last one, where Next leads there', async () => {
    const { user, container } = renderWizard({ catalog: rich });
    const actions = () => within(container.querySelector<HTMLElement>('.step-actions')!);
    await openStep(user, /Web UI/);
    expect(actions().getByRole('button', { name: 'Go to summary' })).toBeTruthy();
    await openStep(user, /Reports/);
    expect(actions().queryByRole('button', { name: 'Go to summary' })).toBeNull();
    await openStep(user, /Web UI/);
    await user.click(actions().getByRole('button', { name: 'Go to summary' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Project' })).toBeTruthy();
    expect(actions().queryByRole('button', { name: 'Go to summary' })).toBeNull();
  });
});

describe('the download (R-U201, R-U202)', () => {
  setupCleanWizard();
  beforeEach(() => vi.mocked(downloadBytes).mockClear());
  const openProject = () => {
    const state = initialState(java);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: java.steps.length }));
    return renderWizard({ catalog: java });
  };
  const status = (container: HTMLElement) => container.querySelector('.build-status')!;

  it('confirms the built project in the live region, until the selection changes', async () => {
    const { user, container } = openProject();
    await user.click(downloadButton());
    await waitFor(() => expect(status(container).textContent).toContain('my-test-framework.zip'));
    expect(status(container).getAttribute('role')).toBe('status');
    expect(status(container).textContent).toMatch(/^Done/);
    expect(downloadBytes).toHaveBeenCalledTimes(1);
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), '2');
    expect(status(container).textContent).toBe('');
  });

  it('an error shows its reason', async () => {
    vi.mocked(buildZip).mockRejectedValueOnce(new Error('Template "x" is not in the bundle.'));
    const { user, container } = openProject();
    await user.click(downloadButton());
    await waitFor(() => expect(status(container).textContent).toContain('Template "x" is not in the bundle.'));
    expect(screen.queryByRole('button', { name: 'Reload the page' })).toBeNull();
  });

  it.each([
    ['done', (end: { resolve: (zip: Uint8Array<ArrayBuffer>) => void }) => end.resolve(new Uint8Array(1))],
    ['failed', (end: { reject: (error: Error) => void }) => end.reject(new Error('old'))],
  ])('a build that is %s after the selection has changed says nothing about the new one', async (_name, finish) => {
    const end: { resolve: (zip: Uint8Array<ArrayBuffer>) => void; reject: (error: Error) => void } = { resolve: () => {}, reject: () => {} };
    vi.mocked(buildZip).mockReturnValueOnce(new Promise((resolve, reject) => Object.assign(end, { resolve, reject })));
    const { user, container } = openProject();
    await user.click(downloadButton());
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), '2');
    expect(status(container).textContent).not.toBe('');
    finish(end);
    await waitFor(() => expect(status(container).textContent).toBe(''));
  });

  it('a part of the app that did not load asks for a reload, not for another selection', async () => {
    vi.mocked(buildZip).mockRejectedValueOnce(new LoadError(new TypeError('Failed to fetch')));
    const { user, container } = openProject();
    await user.click(downloadButton());
    await waitFor(() => expect(status(container).textContent).toContain('reload the page'));
    expect(status(container).textContent).not.toContain('change the selection');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
  });
});

describe('the first screen (R-U203)', () => {
  setupCleanWizard();
  const learn = text('Why the step exists.');
  const catalog: Catalog = {
    ...rich,
    steps: [...rich.steps.map((s, i) => (i === 0 ? { ...s, learn } : s)), { id: 'learning', order: 6, title: text('Tutorial'), select: 'single', required: false }],
    options: [...rich.options, { ...rich.options[1]!, id: 'guide', name: 'Guide', step: 'learning' } as Option],
  };

  it('learning mode explains the step and leaves the options closed', () => {
    const { container } = renderWizard({ catalog });
    expect(localStorage.getItem(LEARNING_KEY)).toBe('on');
    expect(container.querySelector('.step-learn')!.textContent).toContain('Why the step exists.');
    const details = [...container.querySelectorAll<HTMLDetailsElement>('details.card-details')];
    expect(details.length).toBeGreaterThan(0);
    expect(details.some((d) => d.open)).toBe(false);
  });

  it('the tutorial comes first, then the domain and the presets', () => {
    const { container } = renderWizard({ catalog });
    const order = [...container.querySelectorAll('main > section')].map((s) => s.className.split(' ')[0]);
    expect(order).toEqual(['tutorial', 'domain', 'starters', 'step']);
  });

  it('the preset texts wait behind one disclosure and still describe the buttons', async () => {
    const { user, container } = renderWizard({ catalog });
    const details = container.querySelector<HTMLDetailsElement>('.starters details')!;
    expect(details.open).toBe(false);
    const describedBy = screen.getByRole('button', { name: 'Use Lean' }).getAttribute('aria-describedby')!;
    expect(document.getElementById(describedBy)!.textContent).toContain('Lean summary');
    await user.click(within(details).getByText('What each preset contains'));
    expect(details.open).toBe(true);
  });
});

describe('the programming-language switch (R-U204)', () => {
  setupCleanWizard();

  it('is a group of toggle buttons: arrows do nothing, Enter switches', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    expect(within(picker()).queryAllByRole('radio')).toEqual([]);
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');
    languageButton('Java').focus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(stored().selection.language).toBeUndefined();
    await user.tab();
    expect(document.activeElement).toBe(languageButton('TypeScript'));
    expect(stored().selection.language).toBeUndefined();
    await user.keyboard('{Enter}');
    expect(stored().selection.language).toBe('typescript');
    expect(languageButton('TypeScript').getAttribute('aria-pressed')).toBe('true');
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('false');
  });

  it('shows how many options each language has, from its catalog, in both languages', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    const sizes = bundledCatalogs.map((c) => c.options.filter((o) => o.status !== 'hidden').length);
    const names = () => within(picker()).getAllByRole('button').map((b) => b.textContent);
    expect(names()).toEqual(bundledCatalogs.map((c, i) => `${c.title!.en} ${sizes[i]} options`));
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    const uk = within(screen.getByRole('group', { name: 'Мова програмування' })).getAllByRole('button').map((b) => b.textContent);
    expect(uk).toEqual(bundledCatalogs.map((c, i) => `${c.title!.uk} варіантів: ${sizes[i]}`));
  });

  it('the first switch keeps the tutorial', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(screen.getByRole('radio', { name: 'Tutorial in Ukrainian' }));
    await user.click(languageButton('Python'));
    // Nothing is left behind, so there is no question.
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(stored().selection.choices['learning']).toEqual(['tutorial-uk']);
  });
});

describe('a conflict inside one step (R-U206)', () => {
  setupCleanWizard();
  const tool = (id: string, constraints: Option['constraints'] = []): Option => ({ ...fixtureCatalog.options.find((o) => o.id === 'hamcrest')!, id, name: id, step: 'reports', constraints });
  const catalog: Catalog = {
    ...fixtureCatalog,
    options: [
      ...fixtureCatalog.options.filter((o) => o.step !== 'reports'),
      tool('Alpha'),
      tool('Beta', [{ type: 'conflictsWith', options: ['Alpha'], reason: text('Not with Alpha.'), fixStep: 'reports' }]),
      tool('Addon', [{ type: 'requiresAnyOf', options: ['Alpha'], reason: text('Needs Alpha.'), fixStep: 'reports' }]),
    ],
  };

  it('is solved by one button that names both options; focus stays on the new choice', async () => {
    const { user } = renderWizard({ catalog });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('checkbox', { name: /Alpha/ }));
    expect(screen.queryByRole('button', { name: 'Go to step Reports' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Replace Alpha with Beta' }));
    expect(stored().selection.choices['reports']).toEqual(['Beta']);
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Beta/ }));
  });

  it('a missing option of the same step is shown instead of a button that does nothing', async () => {
    const { user } = renderWizard({ catalog });
    await openStep(user, /Reports/);
    await user.click(screen.getByRole('button', { name: 'Show Alpha on this step' }));
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Alpha/ }));
  });
});

describe('start over (R-U205)', () => {
  setupCleanWizard();

  it('goes back to the defaults and the first step; the replaced selection can be brought back, also after a reload', async () => {
    const { user, unmount } = renderWizard({ catalog: rich });
    await user.click(screen.getByRole('button', { name: 'Use Lean' }));
    await openStep(user, /^Project/);
    const name = screen.getByRole('textbox', { name: 'Project name' });
    await user.clear(name);
    await user.type(name, 'Mine');
    const mine = stored().selection;
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(stored().selection).toEqual(initialState(rich).selection);
    expect(stored().stepIndex).toBe(0);
    expect(screen.getByRole('heading', { level: 2, name: 'Java version' })).toBeTruthy();
    // Not on the heading, which is off the screen while the notice is shown.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Start over' }));
    expect(notice().textContent).toContain('You started over');
    unmount();
    renderWizard({ catalog: rich });
    await user.click(screen.getByRole('button', { name: /^Bring back: 1\. Mine/ }));
    // The preset wrote empty lists; a stored selection has no key for them, which means the same.
    const choices = Object.fromEntries(Object.entries(mine.choices).filter(([, ids]) => ids.length > 0));
    expect(stored().selection).toEqual({ ...mine, choices });
  });

  it.each([
    ['the defaults', (state: AppState) => state, ['Shown']],
    ['other work', (state: AppState) => ({ ...state, selection: { ...state.selection, project: { ...state.selection.project, name: 'Other tab' } } }), ['Other tab', 'Shown']],
  ])('keeps the selection on the screen also when another tab has saved %s since', async (_name, other, kept) => {
    const { user } = renderWizard({ catalog: rich });
    await openStep(user, /^Project/);
    const name = screen.getByRole('textbox', { name: 'Project name' });
    await user.clear(name);
    await user.type(name, 'Shown');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(other({ ...initialState(rich), lang: 'en' })));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    const records = JSON.parse(localStorage.getItem(UNDO_KEY)!) as { state: AppState }[];
    expect(records.map((r) => r.state.selection.project.name)).toEqual(kept);
    expect(notice().textContent).toContain('You started over');
  });

  it('with the default selection keeps nothing and says so', async () => {
    const { user } = renderWizard({ catalog: rich });
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(notice().textContent).toContain('already the default one');
    expect(localStorage.getItem(UNDO_KEY)).toBeNull();
  });
});

describe('a tool the project gets without a choice (R-U209)', () => {
  setupCleanWizard();
  const catalog: Catalog = {
    ...fixtureCatalog,
    steps: fixtureCatalog.steps.map((s) =>
      s.id !== 'web' ? s : { ...s, implicitDefault: { title: text('Plain'), summary: text('The plain one.'), details: text('Nothing to install.'), license: { spdx: 'MIT' }, docsUrl: 'https://example.com/plain' } }),
    options: fixtureCatalog.options.map((o) => ({ ...o, ...(o.step === 'web' ? { default: false } : {}), versions: [{ label: 'current' as const, version: '1.0', artifacts: [] }] })),
  };

  it('is in the summary until an option of its step is chosen', async () => {
    const { user } = renderWizard({ catalog });
    await openStep(user, /^Project/);
    const table = () => screen.getByRole('table', { name: 'Libraries in the generated project' });
    const row = within(table()).getByRole('rowheader', { name: 'Plain' }).closest('tr')!;
    expect(row.textContent).toContain('By default');
    const names = within(table()).getAllByRole('rowheader').map((h) => h.textContent);
    expect(names.indexOf('Plain')).toBe(names.indexOf('JUnit') + 1);
    await openStep(user, /Web UI/);
    await user.click(screen.getByRole('radio', { name: /Playwright/ }));
    await openStep(user, /^Project/);
    expect(within(table()).queryByRole('rowheader', { name: 'Plain' })).toBeNull();
  });

  it('is the first row of the comparison and says why to choose it', async () => {
    const { user } = renderWizard({ catalog });
    await openStep(user, /Web UI/);
    const card = screen.getByRole('radio', { name: /^Plain/ }).closest<HTMLElement>('.card')!;
    expect(within(card).getByText('Why choose it')).toBeTruthy();
    expect(card.textContent).toContain('Nothing to install.');
    await user.click(screen.getByRole('button', { name: 'Compare options' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).getByRole('rowheader').textContent).toContain('Plain');
    expect(rows[1]!.textContent).toContain('MIT');
    expect(rows[1]!.querySelectorAll('td').length).toBe(rows[2]!.querySelectorAll('td').length);
  });

  it('every default of the bundled catalogs says why, and one alternative is enough for the comparison', async () => {
    for (const real of bundledCatalogs) {
      for (const step of real.steps) {
        if (step.implicitDefault === undefined) continue;
        expect(step.implicitDefault.details?.en, real.language).toBeTruthy();
        expect(step.implicitDefault.details?.uk, real.language).toBeTruthy();
        const { user } = renderWizard({ catalog: real });
        await openStep(user, new RegExp(`^${step.title.en}`));
        expect(screen.getByRole('button', { name: 'Compare options' })).toBeTruthy();
        cleanup();
        localStorage.clear();
      }
    }
  });
});

describe('a shared link with learning mode (R-U208)', () => {
  setupCleanWizard();
  afterEach(() => history.replaceState(null, '', '/'));
  const learningOn = () => screen.getByRole('button', { name: 'Learning mode' }).getAttribute('aria-pressed') === 'true';
  const { selection } = initialState(fixtureCatalog);
  const open = (learning: boolean) => {
    history.replaceState(null, '', `/${toShareHash(selection, learning)}`);
    return renderWizard();
  };

  it('opens a new browser in learning mode, also after a reload', () => {
    const { unmount } = open(true);
    expect(learningOn()).toBe(true);
    unmount();
    renderWizard();
    expect(learningOn()).toBe(true);
  });

  it('never overrides what the user has chosen', () => {
    localStorage.setItem(LEARNING_KEY, 'off');
    open(true);
    expect(learningOn()).toBe(false);
  });

  it('is copied with the mode of the moment', async () => {
    const { user } = renderWizard();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText.mock.lastCall![0]).toMatch(/&learning=on$/);
    await user.click(screen.getByRole('button', { name: 'Learning mode' }));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText.mock.lastCall![0]).not.toContain('learning');
  });
});

describe('the notice of a domain change (R-U210)', () => {
  setupCleanWizard();

  it('does not name an option as added and removed at once', async () => {
    const { user } = renderWizard({ catalog: rich });
    const domain = screen.getByRole('combobox');
    await user.selectOptions(domain, 'Retail');
    expect(notice().textContent).toContain('Pre-selected: Extent, Hamcrest.');
    await user.selectOptions(domain, 'Bank');
    expect(notice().textContent).toContain('Nothing new was pre-selected. Removed what the domain had pre-selected: Extent.');
    expect(notice().textContent).not.toContain('Hamcrest');
  });
});

describe('the "Matches your selection" mark (R-U210)', () => {
  setupCleanWizard();

  it.each(bundledCatalogs.map((c) => [c.language, c] as const))('%s: survives a reload for every preset', async (_language, catalog) => {
    const current = () => [...document.querySelectorAll('.starter.is-current button:first-child')].map((b) => b.textContent);
    for (const s of catalog.starters!) {
      const { user, unmount } = renderWizard({ catalog });
      await user.click(screen.getByRole('button', { name: `Use ${s.title.en}` }));
      expect(current(), s.id).toEqual([s.title.en]);
      unmount();
      renderWizard({ catalog });
      expect(current(), `${s.id} after a reload`).toEqual([s.title.en]);
      cleanup();
      localStorage.clear();
    }
  }, 60_000);
});

describe("What's new names things the way the wizard does (R-U211)", () => {
  setupCleanWizard();

  it('titles instead of ids, translated statuses, a count for what the catalog no longer knows', async () => {
    const catalog: Catalog = {
      ...rich,
      options: rich.options.map((o) => ({ ...o, versions: [{ label: 'current' as const, version: '1.0', artifacts: [] }] })),
      changelog: {
        entries: [{
          catalogVersion: rich.catalogVersion, date: '2026-12-01', source: 'test', summary: text('S.'),
          changes: {
            steps: { added: ['web'], removed: ['gone-step'] },
            starters: { added: ['Lean'], removed: ['gone-a', 'gone-b'] },
            presets: { added: ['Bank'] },
            options: { changed: [
              { id: 'extent', name: 'Extent', step: { from: 'gone-step', to: 'reports' } },
              { id: 'junit', name: 'JUnit', status: { from: 'deprecated', to: 'active' } },
            ] },
          },
        }],
      },
    };
    const { user, container } = renderWizard({ catalog });
    await openStep(user, /^Project/);
    const row = (label: string) => within(container.querySelector<HTMLElement>('.whats-new')!).getByText(label).nextElementSibling?.textContent;
    expect(row('New steps')).toBe('Web UI');
    expect(row('Removed steps')).toBe('1');
    expect(row('Removed presets')).toBe('2');
    expect(row('Moved to another step')).toBe('Extent: a removed step → Reports');
    expect(row('Status changed')).toBe('JUnit: Deprecated → Active');
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(row('Нові кроки')).toBe('Веб-інтерфейс');
    expect(row('Нові галузі')).toBe('Bank (uk)');
    expect(row('Змінено статус')).toBe('JUnit: Застарілий → Активний');
    expect(container.querySelector('.whats-new')!.textContent).not.toContain('gone');
  });
});
