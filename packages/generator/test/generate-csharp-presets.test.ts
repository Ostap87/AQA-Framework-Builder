import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';

// Plan 10i: the C# domain presets in the generated README.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'csharp'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'csharp'));
});

const base = (): Selection => {
  const project = readCombo(join(ROOT, 'harness', 'combos', 'cs-defaults-single.json')).selection.project as Selection['project'];
  return applyRequiredDefaults(catalog, { ...defaultSelection(catalog, project), language: 'csharp', structure: 'single' });
};
const readme = (selection: Selection): string => {
  const file = generate(resolve(catalog, selection), TEMPLATES, META).get('README.md');
  if (file === undefined) throw new Error('missing README.md');
  return String(file.content);
};

describe('C# domain presets in the generated project (plan 10i)', () => {
  it('README gets a Domain notes section with the notes and the recommendations, marking those not selected', () => {
    const text = readme(applyPreset(catalog, base(), 'medical').selection);
    expect(text).toContain('## Domain notes: Medical / Healthcare');
    expect(text).toContain('- HL7 FHIR (Firely .NET SDK): ');
    expect(text).toMatch(/- Xray \(not selected\): /);
    expect(text).toMatch(/- HashiCorp Vault \(not selected\): /);
    expect(text.indexOf('## Domain notes')).toBeLessThan(text.indexOf('## Environments and configuration'));
    expect(text).not.toMatch(/\n{3,}/);
  });

  it('names every preset of the catalog, with all its notes', () => {
    for (const preset of catalog.presets ?? []) {
      const text = readme(applyPreset(catalog, base(), preset.id).selection);
      expect(text, preset.id).toContain(`## Domain notes: ${preset.title.en}`);
      const section = text.slice(text.indexOf('## Domain notes'), text.indexOf('Recommended for this domain:'));
      expect(section.match(/^- /gm)?.length ?? 0, preset.id).toBe(preset.notes?.length ?? 0);
      // Markdown drops an unknown element.
      expect(section.replace(/`[^`]*`/g, ''), preset.id).not.toMatch(/<\/?[A-Za-z]/);
    }
  });

  it('shows the .runsettings element of the media notes as text', () => {
    expect(readme(applyPreset(catalog, base(), 'media').selection)).toContain("add &lt;IgnoreDefaultArgs>['--disable-component-update']&lt;/IgnoreDefaultArgs> to LaunchOptions");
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
