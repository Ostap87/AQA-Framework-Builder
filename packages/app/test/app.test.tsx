import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App.tsx';
import { bundledCatalog } from '../src/data/catalog-bundle.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('App', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders every catalog step title in order', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<App />));
    const items = [...container.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(bundledCatalog.steps.map((step) => step.title.en));
    expect(items.length).toBeGreaterThan(0);
    await act(async () => root.unmount());
  });
});
