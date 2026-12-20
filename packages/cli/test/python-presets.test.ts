import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';

// Plan 9i N1: the fourteen Python domain presets, as the "real java catalog domain presets" block of real-catalog.test.ts.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');

/** The recommendations of each preset in the plan's order (Java roles mapped to Python options, R-P500). */
const RECOMMENDS: Record<string, string[]> = {
  medical: ['fhir', 'faker', 'axe-playwright', 'axe-selenium', 'zap', 'pip-audit', 'xray', 'testrail', 'hashicorp-vault'],
  'health-fitness': ['playwright-request', 'faker', 'axe-playwright', 'axe-selenium'],
  finance: ['cryptography', 'joserfc', 'playwright-request', 'pip-audit', 'zap', 'hashicorp-vault'],
  insurance: ['data-excel', 'data-csv', 'pypdf', 'soap', 'playwright-request', 'faker'],
  automotive: ['mqtt', 'kafka', 'playwright-request'],
  'sport-betting': ['websockets', 'kafka', 'locust', 'tenacity', 'playwright-request'],
  ecommerce: ['axe-playwright', 'axe-selenium', 'locust', 'visual-comparator', 'faker', 'mailpit', 'playwright-request'],
  telecom: ['grpc', 'protobuf', 'kafka', 'snmp', 'locust', 'playwright-request'],
  logistics: ['playwright-request', 'kafka', 'rabbitmq', 'mqtt', 'tenacity', 'data-csv'],
  edtech: ['axe-playwright', 'axe-selenium', 'locust', 'playwright-request', 'joserfc', 'visual-comparator'],
  government: [
    'axe-playwright',
    'axe-selenium',
    'zap',
    'pip-audit',
    'pypdf',
    'soap',
    'cryptography',
    'joserfc',
    'faker',
    'playwright-request',
  ],
  media: [
    'streaming-manifests',
    'locust',
    'visual-comparator',
    'firefox',
    'webkit',
    'axe-playwright',
    'axe-selenium',
    'playwright-request',
  ],
  gaming: ['websockets', 'grpc', 'protobuf', 'locust', 'kafka', 'joserfc', 'faker', 'tenacity', 'playwright-request'],
  travel: [
    'soap',
    'pact',
    'mailpit',
    'pypdf',
    'locust',
    'axe-playwright',
    'axe-selenium',
    'faker',
    'tenacity',
    'playwright-request',
  ],
};

/** The choices without empty steps: Python combos list the base step keys even when empty. */
const nonEmpty = (choices: Record<string, string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(choices).filter(([, ids]) => ids.length > 0));

/** Presets whose Java summary promises mobile automation; TypeScript rewrites it, and so does Python (R-P514). */
const SUMMARY_REWRITES = ['health-fitness'];

let py: Catalog;
let java: Catalog;
let ts: Catalog;
beforeAll(async () => {
  py = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  java = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
  ts = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
});

describe('Python domain presets (plan 9i N1)', () => {
  it('has the fourteen presets in the Java order with the Java titles and summaries', () => {
    const presets = py.presets ?? [];
    expect(presets.map((p) => p.id)).toEqual(java.presets!.map((p) => p.id));
    expect(presets.map((p) => p.order)).toEqual(java.presets!.map((p) => p.order));
    for (const preset of presets) {
      const twin = java.presets!.find((p) => p.id === preset.id)!;
      expect(preset.title, preset.id).toEqual(twin.title);
      if (!SUMMARY_REWRITES.includes(preset.id)) expect(preset.summary, preset.id).toEqual(twin.summary);
      expect(preset.recommends.map((r) => r.option), preset.id).toEqual(RECOMMENDS[preset.id]);
    }
  });

  it('rewrites the summaries TypeScript rewrites: no mobile automation, the mobile app needs a separate suite', () => {
    const rewrittenInTs = ts.presets!.filter((p) => {
      const twin = java.presets!.find((j) => j.id === p.id)!;
      return JSON.stringify(p.summary) !== JSON.stringify(twin.summary);
    });
    expect(rewrittenInTs.map((p) => p.id)).toEqual(SUMMARY_REWRITES);
    for (const id of SUMMARY_REWRITES) {
      const { summary } = py.presets!.find((p) => p.id === id)!;
      expect(summary.en, id).not.toMatch(/mobile automation/i);
      expect(summary.uk, id).not.toMatch(/мобільна автоматизація/i);
      expect(summary.en, id).toMatch(/the mobile app needs a separate suite\.$/);
      expect(summary.uk, id).toMatch(/мобільний застосунок потребує окремого набору тестів\.$/);
    }
  });

  it('each equals its harness combo: the preset applied to the default selection with the combo build and structure', () => {
    for (const preset of py.presets ?? []) {
      expect(preset.harnessCombo, preset.id).toBe(`py-preset-${preset.id}-single`);
      const combo = JSON.parse(readFileSync(join(COMBOS, `${preset.harnessCombo}.json`), 'utf8'));
      expect([combo.language, combo.structure, combo.preset], preset.id).toEqual(['python', 'single', preset.id]);
      const base = defaultSelection(py, combo.project);
      const start = applyRequiredDefaults(py, {
        ...base,
        language: 'python',
        structure: combo.structure,
        choices: { ...base.choices, build: combo.choices.build },
      } as Selection);
      expect(nonEmpty(applyPreset(py, start, preset.id).selection.choices), preset.id).toEqual(nonEmpty(combo.choices));
      const selection = { language: 'python', project: combo.project, structure: 'single', choices: combo.choices, preset: preset.id };
      expect(validateSelection(py, selection as Selection), preset.id).toEqual([]);
    }
  });

  it('writes Ukrainian texts without "??" and English texts without Java tools', () => {
    for (const preset of py.presets ?? []) {
      const uk = [preset.title.uk, preset.summary.uk, ...preset.notes.map((n) => n.uk), ...preset.recommends.map((r) => r.reason.uk)].join(' ');
      expect(uk, preset.id).toMatch(/[Ѐ-ӿ]/);
      expect(uk, preset.id).not.toMatch(/\?\?/);
      // A Java-only tool is named only in parentheses that say so (the HL7 FHIR Validator, EU DSS).
      const en = [preset.summary.en, ...preset.notes.map((n) => n.en), ...preset.recommends.map((r) => r.reason.en)].join(' ');
      expect(en.replace(/\([^)]*\bJava\b[^)]*\)/g, ''), preset.id).not.toMatch(
        /\b(Java|JVM|JUnit|REST Assured|Awaitility|Gatling|Node\.js|TypeScript|Bouncy Castle|GreenMail|PDFBox)\b/,
      );
    }
  });

  it('names a mobile gap where the Java preset recommends Appium, and the SWIFT gap for finance', () => {
    for (const preset of py.presets ?? []) {
      const twin = java.presets!.find((p) => p.id === preset.id)!;
      const notes = preset.notes.map((n) => n.en).join(' ');
      if (twin.recommends.some((r) => r.option.startsWith('appium-'))) expect(notes, preset.id).toMatch(/Appium[^.]*not part of the Python catalog/);
    }
    expect(py.presets!.find((p) => p.id === 'finance')!.notes.map((n) => n.en).join(' ')).toMatch(/no SWIFT option/);
  });
});
