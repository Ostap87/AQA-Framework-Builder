import type { Catalog, Option, Step } from '@fb/engine';

const step = (id: string, order: number, en: string, uk: string, select: Step['select'], required: boolean): Step => ({
  id,
  order,
  title: { en, uk },
  select,
  required,
});

function option(id: string, stepId: string, name: string, extra: Partial<Option> = {}): Option {
  return {
    id,
    step: stepId,
    name,
    summary: { en: `${name} summary (en)`, uk: `${name} опис (uk)` },
    details: { en: `${name} details (en)`, uk: `${name} подробиці (uk)` },
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'Apache-2.0' },
    depth: 'dependency',
    module: 'core',
    versions: [],
    verifiedAt: '2026-12-01',
    sourceUrls: [],
    ...extra,
  };
}

/**
 * Wizard fixture. With the defaults selected:
 * - `allure` is disabled (conflicts with the default `junit`; fix in `runner`, alternative `extent`);
 * - `extent` is enabled (requiresAnyOf `java-21`, which is a default);
 * - `hamcrest` stays enabled but carries a warning once `testng` is the runner (`warnWith`);
 * - `java-17` is deprecated, `ranorex` paid, `extent` freemium, `chaintest` restrictive, `legacy-web` hidden.
 */
export const fixtureCatalog: Catalog = {
  catalogVersion: 'fixture-1',
  language: 'java',
  steps: [
    step('build', 1, 'Java version', 'Версія Java', 'single', true),
    step('runner', 2, 'Test runner', 'Запускач тестів', 'single', true),
    step('web', 3, 'Web UI', 'Веб-інтерфейс', 'single', false),
    step('assertions', 4, 'Assertions', 'Перевірки', 'multi', true),
    step('reports', 5, 'Reports', 'Звіти', 'multi', false),
  ],
  options: [
    option('java-21', 'build', 'Java 21', { default: true, docsUrl: 'https://example.org/java21' }),
    option('java-17', 'build', 'Java 17', {
      status: 'deprecated',
      deprecatedNote: { en: 'Leaves free support soon.', uk: 'Незабаром без безплатної підтримки.' },
    }),
    option('junit', 'runner', 'JUnit', { default: true }),
    option('testng', 'runner', 'TestNG'),
    option('playwright', 'web', 'Playwright', { default: true }),
    option('ranorex', 'web', 'Ranorex', { pricing: { model: 'paid' }, license: { spdx: 'LicenseRef-Proprietary' } }),
    option('legacy-web', 'web', 'Legacy Web', { status: 'hidden' }),
    option('assertj', 'assertions', 'AssertJ', { default: true }),
    option('hamcrest', 'assertions', 'Hamcrest', {
      constraints: [
        {
          type: 'warnWith',
          options: ['testng'],
          reason: { en: 'Not verified with TestNG in this fixture.', uk: 'Не перевірено з TestNG у цій фікстурі.' },
        },
      ],
    }),
    option('allure', 'reports', 'Allure', {
      constraints: [
        {
          type: 'conflictsWith',
          options: ['junit'],
          reason: { en: 'Needs the TestNG runner in this fixture.', uk: 'Потребує запускача TestNG у цій фікстурі.' },
          fixStep: 'runner',
          alternatives: ['extent'],
        },
      ],
    }),
    option('extent', 'reports', 'Extent', {
      pricing: { model: 'freemium' },
      constraints: [
        {
          type: 'requiresAnyOf',
          options: ['java-21'],
          reason: { en: 'Needs Java 21.', uk: 'Потребує Java 21.' },
          fixStep: 'build',
        },
      ],
    }),
    option('chaintest', 'reports', 'ChainTest', {
      license: { spdx: 'AGPL-3.0-only', restrictive: true, note: { en: 'Copyleft network clause.', uk: 'Мережеве положення copyleft.' } },
    }),
  ],
};
