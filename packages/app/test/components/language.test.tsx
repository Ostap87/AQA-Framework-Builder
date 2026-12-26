import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Selection } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { bundledCatalogFor, bundledCatalogs } from '../bundled-catalogs.ts';
import { LANGUAGES_KEY, STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState } from '../../src/model/state.ts';
import { exportJson } from '../../src/model/transfer.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { pythonCatalog } from '../fixtures/python-catalog.ts';
import { FIXTURE_TODAY, languageButton, setupCleanWizard, stepNav } from './helpers.tsx';

const java = bundledCatalogFor('java')!;
const ts = bundledCatalogFor('typescript')!;

const navTitles = () =>
  within(stepNav())
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.step-title')?.textContent);
const picker = () => screen.getByRole('group', { name: 'Programming language' });
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as { selection: Selection; stepIndex: number };

/** Every stored chosen id is an option of the TypeScript catalog under its step (none of Java's). */
function onlyTypeScriptIds(selection: Selection): void {
  for (const [stepId, ids] of Object.entries(selection.choices)) {
    for (const id of ids) expect(ts.options.some((o) => o.id === id && o.step === stepId), `${stepId}/${id}`).toBe(true);
  }
}

describe('language picker (plan 7a)', () => {
  setupCleanWizard();

  it('is not shown when the app has a single catalog', () => {
    render(<App catalog={fixtureCatalog} today={FIXTURE_TODAY} />);
    expect(screen.queryByRole('group', { name: 'Programming language' })).toBeNull();
  });

  it('offers Java (checked), TypeScript, Python and C# in the header; switching from the defaults needs no confirmation', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    const names = [...picker().querySelectorAll('.language-name')].map((n) => n.textContent);
    expect(names).toEqual(['Java', 'TypeScript', 'Python', 'C#']);
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');

    await user.click(languageButton('TypeScript'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(navTitles()).toEqual([...ts.steps.map((s) => s.title.en), 'Project']);
    expect(languageButton('TypeScript').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('The wizard now builds a framework in: TypeScript');
    expect(stored().selection.language).toBe('typescript');
    onlyTypeScriptIds(stored().selection);
  });

  it('another choice while the question is open: the new question takes the focus, the current language closes it', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(screen.getByRole('radio', { name: /^Java 25/ }));
    await user.click(languageButton('Python'));
    await user.click(languageButton('TypeScript'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    await user.click(languageButton('Java'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');
  });

  it('asks before switching a changed selection; Cancel keeps Java, Switch loads TypeScript, switching back restores Java', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    // Change the Java selection: Gson on the API client step.
    await user.click(within(stepNav()).getByRole('button', { name: /^API client/ }));
    await user.click(screen.getByRole('checkbox', { name: /Gson/ }));
    const javaSelection = stored().selection;

    await user.click(languageButton('TypeScript'));
    const dialog = screen.getByRole('alertdialog', { name: 'Switch to TypeScript?' });
    expect(dialog.textContent).toContain('Your Java choices stay saved in this browser');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Switch to TypeScript' }));
    // Not switched yet: Java stays pressed.
    expect(languageButton('Java').getAttribute('aria-pressed')).toBe('true');

    await user.click(within(dialog).getByRole('button', { name: 'Stay with Java' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(stored().selection).toEqual(javaSelection);
    expect(document.activeElement).toBe(languageButton('TypeScript'));

    // Escape cancels too.
    await user.click(languageButton('TypeScript'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();

    await user.click(languageButton('TypeScript'));
    await user.click(screen.getByRole('button', { name: 'Switch to TypeScript' }));
    expect(navTitles()).toEqual([...ts.steps.map((s) => s.title.en), 'Project']);
    expect(stored().stepIndex).toBe(0);
    onlyTypeScriptIds(stored().selection);
    // The dialog is gone: focus is on the heading of the first TypeScript step.
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: ts.steps[0]!.title.en }));
    const languages = JSON.parse(localStorage.getItem(LANGUAGES_KEY)!) as Record<string, { selection: Selection }>;
    expect(languages['java']?.selection).toEqual(javaSelection);

    // TypeScript is at its defaults: back to Java without a question, and the changed Java selection comes back.
    await user.click(languageButton('Java'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(navTitles()).toEqual([...java.steps.map((s) => s.title.en), 'Project']);
    expect(stored().selection).toEqual(javaSelection);
  });

  it('the TypeScript Project step starts single-module; Multi-module shows the module editor; Build is ready', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(languageButton('TypeScript'));
    await user.click(within(stepNav()).getByRole('button', { name: /^Project/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Project' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Project structure' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Single module' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'e2e-tests' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Multi-module' }));
    expect(screen.getByRole('textbox', { name: 'e2e-tests' })).toBeTruthy();
    // No presets, starters, metrics or build times in the TypeScript catalog: nothing crashes, nothing is shown.
    expect(screen.queryByText('Start from a preset')).toBeNull();
    expect(screen.getByRole('button', { name: 'Download project (.zip)' }).getAttribute('aria-disabled')).toBe('false');
  });

  it('the TypeScript Project step has no group ID or base package, and an invalid one saved earlier does not block Build', () => {
    const state = initialState(ts);
    const project = { ...state.selection.project, groupId: 'X', basePackage: 'com.class' };
    const seeded = { ...state, lang: 'en', stepIndex: ts.steps.length, selection: { ...state.selection, project } };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    expect(screen.getByRole('textbox', { name: 'Artifact ID' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Group ID' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Base package' })).toBeNull();
    expect(screen.queryByRole('region', { name: /Fix before building/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download project (.zip)' }).getAttribute('aria-disabled')).toBe('false');
  });

  it('the first TypeScript step shows the TypeScript starters and domains (plans 7i1a, 7i1b)', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    expect(screen.queryByRole('button', { name: 'Use BDD with Cucumber' })).not.toBeNull();
    await user.click(languageButton('TypeScript'));
    expect(screen.queryByText('Start from a preset')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Use Hardware QAT' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Use BDD with Cucumber' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: ts.steps[0]!.title.en })).toBeTruthy();
    const domain = screen.getByRole('combobox', { name: 'Domain of the system under test' });
    expect([...(domain as HTMLSelectElement).options].map((o) => o.value)).toEqual(['', ...ts.presets!.map((p) => p.id)]);
    await user.selectOptions(domain, 'Medical / Healthcare');
    expect(screen.getByRole('status').textContent).toContain('Domain set: Medical / Healthcare. Pre-selected: FHIR (fhir-kit-client), axe-core for Playwright, ZAP (dynamic security scan), Dependency audit (package manager and OSV-Scanner).');
    expect(screen.getByText(/FHIR R4 is the interoperability standard/).textContent).toBe('💡 FHIR (fhir-kit-client) (selected): FHIR R4 is the interoperability standard of modern health systems.');
  });

  it('importing a TypeScript selection switches the wizard to TypeScript', async () => {
    const user = userEvent.setup();
    const { container } = render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    const selection = initialState(ts).selection;
    const file = new File([exportJson(selection, ts.catalogVersion)], 'ts.json', { type: 'application/json' });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
    expect(await screen.findByText(/The selection was imported\./)).toBeTruthy();
    expect(navTitles()).toEqual([...ts.steps.map((s) => s.title.en), 'Project']);
    expect(languageButton('TypeScript').getAttribute('aria-pressed')).toBe('true');
    expect(stored().selection.language).toBe('typescript');
  });

  it('opens a saved TypeScript state on reload, and old Java state (no language) as Java', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(ts), lang: 'en', stepIndex: 2 }));
    const first = render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    expect(navTitles()).toEqual([...ts.steps.map((s) => s.title.en), 'Project']);
    first.unmount();
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(java), lang: 'en', stepIndex: 1 }));
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    expect(navTitles()).toEqual([...java.steps.map((s) => s.title.en), 'Project']);
    expect(screen.queryByRole('status')?.textContent ?? '').not.toMatch(/dropped|removed/i);
  });
});

describe('language picker with Python (plan 9a, in-memory catalog)', () => {
  setupCleanWizard();

  it('offers Java, TypeScript and Python; Python loads its steps, single-module, with no Maven fields', async () => {
    const user = userEvent.setup();
    render(<App catalogs={[java, ts, pythonCatalog]} today={FIXTURE_TODAY} />);
    expect([...picker().querySelectorAll('.language-name')].map((n) => n.textContent)).toEqual(['Java', 'TypeScript', 'Python']);

    await user.click(languageButton('Python'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(navTitles()).toEqual([...pythonCatalog.steps.map((s) => s.title.en), 'Project']);
    expect(languageButton('Python').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('The wizard now builds a framework in: Python');
    expect(stored().selection.language).toBe('python');
    expect(stored().selection.structure).toBe('single');

    await user.click(within(stepNav()).getByRole('button', { name: /^Project/ }));
    expect(screen.getByRole('textbox', { name: 'Artifact ID' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Group ID' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Multi-module' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download project (.zip)' }).getAttribute('aria-disabled')).toBe('false');

    // Python is at its defaults: TypeScript without a question, then Python again.
    await user.click(languageButton('TypeScript'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(stored().selection.language).toBe('typescript');
    await user.click(languageButton('Python'));
    expect(stored().selection.language).toBe('python');
  });

  it('the first Python step shows the fourteen domains; Medical / Healthcare recommends FHIR (plan 9i N1)', async () => {
    const py = bundledCatalogFor('python')!;
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(languageButton('Python'));
    const domain = screen.getByRole('combobox', { name: 'Domain of the system under test' });
    expect([...(domain as HTMLSelectElement).options].map((o) => o.value)).toEqual(['', ...py.presets!.map((p) => p.id)]);
    expect(py.presets).toHaveLength(14);
    await user.selectOptions(domain, 'Medical / Healthcare');
    expect(screen.getByRole('status').textContent).toContain('Domain set: Medical / Healthcare. Pre-selected: FHIR (fhir.resources), axe-core for Playwright');
    expect(screen.getByText(/FHIR R4 is the interoperability standard/).textContent).toBe('💡 FHIR (fhir.resources) (selected): FHIR R4 is the interoperability standard of modern health systems.');
    expect(stored().selection.choices.protocols).toContain('fhir');
  });
});

describe('Python starters (plan 9i, N2, bundled catalog)', () => {
  setupCleanWizard();

  it('the first Python step shows the Python starters; Use API only sets every step and Multi-module', async () => {
    const py = bundledCatalogFor('python')!;
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(languageButton('Python'));
    expect(screen.queryByText('Start from a preset')).not.toBeNull();
    expect(py.starters!.map((s) => screen.queryByRole('button', { name: `Use ${s.title.en}` }) !== null)).toEqual(py.starters!.map(() => true));
    expect(screen.queryByRole('button', { name: 'Use BDD with Cucumber' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Use API only' }));
    expect(screen.getByRole('status').textContent).toContain('The preset was applied: API only');
    const starter = py.starters!.find((s) => s.id === 'api-only')!;
    expect(stored().selection.language).toBe('python');
    expect(stored().selection.structure).toBe('multi');
    expect(stored().selection.choices).toEqual(starter.choices);
  });
});

describe('C# starters and domains (plan 10i, bundled catalog)', () => {
  setupCleanWizard();
  const cs = bundledCatalogFor('csharp')!;

  it('the first C# step shows the eleven starters; Use API only sets every step and Multi-module', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(languageButton('C#'));
    expect(cs.starters).toHaveLength(11);
    for (const s of cs.starters!) expect(screen.queryByRole('button', { name: `Use ${s.title.en}` }), s.id).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Use API only' }));
    expect(screen.getByRole('status').textContent).toContain('The preset was applied: API only');
    expect(stored().selection.language).toBe('csharp');
    expect(stored().selection.structure).toBe('multi');
    expect(stored().selection.choices).toEqual(cs.starters!.find((s) => s.id === 'api-only')!.choices);
  });

  it('offers the fourteen domains; Medical / Healthcare selects FHIR', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(languageButton('C#'));
    const domain = screen.getByRole('combobox', { name: 'Domain of the system under test' });
    expect([...(domain as HTMLSelectElement).options].map((o) => o.value)).toEqual(['', ...cs.presets!.map((p) => p.id)]);
    expect(cs.presets).toHaveLength(14);
    await user.selectOptions(domain, 'Medical / Healthcare');
    expect(stored().selection.choices['protocols']).toContain('fhir');
  });
});

describe('visited steps per language (plan y4a)', () => {
  setupCleanWizard();
  const visited = () => (stored() as unknown as { visited: string[] }).visited;
  const openNav = (user: ReturnType<typeof userEvent.setup>, name: RegExp) =>
    user.click(within(stepNav()).getByRole('button', { name }));
  const upload = async (user: ReturnType<typeof userEvent.setup>, container: HTMLElement, selection: Selection) => {
    const file = new File([exportJson(selection, 'x')], 's.json', { type: 'application/json' });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
    await screen.findByText(/The selection was imported\./);
  };

  it('a switch starts with the first step; switching back brings the own list of the language', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await openNav(user, /^API client/);
    const javaVisited = [java.steps[0]!.id, 'api'];
    expect(visited()).toEqual(javaVisited);
    await user.click(languageButton('TypeScript'));
    expect(visited()).toEqual([ts.steps[0]!.id]);
    await user.click(languageButton('Java'));
    expect(visited()).toEqual(javaVisited);
  });

  it('an import of the same language keeps the list; one of another language takes its saved list or the current step', async () => {
    const user = userEvent.setup();
    const { container } = render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await openNav(user, /^Project/);
    await upload(user, container, initialState(java).selection);
    expect(visited()).toEqual([java.steps[0]!.id, 'project']);

    // Java has more steps than TypeScript: its Project index opens the first TypeScript step.
    await upload(user, container, initialState(ts).selection);
    expect(visited()).toEqual([ts.steps[0]!.id]);
    await openNav(user, /^Web UI/);
    await upload(user, container, initialState(java).selection);
    const index = ts.steps.findIndex((s) => s.id === 'web');
    expect([...visited()].sort()).toEqual([...new Set([java.steps[0]!.id, java.steps[index]!.id, 'project'])].sort());
  });

  it('restoring the previous selection of the same language keeps the steps opened since', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} today={FIXTURE_TODAY} />);
    await user.click(screen.getByRole('button', { name: 'Use API only' }));
    await openNav(user, /^Web UI/);
    await user.click(screen.getByRole('button', { name: 'Restore my previous selection' }));
    expect(stored().stepIndex).toBe(0);
    expect(visited()).toEqual([java.steps[0]!.id, 'web']);
  });
});
