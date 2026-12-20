import { describe, expect, it } from 'vitest';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection, Starter } from '@fb/engine';
import { generate, GENERATOR_VERSION } from '@fb/generator';
import { applyStarter, applyStarterWithDomain } from '../../src/components/StartersPanel.tsx';
import { bundledCatalogFor } from '../../src/data/catalog-bundle.ts';
import { bundledTemplatesFor } from '../../src/data/template-bundle.ts';
import { choosePreset, initialState } from '../../src/model/state.ts';

// Review RN1-1 (plan 9i, R-P515): a Python domain preset must not add playwright-request next to an API client that
// already fills the REST role. The fixture equals the api-only starter of plan 9i N2 (requests, no web engine).

const py = bundledCatalogFor('python') as Catalog;

const starter = (id: string, choices: Record<string, string[]>): Starter => ({
  id,
  order: 1,
  title: { en: id, uk: id },
  summary: { en: id, uk: id },
  harnessCombo: `py-starter-${id}-multi`,
  structure: 'multi',
  choices: {
    build: ['python-314'],
    buildtool: [],
    runner: ['pytest'],
    web: [],
    browsers: [],
    api: [],
    protocols: [],
    db: [],
    hardware: [],
    assertions: [],
    data: [],
    config: [],
    logging: [],
    reports: [],
    utilities: [],
    tms: [],
    nonfunctional: [],
    patterns: [],
    quality: [],
    vcs: [],
    ci: [],
    infrastructure: [],
    learning: [],
    ...choices,
  },
});

const API_ONLY = starter('api-only', {
  api: ['requests'],
  assertions: ['pydantic'],
  config: ['python-dotenv'],
  logging: ['loguru'],
  reports: ['allure-pytest'],
  patterns: ['adr'],
  vcs: ['github'],
  ci: ['github-actions'],
});

const presetIds = (py.presets ?? []).map((p) => p.id);
const withPlaywrightRequest = (py.presets ?? []).filter((p) => p.recommends.some((r) => r.option === 'playwright-request')).map((p) => p.id);

/** Preset first, then the starter (the app re-applies the domain, R-P4). */
function presetThenStarter(presetId: string, fixture: Starter) {
  const withPreset = choosePreset(py, initialState(py), presetId).state.selection;
  return applyStarterWithDomain(py, withPreset, fixture);
}

/** Starter first, then the preset. */
function starterThenPreset(presetId: string, fixture: Starter) {
  const state = initialState(py);
  return choosePreset(py, { ...state, selection: applyStarter(state.selection, fixture) }, presetId);
}

/** The dependency lines of every generated pyproject.toml. */
function pyprojects(selection: Selection): string {
  const tree = generate(resolve(py, selection), bundledTemplatesFor('python'), { generatorVersion: GENERATOR_VERSION });
  return [...tree]
    .filter(([path]) => path.endsWith('pyproject.toml'))
    .map(([, file]) => String(file.content))
    .join('\n');
}

describe('a Python domain preset composed with a starter (review RN1-1)', () => {
  it('thirteen presets recommend playwright-request', () => {
    expect(presetIds).toHaveLength(14);
    expect(withPlaywrightRequest).toHaveLength(13);
  });

  for (const [order, compose] of [
    ['preset then starter', presetThenStarter],
    ['starter then preset', starterThenPreset],
  ] as const) {
    it(`${order}: requests keeps the REST role, playwright-request stays a recommendation`, () => {
      for (const id of presetIds) {
        const result = compose(id, API_ONLY);
        const api = result.selection.choices['api'] ?? [];
        expect(api, id).toContain('requests');
        expect(api, id).not.toContain('playwright-request');
        expect(result.selection.choices['web'] ?? [], id).toEqual([]);
        if (withPlaywrightRequest.includes(id)) {
          expect(result.skipped, id).toContainEqual({ option: 'playwright-request', why: 'role-filled' });
        }
      }
    });

    it(`${order}: the generated dependencies have requests and no Playwright`, () => {
      for (const id of ['finance', 'media', 'travel']) {
        const toml = pyprojects(compose(id, API_ONLY).selection);
        expect(toml, id).toMatch(/"requests[>=~<]/);
        expect(toml, id).not.toMatch(/playwright/i);
      }
    }, 60_000);

    it(`${order}: a web selection or an empty api step still gets playwright-request`, () => {
      const web = starter('web', { web: ['playwright-web'] });
      const none = starter('none', {});
      for (const fixture of [web, none]) {
        expect(compose('finance', fixture).selection.choices['api'], fixture.id).toEqual(['playwright-request']);
      }
    });
  }
});

// Integration TODO 7 (plan 9i): every real Python starter composed with every Python domain preset, in both orders, is a
// valid selection, and the api-only fixture above is the real api-only starter.
describe('every Python starter composed with every Python domain preset (plan 9i)', () => {
  const starters = py.starters ?? [];

  it('the catalog has eight starters and the API_ONLY fixture equals the real api-only starter', () => {
    expect(starters).toHaveLength(8);
    const real = starters.find((s) => s.id === 'api-only');
    expect(real?.choices).toEqual(API_ONLY.choices);
  });

  for (const [order, compose] of [
    ['preset then starter', presetThenStarter],
    ['starter then preset', starterThenPreset],
  ] as const) {
    it(`${order}: validateSelection finds no issue`, () => {
      for (const s of starters) {
        for (const id of presetIds) {
          const { selection } = compose(id, s);
          expect(validateSelection(py, selection), `${s.id} + ${id}`).toEqual([]);
          expect(selection.preset, `${s.id} + ${id}`).toBe(id);
        }
      }
    });
  }

  // Review I-6 (R-P646): generate all 112 compositions (the app's order: preset, then starter). Every package of every
  // resolved option is a dependency in a pyproject.toml, and a chosen REST client keeps playwright-request out.
  it('preset then starter: every composition generates, with the packages of its options as dependencies', () => {
    const norm = (name: string) => name.toLowerCase().replace(/[-_.]+/g, '-');
    const restClients = ['requests', 'httpx'];
    let skippedRole = 0;
    for (const s of starters) {
      for (const id of presetIds) {
        const where = `${s.id} + ${id}`;
        const result = presetThenStarter(id, s);
        const resolved = resolve(py, result.selection);
        const tree = generate(resolved, bundledTemplatesFor('python'), { generatorVersion: GENERATOR_VERSION });
        const toml = norm(
          [...tree]
            .filter(([path]) => path.endsWith('pyproject.toml'))
            .map(([, file]) => String(file.content))
            .join('\n'),
        );
        expect(toml, where).not.toBe('');
        for (const { option, variant } of resolved.options) {
          for (const pkg of variant.packages ?? []) expect(toml, `${where}: ${option.id} ${pkg.name}`).toContain(`"${norm(pkg.name)}`);
        }
        const api = result.selection.choices['api'] ?? [];
        if (api.some((o) => restClients.includes(o))) {
          expect(api, where).not.toContain('playwright-request');
          if (withPlaywrightRequest.includes(id)) {
            expect(result.skipped, where).toContainEqual({ option: 'playwright-request', why: 'role-filled' });
            skippedRole++;
          }
          if (!resolved.options.some(({ option }) => option.id.startsWith('playwright'))) expect(toml, where).not.toContain('playwright');
        }
      }
    }
    // The starters with a REST client (api-only, api-db, …) meet the thirteen presets that recommend playwright-request.
    expect(skippedRole).toBeGreaterThan(0);
  }, 300_000);
});
