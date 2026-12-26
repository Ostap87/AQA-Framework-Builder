import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Option, ProjectInfo, Selection, Step } from '../src/types.ts';
import { applyRequiredDefaults, defaultSelection, evaluate, validateSelection } from '../src/evaluate.ts';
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
    opt('careful', 'logging', {
      constraints: [{ type: 'warnWith', options: ['java-17'], reason: i18n('careful with 17') }],
    }),
    opt('auto-source', 'web', { autoInclude: ['mid'] }),
    opt('mid', 'web', { autoInclude: ['auto-target'] }),
    opt('auto-target', 'web'),
    opt('cond-source', 'web', { autoInclude: [{ option: 'cond-target', ifSelected: ['trigger'] }] }),
    opt('trigger', 'web'),
    opt('cond-target', 'web'),
    opt('needs-cond', 'logging', {
      constraints: [{ type: 'requiresAnyOf', options: ['cond-target'], reason: i18n('needs cond'), fixStep: 'web' }],
    }),
  ],
};

const sel = (choices: Selection['choices']): Selection => ({ project, structure: 'single', choices });

describe('evaluate', () => {
  it('disables an option requiring java-21|java-25 when java-17 is selected', () => {
    const r = evaluate(catalog, sel({ build: ['java-17'] }));
    expect(r['modern']).toEqual({
      state: 'disabled',
      reasons: [{ reason: i18n('needs 21+'), fixStep: 'build', alternatives: [] }],
      warnings: [],
    });
  });

  it('enables it with java-21', () => {
    expect(evaluate(catalog, sel({ build: ['java-21'] }))['modern']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('disables it when nothing is selected', () => {
    expect(evaluate(catalog, sel({}))['modern']?.state).toBe('disabled');
  });

  it('reports conflicts with alternatives', () => {
    const r = evaluate(catalog, sel({ build: ['java-21'], web: ['modern'] }));
    expect(r['legacy']).toEqual({
      state: 'disabled',
      reasons: [{ reason: i18n('conflicts'), fixStep: 'web', alternatives: ['other'] }],
      warnings: [],
    });
    expect(r['other']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('returns hidden regardless of constraints', () => {
    const r = evaluate(catalog, sel({ web: ['other'] }));
    expect(r['ghost']).toEqual({ state: 'hidden' });
  });

  it('counts autoInclude targets (transitively) as selected for requiresAnyOf', () => {
    expect(evaluate(catalog, sel({ web: [] }))['needs-auto']?.state).toBe('disabled');
    expect(evaluate(catalog, sel({ web: ['auto-source'] }))['needs-auto']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('counts a conditional autoInclude target as selected only when its condition holds', () => {
    expect(evaluate(catalog, sel({ web: ['cond-source'] }))['needs-cond']?.state).toBe('disabled');
    expect(evaluate(catalog, sel({ web: ['trigger'] }))['needs-cond']?.state).toBe('disabled');
    expect(evaluate(catalog, sel({ web: ['cond-source', 'trigger'] }))['needs-cond']?.state).toBe('enabled');
  });

  it('keeps a warnWith option enabled and adds its reason when a listed option is selected', () => {
    expect(evaluate(catalog, sel({ build: ['java-17'] }))['careful']).toEqual({
      state: 'enabled',
      warnings: [i18n('careful with 17')],
    });
    expect(evaluate(catalog, sel({ build: ['java-21'] }))['careful']).toEqual({ state: 'enabled', warnings: [] });
    expect(evaluate(catalog, sel({}))['careful']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('has an entry for every option', () => {
    expect(Object.keys(evaluate(catalog, sel({}))).sort()).toEqual(catalog.options.map((o) => o.id).sort());
  });
});

describe('validateSelection', () => {
  it('never reports a warnWith warning as an issue', () => {
    expect(validateSelection(catalog, sel({ build: ['java-17'], logging: ['careful'] }))).toEqual([]);
  });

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
    expect(issues).toContainEqual(expect.objectContaining({ code: 'UNKNOWN_OPTION', stepId: 'build', optionId: 'nope' }));
    expect(issues).toContainEqual(expect.objectContaining({ code: 'UNKNOWN_OPTION', stepId: 'web', optionId: 'java-17' }));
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

  it('reserves the environment "example" where a .env.<env> file would overwrite .env.example', () => {
    const withEnv = (language: Selection['language'], choices: Record<string, string[]>): Selection => ({
      ...sel(choices),
      ...(language !== undefined ? { language } : {}),
      project: { ...project, environments: ['dev', 'example'] },
    });
    const flagged = (s: Selection) =>
      validateSelection(catalog, s).filter((i) => i.code === 'PROJECT_INVALID' && i.field === 'environments');
    expect(flagged(withEnv(undefined, { build: ['java-21'] }))).toEqual([]);
    expect(flagged(withEnv('python', { build: ['java-21'] }))).toEqual([]);
    const typescript = flagged(withEnv('typescript', { build: ['java-21'] }));
    expect(typescript).toHaveLength(1);
    expect(typescript[0]?.reasons?.[0]?.en).toContain('Environment "example" is reserved');
    expect(typescript[0]?.reasons?.[0]?.uk).toContain('Середовище "example" зарезервоване');
  });

  it('reserves the environment "example" for a selected option that writes .env files (envFiles), whatever its id', () => {
    const envCatalog: Catalog = {
      ...catalog,
      options: [
        ...catalog.options,
        opt('env-loader', 'web', { envFiles: true }),
        opt('loader-source', 'web', { autoInclude: ['env-loader'] }),
      ],
    };
    const flagged = (choices: Record<string, string[]>, language: Selection['language'] = 'python') =>
      validateSelection(envCatalog, {
        ...sel(choices),
        language,
        project: { ...project, environments: ['dev', 'example'] },
      }).filter((i) => i.code === 'PROJECT_INVALID' && i.field === 'environments');
    expect(flagged({ build: ['java-21'], web: ['env-loader'] })).toHaveLength(1);
    expect(flagged({ build: ['java-21'], web: ['loader-source'] })).toHaveLength(1);
    expect(flagged({ build: ['java-21'], web: ['other'] })).toEqual([]);
    // The id alone does not reserve the name: python-dotenv is not in this catalog.
    expect(flagged({ build: ['java-21'], config: ['python-dotenv'] })).toEqual([]);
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

  describe('Python module names (multi, plan 9b QF4)', () => {
    let python: Catalog;
    const base = (): Selection => ({
      ...defaultSelection(python, { ...project, artifactId: 'demo', environments: ['dev'] }),
      language: 'python',
      structure: 'multi',
    });
    const named = (renames: Record<string, string>, over: Partial<Selection> = {}, artifactId = 'demo'): Selection => {
      const s = base();
      return { ...s, ...over, project: { ...s.project, artifactId }, moduleRenames: renames };
    };
    const flagged = (s: Selection) =>
      validateSelection(python, s).filter((i) => i.code === 'PROJECT_INVALID' && i.field === 'artifactId');

    beforeAll(async () => {
      const real = await loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', 'python'));
      python = { ...real, structures: ['single', 'multi'] };
    });

    it('accepts the default module names', () => {
      expect(validateSelection(python, base())).toEqual([]);
    });

    it('reserves the folder name "reports" for every module and group folder', () => {
      for (const key of ['framework', 'tests', 'framework-core', 'ui-tests']) {
        const issues = flagged(named({ [key]: 'reports' }));
        expect(issues, key).toHaveLength(1);
        expect(issues[0]).toMatchObject({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId' });
        expect(issues[0]?.reasons?.[0]?.en).toContain('Module name "reports" is reserved for Python projects');
        expect(issues[0]?.reasons?.[0]?.uk).toContain('Назва модуля "reports" зарезервована для Python-проєктів');
      }
      expect(flagged({ ...named({ framework: 'reports' }), structure: 'single' })).toEqual([]);
    });

    it('rejects a module distribution that is a PyPI distribution of the project, direct or required', () => {
      const requests = { choices: { ...base().choices, api: ['requests'] } };
      const issues = flagged(named({ 'api-tests': 'normalizer' }, requests, 'charset'));
      expect(issues).toHaveLength(1);
      expect(issues[0]?.reasons?.[0]?.en).toContain(
        'Module "normalizer" would be the distribution "charset-normalizer", the name of a PyPI package of the project.',
      );
      expect(flagged(named({ 'ui-tests': 'dotenv' }, {}, 'python'))).toHaveLength(1);
      expect(flagged(named({ 'api-tests': 'normalizer' }, {}, 'charset-x'))).toEqual([]);
    });

    it('rejects modules that normalize to the same distribution or to the project', () => {
      expect(flagged(named({ 'ui-tests': 'x-', 'api-tests': 'x' }))[0]?.reasons?.[0]?.en).toContain(
        'Modules "x-" and "x" would be the same distribution "demo-x".',
      );
      expect(flagged(named({ 'ui-tests': 'x--y', 'api-tests': 'x-y' }))).toHaveLength(1);
      expect(flagged(named({ 'ui-tests': '-' }))[0]?.reasons?.[0]?.en).toContain(
        'Module "-" would be the distribution "demo", the name of the project.',
      );
    });

    it('applies to Python only, and resolve throws ResolveError', () => {
      expect(() => resolve(python, named({ framework: 'reports' }))).toThrow(ResolveError);
      const java = sel({ build: ['java-21'] });
      expect(validateSelection(catalog, { ...java, structure: 'multi', moduleRenames: { 'framework-core': 'reports' } })).toEqual([]);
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
      expect(r['junit5'], build).toEqual({ state: 'enabled', warnings: [] });
    }
  });

  it('is valid for the real catalog', async () => {
    const real = await loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', 'java'));
    expect(validateSelection(real, defaultSelection(real, project))).toEqual([]);
  });
});

describe('applyRequiredDefaults', () => {
  it('fills a required single-select step that has no choice with its default option', () => {
    const s = applyRequiredDefaults(catalog, sel({ web: ['other'] }));
    expect(s.choices).toEqual({ build: ['java-21'], web: ['other'] });
    expect(validateSelection(catalog, s)).toEqual([]);
  });

  it('keeps an existing choice, an empty optional step and the other fields', () => {
    const input = sel({ build: ['java-17'] });
    const s = applyRequiredDefaults(catalog, input);
    expect(s.choices).toEqual({ build: ['java-17'] });
    expect(s.project).toBe(project);
    expect(s.structure).toBe('single');
    expect(input.choices).toEqual({ build: ['java-17'] });
  });

  it('treats an empty list as missing and does not mutate the input', () => {
    const input = sel({ build: [] });
    expect(applyRequiredDefaults(catalog, input).choices).toEqual({ build: ['java-21'] });
    expect(input.choices).toEqual({ build: [] });
  });
});

describe('web step in the real catalog (several engines and extras)', () => {
  const realCatalog = () => loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', 'java'));
  const pick = async (choices: Record<string, string[]>) => {
    const real = await realCatalog();
    const selection = { ...defaultSelection(real, project), choices: { ...defaultSelection(real, project).choices, ...choices } };
    return { real, selection, states: evaluate(real, selection) };
  };

  it('webdrivermanager needs Selenium', async () => {
    const { real, states } = await pick({ web: ['playwright'] });
    const state = states['webdrivermanager'];
    expect(state?.state).toBe('disabled');
    if (state?.state !== 'disabled') return;
    expect(state.reasons[0]?.reason.en).toMatch(/Selenium/);
    expect(state.reasons[0]?.fixStep).toBe('web');
    expect(real.options.find((o) => o.id === 'webdrivermanager')?.constraints).toMatchObject([
      { type: 'requiresAnyOf', options: ['selenium', 'selenide'] },
      { type: 'warnWith', options: ['serenity'] },
    ]);
    expect((await pick({ web: ['selenium'] })).states['webdrivermanager']?.state).toBe('enabled');
    expect((await pick({ web: ['selenide'] })).states['webdrivermanager']?.state).toBe('enabled');
  });

  it('webdrivermanager warns, but stays enabled, with Serenity BDD (Serenity manages the driver itself)', async () => {
    const { states } = await pick({ web: ['selenium', 'webdrivermanager'], approach: ['serenity'] });
    const state = states['webdrivermanager'];
    expect(state?.state).toBe('enabled');
    if (state?.state !== 'enabled') return;
    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]?.en).toContain('Serenity');
    expect(state.warnings[0]?.uk).toContain('Serenity');
    const plain = (await pick({ web: ['selenium', 'webdrivermanager'] })).states['webdrivermanager'];
    expect(plain).toMatchObject({ state: 'enabled', warnings: [] });
  });

  it('serenity is disabled next to Selenide, with a reason that names Selenide and fixStep web', async () => {
    const { states } = await pick({ web: ['selenium', 'selenide'], approach: ['serenity'] });
    const state = states['serenity'];
    expect(state?.state).toBe('disabled');
    if (state?.state !== 'disabled') return;
    expect(state.reasons.some((r) => r.reason.en.includes('Selenide') && r.fixStep === 'web')).toBe(true);
  });

  it('selenium-jupiter is disabled with JUnit 5 and TestNG, with one reason that names JUnit 6', async () => {
    for (const runner of ['junit5', 'testng']) {
      const { states } = await pick({ runner: [runner], web: ['selenium'] });
      const state = states['selenium-jupiter'];
      expect(state?.state, runner).toBe('disabled');
      if (state?.state !== 'disabled') continue;
      expect(state.reasons, runner).toHaveLength(1);
      expect(state.reasons[0]?.reason.en).toContain('JUnit 6');
      expect(state.reasons[0]?.fixStep).toBe('runner');
    }
    expect((await pick({ runner: ['junit6'], web: ['selenium'] })).states['selenium-jupiter']?.state).toBe('enabled');
  });

  it('selenium-jupiter also needs Selenium', async () => {
    const { states } = await pick({ runner: ['junit6'], web: ['playwright'] });
    const state = states['selenium-jupiter'];
    expect(state?.state).toBe('disabled');
    if (state?.state !== 'disabled') return;
    expect(state.reasons).toHaveLength(1);
    expect(state.reasons[0]?.fixStep).toBe('web');
  });

  it('stagehand needs Playwright and is shown as deprecated', async () => {
    const { real, states } = await pick({ web: ['selenium'] });
    const state = states['stagehand'];
    expect(state?.state).toBe('disabled');
    if (state?.state === 'disabled') expect(state.reasons[0]?.fixStep).toBe('web');
    expect((await pick({ web: ['playwright'] })).states['stagehand']?.state).toBe('enabled');
    const option = real.options.find((o) => o.id === 'stagehand');
    expect(option?.status).toBe('deprecated');
    expect(option?.deprecatedNote?.en).toBe('No release or commit since June 2022.');
  });

  it('selects Playwright and Selenium together', async () => {
    const { real, selection, states } = await pick({ web: ['playwright', 'selenium'] });
    expect(states['playwright']?.state).toBe('enabled');
    expect(states['selenium']?.state).toBe('enabled');
    expect(validateSelection(real, selection)).toEqual([]);
  });

  it('keeps an old single-engine selection valid; flags an option that is no longer enabled', async () => {
    const real = await realCatalog();
    for (const web of ['playwright', 'selenium']) {
      const old = { ...defaultSelection(real, project), choices: { ...defaultSelection(real, project).choices, web: [web] } };
      expect(validateSelection(real, old), web).toEqual([]);
    }
    const stale = await pick({ runner: ['testng'], web: ['selenium'], extras: [] });
    const withJupiter = { ...stale.selection, choices: { ...stale.selection.choices, web: ['selenium', 'selenium-jupiter'] } };
    const issues = validateSelection(real, withJupiter);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'SELECTED_DISABLED', stepId: 'web', optionId: 'selenium-jupiter' });
  });
});
