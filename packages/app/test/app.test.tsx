import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App.tsx';
import { bundledCatalog } from '../src/data/catalog-bundle.ts';

describe('App with the bundled catalog', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('lists every catalog step in order, then Project, and opens the first step', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Wizard steps' });
    const titles = within(nav)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.step-title')?.textContent);
    expect(titles).toEqual([...bundledCatalog.steps.map((step) => step.title.en), 'Project']);
    expect(screen.getByRole('heading', { level: 2, name: bundledCatalog.steps[0]!.title.en })).toBeTruthy();
  });
});
