import { describe, expect, it } from 'vitest';
import type { Catalog, Option, Preset, ProjectInfo, Selection, Step } from '../src/types.ts';
import { validateSelection } from '../src/evaluate.ts';
import { applyPreset, findPreset } from '../src/preset.ts';

const i18n = (s: string) => ({ en: s, uk: s });

const project: ProjectInfo = {
  name: 'Demo',
  artifactId: 'demo',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'demo',
  environments: ['dev'],
  includeExamples: true,
};

function opt(id: string, step: string, over: Partial<Option> = {}): Option {
  return {
    id,
    step,
    name: id,
    summary: i18n('s'),
    details: i18n('d'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'root',
    versions: [{ label: 'current', version: '1', artifacts: [] }],
    verifiedAt: '2026-01-01',
    sourceUrls: [],
    ...over,
  };
}

const steps: Step[] = [
  { id: 'build', order: 1, title: i18n('Build'), select: 'single', required: true },
  { id: 'web', order: 2, title: i18n('Web'), select: 'single', required: false },
  { id: 'tools', order: 3, title: i18n('Tools'), select: 'multi', required: false },
];

const rec = (option: string, over: Partial<Preset['recommends'][number]> = {}) => ({ option, reason: i18n(`why ${option}`), ...over });

const preset = (id: string, recommends: Preset['recommends']): Preset => ({
  id,
  order: 1,
  title: i18n(id),
  summary: i18n(`${id} summary`),
  notes: [],
  recommends,
  harnessCombo: `preset-${id}`,
});

const catalog: Catalog = {
  catalogVersion: 'test',
  language: 'java',
  steps,
  options: [
    opt('java-21', 'build', { default: true }),
    opt('selenium', 'web'),
    opt('playwright', 'web'),
    opt('a11y-selenium', 'tools', {
      constraints: [{ type: 'requiresAnyOf', options: ['selenium'], reason: i18n('needs Selenium'), fixStep: 'web' }],
    }),
    opt('zap', 'tools'),
    opt('fhir', 'tools'),
    opt('tms-paid', 'tools', { pricing: { model: 'paid' } }),
    opt('vault', 'tools', { license: { spdx: 'BUSL-1.1', restrictive: true } }),
    opt('old', 'tools', { status: 'hidden' }),
    opt('json-a', 'tools', {
      constraints: [{ type: 'conflictsWith', options: ['json-b'], reason: i18n('one JSON library'), fixStep: 'tools' }],
    }),
    opt('json-b', 'tools', {
      constraints: [{ type: 'conflictsWith', options: ['json-a'], reason: i18n('one JSON library'), fixStep: 'tools' }],
    }),
    opt('addon', 'tools', {
      constraints: [{ type: 'requiresAnyOf', options: ['zap'], reason: i18n('needs ZAP'), fixStep: 'tools' }],
    }),
  ],
  presets: [
    preset('medical', [
      rec('fhir'),
      rec('playwright'),
      rec('a11y-selenium'),
      rec('zap'),
      rec('tms-paid'),
      rec('vault'),
      rec('old'),
      rec('ghost'),
    ]),
    preset('finance', [rec('json-b'), rec('zap'), rec('fhir', { preselect: false })]),
    preset('chain', [rec('addon'), rec('zap')]),
    preset('roles', [rec('zap', { unlessSelected: ['json-a', 'selenium'] }), rec('fhir')]),
  ],
};

const base = (choices: Selection['choices'] = { build: ['java-21'] }): Selection => ({ project, structure: 'single', choices });

describe('applyPreset (plan 3l)', () => {
  it('adds the recommended options that are available and records the domain', () => {
    const result = applyPreset(catalog, base(), 'medical');

    expect(result.selection.preset).toBe('medical');
    expect(result.added).toEqual(['fhir', 'playwright', 'zap']);
    expect(result.selection.choices).toEqual({ build: ['java-21'], tools: ['fhir', 'zap'], web: ['playwright'] });
    expect(validateSelection(catalog, result.selection)).toEqual([]);
  });

  it('skips unknown, hidden, paid, restrictive and disabled options with the reason', () => {
    const { skipped } = applyPreset(catalog, base(), 'medical');

    expect(skipped).toEqual([
      { option: 'a11y-selenium', why: 'disabled' },
      { option: 'tms-paid', why: 'paid' },
      { option: 'vault', why: 'restrictive' },
      { option: 'old', why: 'hidden' },
      { option: 'ghost', why: 'unknown' },
    ]);
  });

  it('never replaces the choice of a single-select step and keeps what is already selected', () => {
    const result = applyPreset(catalog, base({ build: ['java-21'], web: ['selenium'], tools: ['zap'] }), 'medical');

    expect(result.selection.choices).toEqual({ build: ['java-21'], web: ['selenium'], tools: ['zap', 'fhir', 'a11y-selenium'] });
    expect(result.added).toEqual(['fhir', 'a11y-selenium']);
    expect(result.skipped).toContainEqual({ option: 'playwright', why: 'step-taken' });
    expect(result.skipped).toContainEqual({ option: 'zap', why: 'selected' });
  });

  it('does not add an option that conflicts with a choice of the user, and honours preselect: false', () => {
    const result = applyPreset(catalog, base({ build: ['java-21'], tools: ['json-a'] }), 'finance');

    expect(result.selection.choices['tools']).toEqual(['json-a', 'zap']);
    expect(result.skipped).toEqual([
      { option: 'json-b', why: 'disabled' },
      { option: 'fhir', why: 'not-preselected' },
    ]);
  });

  it('skips an option whose role a selected option already fills (unlessSelected), in any step', () => {
    const filled: Selection['choices'][] = [
      { build: ['java-21'], tools: ['json-a'] },
      { build: ['java-21'], web: ['selenium'] },
    ];
    for (const choices of filled) {
      const result = applyPreset(catalog, base(choices), 'roles');

      expect(result.added).toEqual(['fhir']);
      expect(result.skipped).toEqual([{ option: 'zap', why: 'role-filled' }]);
    }
    expect(applyPreset(catalog, base(), 'roles').added).toEqual(['zap', 'fhir']);
  });

  it('adds in recommendation order, so an add-on listed before its base is skipped', () => {
    expect(applyPreset(catalog, base(), 'chain').added).toEqual(['zap']);
  });

  it('withdraws the options the previous preset added when switching domains, and Generic removes the label', () => {
    const medical = applyPreset(catalog, base(), 'medical');
    const finance = applyPreset(catalog, medical.selection, 'finance', medical.added);

    expect(finance.withdrawn).toEqual(['zap', 'playwright', 'fhir']);
    expect(finance.selection.preset).toBe('finance');
    expect(finance.selection.choices).toEqual({ build: ['java-21'], tools: ['json-b', 'zap'] });

    const generic = applyPreset(catalog, finance.selection, null, finance.added);
    // Withdrawing the last option of a step drops the step key, so the round trip gives back the original selection.
    expect(generic.selection).toEqual(base());
    expect('preset' in generic.selection).toBe(false);
  });

  it('keeps a withdrawn option another selected option needs', () => {
    const chain = applyPreset(catalog, base(), 'chain');
    const withAddon = { ...chain.selection, choices: { ...chain.selection.choices, tools: ['zap', 'addon'] } };

    const generic = applyPreset(catalog, withAddon, null, chain.added);

    expect(generic.withdrawn).toEqual([]);
    expect(generic.selection.choices['tools']).toEqual(['zap', 'addon']);
  });

  it('withdraws only options that are still selected', () => {
    const generic = applyPreset(catalog, base({ build: ['java-21'], tools: ['zap'] }), null, ['fhir', 'zap']);

    expect(generic.withdrawn).toEqual(['zap']);
    expect('tools' in generic.selection.choices).toBe(false);
  });

  it('throws for an unknown preset id', () => {
    expect(() => applyPreset(catalog, base(), 'nope')).toThrow(/Unknown domain preset "nope"/);
  });

  it('finds a preset by id', () => {
    expect(findPreset(catalog, 'finance')?.title.en).toBe('finance');
    expect(findPreset(catalog, 'nope')).toBeUndefined();
    expect(findPreset({ ...catalog, presets: undefined }, 'finance')).toBeUndefined();
  });
});

describe('validateSelection with a preset (plan 3l)', () => {
  it('accepts a known preset and no preset (Generic)', () => {
    expect(validateSelection(catalog, { ...base(), preset: 'medical' })).toEqual([]);
    expect(validateSelection(catalog, base())).toEqual([]);
  });

  it('reports an unknown preset', () => {
    const issues = validateSelection(catalog, { ...base(), preset: 'nope' });

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'UNKNOWN_PRESET', stepId: 'preset' });
    expect(issues[0]?.reasons?.[0]?.en).toContain('nope');
  });
});
