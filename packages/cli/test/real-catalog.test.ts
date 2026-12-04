import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const catalogDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');

const SLICE_IDS = [
  'allure',
  'aspectj',
  'assertj',
  'github-actions',
  'jackson2',
  'java-17',
  'java-21',
  'java-25',
  'junit5',
  'junit6',
  'playwright',
  'rest-assured',
  'selenium',
  'slf4j-logback',
  'testng',
];

describe('real java catalog slice', () => {
  it('passes validateCatalog with no issues', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const schemas = await loadSchemas(catalogDir);
    expect(validateCatalog(catalog, schemas)).toEqual([]);
  });

  it('contains exactly the 15 slice options', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.options.map((o) => o.id).sort()).toEqual(SLICE_IDS);
  });

  it('has every step file backed by at least one option', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const stepFiles = readdirSync(join(catalogDir, 'steps')).filter((f) => f.endsWith('.yaml'));
    expect(stepFiles.length).toBe(catalog.steps.length);
    for (const step of catalog.steps) {
      expect(catalog.options.filter((o) => o.step === step.id), step.id).not.toHaveLength(0);
    }
  });

  it('loads steps in the slice order with the agreed select/required flags', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.steps.map((s) => [s.id, s.select, s.required])).toEqual([
      ['build', 'single', true],
      ['runner', 'single', true],
      ['web', 'single', false],
      ['api', 'multi', false],
      ['assertions', 'multi', false],
      ['logging', 'single', false],
      ['reports', 'multi', false],
      ['ci', 'single', false],
    ]);
    expect(catalog.catalogVersion).toBe('2026.12.0');
    expect(catalog.language).toBe('java');
  });

  it('allure with junit5 resolves to the 2.35.x line, junit6 to 3.x', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const versionFor = (runner: string) =>
      allure?.versions.find((v) => v.label === 'current' && v.requiresAnyOf?.includes(runner))?.version;
    expect(versionFor('junit5')).toMatch(/^2\.35\./);
    expect(versionFor('junit6')).toBe('3.1.1');
  });

  it('offers runner-specific allure variants', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const current = allure?.versions.filter((v) => v.label === 'current') ?? [];
    expect(current.map((v) => [v.requiresAnyOf, v.artifacts.map((a) => a.artifactId)])).toEqual([
      [['junit6'], ['allure-bom', 'allure-jupiter']],
      [['junit5'], ['allure-bom', 'allure-jupiter']],
      [['testng'], ['allure-bom', 'allure-testng']],
    ]);
  });

  describe('option texts describe only what is generated', () => {
    const textOf = async (id: string, field: 'summary' | 'details'): Promise<{ en: string; uk: string }> => {
      const option = (await loadCatalogFromDir(catalogDir)).options.find((o) => o.id === id);
      if (!option) throw new Error(`no option ${id}`);
      return option[field] as { en: string; uk: string };
    };

    it('names only generated classes (tests, factories, pages, ApiClient)', async () => {
      const templateDir = join(catalogDir, '..', '..', 'templates', 'java');
      const generated = new Set(
        (readdirSync(templateDir, { recursive: true }) as string[]).map((f) => basename(f).replace(/\..*$/, '')),
      );
      const catalog = await loadCatalogFromDir(catalogDir);
      for (const option of catalog.options) {
        for (const text of [option.summary.en, option.summary.uk, option.details.en, option.details.uk]) {
          for (const name of text.match(/\b[A-Z][A-Za-z]*(?:Test|Factory|Page)\b|\bApiClient\b/g) ?? []) {
            expect(generated.has(name), `${option.id} mentions ${name}`).toBe(true);
          }
        }
      }
    });

    it('allure: only the UI failure screenshot and REST Assured HTTP exchanges are attached', async () => {
      const { en, uk } = await textOf('allure', 'summary');
      expect(en).not.toMatch(/page source|test log/i);
      expect(uk).not.toMatch(/код сторінки|лог тесту/i);
      expect(en).toMatch(/screenshot/);
      expect(uk).toMatch(/скриншот/);
    });

    it('junit6: BaseTest does not take screenshots', async () => {
      const { en, uk } = await textOf('junit6', 'summary');
      expect(en).not.toMatch(/screenshot/i);
      expect(uk).not.toMatch(/скриншот/i);
    });

    it('testng: says that Maven runs do not use the suite XML files', async () => {
      const { en, uk } = await textOf('testng', 'details');
      expect(en).toContain('generated testng-*.xml suites are for running from the IDE');
      expect(uk).toContain('згенеровані testng-*.xml призначені для запуску з IDE');
    });

    it('playwright: the TestNG browser lifecycle lives in PlaywrightTest', async () => {
      const { en, uk } = await textOf('playwright', 'details');
      for (const text of [en, uk]) {
        expect(text).not.toContain('BaseTest');
        expect(text).toContain('PlaywrightTest');
      }
    });
  });
});
