import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App.tsx';
import { bundledCatalogs } from '../bundled-catalogs.ts';
import { stepNav } from './helpers.tsx';

/** The wizard with the bundled (real) catalog: Approach is a catalog step, no per-step code. */
function setup() {
  const user = userEvent.setup();
  render(<App catalogs={bundledCatalogs} />);
  const open = (title: string | RegExp) => user.click(within(stepNav()).getByRole('button', { name: title }));
  return { user, open };
}

const WARNING = /cucumber-testng module is deprecated for removal/;
const caveat = () => screen.getByRole('img', { name: (name) => name.startsWith('Caveat:') && WARNING.test(name) });

describe('Approach step with the bundled catalog', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('offers Classic (default), Cucumber and Serenity as single choices', async () => {
    const { open } = setup();
    await open(/Test approach/);
    expect(screen.getByRole('heading', { level: 2, name: 'Test approach' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Classic tests/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('radio', { name: /Cucumber/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Serenity/ })).toBeTruthy();
  });

  it('TestNG then Cucumber: the warning shows in the card and in the summary, and Cucumber stays selectable', async () => {
    const { user, open } = setup();
    await open(/Test approach/);
    expect(screen.queryByRole('img', { name: /^Caveat:/ })).toBeNull(); // JUnit 6 default: nothing to warn about
    await open(/Test runner/);
    await user.click(screen.getByRole('radio', { name: /TestNG/ }));
    await open(/Test approach/);
    const cucumber = screen.getByRole('radio', { name: /Cucumber/ }) as HTMLInputElement;
    expect(cucumber.disabled).toBe(false);
    expect(caveat().textContent).toContain('⚠');
    await user.click(cucumber);
    expect(cucumber.checked).toBe(true);
    expect(caveat().textContent).toContain('⚠');

    await open(/Project/);
    const row = screen.getByRole('rowheader', { name: 'Cucumber (BDD)' }).closest('tr')!;
    expect(within(row).getByRole('img', { name: (n) => WARNING.test(n) }).textContent).toContain('⚠');
    // The row header stays just the option name (screen readers repeat it on every cell).
    expect(within(row).getByRole('rowheader').textContent).toBe('Cucumber (BDD)');
    // The other rows carry no caveat.
    expect(screen.getAllByRole('img', { name: /^Caveat:/ })).toHaveLength(1);
  });

  it('JUnit 6 -> JUnit 5 with Cucumber chosen moves the dependency table from 8.1.0 to 7.34.9', async () => {
    const { user, open } = setup();
    await open(/Test approach/);
    await user.click(screen.getByRole('radio', { name: /Cucumber/ }));
    await open(/Project/);
    const row = () => screen.getByRole('rowheader', { name: 'Cucumber (BDD)' }).closest('tr')!;
    expect(row().textContent).toContain('io.cucumber:cucumber-java:8.1.0');
    expect(row().textContent).not.toContain('7.34.9');

    await open(/Test runner/);
    await user.click(screen.getByRole('radio', { name: /JUnit 5/ }));
    await open(/Project/);
    expect(row().textContent).toContain('io.cucumber:cucumber-java:7.34.9');
    expect(row().textContent).not.toContain('8.1.0');
    expect(screen.queryByRole('img', { name: /^Caveat:/ })).toBeNull();
  });

  it('Classic tests (no library, version n/a) show no "n/a" and no empty coordinates cell', async () => {
    const { open } = setup();
    await open(/Project/);
    const row = screen.getByRole('rowheader', { name: 'Classic tests' }).closest('tr')!;
    expect(row.textContent).not.toContain('n/a');
    const cells = within(row).getAllByRole('cell');
    // version and coordinates are a dash, never blank
    expect(cells[0]!.textContent?.trim()).toBe('—');
    expect(cells[2]!.textContent?.trim()).toBe('—');
    expect(row.querySelector('ul')).toBeNull();
    // A real version and a library-less option with a real version keep theirs.
    const java = screen.getByRole('rowheader', { name: /Java 21/ }).closest('tr')!;
    expect(within(java).getAllByRole('cell')[0]!.textContent).toBe('21');
  });
});
