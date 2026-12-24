import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Selection } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { bundledCatalog } from '../../src/data/catalog-bundle.ts';
import { buildZip } from '../../src/model/build.ts';
import { downloadBytes } from '../../src/model/download.ts';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';

vi.mock('../../src/model/download.ts', () => ({ downloadBytes: vi.fn() }));
// The real buildZip, wrapped so a test can make one call fail. ProjectStep loads it with import().
vi.mock('../../src/model/build.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/model/build.ts')>();
  return { buildZip: vi.fn(real.buildZip) };
});

const PROJECT_INDEX = bundledCatalog.steps.length;
const stored = (): AppState => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
const stepNav = () => screen.getByRole('navigation', { name: 'Wizard steps' });
const buildButton = () => screen.getByRole('button', { name: 'Build' });
const issueList = () => screen.queryByRole('region', { name: /Fix before building/ });
const notice = () => screen.getAllByRole('status')[0]!;
const summary = () => screen.getByRole('table', { name: 'Libraries in the generated project' });

/** Saved English state on the Project step (or `stepIndex`), with `change` applied to the selection. */
function seed(change: (s: Selection) => Selection = (s) => s, stepIndex = PROJECT_INDEX): AppState {
  const state = initialState(bundledCatalog);
  const seeded = { ...state, lang: 'en' as const, stepIndex, selection: change(state.selection) };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function renderApp() {
  const user = userEvent.setup();
  render(<App />);
  return { user };
}

async function retype(user: ReturnType<typeof userEvent.setup>, input: HTMLElement, text: string) {
  await user.clear(input);
  if (text !== '') await user.type(input, text);
}

describe('Project step', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(downloadBytes).mockClear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    history.replaceState(null, '', '/');
  });

  it('an invalid group ID shows an inline error, an issue entry, a nav status and disables Build', async () => {
    seed();
    const { user } = renderApp();
    const groupId = screen.getByRole('textbox', { name: 'Group ID' });
    await retype(user, groupId, 'Bad Group');

    const message = 'Group ID must be a dotted lowercase name with at least two segments, for example com.example.';
    expect(groupId.getAttribute('aria-invalid')).toBe('true');
    const errorId = groupId.getAttribute('aria-describedby')!;
    expect(document.getElementById(errorId)!.textContent).toBe(message);

    const issues = issueList()!;
    expect(within(issues).getByText(message, { exact: false })).toBeTruthy();
    expect(within(stepNav()).getByRole('button', { name: /Project/ }).textContent).toContain('Needs attention');

    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(buildButton().getAttribute('aria-describedby')!)!.textContent).toBe(
      'Build is unavailable until the problems listed above are fixed.',
    );
    await user.click(buildButton());
    expect(downloadBytes).not.toHaveBeenCalled();

    // The issue links to its field.
    groupId.blur();
    await user.click(within(issues).getByRole('button', { name: 'Go to field Group ID' }));
    expect(document.activeElement).toBe(groupId);

    // Messages follow the active language.
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    expect(document.getElementById(errorId)!.textContent).toContain('Group ID має бути іменем з малих літер');
  });

  it('a valid default state enables Build, which downloads <artifactId>.zip', async () => {
    seed();
    const { user } = renderApp();
    expect(issueList()).toBeNull();
    expect(within(stepNav()).getByRole('button', { name: /Project/ }).textContent).toContain('Current step');
    expect(buildButton().getAttribute('aria-disabled')).toBe('false');
    expect(screen.getByText('Everything is ready. The project is downloaded as my-test-framework.zip.')).toBeTruthy();

    await user.click(buildButton());
    await waitFor(() => expect(downloadBytes).toHaveBeenCalledTimes(1));
    const [bytes, fileName, mime] = vi.mocked(downloadBytes).mock.calls[0]!;
    expect(fileName).toBe('my-test-framework.zip');
    expect(mime).toBe('application/zip');
    expect(bytes.length).toBeGreaterThan(0);
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]); // "PK"
  });

  it('switching the runner from JUnit 6 to TestNG changes the Allure artifact in the summary', async () => {
    seed((s) => ({ ...s, choices: { ...s.choices, runner: ['junit6'] } }));
    const { user } = renderApp();
    expect(within(summary()).getByText('io.qameta.allure:allure-jupiter:3.1.1 (test)')).toBeTruthy();
    expect(within(summary()).queryByText(/allure-testng/)).toBeNull();

    await user.click(within(stepNav()).getByRole('button', { name: /Test runner/ }));
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await user.click(within(stepNav()).getByRole('button', { name: /Project/ }));

    expect(within(summary()).getByText('io.qameta.allure:allure-testng:3.1.1 (test)')).toBeTruthy();
    expect(within(summary()).queryByText(/allure-jupiter/)).toBeNull();
    // AspectJ is pulled in by Allure.
    const aspectj = within(summary()).getByRole('rowheader', { name: /AspectJ/ }).closest('tr')!;
    expect(aspectj.textContent).toContain('Added automatically');
  });

  it('a module renamed to bad/name shows the module-name error and blocks Build', async () => {
    seed((s) => ({ ...s, structure: 'multi' }));
    const { user } = renderApp();
    const uiTests = screen.getByRole('textbox', { name: 'ui-tests' });
    await retype(user, uiTests, 'bad/name');

    expect(uiTests.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(uiTests.getAttribute('aria-describedby')!)!.textContent).toBe(
      'Module name must not contain "/", "\\" or "..".',
    );
    expect(within(issueList()!).getByText(/Some module names cannot be used/)).toBeTruthy();
    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
    // The module problem marks the Project step even though validateSelection reports nothing.
    expect(within(stepNav()).getByRole('button', { name: /Project/ }).textContent).toContain('Needs attention');
    expect(await screen.findByText('The file preview could not be built for this selection.')).toBeTruthy();

    await retype(user, uiTests, 'web-tests');
    expect(uiTests.getAttribute('aria-invalid')).toBeNull();
    expect(stored().selection.moduleRenames).toEqual({ 'ui-tests': 'web-tests' });
    expect(buildButton().getAttribute('aria-disabled')).toBe('false');
    expect(await screen.findByText('web-tests/', { selector: 'summary' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Reset module names' }));
    expect(stored().selection.moduleRenames).toBeUndefined();
    expect((screen.getByRole('textbox', { name: 'ui-tests' }) as HTMLInputElement).value).toBe('ui-tests');
  });

  it('an artifact ID equal to a module name is listed, links to the field and blocks Build', async () => {
    seed((s) => ({ ...s, structure: 'multi' }));
    const { user } = renderApp();
    const artifactId = screen.getByRole('textbox', { name: 'Artifact ID' });
    await retype(user, artifactId, 'tests');

    const issues = issueList()!;
    expect(issues.textContent).toContain('Artifact ID "tests" is also the name of a module');
    expect(document.getElementById(artifactId.getAttribute('aria-describedby')!)!.textContent).toContain(
      'Artifact ID "tests" is also the name of a module',
    );
    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
    expect(within(stepNav()).getByRole('button', { name: /Project/ }).textContent).toContain('Needs attention');
    // The module editor stays available, so the clash can also be fixed by renaming the module.
    expect(screen.getByRole('textbox', { name: 'tests' })).toBeTruthy();

    artifactId.blur();
    await user.click(within(issues).getByRole('button', { name: 'Go to field Artifact ID' }));
    expect(document.activeElement).toBe(artifactId);

    await retype(user, screen.getByRole('textbox', { name: 'tests' }), 'checks');
    expect(issueList()).toBeNull();
    expect(buildButton().getAttribute('aria-disabled')).toBe('false');
  });

  it('lists any other resolve failure as a generation issue and marks the Project step', () => {
    // The fixture catalog's options have no version variants, so resolve throws although
    // validateSelection finds nothing to report.
    const state = initialState(fixtureCatalog);
    const { reports: _reports, ...choices } = state.selection.choices; // drop the disabled default
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...state, lang: 'en', stepIndex: fixtureCatalog.steps.length, selection: { ...state.selection, choices } }),
    );
    render(<App catalog={fixtureCatalog} />);
    expect(issueList()!.textContent).toContain('Generation: The project cannot be generated: No version variant of option');
    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
    expect(within(stepNav()).getByRole('button', { name: /Project/ }).textContent).toContain('Needs attention');
  });

  it('lists REQUIRED_STEP_EMPTY after the last option of a required multi step is deselected, with a working link', async () => {
    // Required single steps keep their choice and loaded data is repaired, but a required multi step can still be emptied.
    const state = initialState(fixtureCatalog);
    const assertionsIndex = fixtureCatalog.steps.findIndex((s) => s.id === 'assertions');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lang: 'en', stepIndex: assertionsIndex }));
    render(<App catalog={fixtureCatalog} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: /AssertJ/ }));
    await user.click(within(stepNav()).getByRole('button', { name: /Project/ }));

    const issues = issueList()!;
    expect(issues.textContent).toContain('Assertions: Nothing is chosen, but this step is required.');
    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
    await user.click(within(issues).getByRole('button', { name: 'Go to step Assertions' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Assertions' }));
  });

  it('says the preview is being prepared until the generator has loaded', async () => {
    seed();
    renderApp();
    const files = screen.getByRole('region', { name: 'Files' });
    expect(within(files).getByRole('status').textContent).toBe('Preparing the file preview…');
    expect(await within(files).findByText(/^\d+ files$/)).toBeTruthy();
    expect(within(files).getByRole('status').textContent).toBe('');
  });

  it('clears a failed build message when the selection changes', async () => {
    seed();
    const { user } = renderApp();
    vi.mocked(buildZip).mockRejectedValueOnce(new Error('boom'));
    await user.click(buildButton());
    const status = screen.getByText('The project could not be built. Try again or change the selection.');
    expect(downloadBytes).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: 'Description' }), '!');
    expect(status.textContent).toBe('');
  });

  it('flags a duplicate module name', async () => {
    seed((s) => ({ ...s, structure: 'multi' }));
    const { user } = renderApp();
    const uiTests = screen.getByRole('textbox', { name: 'ui-tests' });
    await retype(user, uiTests, 'api-tests');
    expect(document.getElementById(uiTests.getAttribute('aria-describedby')!)!.textContent).toBe(
      'Another module is already called "api-tests".',
    );
    expect(buildButton().getAttribute('aria-disabled')).toBe('true');
  });

  it('shows the 💡 multi-module hint with web and api options, and not without web', async () => {
    seed((s) => ({ ...s, structure: 'single' }));
    const { user } = renderApp();
    const tip = /Tip: you chose both a web UI tool and an API tool/;
    expect(screen.getByText(tip).textContent).toContain('💡');
    expect(screen.queryByRole('textbox', { name: 'ui-tests' })).toBeNull(); // no module editor for single

    await user.click(screen.getByRole('radio', { name: 'Multi-module' }));
    expect(stored().selection.structure).toBe('multi');
    expect(screen.getByRole('textbox', { name: 'ui-tests' })).toBeTruthy();

    await user.click(within(stepNav()).getByRole('button', { name: /Web UI/ }));
    await user.click(screen.getByRole('checkbox', { name: /Playwright/ })); // the web step is multi-select: untick the default engine
    await user.click(within(stepNav()).getByRole('button', { name: /Project/ }));
    expect(screen.queryByText(tip)).toBeNull();
  });

  it('normalises environments to a trimmed, non-empty list and keeps the typed text', async () => {
    seed();
    const { user } = renderApp();
    const environments = screen.getByRole('textbox', { name: 'Environments' });
    await retype(user, environments, ' dev , , qa ,');
    expect(stored().selection.project.environments).toEqual(['dev', 'qa']);
    expect((environments as HTMLInputElement).value).toBe(' dev , , qa ,');

    await retype(user, environments, '');
    expect(environments.getAttribute('aria-invalid')).toBe('true');
    expect(within(issueList()!).getByText(/At least one environment is required/)).toBeTruthy();
  });

  it('derives the artifact ID from the name and unchecks example tests', async () => {
    seed();
    const { user } = renderApp();
    await retype(user, screen.getByRole('textbox', { name: 'Project name' }), 'Shop Checks');
    expect((screen.getByRole('textbox', { name: 'Artifact ID' }) as HTMLInputElement).value).toBe('shop-checks');
    expect((screen.getByRole('textbox', { name: 'Base package' }) as HTMLInputElement).value).toBe('com.example.shopchecks');
    await user.click(screen.getByRole('checkbox', { name: 'Include example tests' }));
    expect(stored().selection.project.includeExamples).toBe(false);
  });

  it('falls back to the default for a required step missing from stored data, without listing an issue', () => {
    // A selection saved before a step existed (or edited by hand) has no choice for it.
    seed((s) => {
      const { build: _build, ...choices } = s.choices;
      return { ...s, choices };
    });
    renderApp();
    expect(issueList()).toBeNull();
    expect(buildButton().getAttribute('aria-disabled')).not.toBe('true');
    expect(stored().selection.choices['build']).toEqual(initialState(bundledCatalog).selection.choices['build']);
  });
});

describe('Transfer bar', () => {
  let clipboard: PropertyDescriptor | undefined;
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(downloadBytes).mockClear();
    clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    history.replaceState(null, '', '/');
    // Tests replace navigator.clipboard; put back whatever was there before (or nothing).
    if (clipboard !== undefined) Object.defineProperty(navigator, 'clipboard', clipboard);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  });

  const fileInput = () => screen.getByLabelText('Selection file to import') as HTMLInputElement;

  it('exports the selection as <artifactId>-selection.json', async () => {
    const state = seed(undefined, 0);
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: 'Export' }));
    const [bytes, fileName, mime] = vi.mocked(downloadBytes).mock.calls[0]!;
    expect(fileName).toBe('my-test-framework-selection.json');
    expect(mime).toBe('application/json');
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    expect(parsed.selection).toEqual(state.selection);
    expect(parsed.catalogVersion).toBe(bundledCatalog.catalogVersion);
  });

  it('importing a bad file shows an error and keeps the state', async () => {
    const before = seed(undefined, 0);
    const { user } = renderApp();
    await user.upload(fileInput(), new File(['{ not json'], 'bad.json', { type: 'application/json' }));
    await waitFor(() => expect(notice().textContent).toContain('Import failed, nothing was changed.'));
    expect(notice().textContent).toContain('The file is not valid JSON.');
    expect(stored().selection).toEqual(before.selection);
  });

  it('imports a selection file, reports dropped ids and updates the state', async () => {
    const before = seed(undefined, 0);
    const imported: Selection = {
      ...before.selection,
      project: { ...before.selection.project, name: 'Imported', artifactId: 'imported' },
      choices: { ...before.selection.choices, runner: ['testng'], reports: ['allure', 'ghost'] },
    };
    const { user } = renderApp();
    const text = exportJson(imported, bundledCatalog.catalogVersion);
    await user.upload(fileInput(), new File([text], 'sel.json', { type: 'application/json' }));
    await waitFor(() => expect(notice().textContent).toContain('The selection was imported.'));
    expect(notice().textContent).toContain('reports/ghost');
    expect(stored().selection.project.artifactId).toBe('imported');
    expect(stored().selection.choices['runner']).toEqual(['testng']);
  });

  it('tells how many catalog releases came after the catalog of an imported file (plan 5b)', async () => {
    const before = seed(undefined, 0);
    const older = bundledCatalog.changelog!.entries[2]!.catalogVersion;
    const { user } = renderApp();
    await user.upload(fileInput(), new File([exportJson(before.selection, older)], 'old.json', { type: 'application/json' }));
    await waitFor(() => expect(notice().textContent).toContain('The selection was imported.'));
    expect(notice().textContent).toContain(
      `The file was made with catalog ${older}; this is catalog ${bundledCatalog.catalogVersion}, 2 release(s) later.`,
    );
  });

  it("names the imported file's chosen options that later releases changed or removed (plan 5b)", async () => {
    const latest = bundledCatalog.changelog!.entries[0]!;
    const catalog = {
      ...bundledCatalog,
      changelog: {
        entries: [
          {
            ...latest,
            changes: {
              options: {
                changed: [{ id: 'testng', name: 'TestNG', versions: { from: ['7.0.0'], to: ['7.1.0'] } }],
                removed: [{ id: 'ghost', name: 'Ghost Reports', step: 'reports' }],
              },
            },
          },
        ],
      },
    };
    const before = seed(undefined, 0);
    const imported: Selection = { ...before.selection, choices: { ...before.selection.choices, runner: ['testng'], reports: ['ghost'] } };
    const user = userEvent.setup();
    render(<App catalog={catalog} />);
    await user.upload(fileInput(), new File([exportJson(imported, '2026.1.0')], 'old.json', { type: 'application/json' }));
    await waitFor(() => expect(notice().textContent).toContain('The selection was imported.'));
    expect(notice().textContent).toContain('Since then, these chosen options changed: TestNG.');
    expect(notice().textContent).toContain('These chosen options were removed: Ghost Reports.');
  });

  it('copies the share link and reports it', async () => {
    seed(undefined, 0);
    const { user } = renderApp();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(notice().textContent).toContain('The link to this selection was copied.'));
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/${toShareHash(stored().selection)}`);
  });

  it('announces a repeated, identical message again', async () => {
    seed(undefined, 0);
    const { user } = renderApp();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    const copied = 'The link to this selection was copied.';
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(notice().textContent).toContain(copied));
    const region = notice();
    const contents: string[] = [];
    const observer = new MutationObserver(() => contents.push(region.textContent ?? ''));
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(contents.at(-1)).toContain(copied));
    observer.disconnect();
    // Emptied first, then filled again with the same text.
    expect(contents).toContain('');
    expect(notice()).toBe(region);
  });

  it('shows the link in a read-only field when copying fails', async () => {
    seed(undefined, 0);
    const { user } = renderApp();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    const field = (await screen.findByRole('textbox', { name: 'Link to this selection' })) as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(`${location.origin}/${toShareHash(stored().selection)}`);
    expect(notice().textContent).toContain('could not be copied automatically');
  });

  it('shows the link when the clipboard API is missing', async () => {
    seed(undefined, 0);
    const { user } = renderApp();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('textbox', { name: 'Link to this selection' })).toBeTruthy();
  });
});

describe('Share link on load', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });

  it('takes precedence over saved progress, opens Project and removes the hash', async () => {
    const saved = seed(undefined, 2);
    const shared: Selection = {
      ...saved.selection,
      project: { ...saved.selection.project, name: 'Shared', artifactId: 'shared' },
      choices: { ...saved.selection.choices, reports: ['allure', 'ghost'] },
    };
    history.replaceState(null, '', `/?x=1${toShareHash(shared)}`);
    renderApp();
    expect(screen.getByRole('heading', { level: 2, name: 'Project' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Artifact ID' }) as HTMLInputElement).value).toBe('shared');
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link was opened.'));
    expect(notice().textContent).toContain('reports/ghost');
    expect(location.hash).toBe('');
    expect(location.search).toBe('?x=1');
    expect(stored().selection.project.artifactId).toBe('shared');
  });

  it('offers to restore the saved selection the link replaced (en)', async () => {
    const saved = seed(undefined, 2);
    const shared: Selection = { ...saved.selection, project: { ...saved.selection.project, name: 'Shared', artifactId: 'shared' } };
    history.replaceState(null, '', `/${toShareHash(shared)}`);
    const { user } = renderApp();
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link was opened.'));
    expect(stored().selection.project.artifactId).toBe('shared');

    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Bring back the replaced selection' }));
    expect(screen.getByRole('heading', { level: 2, name: bundledCatalog.steps[2]!.title.en })).toBeTruthy();
    expect(stored().selection).toEqual(saved.selection);
    expect(stored().stepIndex).toBe(2);
    await waitFor(() => expect(notice().textContent).toContain('Your previous selection was restored.'));
    expect(screen.queryByRole('button', { name: 'Bring back the replaced selection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
  });

  it('labels the restore button in Ukrainian and keeps the current language on restore', async () => {
    const saved = seed(undefined, 2);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, lang: 'uk' }));
    const shared: Selection = { ...saved.selection, project: { ...saved.selection.project, name: 'Shared', artifactId: 'shared' } };
    history.replaceState(null, '', `/${toShareHash(shared)}`);
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Повернути замінений вибір' }));
    expect(stored().selection).toEqual(saved.selection);
    expect(stored().lang).toBe('uk');
    await waitFor(() => expect(notice().textContent).toContain('Ваш попередній вибір відновлено.'));
  });

  it('offers no restore without saved progress or when the link holds the saved selection', async () => {
    const shared = initialState(bundledCatalog).selection;
    history.replaceState(null, '', `/${toShareHash({ ...shared, project: { ...shared.project, artifactId: 'x' } })}`);
    renderApp();
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link was opened.'));
    expect(screen.queryByRole('button', { name: 'Bring back the replaced selection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
    cleanup();

    const saved = seed(undefined, 2);
    history.replaceState(null, '', `/${toShareHash(saved.selection)}`);
    renderApp();
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link was opened.'));
    expect(screen.queryByRole('button', { name: 'Bring back the replaced selection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
  });

  it('keeps saved progress and reports a damaged link', async () => {
    const saved = seed(undefined, 1);
    history.replaceState(null, '', '/#cfg=%%%damaged');
    renderApp();
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link could not be opened.'));
    expect(screen.getByRole('heading', { level: 2, name: bundledCatalog.steps[1]!.title.en })).toBeTruthy();
    expect(stored().selection).toEqual(saved.selection);
    expect(location.hash).toBe('');
  });

  it('ignores a hash that is not a share link', () => {
    history.replaceState(null, '', '/#main');
    renderApp();
    expect(location.hash).toBe('#main');
  });
});

describe('Share link pasted into an open tab', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });

  /** What the browser does when a link that differs only in the hash is pasted into the address bar. */
  function pasteHash(hash: string): void {
    act(() => {
      history.replaceState(null, '', `/?x=1${hash}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  }

  it('opens the link like on load, removes the hash and can restore the selection it replaced', async () => {
    const saved = seed(undefined, 1);
    const { user } = renderApp();
    const shared: Selection = { ...saved.selection, project: { ...saved.selection.project, name: 'Pasted', artifactId: 'pasted' } };
    pasteHash(toShareHash(shared));

    expect(screen.getByRole('heading', { level: 2, name: 'Project' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Artifact ID' }) as HTMLInputElement).value).toBe('pasted');
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link was opened.'));
    expect(location.hash).toBe('');
    expect(location.search).toBe('?x=1');
    expect(stored().selection.project.artifactId).toBe('pasted');

    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Bring back the replaced selection' }));
    expect(stored().selection).toEqual(saved.selection);
    expect(stored().stepIndex).toBe(1);
  });

  it('reports a damaged link and keeps the current selection', async () => {
    const saved = seed(undefined, 1);
    renderApp();
    pasteHash('#cfg=%%%damaged');
    await waitFor(() => expect(notice().textContent).toContain('The selection from the link could not be opened.'));
    expect(stored().selection).toEqual(saved.selection);
    expect(location.hash).toBe('');
    expect(screen.queryByRole('button', { name: 'Bring back the replaced selection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore my previous selection' })).toBeNull();
  });

  it('ignores a hash that is not a share link', () => {
    const saved = seed(undefined, 1);
    renderApp();
    pasteHash('#main');
    expect(location.hash).toBe('#main');
    expect(stored().selection).toEqual(saved.selection);
  });
});
