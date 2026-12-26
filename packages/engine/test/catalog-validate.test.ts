import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option, Preset, Starter, Step } from '../src/types.ts';
import { validateCatalog } from '../src/catalog-validate.ts';

const schemaDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java', 'schema');
const schemas = {
  option: JSON.parse(readFileSync(join(schemaDir, 'option.schema.json'), 'utf8')) as object,
  step: JSON.parse(readFileSync(join(schemaDir, 'step.schema.json'), 'utf8')) as object,
  starter: JSON.parse(readFileSync(join(schemaDir, 'starter.schema.json'), 'utf8')) as object,
  preset: JSON.parse(readFileSync(join(schemaDir, 'preset.schema.json'), 'utf8')) as object,
  metrics: JSON.parse(readFileSync(join(schemaDir, 'metrics.schema.json'), 'utf8')) as object,
  buildTime: JSON.parse(readFileSync(join(schemaDir, 'build-time.schema.json'), 'utf8')) as object,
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

  it('accepts a two-part PEP 440 version for Poetry and pip only (plan 9b)', () => {
    const named = (packageManager: string) =>
      catalog({
        language: /^(pnpm|yarn)@/.test(packageManager) ? 'typescript' : 'python',
        options: [option({ versions: [{ label: 'current', version: '1', artifacts: [], packageManager }] })],
      });
    for (const spec of ['pip@27.0', 'poetry@2.6', 'pip@26.3.1', 'uv@0.13.15', 'pnpm@12.29.0']) expect(messages(named(spec)), spec).toBe('');
    for (const spec of ['uv@0.13', 'pnpm@12.29', 'pip@27', 'pip@27.0.1.2']) expect(messages(named(spec)), spec).toMatch(/packageManager|pattern/);
  });

  it('reports roadmap promises in option and step texts (audit P1-6)', () => {
    const issues = validateCatalog(
      catalog({
        steps: [step({ learn: { en: 'Build tools', uk: 'Інші інструменти заплановано на потім.' } })],
        options: [option({ details: { en: 'When not: Gradle is planned for later releases.', uk: 'details' } })],
      }),
      schemas,
    );
    expect(issues.map((i) => [i.optionId ?? i.stepId, i.pointer])).toEqual([
      ['java-21', '/details/en'],
      ['build', '/learn/uk'],
    ]);
    expect(issues[0]?.message).toContain('roadmap promise');
  });

  it('reports roadmap promises across line breaks, double spaces, NBSP and Ukrainian word forms (audit P1-6, QA F4)', () => {
    const flagged = [
      'Gradle is planned for\nlater.',
      'Gradle is planned  for a later release.',
      'Gradle is planned\u00a0for future releases.',
      'Gradle support is coming soon.',
      'Gradle will be added later.',
      'Інші раннери заплановані на потім.',
      'Gradle запланований\nна потім.',
      'Gradle заплановано в наступних версіях.',
      'Gradle буде додано пізніше.',
      'Gradle arrives in step 18 (a later release).',
      'Gradle ships in the next version.',
      'Gradle з’явиться у наступному випуску.',
      'Gradle is planned for an upcoming release.',
      'Gradle will be supported soon.',
      'Gradle is offered in an upcoming release.',
      'Інші раннери будуть додані пізніше.',
      'Gradle буде додано згодом.',
      "Gradle з'явиться незабаром.",
      'У майбутніх версіях додамо Gradle.',
      'Gradle (у наступному релізі).',
    ];
    for (const text of flagged) {
      const issues = validateCatalog(catalog({ options: [option({ details: { en: text, uk: 'details' } })] }), schemas);
      expect(issues.map((i) => i.pointer), text).toEqual(['/details/en']);
    }
    const clean = [
      'The test plan is planned for each sprint.',
      'Results come back soon after the run.',
      'Заплановані запуски виконує CI щоночі.',
      'Пізніше можна додати власні кроки.',
      'A later rule wins over an earlier one.',
      'Use any later version of the licence.',
      'Наступний крок налаштовує CI.',
      // QA-2 Q1: ordinary upgrade wording about other products' releases.
      'Use a later version of Java if you need it.',
      'Requires the next version of Playwright.',
      'When the next release of Node ships, run fb upgrade.',
      'Pin the version: a future release may break tests.',
      'The old API is removed in a future release of Selenium.',
      'У наступному випуску Playwright змінився API — fb upgrade це врахує.',
      'У майбутніх версіях Java API може змінитися.',
      'Звіт згодом можна відкрити в браузері.',
    ];
    for (const text of clean) {
      expect(validateCatalog(catalog({ options: [option({ details: { en: text, uk: 'details' } })] }), schemas), text).toEqual([]);
    }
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

  it('accepts a step learn text and reports one with an empty language (plan 5d)', () => {
    expect(validateCatalog(catalog({ steps: [step({ learn: i18n('What a build is') })] }), schemas)).toEqual([]);
    const issues = validateCatalog(catalog({ steps: [step({ learn: { en: 'What a build is', uk: '' } })] }), schemas);
    expect(issues.some((i) => i.stepId === 'build' && i.pointer?.startsWith('/learn'))).toBe(true);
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

  it('reports a followsVariant Gradle plugin whose version is not the variant version (plan 6b)', () => {
    const o = (version: string) =>
      option({
        versions: [{ label: 'current', version: '5.0.0', gradlePlugins: [{ id: 'org.bdd.gradle', version, followsVariant: true }], artifacts: [] }],
      });
    expect(messages(catalog({ options: [o('5.0.0')] }))).toBe('');
    expect(messages(catalog({ options: [o('4.9.0')] }))).toContain('org.bdd.gradle follows the variant version 5.0.0 but has version 4.9.0');
  });

  describe('textsWith (plan 6c)', () => {
    const tool = step({ id: 'tool', order: 0, required: false });
    const multi = step({ id: 'extras', order: 2, select: 'multi', required: false, groups: [{ id: 'checks', title: i18n('Checks') }] });
    const gradle = option({ id: 'gradle', step: 'tool', name: 'Gradle', default: false, versions: [{ label: 'current', version: '9.9.4', artifacts: [] }] });
    const ant = option({ id: 'ant', step: 'tool', name: 'Ant', default: false, versions: [{ label: 'current', version: '1.10', artifacts: [] }] });
    const addon = option({ id: 'addon', step: 'extras', name: 'Addon', default: false, group: 'checks' });
    const scanner = (over: Partial<Option> = {}) =>
      option({
        id: 'scanner',
        step: 'extras',
        name: 'Scanner',
        default: false,
        group: 'checks',
        versions: [
          { label: 'current', version: '5.9.0', gradlePlugins: [{ id: 'org.scan', version: '7.6.0' }], artifacts: [] },
          { label: 'previous', version: '5.8.0', gradlePlugins: [{ id: 'org.scan', version: '7.5.0' }], artifacts: [] },
        ],
        ...over,
      });
    const texts = (over: Record<string, unknown> = {}) =>
      ({ gradle: { name: 'Scanner (Gradle)', summary: i18n('org.scan {gradlePlugin:org.scan}'), version: '{gradlePlugin:org.scan}', ...over } }) as Option['textsWith'];
    const check = (options: Option[], steps: Step[] = [step(), tool, multi]) => messages(catalog({ steps, options: [option(), gradle, ant, addon, ...options] }));

    it('accepts option, constraint and step overrides keyed by an option of a single-select step', () => {
      const o = scanner({
        textsWith: { ...texts(), ant: { summary: i18n('Ant') } },
        constraints: [{ type: 'warnWith', options: ['addon'], reason: i18n('r'), textsWith: { gradle: { reason: i18n('r {gradlePlugin:org.scan}') } } }],
      });
      const s = { ...multi, textsWith: { gradle: { learn: i18n('learn'), groups: { checks: i18n('Checks (gradlew check)') } } } };
      expect(check([o], [step(), tool, s])).toBe('');
    });

    it('rejects an unknown field, an empty override and a text without uk (schema)', () => {
      expect(check([scanner({ textsWith: texts({ ghost: 'x' }) })])).toMatch(/textsWith\/gradle.*additional properties/);
      expect(check([scanner({ textsWith: { gradle: {} } as Option['textsWith'] })])).toMatch(/textsWith\/gradle/);
      expect(check([scanner({ textsWith: texts({ details: { en: 'x' } }) })])).toMatch(/textsWith\/gradle\/details/);
    });

    it('reports a key that is not an option, an option of a multi-select step, or keys of different steps', () => {
      expect(check([scanner({ textsWith: { ghost: { summary: i18n('x') } } })])).toContain("textsWith references unknown option 'ghost'");
      expect(check([scanner({ textsWith: { addon: { summary: i18n('x') } } })])).toContain("textsWith key 'addon' is not an option of a single-select step");
      expect(check([scanner({ textsWith: { gradle: { summary: i18n('x') }, 'java-21': { summary: i18n('y') } } })])).toContain(
        'textsWith keys must be options of one step',
      );
    });

    it('reports a token that does not resolve in every variant, a malformed token and a version that is not one token', () => {
      const partial = scanner({
        textsWith: texts(),
        versions: [
          { label: 'current', version: '5.9.0', gradlePlugins: [{ id: 'org.scan', version: '7.6.0' }], artifacts: [] },
          { label: 'previous', version: '5.8.0', gradlePlugins: [{ id: 'org.scan' }], artifacts: [] },
        ],
      });
      expect(check([partial])).toContain('{gradlePlugin:org.scan} does not resolve in variant previous');
      expect(check([scanner({ textsWith: texts({ details: i18n('see {gradlePlugin org.scan}') }) })])).toContain('malformed token');
      expect(check([scanner({ textsWith: texts({ version: 'v{gradlePlugin:org.scan}' }) })])).toContain("textsWith version must be 'n/a' or one {gradlePlugin:<id>} token");
      expect(check([scanner({ textsWith: texts({ version: 'n/a' }) })])).toBe('');
    });

    it('reports an unknown group id and a token in a step text', () => {
      const s = (over: object) => ({ ...multi, textsWith: { gradle: over } }) as Step;
      expect(check([], [step(), tool, s({ groups: { ghost: i18n('x') } })])).toContain("textsWith group 'ghost' is not declared by step extras");
      expect(check([], [step(), tool, s({ learn: i18n('{gradlePlugin:org.scan}') })])).toContain('tokens are allowed in option texts only');
      expect(check([], [step(), tool, s({ learn: i18n('x') })])).toBe('');
    });
  });

  it('reports unknown ids in a conditional exclusion (ifSelected) and accepts known ones', () => {
    const artifact = (ifSelected: string[]) => ({
      groupId: 'g',
      artifactId: 'a',
      exclusions: [{ groupId: 'x', artifactId: 'y', ifSelected }],
    });
    const ghost = option({ versions: [{ label: 'current', version: '21', artifacts: [artifact(['ghost-exclusion'])] }] });
    expect(messages(catalog({ options: [ghost] }))).toContain('ghost-exclusion');
    const ok = option({ versions: [{ label: 'current', version: '21', artifacts: [artifact(['java-21'])] }] });
    expect(validateCatalog(catalog({ options: [ok] }), schemas)).toEqual([]);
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

  describe('always-included items (appliesWhen)', () => {
    const item = (anyOf: string[]) => ({ id: 'base-page', title: i18n('Base Page'), summary: i18n('x'), appliesWhen: { anyOf } });

    it('accepts appliesWhen options of the catalog and reports an unknown one', () => {
      expect(validateCatalog(catalog({ steps: [step({ defaults: [item(['java-21'])] })] }), schemas)).toEqual([]);

      expect(validateCatalog(catalog({ steps: [step({ defaults: [item(['ghost'])] })] }), schemas)).toEqual([
        expect.objectContaining({
          message: "always-included item 'base-page': unknown option 'ghost' in appliesWhen",
          entity: 'step',
          entityId: 'build',
          pointer: '/defaults/0/appliesWhen/anyOf/0',
        }),
      ]);
    });

    it('reports a min above the anyOf options and an examples option outside anyOf', () => {
      const bad = { ...item(['java-21']), appliesWhen: { anyOf: ['java-21'], min: 2, examples: ['java-17'] } };
      expect(validateCatalog(catalog({ steps: [step({ defaults: [bad] })] }), schemas)).toEqual([
        expect.objectContaining({
          message: "always-included item 'base-page': appliesWhen min 2 exceeds its 1 anyOf options",
          pointer: '/defaults/0/appliesWhen/min',
        }),
        expect.objectContaining({
          message: "always-included item 'base-page': examples option 'java-17' is not in its appliesWhen anyOf",
          pointer: '/defaults/0/appliesWhen/examples/0',
        }),
      ]);
    });

    it('reports an unknown noneOf option and one that is also in anyOf', () => {
      const bad = { ...item(['java-21']), appliesWhen: { anyOf: ['java-21'], noneOf: ['java-8', 'java-21'] } };
      expect(validateCatalog(catalog({ steps: [step({ defaults: [bad] })] }), schemas)).toEqual([
        expect.objectContaining({
          message: "always-included item 'base-page': unknown option 'java-8' in appliesWhen noneOf",
          pointer: '/defaults/0/appliesWhen/noneOf/0',
        }),
        expect.objectContaining({
          message: "always-included item 'base-page': option 'java-21' is in both anyOf and noneOf",
          pointer: '/defaults/0/appliesWhen/noneOf/1',
        }),
      ]);
    });

    it('checks the appliesWhen schema', () => {
      const bad = { id: 'base-page', title: i18n('Base Page'), summary: i18n('x'), appliesWhen: { allOf: ['java-21'] } };
      expect(messages(catalog({ steps: [step({ defaults: [bad as never] })] }))).toMatch(/appliesWhen|additional/);
    });
  });

  describe('implicit default of a step (plan y4b)', () => {
    const implicitDefault = { title: i18n('Maven'), summary: i18n('x'), license: { spdx: 'Apache-2.0' }, docsUrl: 'https://example.com/docs' };
    const optional = (over: Partial<Step> = {}) => step({ id: 'tool', order: 2, required: false, implicitDefault, ...over });
    const other = (over: Partial<Option> = {}) => option({ id: 'gradle', step: 'tool', default: false, ...over });
    const issuesOf = (s: Step, o: Option = other()) =>
      validateCatalog(catalog({ steps: [step(), s], options: [option(), o] }), schemas);

    it('accepts one on an optional single-select step, also next to a hidden default option', () => {
      expect(issuesOf(optional())).toEqual([]);
      expect(issuesOf(optional(), other({ status: 'hidden', default: true }))).toEqual([]);
    });

    it('reports one on a multi-select step', () => {
      expect(issuesOf(optional({ select: 'multi' }))).toEqual([
        expect.objectContaining({
          stepId: 'tool',
          message: 'implicitDefault needs a single-select step',
          entity: 'step',
          entityId: 'tool',
          pointer: '/implicitDefault',
        }),
      ]);
    });

    it('reports one on a required step', () => {
      expect(issuesOf(optional({ required: true })).map((i) => i.message)).toContain(
        'implicitDefault needs an optional step: a required step always has a chosen option',
      );
    });

    it('reports one that competes with a pre-selected option', () => {
      expect(issuesOf(optional(), other({ default: true }))).toEqual([
        expect.objectContaining({
          message: 'implicitDefault competes with the default option gradle',
          entityId: 'tool',
          pointer: '/implicitDefault',
        }),
      ]);
    });

    it.each(['title', 'summary', 'license', 'docsUrl'] as const)('the schema requires %s', (field) => {
      const { [field]: _removed, ...rest } = implicitDefault;
      expect(messages(catalog({ steps: [step(), optional({ implicitDefault: rest as never })], options: [option(), other()] }))).toContain(
        `must have required property '${field}'`,
      );
    });

    it('the schema rejects an unknown key, a text without uk and a link that is not https', () => {
      const pointers = (over: object) => issuesOf(optional({ implicitDefault: { ...implicitDefault, ...over } as never })).map((i) => i.pointer);
      expect(pointers({ id: 'maven' })).not.toEqual([]);
      expect(pointers({ license: { spdx: 'MIT', restrictive: true } })).not.toEqual([]);
      expect(pointers({ summary: { en: 'x' } })).not.toEqual([]);
      expect(pointers({ docsUrl: 'http://example.com' })).toEqual(['/implicitDefault/docsUrl']);
    });
  });

  describe('domain presets (plan 3l)', () => {
    const preset = (over: Partial<Preset> = {}): Preset => ({
      id: 'medical',
      order: 1,
      title: i18n('Medical'),
      summary: i18n('Healthcare'),
      notes: [i18n('Never use real patient data.')],
      recommends: [{ option: 'java-21', reason: i18n('LTS') }],
      harnessCombo: 'preset-medical',
      ...over,
    });

    it('accepts a preset whose recommendations are catalog options', () => {
      expect(validateCatalog(catalog({ presets: [preset()] }), schemas)).toEqual([]);
    });

    it('reports a duplicate id, an unknown option and an option recommended twice', () => {
      const c = catalog({
        presets: [
          preset(),
          preset({
            recommends: [
              { option: 'ghost', reason: i18n('x') },
              { option: 'java-21', reason: i18n('x') },
              { option: 'java-21', reason: i18n('y'), preselect: false },
            ],
          }),
        ],
      });
      const text = messages(c);
      expect(text).toContain("Duplicate preset id 'medical'");
      expect(text).toContain("preset medical: unknown option 'ghost'");
      expect(text).toContain("preset medical: option 'java-21' is recommended twice");
    });

    it('checks the preset schema', () => {
      const bad = { ...preset(), recommends: [{ option: 'java-21' }], extra: true } as unknown as Preset;
      expect(messages(catalog({ presets: [bad] }))).toMatch(/preset medical .*(reason|additional)/);
    });

    it('accepts unlessSelected in the Python schema and reports an unknown option in it', () => {
      const pythonSchemaDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'python', 'schema');
      const pythonSchemas = {
        ...schemas,
        preset: JSON.parse(readFileSync(join(pythonSchemaDir, 'preset.schema.json'), 'utf8')) as object,
      };
      const recommends = (ids: string[]) => [{ option: 'java-21', reason: i18n('LTS'), unlessSelected: ids }];
      expect(validateCatalog(catalog({ presets: [preset({ recommends: recommends(['java-21']) })] }), pythonSchemas)).toEqual([]);

      const issues = validateCatalog(catalog({ presets: [preset({ recommends: recommends(['ghost']) })] }), pythonSchemas);
      expect(issues).toEqual([
        expect.objectContaining({
          message: "preset medical: unknown option 'ghost' in unlessSelected",
          entity: 'preset',
          entityId: 'medical',
          pointer: '/recommends/0/unlessSelected/0',
        }),
      ]);

      const scalar = [{ option: 'java-21', reason: i18n('LTS'), unlessSelected: 'requests' }] as unknown as Preset['recommends'];
      const scalarIssues = validateCatalog(catalog({ presets: [preset({ recommends: scalar })] }), pythonSchemas);
      expect(scalarIssues).toEqual([expect.objectContaining({ entity: 'preset', entityId: 'medical' })]);
      expect(scalarIssues[0]?.message).toMatch(/unlessSelected.*array|array.*unlessSelected/);
    });
  });

  describe('comparison criteria (plan 3f2)', () => {
    const criteria: Step['criteria'] = [
      { id: 'autoWait', label: i18n('Auto-wait'), kind: 'boolean' },
      { id: 'javaFloor', label: i18n('Java'), kind: 'number' },
      { id: 'browsers', label: i18n('Browsers'), kind: 'list' },
      { id: 'parallel', label: i18n('Parallel'), kind: 'text' },
    ];
    const value = (v: unknown) => ({ value: v, source: 'https://example.com/docs', verifiedAt: '2026-12-07' });
    const withCriteria = (values: Record<string, unknown>) =>
      catalog({ steps: [step({ criteria })], options: [option({ criteria: values as Option['criteria'] })] });

    it('accepts values of every kind with a source and a date', () => {
      const c = withCriteria({ autoWait: value(true), javaFloor: value(17), browsers: value(['Chrome']), parallel: value(i18n('opt-in')) });
      expect(validateCatalog(c, schemas)).toEqual([]);
    });

    it('rejects a criterion the step does not declare', () => {
      expect(messages(withCriteria({ speed: value(1) }))).toContain('criterion speed is not declared by step build');
    });

    it('rejects a value of the wrong kind', () => {
      expect(messages(withCriteria({ autoWait: value('yes') }))).toContain('criterion autoWait must be a boolean value');
      expect(messages(withCriteria({ parallel: value(true) }))).toContain('criterion parallel must be a text value');
    });

    it('rejects a non-https source and a malformed date', () => {
      expect(messages(withCriteria({ autoWait: { value: true, source: 'http://x', verifiedAt: '2026-12-07' } }))).toContain(
        'criterion autoWait needs an https source',
      );
      expect(messages(withCriteria({ autoWait: { value: true, source: 'https://x', verifiedAt: '7.12.2026' } }))).toContain(
        'criterion autoWait verifiedAt must be formatted YYYY-MM-DD',
      );
    });

    it('rejects duplicate criterion ids in a step', () => {
      const dup = catalog({ steps: [step({ criteria: [criteria[0]!, criteria[0]!] })] });
      expect(messages(dup)).toContain("duplicate criterion id 'autoWait'");
    });
  });

  describe('GitHub metrics (plan 3f2)', () => {
    const repo = { url: 'https://github.com/o/r', stars: 5, archived: false, pushedAt: '2026-12-01', latestRelease: null };
    const metrics = (repositories: Record<string, unknown>) => ({
      collectedAt: '2026-12-07',
      source: 'https://docs.github.com/en/rest/repos/repos',
      repositories,
    }) as Catalog['metrics'];

    it('accepts metrics that cover exactly the options repositories', () => {
      const c = catalog({ options: [option({ githubRepo: 'o/r' })], metrics: metrics({ 'o/r': repo }) });
      expect(validateCatalog(c, schemas)).toEqual([]);
    });

    it('reports a repository without metrics and metrics without an option', () => {
      const c = catalog({ options: [option({ githubRepo: 'o/r' })], metrics: metrics({ 'x/y': repo }) });
      expect(messages(c)).toContain("no entry for githubRepo 'o/r'");
      expect(messages(c)).toContain("'x/y' is not the githubRepo of any option");
    });

    it('checks the metrics shape and the githubRepo pattern', () => {
      const c = catalog({ options: [option({ githubRepo: 'o/r' })], metrics: metrics({ 'o/r': { ...repo, stars: -1 } }) });
      expect(messages(c)).toMatch(/metrics \/repositories\/o~1r\/stars/);
      expect(messages(catalog({ options: [option({ githubRepo: 'https://github.com/o/r' })] }))).toMatch(/githubRepo/);
    });
  });

  describe('build time (plan 3f2)', () => {
    const buildTime = (levels: object) => ({
      measuredAt: '2026-12-07',
      command: 'mvnw -B -q test -Psmoke -Denv=dev',
      host: 'win32-x64, 16 CPUs',
      basis: i18n('harness'),
      levels,
    }) as Catalog['buildTime'];

    it('accepts per-level statistics and rejects an unknown level', () => {
      const level = { combos: 3, minSeconds: 20, medianSeconds: 25, maxSeconds: 40 };
      expect(validateCatalog(catalog({ buildTime: buildTime({ lean: level }) }), schemas)).toEqual([]);
      expect(messages(catalog({ buildTime: buildTime({ huge: level }) }))).toMatch(/build-time \/levels/);
    });

    it('requires estimates of measured package managers that have levels (plan 9i, R-P645)', () => {
      const level = { combos: 3, minSeconds: 20, medianSeconds: 25, maxSeconds: 40 };
      const withEstimates = (packageManagers: string[], estimates: object) =>
        catalog({
          buildTime: { ...buildTime({ lean: level })!, packageManagers: Object.fromEntries(packageManagers.map((pm) => [pm, { lean: level }])), estimates },
        } as Partial<Catalog>);
      // The Java build-time schema has no `estimates`: this checks the cross-reference rule only.
      const issues = (c: Catalog) => validateCatalog(c, { ...schemas, buildTime: undefined }).map((i) => i.message);
      const offset = (from: string) => ({ from, model: 'offset', seconds: 35, pairs: 5 });
      expect(issues(withEstimates(['uv', 'poetry', 'pip'], { poetry: offset('uv'), pip: { from: 'uv', model: 'factor', factor: 7, pairs: 5 } }))).toEqual([]);
      expect(issues(withEstimates(['uv'], { poetry: offset('uv') }))).toEqual(['build-time estimates: poetry has no packageManagers levels']);
      expect(issues(withEstimates(['poetry'], { poetry: offset('uv') }))).toEqual([
        'build-time estimates: poetry is estimated from uv, which has no packageManagers levels',
      ]);
      expect(issues(withEstimates(['uv'], { uv: offset('uv') }))).toEqual(['build-time estimates: uv is estimated from itself']);
      expect(issues(withEstimates(['uv', 'poetry', 'pip'], { poetry: offset('uv'), pip: offset('poetry') }))).toEqual([
        'build-time estimates: pip is estimated from poetry, which is itself estimated, not measured',
      ]);
    });
  });

  describe('issue locations (plan 5c)', () => {
    const where = (c: Catalog, s: object = schemas) =>
      validateCatalog(c, s as typeof schemas).map(({ entity, entityId, pointer }) => ({ entity, entityId, pointer }));

    it('points a schema error at the field and an unknown property at the property itself', () => {
      const o = { ...option(), verifiedAt: 'soon', extra: 1 } as unknown as Option;
      expect(where(catalog({ options: [o] }))).toEqual(
        expect.arrayContaining([
          { entity: 'option', entityId: 'java-21', pointer: '/verifiedAt' },
          { entity: 'option', entityId: 'java-21', pointer: '/extra' },
        ]),
      );
    });

    it('points cross-reference issues at the referring field', () => {
      const o = option({
        constraints: [{ type: 'warnWith', options: ['java-21', 'ghost'], reason: i18n('r') }],
        autoInclude: ['java-21', { option: 'ghost', ifSelected: ['java-21'] }],
      });
      expect(where(catalog({ options: [o] }))).toEqual([
        { entity: 'option', entityId: 'java-21', pointer: '/constraints/0/options/1' },
        { entity: 'option', entityId: 'java-21', pointer: '/autoInclude/1' },
      ]);
    });

    it('locates step, starter, preset, metrics and changelog issues', () => {
      const c = catalog({
        steps: [step({ required: true })],
        options: [option({ default: false })],
        starters: [{ id: 's', order: 1, title: i18n('S'), summary: i18n('S'), harnessCombo: 's', structure: 'single', choices: { build: ['x'] } }],
        presets: [{ id: 'p', order: 1, title: i18n('P'), summary: i18n('P'), notes: [], recommends: [{ option: 'x', reason: i18n('r') }], harnessCombo: 'p' }],
      });
      expect(where(c)).toEqual([
        { entity: 'step', entityId: 'build', pointer: '/required' },
        { entity: 'starter', entityId: 's', pointer: '/choices/build/0' },
        { entity: 'preset', entityId: 'p', pointer: '/recommends/0/option' },
      ]);
    });

    it('checks catalog.json with the catalog schema when given', () => {
      const catalogSchema = JSON.parse(readFileSync(join(schemaDir, 'catalog.schema.json'), 'utf8')) as object;
      expect(validateCatalog(catalog({ catalogVersion: '2026.12.21' }), { ...schemas, catalog: catalogSchema })).toEqual([]);
      expect(validateCatalog(catalog({ catalogVersion: 'v1' }), { ...schemas, catalog: catalogSchema })).toEqual([
        { message: 'catalog /catalogVersion must match pattern "^[0-9]{4}\\.[0-9]{1,2}\\.[0-9]+$"', entity: 'catalog', pointer: '/catalogVersion' },
      ]);
    });
  });

  describe('catalog.json metadata and npm packages (plan 7a)', () => {
    const catalogSchema = JSON.parse(readFileSync(join(schemaDir, 'catalog.schema.json'), 'utf8')) as object;

    it('accepts the optional title, order and structures of catalog.json', () => {
      const c = catalog({ catalogVersion: '2026.12.1', title: i18n('Java'), order: 1, structures: ['single', 'multi'] });
      expect(validateCatalog(c, { ...schemas, catalog: catalogSchema })).toEqual([]);
      const flat = validateCatalog({ ...c, structures: ['flat' as 'single'] }, { ...schemas, catalog: catalogSchema });
      expect(flat.map((i) => [i.entity, i.pointer])).toEqual([['catalog', '/structures/0']]);
    });

    it('accepts npm packages on version variants', () => {
      const packages = [{ name: '@playwright/test', version: '1.65.2', dev: true }, { name: 'zod', version: '4.6.7' }];
      const o = option({ versions: [{ label: 'current', version: '1.65.2', artifacts: [], packages }] });
      expect(validateCatalog(catalog({ options: [o] }), schemas)).toEqual([]);
      const bad = option({ versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'zod' } as { name: string; version: string }] }] });
      expect(messages(catalog({ options: [bad] }))).toMatch(/option \/versions\/0\/packages\/0 must have required property 'version'/);
    });

    it('reports packageVersionConflict: one npm package in two versions across options, naming both', () => {
      const pkg = (name: string, version: string) => [{ label: 'current' as const, version, artifacts: [], packages: [{ name, version, dev: true }] }];
      const a = option({ id: 'node-24', default: true, versions: pkg('typescript', '6.0.3') });
      const b = option({ id: 'eslint', step: 'quality', default: false, versions: pkg('typescript', '6.0.2') });
      const same = option({ id: 'prettier', step: 'quality', default: false, versions: pkg('typescript', '6.0.3') });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      const issues = validateCatalog(catalog({ language: 'typescript', steps, options: [a, b, same] }), schemas);
      expect(issues).toEqual([
        {
          code: 'packageVersionConflict',
          optionId: 'eslint',
          message: "npm package typescript is requested in version 6.0.3 by 'node-24' and 6.0.2 by 'eslint'; every option must use one version",
          entity: 'option',
          entityId: 'eslint',
          pointer: '/versions/0/packages/0/version',
        },
      ]);
    });

    it('names the package kind of the catalog language: PyPI for Python, neutral for Java', () => {
      const pkg = (version: string) => [{ label: 'current' as const, version, artifacts: [], packages: [{ name: 'pytest', version, dev: true }] }];
      const a = option({ id: 'python-314', default: true, versions: pkg('9.0.2') });
      const b = option({ id: 'ruff', step: 'quality', default: false, versions: pkg('9.0.1') });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      const message = (language: Catalog['language']) =>
        validateCatalog(catalog({ language, steps, options: [a, b] }), schemas).map((i) => i.message);
      const tail = "pytest is requested in version 9.0.2 by 'python-314' and 9.0.1 by 'ruff'; every option must use one version";
      expect(message('python')).toEqual([`PyPI package ${tail}`]);
      expect(message('java')).toEqual([`package ${tail}`]);
    });

    it('requires dev: true of every PyPI package of a Python catalog (plan 9b: only the dev group is installed)', () => {
      const versions = [{ label: 'current' as const, version: '2.34.2', artifacts: [], packages: [{ name: 'requests', version: '2.34.2' }] }];
      const o = option({ id: 'requests', default: true, versions });
      expect(validateCatalog(catalog({ language: 'python', options: [o] }), schemas)).toEqual([
        {
          optionId: 'requests',
          message:
            'PyPI package requests has no dev: true; a Python project installs only its [dependency-groups] dev group, so every PyPI package must be dev: true',
          entity: 'option',
          entityId: 'requests',
          pointer: '/versions/0/packages/0',
        },
      ]);
      expect(validateCatalog(catalog({ language: 'typescript', options: [o] }), schemas)).toEqual([]);
    });

    it('takes a two-segment PyPI release as published (websockets 17.4); outside Python a version has three segments', () => {
      const versions = [{ label: 'current' as const, version: '17.4', artifacts: [], packages: [{ name: 'websockets', version: '17.4', dev: true }] }];
      const o = option({ id: 'websockets', default: true, versions });
      expect(validateCatalog(catalog({ language: 'python', options: [o] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ language: 'typescript', options: [o] }), schemas).map((i) => [i.message, i.pointer])).toEqual([
        [
          'npm package websockets has the version 17.4; outside Python a package version has three segments (major.minor.patch)',
          '/versions/0/packages/0/version',
        ],
      ]);
    });

    it('outside Python takes exactly major.minor.patch with an optional prerelease, as main did (no fourth segment, QPM-2)', () => {
      const o = (version: string) =>
        option({ id: 'zod', default: true, versions: [{ label: 'current' as const, version, artifacts: [], packages: [{ name: 'zod', version, dev: true }] }] });
      const messages = (language: Catalog['language'], version: string) =>
        validateCatalog(catalog({ language, options: [o(version)] }), schemas).map((i) => [i.message, i.pointer]);
      expect(messages('typescript', '4.6.7')).toEqual([]);
      expect(messages('typescript', '4.0.0-beta.1')).toEqual([]);
      expect(messages('typescript', '4.6.7.1')).toEqual([
        ['npm package zod has the version 4.6.7.1; outside Python a package version has three segments (major.minor.patch)', '/versions/0/packages/0/version'],
      ]);
      expect(messages('java', '4.6.7.1')).toHaveLength(1);
      expect(messages('python', '2.33.0.20261030')).toEqual([]);
    });

    it('takes uv, Poetry or pip in a Python catalog and pnpm or Yarn (major.minor.patch) elsewhere as the package manager (QPM-2)', () => {
      const o = (packageManager: string) => option({ id: 'pm', default: true, versions: [{ label: 'current' as const, version: '1', artifacts: [], packageManager }] });
      const messages = (language: Catalog['language'], packageManager: string) =>
        validateCatalog(catalog({ language, options: [o(packageManager)] }), schemas).map((i) => [i.message, i.pointer]);
      expect(messages('typescript', 'pnpm@12.29.0')).toEqual([]);
      expect(messages('typescript', 'yarn@4.12.0')).toEqual([]);
      expect(messages('typescript', 'poetry@2.5')).toEqual([
        ['the package manager poetry@2.5 is not one a typescript catalog selects (pnpm or yarn with a major.minor.patch version)', '/versions/0/packageManager'],
      ]);
      expect(messages('java', 'uv@0.13.15')).toHaveLength(1);
      for (const pm of ['uv@0.13.15', 'poetry@2.5.3', 'pip@27.0']) expect(messages('python', pm)).toEqual([]);
      expect(messages('python', 'pnpm@12.29.0')).toEqual([
        ['the package manager pnpm@12.29.0 is not one a python catalog selects (uv, poetry or pip)', '/versions/0/packageManager'],
      ]);
    });

    it('checks the NuGet packages of a C# catalog (plan 10a): stable versions, one version per id, the licence deny-list', () => {
      const nuget = (packages: { id: string; version: string }[]) => [{ label: 'current' as const, version: '1', artifacts: [], nuget: packages }];
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      const messages = (language: Catalog['language'], ...options: Option[]) =>
        validateCatalog(catalog({ language, steps, options }), schemas).map((i) => [i.message, i.pointer]);
      const nunit = option({ id: 'nunit', default: true, versions: nuget([{ id: 'NUnit', version: '4.6.1' }]) });
      expect(messages('csharp', nunit)).toEqual([]);
      expect(messages('java', nunit)).toEqual([
        ['option nunit has NuGet packages; only an option of a C# catalog adds NuGet packages', '/versions/0/nuget'],
      ]);
      const other = option({ id: 'other', step: 'quality', default: false, versions: nuget([{ id: 'nunit', version: '4.5.0' }]) });
      expect(messages('csharp', nunit, other)).toEqual([
        ["NuGet package nunit is requested in version 4.6.1 by 'nunit' and 4.5.0 by 'other'; every option must use one version", '/versions/0/nuget/0/version'],
      ]);
      const denied = option({ id: 'fa', step: 'quality', default: false, versions: nuget([{ id: 'fluentassertions', version: '8.0.0' }]) });
      expect(messages('csharp', nunit, denied)).toEqual([[expect.stringMatching(/^NuGet package fluentassertions is not allowed: /), '/versions/0/nuget/0/id']]);
      // An MIT wrapper of a denied core is denied by its own id (Verify, plan 10e, D-22).
      const verify = option({ id: 'snap', step: 'quality', default: false, versions: nuget([{ id: 'Verify.NUnit', version: '31.0.0' }]) });
      expect(messages('csharp', nunit, verify)).toEqual([[expect.stringMatching(/^NuGet package Verify\.NUnit is not allowed: Open Source Maintenance Fee EULA from 33\.0\.0 \(use Snapshooter\)/), '/versions/0/nuget/0/id']]);
      const beta = option({ id: 'nunit', default: true, versions: nuget([{ id: 'NUnit', version: '5.1.0-beta.1' }]) });
      expect(messages('csharp', beta).map(([m]) => m)).toContain(
        'NuGet package NUnit has the version 5.1.0-beta.1; a C# option pins a stable release (major.minor.patch, no prerelease)',
      );
      const npm = option({ id: 'x', default: true, versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'x', version: '1.0.0' }], packageManager: 'pnpm@12.29.0' }] });
      expect(messages('csharp', npm)).toEqual([
        ['option x has packages; a C# option lists its NuGet packages under nuget', '/versions/0/packages'],
        ['option x selects a package manager; a C# project always uses dotnet and NuGet', '/versions/0/packageManager'],
      ]);
    });

    it('does not compare the options of one single-select step, which are never selected together', () => {
      const pkg = (version: string) => [{ label: 'current' as const, version: version.split('.')[0]!, artifacts: [], packages: [{ name: '@types/node', version, dev: true }] }];
      const node22 = option({ id: 'node-22', default: false, versions: pkg('22.20.8') });
      const node24 = option({ id: 'node-24', default: true, versions: pkg('24.19.5') });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      expect(validateCatalog(catalog({ steps, options: [node22, node24] }), schemas)).toEqual([]);
      // An option of another step is still compared with each of them.
      const other = option({ id: 'eslint', step: 'quality', default: false, versions: pkg('24.19.5') });
      expect(validateCatalog(catalog({ language: 'typescript', steps, options: [node22, node24, other] }), schemas)).toEqual([
        expect.objectContaining({
          code: 'packageVersionConflict',
          optionId: 'eslint',
          message: "npm package @types/node is requested in version 22.20.8 by 'node-22' and 24.19.5 by 'eslint'; every option must use one version",
        }),
      ]);
    });

    it('does not compare the alternative variants of one option', () => {
      const o = option({
        versions: [
          { label: 'current', version: '1.65.2', artifacts: [], packages: [{ name: '@playwright/test', version: '1.65.2' }] },
          { label: 'previous', version: '1.64.0', artifacts: [], packages: [{ name: '@playwright/test', version: '1.64.0' }] },
        ],
      });
      expect(validateCatalog(catalog({ options: [o] }), schemas)).toEqual([]);
    });

    it('accepts acceptPeers and blockedScripts (plan 7c), and reports an accepted peer no option provides', () => {
      const node = option({ id: 'node-24', default: true, versions: [{ label: 'current', version: '24', artifacts: [], packages: [{ name: 'typescript', version: '6.0.3', dev: true }] }] });
      const tool = (peer: string) =>
        option({
          id: 'openapi',
          step: 'quality',
          default: false,
          versions: [{ label: 'current', version: '7.13.0', artifacts: [], blockedScripts: ['@scarf/scarf'], packages: [{ name: 'openapi-typescript', version: '7.13.0', dev: true, acceptPeers: [peer] }] }],
        });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      expect(validateCatalog(catalog({ steps, options: [node, tool('typescript')] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ language: 'typescript', steps, options: [node, tool('typescrpt')] }), schemas)).toEqual([
        {
          optionId: 'openapi',
          message: "npm package openapi-typescript accepts the peer typescrpt, which no option of the catalog adds as a package",
          entity: 'option',
          entityId: 'openapi',
          pointer: '/versions/0/packages/0/acceptPeers/0',
        },
      ]);
      const empty = option({ versions: [{ label: 'current', version: '1', artifacts: [], blockedScripts: [] }] });
      expect(messages(catalog({ options: [empty] }))).toMatch(/blockedScripts must NOT have fewer than 1 items/);
    });

    it('accepts the extras of a PyPI package (plan 9d) and rejects an empty or malformed list', () => {
      const withExtras = (extras: unknown) =>
        option({ id: 'java-21', default: true, versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'psycopg', version: '3.3.10', dev: true, extras: extras as string[] }] }] });
      expect(validateCatalog(catalog({ language: 'python', options: [withExtras(['binary'])] }), schemas)).toEqual([]);
      expect(messages(catalog({ options: [withExtras([])] }))).toMatch(/extras must NOT have fewer than 1 items/);
      expect(messages(catalog({ options: [withExtras(['Binary extra'])] }))).toMatch(/extras\/0 must match pattern/);
    });

    it('rejects the extras of a package outside a Python catalog: npm and Maven have none (RI-9d-11)', () => {
      const o = option({ id: 'java-21', default: true, versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'pg', version: '8.16.3', dev: true, extras: ['native'] }] }] });
      for (const language of ['java', 'typescript'] as const) {
        expect(validateCatalog(catalog({ language, options: [o] }), schemas)).toEqual([
          {
            optionId: 'java-21',
            message: `${language === 'typescript' ? 'npm package' : 'package'} pg has extras; only a PyPI package (a Python catalog) has extras`,
            entity: 'option',
            entityId: 'java-21',
            pointer: '/versions/0/packages/0/extras',
          },
        ]);
      }
    });

    it('rejects envFiles on an option outside a Python catalog (RPM-2)', () => {
      const o = option({ id: 'java-21', default: true, envFiles: true });
      expect(validateCatalog(catalog({ language: 'python', options: [o] }), schemas)).toEqual([]);
      for (const language of ['java', 'typescript'] as const) {
        expect(validateCatalog(catalog({ language, options: [o] }), schemas)).toEqual([
          {
            optionId: 'java-21',
            message: 'option java-21 has envFiles; only an option of a Python catalog writes .env.<environment> files',
            entity: 'option',
            entityId: 'java-21',
            pointer: '/envFiles',
          },
        ]);
      }
    });

    it('rejects pinDependencies and loadedByName in a Python catalog: only the TypeScript generator uses them', () => {
      const withField = (field: object) =>
        option({ id: 'python-314', default: true, versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'psycopg', version: '3.3.10', dev: true, ...field }] }] });
      const pin = withField({ pinDependencies: ['psycopg'] });
      const loaded = withField({ loadedByName: true });
      expect(validateCatalog(catalog({ language: 'typescript', options: [pin] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ language: 'typescript', options: [loaded] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ language: 'python', options: [pin] }), schemas)).toEqual([
        {
          optionId: 'python-314',
          message: 'PyPI package psycopg has pinDependencies; only the TypeScript generator uses pinDependencies',
          entity: 'option',
          entityId: 'python-314',
          pointer: '/versions/0/packages/0/pinDependencies',
        },
      ]);
      expect(validateCatalog(catalog({ language: 'python', options: [loaded] }), schemas)).toEqual([
        {
          optionId: 'python-314',
          message: 'PyPI package psycopg has loadedByName; only the TypeScript generator uses loadedByName',
          entity: 'option',
          entityId: 'python-314',
          pointer: '/versions/0/packages/0/loadedByName',
        },
      ]);
    });

    it('keys PyPI packages by their PEP 503 name: typing_extensions and typing-extensions are one package (RPM-4)', () => {
      const pkg = (name: string, version: string) => [{ label: 'current' as const, version: '1', artifacts: [], packages: [{ name, version, dev: true }] }];
      const a = option({ id: 'python-314', default: true, versions: pkg('typing_extensions', '4.16.0') });
      const b = option({ id: 'ruff', step: 'quality', default: false, versions: pkg('typing.extensions', '4.15.0') });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      expect(validateCatalog(catalog({ language: 'python', steps, options: [a, b] }), schemas)).toEqual([
        expect.objectContaining({
          code: 'packageVersionConflict',
          optionId: 'ruff',
          message: "PyPI package typing.extensions is requested in version 4.16.0 by 'python-314' and 4.15.0 by 'ruff'; every option must use one version",
        }),
      ]);
      // npm names are compared as written.
      const c = option({ id: 'node-24', default: true, versions: pkg('lodash_es', '4.17.21') });
      const d = option({ id: 'eslint', step: 'quality', default: false, versions: pkg('lodash-es', '4.17.20') });
      expect(validateCatalog(catalog({ language: 'typescript', steps, options: [c, d] }), schemas)).toEqual([]);
    });

    it('reports a pinned dependency (plan 7d4) no option provides', () => {
      const sqlite = option({ id: 'better-sqlite3', default: true, versions: [{ label: 'current', version: '13.2.0', artifacts: [], packages: [{ name: 'better-sqlite3', version: '13.2.0' }] }] });
      const adapter = (dependency: string) =>
        option({
          id: 'prisma',
          step: 'quality',
          default: false,
          versions: [{ label: 'current', version: '7.10.1', artifacts: [], packages: [{ name: '@prisma/adapter-better-sqlite3', version: '7.10.1', pinDependencies: [dependency] }] }],
        });
      const steps = [step(), step({ id: 'quality', order: 2, select: 'multi', required: false })];
      expect(validateCatalog(catalog({ steps, options: [sqlite, adapter('better-sqlite3')] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ steps, options: [sqlite, adapter('better-sqlite')] }), schemas)).toEqual([
        {
          optionId: 'prisma',
          message: 'npm package @prisma/adapter-better-sqlite3 pins its dependency better-sqlite, which no option of the catalog adds as a package',
          entity: 'option',
          entityId: 'prisma',
          pointer: '/versions/0/packages/0/pinDependencies/0',
        },
      ]);
    });

    it('accepts allowedScripts and taggedRuns (plan 7c3), and reports a package both allowed and blocked', () => {
      const withVariant = (id: string, variant: Record<string, unknown>) =>
        option({ id, default: id === 'java-21', versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: id, version: '1.0.0' }], ...variant }] });
      const kafka = withVariant('java-21', { allowedScripts: ['native-client'], blockedScripts: ['ssh2'], taggedRuns: ['docker'] });
      expect(validateCatalog(catalog({ options: [kafka] }), schemas)).toEqual([]);
      const other = withVariant('java-17', { blockedScripts: ['native-client'] });
      expect(validateCatalog(catalog({ options: [kafka, other] }), schemas)).toEqual([
        {
          optionId: 'java-17',
          message: "the install scripts of native-client are blocked here and allowed by 'java-21'; a package is either allowed or blocked",
          entity: 'option',
          entityId: 'java-17',
          pointer: '/versions/0/blockedScripts/0',
        },
      ]);
      expect(messages(catalog({ options: [withVariant('java-21', { taggedRuns: ['smoke'] })] }))).toMatch(/taggedRuns\/0 must NOT be valid/);
      expect(messages(catalog({ options: [withVariant('java-21', { taggedRuns: ['@docker'] })] }))).toMatch(/taggedRuns\/0 must match pattern/);
      expect(messages(catalog({ options: [withVariant('java-21', { allowedScripts: [] })] }))).toMatch(/allowedScripts must NOT have fewer than 1 items/);
    });

    it('accepts {{path:…}} (plan 7c) and {{pm:audit}} (plan 7f2) in an npm script and reports any other placeholder', () => {
      const withScript = (command: string) =>
        option({ versions: [{ label: 'current', version: '1', artifacts: [], packages: [{ name: 'tool', version: '1.0.0' }], scripts: { gen: command } }] });
      expect(validateCatalog(catalog({ options: [withScript('tool {{path:src/a.yaml}} -o {{path:src/a.d.ts}}')] }), schemas)).toEqual([]);
      expect(validateCatalog(catalog({ options: [withScript('{{pm:audit}}')] }), schemas)).toEqual([]);
      expect(messages(catalog({ options: [withScript('{{pm:exec}} tool')] }))).toMatch(/unknown placeholder \{\{pm:exec\}\}/);
      expect(validateCatalog(catalog({ options: [withScript('tool {{paht:src/a.yaml}}')] }), schemas)).toEqual([
        {
          optionId: 'java-21',
          message: 'npm script gen has an unknown placeholder {{paht:src/a.yaml}}; only {{path:<file of the single-module layout>}} and {{pm:audit}} are replaced',
          entity: 'option',
          entityId: 'java-21',
          pointer: '/versions/0/scripts/gen',
        },
      ]);
    });
  });

  describe('conditional pins (R-J670)', () => {
    const lib = (id: string, version: string, over: Record<string, unknown> = {}) =>
      option({ id, default: false, versions: [{ label: 'current', version: '1.0.0', artifacts: [{ groupId: 'org.example', artifactId: 'line-bom', version, scope: 'import', type: 'pom', ...over }] }] });

    it('accepts two lines of one BOM that unlessSelected keeps apart, in either order', () => {
      const a = lib('lib-a', '1.0.0', { unlessSelected: ['lib-b'] });
      const b = lib('lib-b', '2.0.0');
      expect(messages(catalog({ options: [option(), a, b] }))).toBe('');
      expect(messages(catalog({ options: [option(), b, a] }))).toBe('');
    });

    it('still compares the requests that can meet', () => {
      const a = lib('lib-a', '1.0.0', { unlessSelected: ['lib-b', 'lib-c'] });
      const text = messages(catalog({ options: [option(), a, lib('lib-b', '2.0.0'), lib('lib-c', '3.0.0')] }));
      expect(text).toBe("org.example:line-bom:pom is requested in version 2.0.0 by 'lib-b' and 3.0.0 by 'lib-c'; every option must use one version");
    });

    it('compares a request with every earlier one it can meet, not only with the first', () => {
      const a = lib('lib-a', '1.0.0', { unlessSelected: ['lib-b'] });
      const text = messages(catalog({ options: [option(), a, lib('lib-b', '2.0.0'), lib('lib-c', '1.0.0')] }));
      expect(text).toBe("org.example:line-bom:pom is requested in version 2.0.0 by 'lib-b' and 1.0.0 by 'lib-c'; every option must use one version");
    });

    it.each(['ifSelected', 'unlessSelected'])('reports an unknown option in %s, and the field on a real dependency', (field) => {
      expect(messages(catalog({ options: [option(), lib('lib-a', '1.0.0', { [field]: ['nope'] })] }))).toContain('nope');
      const direct = lib('lib-a', '1.0.0', { [field]: ['java-21'], scope: 'test', type: 'jar' });
      expect(messages(catalog({ options: [option(), direct] }))).toBe(
        `org.example:line-bom has ${field}; only a version pin (managedOnly) or a BOM import can depend on other options`,
      );
    });
  });

  describe('transitive npm pins (R-T793)', () => {
    const pins = (version: string) => [{ name: 'effect', version, dependencyOf: '@prisma/config' }];
    const withPins = (over: Record<string, unknown>) => option({ versions: [{ label: 'current', version: '1', artifacts: [], ...over }] });

    it('accepts them in a TypeScript catalog only', () => {
      const o = withPins({ transitivePins: pins('3.22.6') });
      expect(validateCatalog(catalog({ language: 'typescript', options: [o] }), schemas)).toEqual([]);
      for (const language of ['java', 'python', 'csharp'] as const) {
        expect(messages(catalog({ language, options: [o] }))).toContain('option java-21 has transitivePins; only the TypeScript generator uses transitivePins');
      }
    });

    it('reports a version other than the one the catalog adds itself', () => {
      const o = withPins({ packages: [{ name: 'effect', version: '3.22.5' }], transitivePins: pins('3.22.6') });
      expect(messages(catalog({ language: 'typescript', options: [o] }))).toBe(
        'npm package effect is pinned to 3.22.6 for @prisma/config, but the catalog has version 3.22.5; every option must use one version',
      );
    });
  });
});
