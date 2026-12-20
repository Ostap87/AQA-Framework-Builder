import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';

// Plan 9i N1: the Python domain presets in the generated README.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
});

const base = (): Selection => {
  const project = readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection.project as Selection['project'];
  return applyRequiredDefaults(catalog, { ...defaultSelection(catalog, project), language: 'python', structure: 'single' });
};
const readme = (selection: Selection): string => {
  const file = generate(resolve(catalog, selection), TEMPLATES, META).get('README.md');
  if (file === undefined) throw new Error('missing README.md');
  return String(file.content);
};

describe('Python domain presets in the generated project (plan 9i N1)', () => {
  it('README gets a Domain notes section with the notes and the recommendations, marking those not selected', () => {
    const text = readme(applyPreset(catalog, base(), 'medical').selection);
    expect(text).toContain('## Domain notes: Medical / Healthcare');
    expect(text).toContain('- FHIR (fhir.resources): FHIR R4 is the interoperability standard');
    expect(text).toMatch(/- Xray \(not selected\): /);
    expect(text).toMatch(/- HashiCorp Vault \(not selected\): /);
    expect(text.indexOf('## Domain notes')).toBeLessThan(text.indexOf('## Environments and configuration'));
    expect(text).not.toMatch(/\n{3,}/);
  });

  it('places the section after the project layout without examples too', () => {
    const selection = applyPreset(catalog, base(), 'telecom').selection;
    const text = readme({ ...selection, project: { ...selection.project, includeExamples: false } });
    expect(text).toMatch(/\n\n## Domain notes: Telecom\n\n/);
    expect(text).not.toMatch(/\n{3,}/);
  });

  it('Generic (no preset) has no Domain notes and stamps no preset; a preset is stamped', () => {
    expect(readme(base())).not.toContain('## Domain notes');
    const stamp = (selection: Selection) =>
      JSON.parse(String(generate(resolve(catalog, selection), TEMPLATES, META).get('framework-builder.json')?.content)).selection;
    expect(Object.keys(stamp(base()))).not.toContain('preset');
    expect(stamp(applyPreset(catalog, base(), 'telecom').selection).preset).toBe('telecom');
  });
});
