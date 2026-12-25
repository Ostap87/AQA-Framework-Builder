import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option, Starter } from '@fb/engine';
import { App } from '../../src/App.tsx';
import { applyStarter } from '../../src/components/StartersPanel.tsx';
import { bundledCatalogs } from '../../src/data/catalog-bundle.ts';
import { translate } from '../../src/i18n/useT.ts';
import { STORAGE_KEY } from '../../src/model/persist.ts';
import { initialState, TUTORIAL_STEP } from '../../src/model/state.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { FIXTURE_TODAY, openStep, renderWizard, setupCleanWizard } from './helpers.tsx';

const choices = () =>
  (JSON.parse(localStorage.getItem(STORAGE_KEY)!) as { selection: { choices: Record<string, string[]> } }).selection.choices;
const panel = () => screen.getByRole('region', { name: 'Tutorial' });
const starters = () => screen.getByRole('region', { name: 'Start from a preset' });
const radio = (scope: HTMLElement, name: string | RegExp) => within(scope).getByRole<HTMLInputElement>('radio', { name });

describe.each(bundledCatalogs.map((c) => [c.language, c] as const))('the tutorial on the first screen: %s (plan y4a)', (_language, catalog) => {
  setupCleanWizard();
  const step = catalog.steps.find((s) => s.id === TUTORIAL_STEP)!;
  const options = catalog.options.filter((o) => o.step === TUTORIAL_STEP && o.status !== 'hidden');
  const open = () => {
    const user = userEvent.setup();
    render(<App catalog={catalog} today={FIXTURE_TODAY} />);
    return user;
  };

  it('shows None and every option of the catalog, before the domain and the starters (plan w1), with None chosen', () => {
    open();
    const group = within(panel()).getByRole('radiogroup', { name: step.title.en });
    const radios = within(group).getAllByRole<HTMLInputElement>('radio');
    expect(radios.map((r) => r.closest('label')!.textContent)).toEqual(['None', ...options.map((o) => o.name)]);
    expect(radios.map((r) => r.checked)).toEqual([true, ...options.map(() => false)]);
    for (const o of options) {
      expect(document.getElementById(radio(group, o.name).getAttribute('aria-describedby')!)!.textContent).toBe(o.summary.en);
    }
    expect([...document.querySelectorAll('main > section')].indexOf(panel())).toBe(0);
  });

  it('is the same choice as the Tutorial step, both ways, and None clears it', async () => {
    const user = open();
    const [first, second] = options as [Option, Option];
    await user.click(radio(panel(), first.name));
    expect(choices()[TUTORIAL_STEP]).toEqual([first.id]);
    await openStep(user, /^Tutorial/);
    expect(screen.queryByRole('region', { name: 'Start from a preset' })).toBeNull();
    expect(screen.getByText(/The same choice is on the first step\./)).toBeTruthy();
    const main = screen.getByRole('main');
    expect(radio(main, new RegExp(`^${first.name}`)).checked).toBe(true);
    await user.click(radio(main, new RegExp(`^${second.name}`)));
    await openStep(user, new RegExp(`^${catalog.steps[0]!.title.en}`));
    expect(radio(panel(), second.name).checked).toBe(true);
    await user.click(radio(panel(), 'None'));
    expect(radio(panel(), 'None').checked).toBe(true);
    expect(choices()[TUTORIAL_STEP]).toBeUndefined();
  });

  it('the starters hint says that the chosen tutorial stays, in both languages (R-YR6)', () => {
    open();
    expect(starters().textContent).toContain('your project details and the tutorial you chose stay');
    expect(translate('uk', 'starters.hint')).toContain('дані проєкту й обраний посібник залишаються');
  });

  it('every starter keeps the chosen tutorial and still matches; so does going back to None', async () => {
    const user = open();
    const [first] = options as [Option];
    for (const starter of catalog.starters!) {
      await user.click(radio(panel(), first.name));
      await user.click(within(starters()).getByRole('button', { name: `Use ${starter.title.en}` }));
      expect(choices()[TUTORIAL_STEP], starter.id).toEqual([first.id]);
      expect({ ...choices(), [TUTORIAL_STEP]: [] }, starter.id).toEqual({ ...starter.choices, [TUTORIAL_STEP]: [] });
      const current = () => [...starters().querySelectorAll('.starter.is-current button:first-child')].map((b) => b.textContent);
      expect(current(), starter.id).toEqual([starter.title.en]);
      await user.click(radio(panel(), 'None'));
      expect(current(), starter.id).toEqual([starter.title.en]);
    }
  }, 60_000);
});

/** The wizard fixture with a tutorial step: one plain option, one that needs TestNG, one with a caveat, one hidden. */
const text = (en: string) => ({ en, uk: `${en} (uk)` });
const base = fixtureCatalog.options[0]!;
const tutorial = (id: string, extra: Partial<Option> = {}): Option => {
  const { default: _default, docsUrl: _docsUrl, ...rest } = base;
  return { ...rest, id, step: TUTORIAL_STEP, name: id, summary: text(`${id} summary`), ...extra };
};
const lean: Starter = {
  id: 'lean',
  order: 1,
  title: text('Lean'),
  summary: text('Lean summary'),
  harnessCombo: 'lean',
  structure: 'single',
  choices: { build: ['java-21'], runner: ['junit'] },
};
const withTutorial: Catalog = {
  ...fixtureCatalog,
  starters: [lean],
  steps: [...fixtureCatalog.steps, { id: TUTORIAL_STEP, order: 6, title: text('Tutorial'), select: 'single', required: false }],
  options: [
    ...fixtureCatalog.options,
    tutorial('plain'),
    tutorial('needy', {
      constraints: [{ type: 'requiresAnyOf', options: ['testng'], reason: text('Needs TestNG.'), fixStep: 'runner', alternatives: ['plain'] }],
    }),
    tutorial('caveat', { constraints: [{ type: 'warnWith', options: ['junit'], reason: text('Short with JUnit.') }] }),
    tutorial('gone', { status: 'hidden' }),
  ],
};

describe('the tutorial panel (plan y4a)', () => {
  setupCleanWizard();

  it('a disabled option says why and links to the step that fixes it; a hidden one is not offered; a caveat shows', async () => {
    const { user } = renderWizard({ catalog: withTutorial });
    expect(within(panel()).queryByText('gone')).toBeNull();
    const needy = radio(panel(), 'needy');
    expect(needy.disabled).toBe(true);
    const description = needy.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)!.textContent);
    expect(description.join(' ')).toContain('Needs TestNG.');
    expect(description.join(' ')).toContain('Alternatives: plain');
    expect(within(panel()).getByRole('img', { name: 'Caveat: Short with JUnit.' })).toBeTruthy();
    await user.click(within(panel()).getByRole('button', { name: 'Go to step Test runner' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Test runner' })).toBeTruthy();
  });

  it('a chosen option that became unavailable stays operable until it is removed', async () => {
    const { user } = renderWizard({ catalog: withTutorial });
    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await openStep(user, /Java version/);
    await user.click(radio(panel(), 'needy'));
    await openStep(user, /Test runner/);
    await user.click(screen.getByRole('radio', { name: /JUnit/ }));
    await openStep(user, /Java version/);
    expect(radio(panel(), 'needy')).toMatchObject({ checked: true, disabled: false });
    await user.click(radio(panel(), 'None'));
    expect(radio(panel(), 'needy')).toMatchObject({ checked: false, disabled: true });
  });

  it('speaks Ukrainian, with the title and the summaries of the catalog', async () => {
    const { user } = renderWizard({ catalog: withTutorial });
    await user.click(screen.getByRole('button', { name: /Українська/ }));
    const region = screen.getByRole('region', { name: 'Tutorial (uk)' });
    expect(within(region).getByRole('radio', { name: 'Жодного' })).toBeTruthy();
    expect(region.textContent).toContain('plain summary (uk)');
  });

  it('is absent without a tutorial step, when that step comes first, when it is no optional single choice, or has no option', () => {
    const [first, ...rest] = withTutorial.steps;
    const step = withTutorial.steps.at(-1)!;
    const catalogs: Catalog[] = [
      { ...fixtureCatalog, starters: [lean] },
      { ...withTutorial, steps: [step, first!, ...rest.filter((s) => s !== step)] },
      { ...withTutorial, steps: [first!, ...rest.filter((s) => s !== step), { ...step, select: 'multi' }] },
      { ...withTutorial, options: fixtureCatalog.options },
    ];
    for (const catalog of catalogs) {
      const { container } = renderWizard({ catalog });
      expect(screen.getByRole('region', { name: 'Start from a preset' })).toBeTruthy();
      expect(container.querySelector('.tutorial')).toBeNull();
      expect(screen.queryByText(/The same choice is on the first step\./)).toBeNull();
      cleanup();
      localStorage.clear();
    }
  });
});

describe('applyStarter and the tutorial (plan y4a)', () => {
  const selection = (learning?: string[]) => {
    const s = initialState(withTutorial).selection;
    return learning === undefined ? s : { ...s, choices: { ...s.choices, [TUTORIAL_STEP]: learning } };
  };
  const starter = (learning?: string[]): Starter => ({
    ...lean,
    choices: { ...lean.choices, ...(learning === undefined ? {} : { [TUTORIAL_STEP]: learning }) },
  });

  it('keeps the chosen tutorial when the starter has none; the choice of the starter wins', () => {
    const result = (own?: string[], mine?: string[]) => applyStarter(selection(mine), starter(own)).choices[TUTORIAL_STEP];
    expect(result(undefined, ['plain'])).toEqual(['plain']);
    expect(result([], ['plain'])).toEqual(['plain']);
    expect(result(['caveat'], ['plain'])).toEqual(['caveat']);
    expect(result(['caveat'])).toEqual(['caveat']);
  });

  it('without a chosen tutorial the choices are exactly the ones of the starter', () => {
    expect(applyStarter(selection(), starter()).choices).toEqual(lean.choices);
    expect(applyStarter(selection(), starter([])).choices).toEqual({ ...lean.choices, [TUTORIAL_STEP]: [] });
    expect(applyStarter(selection([]), starter()).choices).toEqual(lean.choices);
  });
});
