import { readdirSync } from 'node:fs';
import { join } from 'node:path';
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

  it('contains exactly the 14 slice options', async () => {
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

  it('offers runner-specific allure variants', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const current = allure?.versions.filter((v) => v.label === 'current') ?? [];
    expect(current.map((v) => [v.requiresAnyOf, v.artifacts.map((a) => a.artifactId)])).toEqual([
      [['junit6'], ['allure-bom', 'allure-jupiter']],
      [['testng'], ['allure-bom', 'allure-testng']],
    ]);
  });
});
