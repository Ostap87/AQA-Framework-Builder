import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Catalog, SelectionIssue } from '@fb/engine';
import { hasSimpleMode, listedSteps } from '../../src/model/simple-mode.ts';
import { mostPopular } from '../../src/model/popularity.ts';
import { SIMPLE_KEY } from '../../src/model/persist.ts';
import { bundledCatalogs } from '../bundled-catalogs.ts';
import { fixtureCatalog } from '../fixtures/catalog.ts';
import { openStep, renderWizard, setupCleanWizard, stepNav } from './helpers.tsx';

// Plan v5: simple mode (R-U290), the filter of long steps (R-U291) and the most popular option (R-U292).

const catalogOf = (language: string): Catalog => bundledCatalogs.find((c) => c.language === language)!;
const titles = () => within(stepNav()).getAllByRole('listitem').map((li) => li.querySelector('.step-title')?.textContent);
const simple: Catalog = { ...fixtureCatalog, steps: fixtureCatalog.steps.map((s) => (['build', 'runner', 'assertions'].includes(s.id) ? { ...s, simple: true } : s)) };
const heading = () => document.querySelector('main h2[tabindex="-1"]')?.textContent;

describe('simple mode', () => {
  setupCleanWizard();
  const toggle = () => screen.getByRole('button', { name: 'Simple mode' });

  it('is off at first and then lists only the key steps, with Next, Back and the numbering of the short list', async () => {
    const { user } = renderWizard({ catalog: simple });
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(titles()).toEqual(['Java version', 'Test runner', 'Web UI', 'Assertions', 'Reports', 'Project']);
    await user.click(toggle());
    expect(titles()).toEqual(['Java version', 'Test runner', 'Assertions', 'Project']);
    expect(screen.getByText('Steps not listed: 2. They keep what is chosen there.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Step 1 of 4: Java version/ })).toBeTruthy();

    const next = () => user.click(screen.getByRole('button', { name: 'Next' }));
    await next();
    await next();
    expect(heading()).toBe('Assertions');
    // From the last listed step Next leads to the summary, so there is no second button for it.
    expect(screen.queryByRole('button', { name: 'Go to summary' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(heading()).toBe('Test runner');
    await next();
    await next();
    expect(heading()).toBe('Project');
    // What is not listed keeps its default.
    expect(JSON.stringify(Object.values(localStorage))).toContain('playwright');
  });

  it('is remembered in this browser, and "Show all steps" switches it off and keeps the focus in the list', async () => {
    const first = renderWizard({ catalog: simple });
    await first.user.click(toggle());
    expect(localStorage.getItem(SIMPLE_KEY)).toBe('on');
    first.unmount();
    const { user } = renderWizard({ catalog: simple });
    expect(titles()).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Show all steps' }));
    expect(titles()).toHaveLength(6);
    expect(stepNav().contains(document.activeElement)).toBe(true);
    expect(localStorage.getItem(SIMPLE_KEY)).toBe('off');
  });

  it('switched on while a step outside the list is open: that step stays open and Next leads to the next key step', async () => {
    const { user } = renderWizard({ catalog: simple });
    await openStep(user, /^Web UI/);
    await user.click(toggle());
    expect(heading()).toBe('Web UI');
    expect(titles()).toEqual(['Java version', 'Test runner', 'Web UI', 'Assertions', 'Project']);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(heading()).toBe('Assertions');
    expect(titles()).toEqual(['Java version', 'Test runner', 'Assertions', 'Project']);
  });

  it('lists the open step and every step with a problem', () => {
    const { steps } = simple;
    const issue = { code: 'CONFLICT', stepId: 'reports' } as unknown as SelectionIssue;
    expect(listedSteps(steps, true, 0, [])).toEqual([0, 1, 3, 5]);
    expect(listedSteps(steps, true, 2, [])).toEqual([0, 1, 2, 3, 5]);
    expect(listedSteps(steps, true, 5, [issue])).toEqual([0, 1, 3, 4, 5]);
    expect(listedSteps(steps, false, 0, [])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('has no switch when the catalog marks no key step', () => {
    renderWizard();
    expect(screen.queryByRole('button', { name: 'Simple mode' })).toBeNull();
    expect(hasSimpleMode(fixtureCatalog.steps)).toBe(false);
  });

  it.each(['java', 'typescript', 'python', 'csharp'])('%s: ten steps with Project, among them every required one without its own default', (language) => {
    const { steps, options } = catalogOf(language);
    const listed = listedSteps(steps, true, 0, []);
    expect(listed).toHaveLength(10);
    for (const step of steps.filter((s, i) => s.required && !listed.includes(i))) {
      expect(options.some((o) => o.step === step.id && o.default === true), step.id).toBe(true);
    }
  });
});

describe('the filter of a long step', () => {
  setupCleanWizard();
  const java = catalogOf('java');
  const names = () => [...document.querySelectorAll('.step .card-name')].map((n) => n.textContent);
  const search = () => screen.getByRole('searchbox', { name: 'Find an option' });

  it('finds by name and summary, keeps the chosen options, says how many are shown and is empty on another step', async () => {
    const { user } = renderWizard({ catalog: java });
    await openStep(user, /^Utilities/);
    const all = names();
    await user.type(search(), 'zzz-nothing');
    const chosen = names();
    expect(chosen.length).toBeLessThan(all.length);
    for (const input of document.querySelectorAll<HTMLInputElement>('.step .card input')) expect(input.checked).toBe(true);
    expect(screen.getByText(`Shown: ${chosen.length} of ${all.length}. Chosen options always stay.`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Clear the filter' }));
    expect(names()).toEqual(all);

    await user.type(search(), 'AWAITILITY');
    expect(names()).toContain('Awaitility');
    expect(names().length).toBeLessThan(all.length);
    await openStep(user, /^Databases|^Database/);
    expect((search() as HTMLInputElement).value).toBe('');
    // Coming back starts without the filter too.
    await openStep(user, /^Utilities/);
    expect((search() as HTMLInputElement).value).toBe('');
    expect(names()).toEqual(all);
  });

  it('keeps an option in view, with the focus, after the user clears it, until the filter changes', async () => {
    const { user } = renderWizard({ catalog: java });
    await openStep(user, /^Utilities/);
    await user.type(search(), 'zzz-nothing');
    const before = names();
    const input = document.querySelector<HTMLInputElement>('.step .card input:checked')!;
    input.focus();
    await user.keyboard(' ');
    expect(names()).toEqual(before);
    const now = document.activeElement as HTMLInputElement;
    expect(now.closest('.card')).not.toBeNull();
    expect(now.checked).toBe(false);
    await user.keyboard(' ');
    expect((document.activeElement as HTMLInputElement).checked).toBe(true);
    await user.keyboard(' ');
    await user.type(search(), 'z');
    expect(names()).toHaveLength(before.length - 1);
  });

  it('says that nothing is found, and clearing moves the focus to the search', async () => {
    const { user } = renderWizard({ catalog: { ...java, options: java.options.map((o) => (o.step === 'utilities' ? { ...o, default: false } : o)) } });
    await openStep(user, /^Utilities/);
    await user.type(search(), 'zzz-nothing');
    expect(names()).toEqual([]);
    expect(screen.getByText(/^Nothing found among \d+ options\. Change or clear the filter\.$/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Clear the filter' }));
    expect(document.activeElement).toBe(search());
  });

  it('leaves out the deprecated options', async () => {
    const step = java.steps.find((s) => s.id === 'utilities')!;
    const old = java.options.find((o) => o.step === step.id && o.default !== true)!;
    const { user } = renderWizard({ catalog: { ...java, options: java.options.map((o) => (o === old ? { ...o, status: 'deprecated' as const } : o)) } });
    await openStep(user, /^Utilities/);
    expect(names().some((n) => n?.includes(old.name))).toBe(true);
    await user.click(screen.getByRole('checkbox', { name: 'Without deprecated' }));
    expect(names().some((n) => n?.includes(old.name))).toBe(false);
  });

  it('leaves out the paid options, and is offered only on a long step', async () => {
    const { user } = renderWizard({ catalog: java });
    expect(screen.queryByRole('searchbox')).toBeNull();
    const long = java.steps.filter((s) => java.options.filter((o) => o.step === s.id && o.status !== 'hidden').length >= 8);
    const step = long.find((s) => java.options.some((o) => o.step === s.id && o.pricing.model !== 'free' && o.default !== true))!;
    await openStep(user, new RegExp(`^${step.title.en}`));
    const paid = java.options.find((o) => o.step === step.id && o.pricing.model !== 'free' && o.default !== true)!.name;
    expect(names()).toContain(paid);
    await user.click(screen.getByRole('checkbox', { name: 'Free only' }));
    expect(names()).not.toContain(paid);
  });
});

describe('the most popular option', () => {
  setupCleanWizard();
  const leaders = (language: string, stepId: string) => {
    const catalog = catalogOf(language);
    return mostPopular(catalog, catalog.steps.find((s) => s.id === stepId)!);
  };

  it('is the largest number of the step in metrics.json, by the measure of the catalog', () => {
    const java = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', '..', 'catalog', 'java', 'metrics.json'), 'utf8')) as { repositories: Record<string, { stars: number }> };
    const web = leaders('java', 'web');
    expect([...web.keys()]).toEqual(['selenium']);
    expect(web.get('selenium')).toMatchObject({ measure: 'stars', count: java.repositories['SeleniumHQ/selenium']!.stars });
    expect(leaders('typescript', 'runner').get('vitest')?.measure).toBe('npm');
    expect(leaders('python', 'web').get('playwright-web')?.measure).toBe('pypi');
  });

  it('marks two versions of one library together, and nothing where the options are not comparable or not all measured', () => {
    expect([...leaders('java', 'runner').keys()].sort()).toEqual(['junit5', 'junit6']);
    expect(leaders('java', 'db').size).toBe(0);
    // Playwright, the default there, has no number of its own on this step.
    expect(leaders('typescript', 'web').size).toBe(0);
    // Two of the TypeScript API clients have no number, and the API steps also hold tools that are no clients.
    for (const language of ['java', 'typescript', 'python']) expect(leaders(language, 'api').size, language).toBe(0);
  });

  it.each(['java', 'typescript', 'python'])('%s: on a marked step the default and every option that needs no other one have a number', (language) => {
    const catalog = catalogOf(language);
    const marked = catalog.steps.filter((s) => s.popularity === true);
    expect(marked.length).toBeGreaterThan(0);
    for (const step of marked) {
      const members = catalog.options.filter((o) => o.step === step.id && o.status !== 'hidden');
      const main = members.filter((o) => o.default === true || !(o.constraints ?? []).some((c) => c.type === 'requiresAnyOf'));
      const [leader] = leaders(language, step.id).values();
      expect(leader!.compared, step.id).toBeGreaterThanOrEqual(main.length);
    }
  });

  it('is a badge with the measure in its label and the number, the count of options and the date in its name', async () => {
    const { user } = renderWizard({ catalog: catalogOf('java') });
    await openStep(user, /^Web UI/);
    const badges = screen.getAllByRole('img', { name: /^Most GitHub stars: [\d,]+; compared options: \d+; one repository may serve several languages; data of \d{4}-\d\d-\d\d$/ });
    expect(badges).toHaveLength(1);
    expect(badges[0]!.closest('.card')!.querySelector('.card-name')!.textContent).toContain('Selenium');
  });
});
