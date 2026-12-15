import type { Catalog, Option, Step } from '@fb/engine';

// Plan 9a: catalog/python lands with stream B, so the app tests of the third language use this in-memory catalog,
// shaped like R-P1 (catalog.json) and the option-id table of the plan (a few options of three steps).

const step = (id: string, order: number, en: string, select: Step['select'], required: boolean): Step => ({
  id,
  order,
  title: { en, uk: en },
  select,
  required,
});

function option(id: string, stepId: string, name: string, extra: Partial<Option> = {}): Option {
  return {
    id,
    step: stepId,
    name,
    summary: { en: `${name} summary`, uk: `${name} summary (uk)` },
    details: { en: `${name} details`, uk: `${name} details (uk)` },
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'root',
    versions: [],
    templates: [],
    verifiedAt: '2026-12-15',
    sourceUrls: ['https://pypi.org/'],
    ...extra,
  };
}

const build = (minor: number, isDefault: boolean): Option =>
  option(`python-3${minor}`, 'build', `Python 3.${minor}`, {
    default: isDefault,
    versions: [{ label: 'current', version: `3.${minor}`, artifacts: [], packageManager: 'uv@0.13.15' }],
  });

export const pythonCatalog: Catalog = {
  catalogVersion: '2026.12.1',
  language: 'python',
  title: { en: 'Python', uk: 'Python' },
  order: 3,
  structures: ['single'],
  steps: [
    step('build', 1, 'Python version', 'single', true),
    step('runner', 2, 'Test runner', 'single', true),
    step('web', 3, 'Web UI testing', 'multi', false),
  ],
  options: [
    build(12, false),
    build(13, false),
    build(14, true),
    option('pytest', 'runner', 'pytest', {
      default: true,
      versions: [{ label: 'current', version: '9.2.0', artifacts: [], packages: [{ name: 'pytest', version: '9.2.0', dev: true }] }],
    }),
    option('playwright-web', 'web', 'Playwright for Python', {
      default: true,
      versions: [
        {
          label: 'current',
          version: '1.66.0',
          artifacts: [],
          packages: [
            { name: 'playwright', version: '1.66.0', dev: true },
            { name: 'pytest-playwright', version: '0.10.0', dev: true },
          ],
        },
      ],
    }),
  ],
  starters: [],
  presets: [],
};
