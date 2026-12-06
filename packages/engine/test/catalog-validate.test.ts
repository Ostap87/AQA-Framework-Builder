import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option, Starter, Step } from '../src/types.ts';
import { validateCatalog } from '../src/catalog-validate.ts';

const schemaDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java', 'schema');
const schemas = {
  option: JSON.parse(readFileSync(join(schemaDir, 'option.schema.json'), 'utf8')) as object,
  step: JSON.parse(readFileSync(join(schemaDir, 'step.schema.json'), 'utf8')) as object,
  starter: JSON.parse(readFileSync(join(schemaDir, 'starter.schema.json'), 'utf8')) as object,
};

const i18n = (s: string) => ({ en: s, uk: s });

function step(over: Partial<Step> = {}): Step {
  return { id: 'build', order: 1, title: i18n('Build'), select: 'single', required: true, ...over };
}

function option(over: Partial<Option> = {}): Option {
  return {
    id: 'java-21',
    step: 'build',
    name: 'Java 21',
    summary: i18n('summary'),
    details: i18n('details'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'GPL-2.0-only' },
    default: true,
    depth: 'full',
    module: 'root',
    versions: [{ label: 'current', version: '21', artifacts: [] }],
    verifiedAt: '2026-12-03',
    sourceUrls: ['https://example.com/java'],
    ...over,
  };
}

function catalog(over: Partial<Catalog> = {}): Catalog {
  return {
    catalogVersion: '1.0.0',
    language: 'java',
    steps: [step()],
    options: [option()],
    ...over,
  };
}

const messages = (c: Catalog) => validateCatalog(c, schemas).map((i) => i.message).join('\n');

describe('validateCatalog', () => {
  it('accepts a valid minimal catalog', () => {
    expect(validateCatalog(catalog(), schemas)).toEqual([]);
  });

  describe('step groups', () => {
    const groups = [{ id: 'A', title: i18n('Group A') }];

    it('accepts an option whose group is declared by its step', () => {
      expect(validateCatalog(catalog({ steps: [step({ groups })], options: [option({ group: 'A' })] }), schemas)).toEqual([]);
    });

    it('reports an option whose group is not declared by its step', () => {
      expect(messages(catalog({ steps: [step({ groups })], options: [option({ group: 'Z' })] }))).toContain(
        'option java-21: group Z is not declared by step build',
      );
      expect(messages(catalog({ options: [option({ group: 'Z' })] }))).toContain(
        'option java-21: group Z is not declared by step build',
      );
    });

    it('accepts a step without groups and an option without a group', () => {
      expect(validateCatalog(catalog(), schemas)).toEqual([]);
    });
  });

  it('reports an option missing summary.uk', () => {
    const o = option();
    delete (o.summary as Partial<Record<string, string>>).uk;
    const issues = validateCatalog(catalog({ options: [o] }), schemas);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]?.optionId).toBe('java-21');
    expect(issues.map((i) => i.message).join('\n')).toContain('summary');
  });

  it('reports an invalid step shape', () => {
    const bad = { ...step(), select: 'both' } as unknown as Step;
    const issues = validateCatalog(catalog({ steps: [bad] }), schemas);
    expect(issues.some((i) => i.stepId === 'build')).toBe(true);
  });

  it('reports unknown ids in constraints.options', () => {
    const o = option({
      constraints: [
        { type: 'conflictsWith', options: ['ghost-opt'], reason: i18n('r'), fixStep: 'build' },
      ],
    });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-opt');
  });

  it('accepts a warnWith constraint without fixStep', () => {
    const o = option({
      constraints: [{ type: 'warnWith', options: ['java-21'], reason: i18n('r') }],
    });
    expect(validateCatalog(catalog({ options: [o] }), schemas)).toEqual([]);
  });

  it('reports an unknown option referenced by warnWith', () => {
    const o = option({
      constraints: [{ type: 'warnWith', options: ['ghost-warn'], reason: i18n('r') }],
    });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-warn');
  });

  it('still requires fixStep for requiresAnyOf and conflictsWith', () => {
    for (const type of ['requiresAnyOf', 'conflictsWith'] as const) {
      const bad = { type, options: ['java-21'], reason: i18n('r') } as unknown as NonNullable<Option['constraints']>[number];
      expect(validateCatalog(catalog({ options: [option({ constraints: [bad] })] }), schemas).length, type).toBeGreaterThan(0);
    }
  });

  it('reports unknown ids in constraints.alternatives', () => {
    const o = option({
      constraints: [
        {
          type: 'requiresAnyOf',
          options: ['java-21'],
          reason: i18n('r'),
          fixStep: 'build',
          alternatives: ['ghost-alt'],
        },
      ],
    });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-alt');
  });

  it('reports unknown constraint fixStep', () => {
    const o = option({
      constraints: [
        { type: 'conflictsWith', options: ['java-21'], reason: i18n('r'), fixStep: 'ghost-step' },
      ],
    });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-step');
  });

  it('reports unknown ids in autoInclude', () => {
    const o = option({ autoInclude: ['ghost-auto'] });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-auto');
  });

  it('accepts a conditional autoInclude and reports unknown ids in option and ifSelected', () => {
    const ok = option({ autoInclude: [{ option: 'java-21', ifSelected: ['java-21'] }] });
    expect(validateCatalog(catalog({ options: [ok] }), schemas)).toEqual([]);
    const badTarget = option({ autoInclude: [{ option: 'ghost-target', ifSelected: ['java-21'] }] });
    expect(messages(catalog({ options: [badTarget] }))).toContain('ghost-target');
    const badCondition = option({ autoInclude: [{ option: 'java-21', ifSelected: ['ghost-cond'] }] });
    expect(messages(catalog({ options: [badCondition] }))).toContain('ghost-cond');
  });

  it('rejects a malformed conditional autoInclude (schema)', () => {
    const bad = option({ autoInclude: [{ option: 'java-21' }] as unknown as Option['autoInclude'] });
    expect(validateCatalog(catalog({ options: [bad] }), schemas).length).toBeGreaterThan(0);
  });

  it('accepts unlessSelected, reports its unknown ids, and requires at least one condition list', () => {
    const ok = option({ autoInclude: [{ option: 'java-21', unlessSelected: ['java-21'] }] });
    expect(validateCatalog(catalog({ options: [ok] }), schemas)).toEqual([]);
    const both = option({ autoInclude: [{ option: 'java-21', ifSelected: ['java-21'], unlessSelected: ['java-21'] }] });
    expect(validateCatalog(catalog({ options: [both] }), schemas)).toEqual([]);
    const ghost = option({ autoInclude: [{ option: 'java-21', unlessSelected: ['ghost-unless'] }] });
    expect(messages(catalog({ options: [ghost] }))).toContain('ghost-unless');
    const neither = option({ autoInclude: [{ option: 'java-21' }] as unknown as Option['autoInclude'] });
    expect(validateCatalog(catalog({ options: [neither] }), schemas).length).toBeGreaterThan(0);
    const empty = option({ autoInclude: [{ option: 'java-21', unlessSelected: [] }] });
    expect(validateCatalog(catalog({ options: [empty] }), schemas).length).toBeGreaterThan(0);
  });

  it('reports unknown ids in versions[].requiresAnyOf', () => {
    const o = option({
      versions: [{ label: 'current', version: '21', requiresAnyOf: ['ghost-req'], artifacts: [] }],
    });
    expect(messages(catalog({ options: [o] }))).toContain('ghost-req');
  });

  it('reports an option whose step is not in steps', () => {
    const o = option({ step: 'nowhere' });
    expect(messages(catalog({ options: [o] }))).toContain('nowhere');
  });

  it('reports duplicate option ids', () => {
    expect(messages(catalog({ options: [option(), option()] }))).toContain('Duplicate option id');
  });

  it('reports a single-select step with two default options', () => {
    const c = catalog({
      options: [option(), option({ id: 'java-17', name: 'Java 17', default: true })],
    });
    const issues = validateCatalog(c, schemas);
    expect(issues.some((i) => i.stepId === 'build' && /default/.test(i.message))).toBe(true);
  });

  it('reports a required step with no default among non-hidden options', () => {
    const c = catalog({
      options: [option({ default: false }), option({ id: 'java-17', default: true, status: 'hidden' })],
    });
    const issues = validateCatalog(c, schemas);
    expect(issues.some((i) => i.stepId === 'build' && /default/.test(i.message))).toBe(true);
  });

  it('reports empty sourceUrls', () => {
    expect(messages(catalog({ options: [option({ sourceUrls: [] })] }))).toContain('sourceUrls');
  });

  it('reports verifiedAt not in YYYY-MM-DD format', () => {
    expect(messages(catalog({ options: [option({ verifiedAt: '03.12.2026' })] }))).toContain(
      'verifiedAt',
    );
  });

  describe('one version per pinned coordinate', () => {
    const lib = (id: string, version: string, over: Record<string, unknown> = {}, label: 'current' | 'previous' = 'current') =>
      option({
        id,
        default: false,
        versions: [
          {
            label,
            version: '1.0.0',
            artifacts: [{ groupId: 'org.example', artifactId: 'pinned', version, scope: 'compile', managedOnly: true, ...over }],
          },
          ...(label === 'current' ? [] : [{ label: 'current' as const, version: '2.0.0', artifacts: [] }]),
        ],
      });

    it('reports a managedOnly pin with different versions in two options and names both options', () => {
      const text = messages(catalog({ options: [option(), lib('lib-a', '1.0.0'), lib('lib-b', '2.0.0')] }));
      expect(text).toContain('org.example:pinned');
      expect(text).toContain("'lib-a'");
      expect(text).toContain("'lib-b'");
    });

    it('reports a managedOnly pin that drifts in a non-current variant of another option', () => {
      const text = messages(catalog({ options: [option(), lib('lib-a', '1.0.0'), lib('lib-b', '2.0.0', {}, 'previous')] }));
      expect(text).toContain('org.example:pinned');
    });

    it('reports a pin and a direct dependency with different versions', () => {
      const text = messages(catalog({ options: [option(), lib('lib-a', '1.0.0'), lib('lib-b', '2.0.0', { managedOnly: false })] }));
      expect(text).toContain('org.example:pinned');
    });

    it('reports a pin with different scopes in two options', () => {
      const text = messages(catalog({ options: [option(), lib('lib-a', '1.0.0'), lib('lib-b', '1.0.0', { scope: 'test' })] }));
      expect(text).toContain('scope');
    });

    it('accepts the same pin with the same version in two options, and bomManaged requests without a version', () => {
      const c = catalog({
        options: [option(), lib('lib-a', '1.0.0'), lib('lib-b', '1.0.0'), lib('lib-c', '9.9.9', { managedOnly: false, bomManaged: true, version: undefined })],
      });
      expect(messages(c)).not.toContain('org.example:pinned');
    });
  });

  it('reports an option with no current version', () => {
    const o = option({ versions: [{ label: 'previous', version: '17', artifacts: [] }] });
    expect(messages(catalog({ options: [o] }))).toContain('current');
  });

  describe('starters (plan 3f)', () => {
    const starter = (over: Partial<Starter> = {}): Starter => ({
      id: 'lean',
      order: 1,
      title: i18n('Lean'),
      summary: i18n('Only Java'),
      harnessCombo: 'minimal-single',
      structure: 'single',
      choices: { build: ['java-21'] },
      ...over,
    });

    it('accepts a starter whose choices are options of their steps', () => {
      expect(validateCatalog(catalog({ starters: [starter()] }), schemas)).toEqual([]);
    });

    it('reports a duplicate id, an unknown step, an unknown option and an option in the wrong step', () => {
      const c = catalog({
        steps: [step(), step({ id: 'web', order: 2, select: 'multi', required: false })],
        starters: [starter(), starter({ choices: { nope: [], build: ['ghost'], web: ['java-21'] } })],
      });
      const text = messages(c);
      expect(text).toContain("Duplicate starter id 'lean'");
      expect(text).toContain("unknown step 'nope'");
      expect(text).toContain("unknown option 'ghost'");
      expect(text).toContain("option 'java-21' belongs to step 'build', not 'web'");
    });

    it('checks the starter schema', () => {
      const bad = { ...starter(), structure: 'flat', extra: true } as unknown as Starter;
      expect(messages(catalog({ starters: [bad] }))).toMatch(/starter lean .*(structure|additional)/);
    });
  });
});
