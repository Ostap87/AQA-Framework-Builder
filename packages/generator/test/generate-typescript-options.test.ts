import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { jsString } from '../src/render.ts';
import { packageScripts } from '../src/typescript/package-json.ts';

// Plan 7a, Task 4: the TypeScript option templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const withChoices = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): Selection => ({
  ...defaults,
  project: { ...defaults.project, ...project },
  choices: { ...defaults.choices, ...choices },
});
const gen = (selection: Selection): FileTree => generate(resolve(catalog, selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const paths = (tree: FileTree): string[] => [...tree.keys()];

/** Every option with its own folder and the files it adds (the defaults project has none of them). */
const OPTION_FILES: Record<string, { step: string; files: string[] }> = {
  axios: { step: 'api', files: ['src/api/axios/axiosClient.ts', 'tests/api/users-axios.spec.ts'] },
  zod: { step: 'assertions', files: ['src/schemas/user.ts'] },
  ajv: { step: 'assertions', files: ['src/schemas/jsonSchema.ts', 'src/schemas/user.schema.json'] },
  faker: { step: 'data', files: ['src/data/users.ts'] },
  pino: { step: 'logging', files: ['src/logging/logger.ts'] },
  winston: { step: 'logging', files: ['src/logging/logger.ts'] },
  'allure-playwright': { step: 'reports', files: ['allurerc.mjs'] },
  reportportal: { step: 'reports', files: ['src/reporting/reportPortal.ts', 'tests/reporting/reportportal.spec.ts'] },
  eslint: { step: 'quality', files: ['eslint.config.mjs'] },
  prettier: { step: 'quality', files: ['.prettierrc.json', '.prettierignore'] },
  'tutorial-en': { step: 'learning', files: ['TUTORIAL.md'] },
};

const ALL: Record<string, string[]> = {
  api: ['playwright-request', 'axios'],
  assertions: ['zod', 'ajv'],
  data: ['faker'],
  logging: ['pino'],
  reports: ['allure-playwright', 'monocart-reporter', 'reportportal'],
  tms: ['qase'],
  quality: ['eslint', 'prettier'],
  ci: ['github-actions', 'jenkins', 'teamcity', 'circleci'],
  learning: ['tutorial-en'],
};

describe('TypeScript option templates (plan 7a Task 4)', () => {
  it('jsString quotes like Prettier', () => {
    expect(jsString('Demo Tests')).toBe("'Demo Tests'");
    expect(jsString("Bob's tests")).toBe('"Bob\'s tests"');
    expect(jsString('a "b" \'c\'')).toBe("'a \"b\" \\'c\\''");
    expect(jsString('back\\slash\nline')).toBe("'back\\\\slash\\nline'");
  });

  it('every option with a folder adds its files, and only when chosen', () => {
    const base = paths(gen(defaults));
    for (const { files } of Object.values(OPTION_FILES)) for (const f of files) expect(base).not.toContain(f);
    for (const [id, { step, files }] of Object.entries(OPTION_FILES)) {
      const tree = paths(gen(withChoices({ [step]: [...(defaults.choices[step] ?? []), id] })));
      expect(tree, id).toEqual(expect.arrayContaining(files));
    }
  });

  it('the catalog options point at existing folders; monocart-reporter has none (wired in core)', () => {
    const byId = new Map(catalog.options.map((o) => [o.id, o]));
    for (const id of Object.keys(OPTION_FILES)) expect(byId.get(id)?.templates, id).toEqual([id]);
    expect(byId.get('monocart-reporter')?.templates ?? []).toEqual([]);
    for (const vcs of ['github', 'gitlab', 'bitbucket', 'azure-repos']) expect(byId.get(vcs)?.templates).toEqual([`vcs-${vcs}`]);
  });

  it('a project per option has the npm scripts of its options', () => {
    const base = ['test', 'test:smoke', 'typecheck'];
    const scripts = (choices: Record<string, string[]>): string[] =>
      Object.keys(packageScripts(resolve(catalog, withChoices(choices))));
    expect(scripts({})).toEqual(base);
    expect(scripts({ quality: ['eslint'] })).toEqual([...base, 'lint']);
    expect(scripts({ quality: ['prettier'] })).toEqual([...base, 'format', 'format:check']);
    expect(scripts({ reports: ['allure-playwright'] })).toEqual([...base, 'report:allure']);
    expect(scripts({ reports: ['monocart-reporter'] })).toEqual(base);
    const libraries: Record<string, string[]>[] = [{ api: ['axios'] }, { assertions: ['zod', 'ajv'] }, { data: ['faker'] }, { logging: ['pino'] }];
    for (const choices of libraries) {
      expect(scripts(choices)).toEqual(base);
    }
    const tree = gen(withChoices(ALL));
    expect(Object.keys((JSON.parse(text(tree, 'package.json')) as { scripts: object }).scripts)).toEqual([
      ...base,
      'report:allure',
      'lint',
      'format',
      'format:check',
    ]);
  });

  it('eslint.config.mjs is a flat config with the recommended and Playwright rules; Prettier matches the code style', () => {
    const tree = gen(withChoices({ quality: ['eslint', 'prettier'] }));
    const eslint = text(tree, 'eslint.config.mjs');
    expect(eslint).toContain('js.configs.recommended');
    expect(eslint).toContain('tseslint.configs.recommended');
    expect(eslint).toContain("files: ['tests/**/*.ts']");
    expect(eslint).toContain("playwright.configs['flat/recommended']");
    const prettier = JSON.parse(text(tree, '.prettierrc.json')) as Record<string, unknown>;
    expect(prettier).toMatchObject({ printWidth: 120, singleQuote: true, trailingComma: 'all' });
    expect(text(tree, '.prettierignore')).toContain('*.md');
    // The fixture's empty object pattern gets an eslint-disable comment only when ESLint is chosen.
    expect(text(gen(withChoices({ logging: ['pino'], quality: ['eslint'] })), 'src/fixtures.ts')).toContain(
      'eslint-disable-next-line no-empty-pattern',
    );
    expect(text(gen(withChoices({ logging: ['pino'] })), 'src/fixtures.ts')).not.toContain('eslint-disable');
  });

  it('wires the libraries into the examples', () => {
    const tree = gen(withChoices(ALL));
    const users = text(tree, 'tests/api/users.spec.ts');
    expect(users).toContain("expectJsonSchema('user.schema.json', body)");
    expect(users).toContain('parseWith(UserSchema, body)');
    expect(users).toContain('const user = newUser();');
    expect(text(tree, 'tests/api/users-axios.spec.ts')).toContain("{ tag: '@smoke' }");
    expect(text(tree, 'tests/web/login.spec.ts')).toContain("from '../../src/fixtures.ts'");
    expect(text(tree, 'src/api/ApiClient.ts')).toContain('componentLogger(this.constructor.name)');
    expect(text(tree, 'src/config/env.ts')).toContain("logLevel: read('LOG_LEVEL', 'info')");
    expect(text(tree, 'src/config/env.ts')).toContain("process.env['RUN_ID'] = runId;");
    expect(text(tree, '.env.example')).toMatch(/LOG_LEVEL=\n[\s\S]*RUN_ID=\n/);
    expect(text(tree, 'allurerc.mjs')).toContain("name: 'TS Defaults Node24 Single'");
    expect(text(tree, 'playwright.config.ts')).toContain("['junit', { outputFile: 'test-results/junit.xml' }]");
    expect(text(tree, 'README.md')).toContain('## Framework modules');
    expect(text(tree, 'README.md')).toContain('## Code quality');
    // Without them, the examples keep the plain Playwright code.
    const plain = gen(withChoices({ ci: [] }));
    expect(text(plain, 'tests/api/users.spec.ts')).not.toMatch(/schema|newUser/i);
    expect(text(plain, 'playwright.config.ts')).not.toContain('junit');
    // Only the list and HTML reporters fit on one line, as Prettier prints them (plan 7f1d2).
    expect(text(plain, 'playwright.config.ts')).toContain("  reporter: [['list'], ['html', { open: 'never' }]],\n");
    expect(text(plain, 'src/config/env.ts')).not.toMatch(/LOG_LEVEL|RUN_ID/);
  });

  it('axios without the request fixture: no fixtures.ts, the Axios spec stands alone', () => {
    const tree = gen(withChoices({ api: ['axios'] }));
    expect(paths(tree)).not.toContain('src/fixtures.ts');
    expect(text(tree, 'tests/api/users-axios.spec.ts')).toContain("from '@playwright/test'");
  });

  it('VCS options write the CODEOWNERS and pull request templates with npm commands', () => {
    const files: Record<string, string[]> = {
      github: ['.github/CODEOWNERS', '.github/pull_request_template.md'],
      gitlab: ['.gitlab/CODEOWNERS', '.gitlab/merge_request_templates/Default.md'],
      bitbucket: ['.bitbucket/CODEOWNERS'],
      'azure-repos': ['.azuredevops/pull_request_template.md'],
    };
    for (const [vcs, expected] of Object.entries(files)) {
      const tree = gen(withChoices({ vcs: [vcs], ci: [], quality: ['eslint'] }));
      const vcsFiles = paths(tree).filter((p) => /^\.(github|gitlab|bitbucket|azuredevops)\//.test(p));
      expect(vcsFiles.sort(), vcs).toEqual([...expected].sort());
      for (const f of expected.filter((p) => p.endsWith('.md'))) {
        expect(text(tree, f)).toContain('`npm run test:smoke`');
        expect(text(tree, f)).toContain('`npm run lint`');
        expect(text(tree, f)).not.toMatch(/mvnw|format:check/);
      }
    }
  });

  it('tutorials render in English and Ukrainian, describe the chosen steps and their files', () => {
    const en = text(gen(withChoices({ ...ALL, learning: ['tutorial-en'] })), 'TUTORIAL.md');
    expect(en).toContain('# Tutorial: TS Defaults Node24 Single');
    expect(en).toContain('### Exercise: a page object and a web test');
    expect(en).toContain('### Exercise: an API test');
    expect(en).toContain('`src/data/users.ts`');
    expect(en).toMatch(/Chosen CI: CircleCI, GitHub Actions, Jenkins[^,]*, TeamCity[^,\n]*\./);
    expect(en).toMatch(/- \*\*Axios\*\* 1\.22\.0: .*\n {2}Files: `src\/api\/axios\/axiosClient\.ts`/);
    const uk = text(gen(withChoices({ learning: ['tutorial-uk'] })), 'TUTORIAL.md');
    expect(uk).toContain('# Посібник: TS Defaults Node24 Single');
    expect(uk).toContain('### Вправа: page object і вебтест');
    expect(uk).not.toMatch(/\?\?\?|�|Ð|â€/);
    // The axios-only project gets the Axios variant of the API exercise.
    const axiosOnly = text(gen(withChoices({ api: ['axios'], learning: ['tutorial-en'] })), 'TUTORIAL.md');
    expect(axiosOnly).toContain('createApiClient().get<unknown>');
  });

  it('tutorials of a project without examples have no exercises that need the demo SUT or UsersApi', () => {
    for (const id of ['tutorial-en', 'tutorial-uk']) {
      const md = text(gen(withChoices({ ...ALL, learning: [id] }, { includeExamples: false })), 'TUTORIAL.md');
      expect(md, id).not.toContain('UsersApi');
      expect(md, id).not.toContain('Demo SUT');
      expect(md, id).not.toMatch(/\?\?\?|\uFFFD/);
    }
  });

  it('every file of an all-options project is LF-only and fully rendered', () => {
    for (const [path, file] of gen(withChoices(ALL))) {
      expect(String(file.content), path).not.toMatch(/\r|(?<!\$)\{\{|\?\?\?/);
    }
  });
});
