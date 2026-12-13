import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

const base = (): Selection => applyRequiredDefaults(catalog, defaultSelection(catalog, project));
const files = (selection: Selection) => generate(resolve(catalog, selection), templates, META);
const text = (selection: Selection, path: string): string => String(files(selection).get(path)!.content);

describe('Domain presets in the generated project (plan 3l)', () => {
  it('the catalog has the fourteen domain presets in order, each recommending existing options', () => {
    expect(catalog.presets?.map((p) => p.id)).toEqual([
      'medical',
      'health-fitness',
      'finance',
      'insurance',
      'automotive',
      'sport-betting',
      'ecommerce',
      'telecom',
      'logistics',
      'edtech',
      'government',
      'media',
      'gaming',
      'travel',
    ]);
    const ids = new Set(catalog.options.map((o) => o.id));
    for (const preset of catalog.presets ?? []) {
      expect(preset.harnessCombo).toBe(`preset-${preset.id}`);
      for (const r of preset.recommends) expect(ids.has(r.option), `${preset.id}: ${r.option}`).toBe(true);
    }
  });

  it('every preset applies to the default selection without validation issues and skips paid and restrictive options', () => {
    for (const preset of catalog.presets ?? []) {
      const result = applyPreset(catalog, base(), preset.id);
      expect(result.added.length, preset.id).toBeGreaterThan(0);
      expect(() => resolve(catalog, result.selection), preset.id).not.toThrow();
      for (const s of result.skipped) expect(['selected', 'paid', 'restrictive', 'disabled', 'breaks-selection'], `${preset.id}: ${s.option}`).toContain(s.why);
    }
    const medical = applyPreset(catalog, base(), 'medical');
    expect(medical.skipped).toEqual(expect.arrayContaining([
      { option: 'xray', why: 'paid' },
      { option: 'testrail', why: 'paid' },
      { option: 'hashicorp-vault', why: 'restrictive' },
    ]));
  });

  it('README gets a Domain notes section with the notes and the recommendations, marking those not selected', () => {
    const selection = applyPreset(catalog, base(), 'finance').selection;
    const readme = text(selection, 'README.md');
    expect(readme).toContain('## Domain notes: Finance / Banking / FinTech');
    expect(readme).toContain('jPOS');
    expect(readme).toMatch(/- Prowide Core \(SWIFT MT\)[^\n]*: Build and parse SWIFT MT payment messages/);
    expect(readme).toMatch(/- HashiCorp Vault[^\n]*\(not selected\)/);
    expect(readme.indexOf('## Domain notes')).toBeGreaterThan(readme.indexOf('## Technology stack'));
    expect(readme.indexOf('## Domain notes')).toBeLessThan(readme.indexOf('## Environments and configuration'));
  });

  it('the plan 3m presets cite their sources and pre-select only free options (plan 3m, R-P10)', () => {
    for (const id of ['government', 'media', 'gaming', 'travel']) {
      const preset = catalog.presets!.find((p) => p.id === id)!;
      expect(preset.verifiedAt, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(preset.sourceUrls?.length, id).toBeGreaterThan(0);
      const result = applyPreset(catalog, base(), id);
      for (const added of result.added) {
        expect(catalog.options.find((o) => o.id === added)?.pricing.model, `${id}: ${added}`).not.toBe('paid');
      }
    }
    const media = applyPreset(catalog, base(), 'media').selection;
    expect(media.choices.protocols).toContain('streaming-manifests');
    const readme = text(media, 'README.md');
    expect(readme).toContain('## Domain notes: Media / Streaming');
    expect(readme).toMatch(/- Streaming manifests[^\n]*: /);
    expect(readme).toContain('Widevine');
  });

  it('Generic (no preset) has no Domain notes and stamps the selection exactly as before', () => {
    const readme = text(base(), 'README.md');
    expect(readme).not.toContain('## Domain notes');
    const stamp = JSON.parse(text(base(), 'framework-builder.json'));
    expect(Object.keys(stamp.selection)).toEqual(['project', 'structure', 'choices']);
  });

  it('stamps the preset in framework-builder.json in a fixed key order', () => {
    const applied = applyPreset(catalog, base(), 'telecom').selection;
    const shuffled: Selection = { preset: applied.preset, choices: applied.choices, structure: applied.structure, project: applied.project };
    const stamp = text(shuffled, 'framework-builder.json');
    expect(stamp).toBe(text(applied, 'framework-builder.json'));
    expect(Object.keys(JSON.parse(stamp).selection)).toEqual(['project', 'structure', 'choices', 'preset']);
    expect(JSON.parse(stamp).selection.preset).toBe('telecom');
  });

  it('a preset only labels the domain: the same choices without it generate the same code', () => {
    const applied = applyPreset(catalog, base(), 'telecom').selection;
    const { preset: _preset, ...plain } = applied;
    const a = files(applied);
    const b = files(plain);
    const differing = [...a.keys()].filter((p) => String(a.get(p)!.content) !== String(b.get(p)?.content));
    expect(differing.sort()).toEqual(['README.md', 'framework-builder.json']);
  });
});
