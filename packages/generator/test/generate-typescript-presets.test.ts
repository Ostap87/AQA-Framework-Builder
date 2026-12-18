import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';

// Plan 7i1b: the TypeScript domain presets in the generated README.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
});

const base = (): Selection => {
  const project = readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection.project as Selection['project'];
  return applyRequiredDefaults(catalog, { ...defaultSelection(catalog, project), language: 'typescript', structure: 'single' });
};
const readme = (selection: Selection): string => {
  const file = generate(resolve(catalog, selection), TEMPLATES, META).get('README.md');
  if (file === undefined) throw new Error('missing README.md');
  return String(file.content);
};

describe('TypeScript domain presets in the generated project (plan 7i1b)', () => {
  it('README gets a Domain notes section with the notes and the recommendations, marking those not selected', () => {
    const selection = applyPreset(catalog, base(), 'medical').selection;
    const text = readme(selection);
    expect(text).toContain('## Domain notes: Medical / Healthcare');
    expect(text).toContain('- FHIR (fhir-kit-client): FHIR R4 is the interoperability standard');
    expect(text).toMatch(/- Xray[^\n]*\(not selected\)/);
    expect(text.indexOf('## Domain notes')).toBeLessThan(text.indexOf('## Environments and configuration'));
    expect(text).not.toMatch(/\n{3,}/);
  });

  it('Generic (no preset) has no Domain notes and stamps no preset', () => {
    expect(readme(base())).not.toContain('## Domain notes');
    const stamp = generate(resolve(catalog, base()), TEMPLATES, META).get('framework-builder.json');
    expect(Object.keys(JSON.parse(String(stamp?.content)).selection)).not.toContain('preset');
  });

  it('stamps the preset in framework-builder.json', () => {
    const selection = applyPreset(catalog, base(), 'telecom').selection;
    const stamp = generate(resolve(catalog, selection), TEMPLATES, META).get('framework-builder.json');
    expect(JSON.parse(String(stamp?.content)).selection.preset).toBe('telecom');
  });
});
