import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@fb/engine';
import { LANGUAGES_KEY, STORAGE_KEY } from '../../src/model/persist.ts';
import { toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard as render, setupCleanWizard, stepNav } from './helpers.tsx';

// The options get a version, so that the default selection resolves and the Project step has no problem of its own.
const catalog: Catalog = {
  ...fixtureCatalog,
  options: fixtureCatalog.options.map((o) => ({ ...o, versions: [{ label: 'current', version: '1.0', artifacts: [] }] })),
};
/** Web UI has nothing pre-selected; with `implicit`, an empty step uses a tool of its own (plan y4b). */
const emptyWeb = (implicit: boolean): Catalog => ({
  ...catalog,
  steps: catalog.steps.map((s) =>
    s.id === 'web' && implicit
      ? { ...s, implicitDefault: { title: { en: 'Plain', uk: 'Звичайний' }, summary: { en: 'Plain.', uk: 'Звичайний.' }, license: { spdx: 'MIT' }, docsUrl: 'https://example.com/' } }
      : s,
  ),
  options: catalog.options.map((o) => (o.step === 'web' ? { ...o, default: false } : o)),
});
const renderWizard = () => render({ catalog });
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
/** The accessible names of the step buttons without the title and the step number. */
const statuses = () =>
  within(stepNav())
    .getAllByRole('button')
    .map((b) => b.querySelector('.step-status')!.textContent!.replace(/^\S+\s/, ''));
const nav = (name: string) => within(stepNav()).getByRole('button', { name });
const next = () => screen.getByRole('button', { name: 'Next' });

// Fixture steps: Java version, Test runner, Web UI (optional), Assertions, Reports (optional, empty), Project.
describe('step statuses in the step navigation (plan y4a)', () => {
  setupCleanWizard();

  it('a fresh wizard: the current step, and "Not visited" for the rest, defaults included', () => {
    renderWizard();
    expect(statuses()).toEqual(['Current step', ...Array(5).fill('Not visited')]);
    expect(nav('Java version Current step').getAttribute('aria-current')).toBe('step');
    expect(nav('Test runner Not visited').getAttribute('aria-current')).toBeNull();
  });

  it('the status text is part of the accessible name and its icon is hidden from it', () => {
    renderWizard();
    for (const button of within(stepNav()).getAllByRole('button')) {
      const icon = button.querySelector('.step-status-icon')!;
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.textContent).not.toBe('');
    }
  });

  it('Next marks steps visited; an optional step left without a choice is skipped until something is chosen', async () => {
    const { user } = renderWizard();
    for (let i = 0; i < 5; i++) await user.click(next());
    expect(statuses()).toEqual(['Visited', 'Visited', 'Visited', 'Visited', 'Skipped', 'Current step']);

    await user.click(nav('Reports Skipped'));
    await user.click(screen.getByRole('checkbox', { name: /Extent/ }));
    await user.click(nav('Project Visited'));
    expect(nav('Reports Visited')).toBeTruthy();
  });

  it('jumping over steps: the empty optional one is skipped, the ones with defaults stay not visited', async () => {
    const { user } = renderWizard();
    await openStep(user, /Project/);
    expect(statuses()).toEqual(['Visited', 'Not visited', 'Not visited', 'Not visited', 'Skipped', 'Current step']);
  });

  it('an empty step with an implicit default is never skipped: passed it is not visited, opened it is visited', async () => {
    const { user } = render({ catalog: emptyWeb(true) });
    await openStep(user, /Project/);
    expect(nav('Web UI Not visited')).toBeTruthy();
    await openStep(user, /Web UI/);
    await openStep(user, /Project/);
    expect(nav('Web UI Visited')).toBeTruthy();
  });

  it('the same empty step without an implicit default is skipped, passed or opened', async () => {
    const { user } = render({ catalog: emptyWeb(false) });
    await openStep(user, /Project/);
    expect(nav('Web UI Skipped')).toBeTruthy();
    await openStep(user, /Web UI/);
    await openStep(user, /Project/);
    expect(nav('Web UI Skipped')).toBeTruthy();
  });

  describe('an empty step that gets an option automatically (R-YR5)', () => {
    /** The default runner adds an option of the optional, empty Reports step. */
    const automatic: Catalog = {
      ...catalog,
      options: catalog.options.map((o) => (o.id === 'junit' ? { ...o, autoInclude: ['extent'] } : o)),
    };

    it('is never skipped: passed it is not visited, opened it is visited', async () => {
      const { user } = render({ catalog: automatic });
      await openStep(user, /Project/);
      expect(nav('Reports Not visited')).toBeTruthy();
      await openStep(user, /Reports/);
      await openStep(user, /Project/);
      expect(nav('Reports Visited')).toBeTruthy();
    });

    it('stays so while another step has a problem and the selection does not resolve', async () => {
      const { user } = render({ catalog: automatic });
      await openStep(user, /Assertions/);
      await user.click(screen.getByRole('checkbox', { name: /AssertJ/ }));
      await openStep(user, /Project/);
      expect(nav('Assertions Required, not chosen')).toBeTruthy();
      expect(nav('Reports Not visited')).toBeTruthy();
    });

    it('is skipped again once the option that added it is gone', async () => {
      const { user } = render({ catalog: automatic });
      await openStep(user, /Test runner/);
      await user.click(screen.getByRole('radio', { name: /TestNG/ }));
      await openStep(user, /Project/);
      expect(nav('Reports Skipped')).toBeTruthy();
    });
  });

  it('a reload keeps the statuses; both stored entries hold the list', async () => {
    const first = renderWizard();
    await openStep(first.user, /Web UI/);
    await openStep(first.user, /Test runner/);
    const before = statuses();
    expect(before).toEqual(['Visited', 'Current step', 'Visited', 'Not visited', 'Not visited', 'Not visited']);
    expect(stored().visited).toEqual(['build', 'runner', 'web']);
    expect(JSON.parse(localStorage.getItem(LANGUAGES_KEY)!).java.visited).toEqual(['build', 'runner', 'web']);
    first.unmount();
    renderWizard();
    expect(statuses()).toEqual(before);
  });

  it('state saved by an older version (no list) counts the steps up to the saved one as visited', () => {
    const { visited: _visited, ...old } = initialState(catalog);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...old, lang: 'en', stepIndex: 2 }));
    renderWizard();
    expect(statuses()).toEqual(['Visited', 'Visited', 'Current step', 'Not visited', 'Not visited', 'Not visited']);
  });

  it('a share link on an empty browser has opened only the Project step', () => {
    history.replaceState(null, '', `/${toShareHash(initialState(catalog).selection)}`);
    renderWizard();
    expect(statuses()).toEqual(['Not visited', 'Not visited', 'Not visited', 'Not visited', 'Skipped', 'Current step']);
    expect(stored().visited).toEqual(['project']);
  });

  it('the narrow toggle does not repeat "Current step"; it shows only a problem', async () => {
    const { user } = renderWizard();
    const toggle = (name: string) => screen.getByRole('button', { name });
    expect(toggle('Step 1 of 6: Java version')).toBeTruthy();
    await openStep(user, /Assertions/);
    expect(toggle('Step 4 of 6: Assertions')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /AssertJ/ }));
    expect(toggle('Step 4 of 6: Assertions Required, not chosen')).toBeTruthy();
    expect(nav('Assertions Required, not chosen').getAttribute('aria-current')).toBe('step');
  });

  it('speaks Ukrainian', async () => {
    const { user } = renderWizard();
    await openStep(user, /Project/);
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    const names = within(screen.getByRole('navigation', { name: 'Кроки майстра' }))
      .getAllByRole('button')
      .map((b) => b.querySelector('.step-status')!.textContent!.replace(/^\S+\s/, ''));
    expect(names).toEqual(['Відвідано', 'Не відвідано', 'Не відвідано', 'Не відвідано', 'Пропущено', 'Поточний крок']);
  });
});
