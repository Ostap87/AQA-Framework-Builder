import type { Catalog, Option, Step } from '@fb/engine';

const text = (s: string) => ({ en: s, uk: s });

export function option(id: string, step: string, extra: Partial<Option> = {}): Option {
  return {
    id,
    step,
    name: id,
    summary: text(id),
    details: text(id),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'core',
    versions: [],
    verifiedAt: '2026-01-01',
    sourceUrls: [],
    ...extra,
  };
}

const step = (id: string, order: number, select: Step['select'], required: boolean): Step => ({
  id,
  order,
  title: text(id),
  select,
  required,
});

/** Small catalog: required single `build`, optional single `web`, optional multi `logging`. */
export const smallCatalog: Catalog = {
  catalogVersion: 'test-1',
  language: 'java',
  steps: [step('build', 1, 'single', true), step('web', 2, 'single', false), step('logging', 3, 'multi', false)],
  options: [
    option('maven', 'build', { default: true }),
    option('gradle', 'build'),
    option('selenide', 'web'),
    option('playwright', 'web'),
    option('slf4j', 'logging'),
    option('log4j', 'logging'),
  ],
};
