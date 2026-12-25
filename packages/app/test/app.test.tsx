import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App.tsx';
import { bundledCatalog, bundledCatalogs } from './bundled-catalogs.ts';

describe('App with the bundled catalog', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('lists every catalog step in order, then Project, and opens the first step', () => {
    render(<App catalogs={bundledCatalogs} />);
    const nav = screen.getByRole('navigation', { name: 'Wizard steps' });
    const titles = within(nav)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.step-title')?.textContent);
    expect(titles).toEqual([...bundledCatalog.steps.map((step) => step.title.en), 'Project']);
    expect(screen.getByRole('heading', { level: 2, name: bundledCatalog.steps[0]!.title.en })).toBeTruthy();
  });

  it('ticking Gson on the API step removes the automatic Jackson 2 row from the Summary', async () => {
    const user = userEvent.setup();
    render(<App catalogs={bundledCatalogs} />);
    const nav = screen.getByRole('navigation', { name: 'Wizard steps' });
    const summaryHeaders = () => screen.queryAllByRole('rowheader').map((h) => h.textContent);

    await user.click(within(nav).getByRole('button', { name: /^Project/ }));
    expect(summaryHeaders()).toContain('Jackson 2');
    expect(summaryHeaders()).not.toContain('Gson');

    await user.click(within(nav).getByRole('button', { name: /^API client/ }));
    await user.click(screen.getByRole('checkbox', { name: /Gson/ }));
    await user.click(within(nav).getByRole('button', { name: /^Project/ }));
    expect(summaryHeaders()).not.toContain('Jackson 2');
    expect(summaryHeaders()).toContain('Gson');
  });
});
