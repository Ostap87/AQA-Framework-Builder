import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option, ProjectInfo, Selection, Step } from '../src/types.ts';
import { defaultSelection, evaluate, validateSelection } from '../src/evaluate.ts';
import { ResolveError, resolve } from '../src/resolve.ts';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';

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

function opt(id: string, stepId: string, over: Partial<Option> = {}): Option {
  return {
    id,
    step: stepId,
    name: id,
    summary: i18n('s'),
    details: i18n('d'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'root',
    versions: [],
    verifiedAt: '2026-01-01',
    sourceUrls: [],
    ...over,
  };
}

const steps: Step[] = [
  { id: 'build', order: 1, title: i18n('Build'), select: 'single', required: true },
  { id: 'web', order: 2, title: i18n('Web'), select: 'multi', required: false },
  { id: 'logging', order: 3, title: i18n('Logging'), select: 'single', required: false },
];

const catalog: Catalog = {
  catalogVersion: 'test',
  language: 'java',
  steps,
  options: [
    opt('java-17', 'build'),
    opt('java-21', 'build', { default: true }),
    opt('java-25', 'build'),
    opt('modern', 'web', {
      constraints: [
        { type: 'requiresAnyOf', options: ['java-21', 'java-25'], reason: i18n('needs 21+'), fixStep: 'build' },
      ],
    }),
    opt('legacy', 'web', {
      constraints: [
        {
          type: 'conflictsWith',
          options: ['modern'],
          reason: i18n('conflicts'),
          fixStep: 'web',
          alternatives: ['other'],
        },
      ],
    }),
    opt('other', 'web'),
    opt('ghost', 'web', {
      status: 'hidden',
      constraints: [{ type: 'conflictsWith', options: ['other'], reason: i18n('x'), fixStep: 'web' }],
    }),
    opt('needs-auto', 'logging', {
      constraints: [{ type: 'requiresAnyOf', options: ['auto-target'], reason: i18n('needs auto'), fixStep: 'web' }],
    }),
    opt('auto-source', 'web', { autoInclude: ['mid'] }),
    opt('mid', 'web', { autoInclude: ['auto-target'] }),
    opt('auto-target', 'web'),
  ],
};

const sel = (choices: Selection['choices']): Selection => ({ project, structure: 'single', choices });

describe('evaluate', () => {
  it('disables an option requiring java-21|java-25 when java-17 is selected', () => {
    const r = evaluate(catalog, sel({ build: ['java-17'] }));
    expect(r['modern']).toEqual({
      state: 'disabled',
      reasons: [{ reason: i18n('needs 21+'), fixStep: 'build', alternatives: [] }],
    });
  });

  it('enables it with java-21', () => {
    expect(evaluate(catalog, sel({ build: ['java-21'] }))['modern']).toEqual({ state: 'enabled' });
  });

  it('disables it when nothing is selected', () => {
    expect(evaluate(catalog, sel({}))['modern']?.state).toBe('disabled');
  });

  it('reports conflicts with alternatives', () => {
    const r = evaluate(catalog, sel({ build: ['java-21'], web: ['modern'] }));
    expect(r['legacy']).toEqual({
      state: 'disabled',
      reasons: [{ reason: i18n('conflicts'), fixStep: 'web', alternatives: ['other'] }],
    });
    expect(r['other']).toEqual({ state: 'enabled' });
  });

  it('returns hidden regardless of constraints', () => {
    const r = evaluate(catalog, sel({ web: ['other'] }));
    expect(r['ghost']).toEqual({ state: 'hidden' });
  });

  it('counts autoInclude targets (transitively) as selected for requiresAnyOf', () => {
    expect(evaluate(catalog, sel({ web: [] }))['needs-auto']?.state).toBe('disabled');
    expect(evaluate(catalog, sel({ web: ['auto-source'] }))['needs-auto']).toEqual({ state: 'enabled' });
  });

  it('has an entry for every option', () => {
    expect(Object.keys(evaluate(catalog, sel({}))).sort()).toEqual(catalog.options.map((o) => o.id).sort());
  });
});

describe('validateSelection', () => {
  it('returns no issues for a valid selection', () => {
    expect(validateSelection(catalog, sel({ build: ['java-21'], web: ['modern'] }))).toEqual([]);
  });

  it('flags SELECTED_DISABLED after switching build to java-17', () => {
    const issues = validateSelection(catalog, sel({ build: ['java-17'], web: ['modern'] }));
    expect(issues).toEqual([
      {
        code: 'SELECTED_DISABLED',
        stepId: 'web',
        optionId: 'modern',
        reasons: [i18n('needs 21+')],
        fixStep: 'build',
      },
    ]);
  });

  it('flags REQUIRED_STEP_EMPTY', () => {
    expect(validateSelection(catalog, sel({}))).toEqual([{ code: 'REQUIRED_STEP_EMPTY', stepId: 'build' }]);
    expect(validateSelection(catalog, sel({ build: [] }))[0]?.code).toBe('REQUIRED_STEP_EMPTY');
  });

  it('flags SINGLE_SELECT_MULTIPLE', () => {
    const issues = validateSelection(catalog, sel({ build: ['java-17', 'java-21'] }));
    expect(issues).toEqual([{ code: 'SINGLE_SELECT_MULTIPLE', stepId: 'build' }]);
  });

  it('flags SELECTED_HIDDEN', () => {
    const issues = validateSelection(catalog, sel({ build: ['java-21'], web: ['ghost'] }));
    expect(issues).toEqual([{ code: 'SELECTED_HIDDEN', stepId: 'web', optionId: 'ghost' }]);
  });

  it('flags UNKNOWN_OPTION for ids not in the catalog and for wrong-step options', () => {
    const issues = validateSelection(catalog, sel({ build: ['nope'], web: ['java-17'] }));
    expect(issues).toContainEqual({ code: 'UNKNOWN_OPTION', stepId: 'build', optionId: 'nope' });
    expect(issues).toContainEqual({ code: 'UNKNOWN_OPTION', stepId: 'web', optionId: 'java-17' });
    expect(issues.every((i) => i.code === 'UNKNOWN_OPTION')).toBe(true);
  });

  it('flags PROJECT_INVALID per project error, after the choice issues', () => {
    const bad: Selection = { ...sel({}), project: { ...project, groupId: 'Com.Bad' } };
    const issues = validateSelection(catalog, bad);
    expect(issues.map((i) => i.code)).toEqual(['REQUIRED_STEP_EMPTY', 'PROJECT_INVALID']);
    expect(issues[1]).toMatchObject({ code: 'PROJECT_INVALID', stepId: 'project', field: 'groupId' });
    expect(issues[1]?.reasons).toHaveLength(1);
    expect(issues[1]?.reasons?.[0]?.en).toBeTruthy();
  });

  describe('artifact ID clashing with a module name (multi)', () => {
    const multi = (artifactId: string, moduleRenames?: Record<string, string>): Selection => ({
      ...sel({ build: ['java-21'] }),
      structure: 'multi',
      project: { ...project, artifactId },
      ...(moduleRenames !== undefined ? { moduleRenames } : {}),
    });
    // The fixture catalog places every option in the root module, so the tree has only framework-core.
    const clash = (s: Selection) => validateSelection(catalog, s).filter((i) => i.field === 'artifactId');

    it('flags PROJECT_INVALID on artifactId with an en and uk message', () => {
      const issues = clash(multi('framework-core'));
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId' });
      expect(issues[0]?.reasons?.[0]?.en).toContain('Artifact ID "framework-core" is also the name of a module');
      expect(issues[0]?.reasons?.[0]?.uk).toContain('Artifact ID "framework-core" збігається з назвою модуля');
    });

    it('checks renamed module names', () => {
      expect(clash(multi('demo', { 'framework-core': 'demo' }))).toHaveLength(1);
      expect(clash(multi('framework-core', { 'framework-core': 'core' }))).toEqual([]);
    });

    it('does not apply to a single-module project or a distinct artifact ID', () => {
      expect(clash({ ...multi('framework-core'), structure: 'single' })).toEqual([]);
      expect(validateSelection(catalog, multi('demo'))).toEqual([]);
    });

    it('makes resolve throw ResolveError instead of a plain duplicate-name Error', () => {
      expect(() => resolve(catalog, multi('framework-core'))).toThrow(ResolveError);
    });
  });

  it('resolve throws ResolveError containing PROJECT_INVALID', () => {
    const bad: Selection = { ...sel({ build: ['java-21'] }), project: { ...project, groupId: 'Com.Bad' } };
    try {
      resolve(catalog, bad);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ResolveError);
      expect((e as ResolveError).issues).toContainEqual(
        expect.objectContaining({ code: 'PROJECT_INVALID', stepId: 'project', field: 'groupId' }),
      );
    }
  });
});

describe('defaultSelection', () => {
  it('puts default non-hidden options under their step', () => {
    const c: Catalog = {
      ...catalog,
      options: [...catalog.options, opt('hidden-default', 'web', { default: true, status: 'hidden' })],
    };
    const s = defaultSelection(c, project);
    expect(s.structure).toBe('single');
    expect(s.project).toBe(project);
    expect(s.choices).toEqual({ build: ['java-21'] });
  });

  it('enables the junit5 runner on java-17, java-21 and java-25 in the real catalog', async () => {
    const real = await loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', 'java'));
    for (const build of ['java-17', 'java-21', 'java-25']) {
      const r = evaluate(real, { ...defaultSelection(real, project), choices: { build: [build], runner: ['junit5'] } });
      expect(r['junit5'], build).toEqual({ state: 'enabled' });
    }
  });

  it('is valid for the real catalog', async () => {
    const real = await loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', 'java'));
    expect(validateSelection(real, defaultSelection(real, project))).toEqual([]);
  });
});
