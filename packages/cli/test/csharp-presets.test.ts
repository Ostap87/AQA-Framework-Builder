import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';

// Plan 10i: the fourteen C# domain presets, as the "real java catalog domain presets" block of real-catalog.test.ts.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');

/** The recommendations of each preset in the plan's order (Java roles mapped to C# options). */
const RECOMMENDS: Record<string, string[]> = {
  medical: ['fhir', 'bogus', 'axe-playwright', 'axe-selenium', 'zap', 'nuget-audit', 'xray', 'testrail', 'hashicorp-vault'],
  'health-fitness': ['appium-android', 'appium-ios', 'restsharp', 'bogus', 'axe-playwright', 'axe-selenium'],
  finance: ['bouncy-castle', 'jwt', 'restsharp', 'nuget-audit', 'zap', 'hashicorp-vault'],
  insurance: ['data-excel', 'data-csv', 'pdfpig', 'soap', 'restsharp', 'bogus'],
  automotive: ['appium-android', 'mqtt', 'kafka', 'restsharp'],
  'sport-betting': ['websocket', 'kafka', 'k6', 'polly', 'restsharp'],
  ecommerce: ['axe-playwright', 'axe-selenium', 'k6', 'visual-comparator', 'bogus', 'mailpit', 'restsharp'],
  telecom: ['grpc', 'protobuf', 'kafka', 'snmp', 'k6', 'restsharp'],
  logistics: ['restsharp', 'kafka', 'rabbitmq', 'mqtt', 'appium-android', 'polly', 'data-csv'],
  edtech: ['axe-playwright', 'axe-selenium', 'k6', 'restsharp', 'jwt', 'visual-comparator'],
  government: [
    'axe-playwright',
    'axe-selenium',
    'zap',
    'nuget-audit',
    'pdfpig',
    'soap',
    'bouncy-castle',
    'jwt',
    'bogus',
    'restsharp',
  ],
  media: [
    'streaming-manifests',
    'k6',
    'visual-comparator',
    'firefox',
    'webkit',
    'axe-playwright',
    'axe-selenium',
    'appium-android',
    'restsharp',
  ],
  gaming: ['websocket', 'grpc', 'protobuf', 'k6', 'kafka', 'jwt', 'bogus', 'polly', 'restsharp'],
  travel: ['soap', 'pact', 'mailpit', 'pdfpig', 'k6', 'axe-playwright', 'axe-selenium', 'bogus', 'polly', 'restsharp'],
};

/** The choices without empty steps: C# combos list the base step keys even when empty. */
const nonEmpty = (choices: Record<string, string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(choices).filter(([, ids]) => ids.length > 0));

let cs: Catalog;
let java: Catalog;
beforeAll(async () => {
  cs = await loadCatalogFromDir(join(ROOT, 'catalog', 'csharp'));
  java = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
});

describe('C# domain presets (plan 10i)', () => {
  it('has the fourteen presets in the Java order with the Java titles and summaries', () => {
    const presets = cs.presets ?? [];
    expect(presets.map((p) => p.id)).toEqual(java.presets!.map((p) => p.id));
    expect(presets.map((p) => p.order)).toEqual(java.presets!.map((p) => p.order));
    for (const preset of presets) {
      const twin = java.presets!.find((p) => p.id === preset.id)!;
      expect(preset.title, preset.id).toEqual(twin.title);
      expect(preset.summary, preset.id).toEqual(twin.summary);
      expect(preset.recommends.map((r) => r.option), preset.id).toEqual(RECOMMENDS[preset.id]);
    }
  });

  it('each equals its harness combo: the preset applied to the default selection with the combo build and structure', () => {
    for (const preset of cs.presets ?? []) {
      expect(preset.harnessCombo, preset.id).toBe(`cs-preset-${preset.id}-single`);
      const combo = JSON.parse(readFileSync(join(COMBOS, `${preset.harnessCombo}.json`), 'utf8'));
      expect([combo.language, combo.structure, combo.preset], preset.id).toEqual(['csharp', 'single', preset.id]);
      const base = defaultSelection(cs, combo.project);
      const start = applyRequiredDefaults(cs, {
        ...base,
        language: 'csharp',
        structure: combo.structure,
        choices: { ...base.choices, build: combo.choices.build },
      } as Selection);
      expect(nonEmpty(applyPreset(cs, start, preset.id).selection.choices), preset.id).toEqual(nonEmpty(combo.choices));
      const selection = { language: 'csharp', project: combo.project, structure: 'single', choices: combo.choices, preset: preset.id };
      expect(validateSelection(cs, selection as Selection), preset.id).toEqual([]);
    }
  });

  it('writes Ukrainian texts without "??" and English texts without Java tools', () => {
    for (const preset of cs.presets ?? []) {
      const uk = [preset.title.uk, preset.summary.uk, ...preset.notes.map((n) => n.uk), ...preset.recommends.map((r) => r.reason.uk)].join(' ');
      expect(uk, preset.id).toMatch(/[Ѐ-ӿ]/);
      expect(uk, preset.id).not.toMatch(/\?\?/);
      // A Java-only tool is named only in parentheses that say so (the HL7 FHIR Validator, EU DSS).
      const en = [preset.summary.en, ...preset.notes.map((n) => n.en), ...preset.recommends.map((r) => r.reason.en)].join(' ');
      expect(en.replace(/\([^)]*\bJava\b[^)]*\)/g, ''), preset.id).not.toMatch(
        /\b(Java|JVM|JUnit|REST Assured|Awaitility|Gatling|Node\.js|TypeScript|pytest|GreenMail|PDFBox)\b/,
      );
    }
  });

  it('has the Appium options where Java has them, and names the SWIFT gap for finance', () => {
    for (const preset of cs.presets ?? []) {
      const appium = (p: { recommends: { option: string }[] }) => p.recommends.map((r) => r.option).filter((id) => id.startsWith('appium-'));
      expect(appium(preset), preset.id).toEqual(appium(java.presets!.find((p) => p.id === preset.id)!));
    }
    expect(cs.presets!.find((p) => p.id === 'finance')!.notes.map((n) => n.en).join(' ')).toMatch(/no SWIFT option/);
  });
});
