import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import { parse } from 'yaml';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

// R-YR20..: the values of .env.<ENV> and of the shell reach the tests service of compose.yaml. `docker compose config`
// resolves the effective values (it needs the compose CLI, not a running engine), so these tests prove values, not names.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const LANGUAGES = ['python', 'typescript'] as const;
type Language = (typeof LANGUAGES)[number];
const STARTER: Record<Language, string> = {
  python: 'py-starter-web-infrastructure-single',
  typescript: 'ts-starter-web-infrastructure-single',
};

const catalogs = {} as Record<Language, Catalog>;
// Before the tests are collected: each project of `projects` below has a test of its own.
for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));

const combo = (name: string): Selection =>
  readCombo(join(ROOT, 'harness', 'combos', `${name}.json`)).selection as Selection;
/** The templates of a language, each read from the disk once: the tests generate many projects. */
function cachedTemplates(language: Language): TemplateSource {
  const source = fsTemplateSource(join(ROOT, 'templates', language));
  const once = <T>(load: (key: string) => T): ((key: string) => T) => {
    const known = new Map<string, T>();
    return (key) => {
      if (!known.has(key)) known.set(key, load(key));
      return known.get(key)!;
    };
  };
  return { list: once((folder) => source.list(folder)), read: once((path) => source.read(path)) };
}
const templates = { python: cachedTemplates('python'), typescript: cachedTemplates('typescript') };
const gen = (language: Language, selection: Selection): FileTree =>
  generate(resolve(catalogs[language], selection), templates[language], { generatorVersion: '0.1.0' });
const starter = (language: Language, project: Partial<Selection['project']> = {}): FileTree => {
  const selection = combo(STARTER[language]);
  return gen(language, { ...selection, project: { ...selection.project, ...project } });
};
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const namesOf = (tree: FileTree): string[] =>
  text(tree, 'compose.env')
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#'));

const composeVersion = spawnSync('docker', ['compose', 'version', '--short'], { encoding: 'utf8' });
/** Without the compose CLI nothing is proven: a failure on a CI, a skip that says so on a developer's machine. */
function requireCompose(context: TestContext): void {
  if (composeVersion.status === 0) return;
  const reason = 'docker compose is not available: the effective values of compose.yaml are NOT proven';
  if (process.env['CI']) throw new Error(reason);
  context.skip(reason);
}

const folders: string[] = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** The environment of the tests service as Compose resolves it, with `files` next to compose.yaml and `shell` set. */
function effective(tree: FileTree, files: Record<string, string>, shell: Record<string, string> = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'fb-compose-'));
  folders.push(folder);
  // Only the compose files: the generated .env.<env> files (git-ignored) are not there on a CI.
  for (const path of ['compose.yaml', 'compose.env']) {
    if (tree.has(path)) writeFileSync(join(folder, path), text(tree, path));
  }
  mkdirSync(join(folder, 'infra', 'keycloak'), { recursive: true });
  for (const [path, content] of Object.entries(files)) writeFileSync(join(folder, path), content);
  // The variables of this machine must not leak into the result: only what the docker CLI needs stays.
  const kept = /^(path|pathext|systemroot|systemdrive|comspec|temp|tmp|home|userprofile|appdata|localappdata|programdata|programfiles.*|docker_config)$/i;
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => kept.test(key)));
  const run = spawnSync('docker', ['compose', 'config', '--format', 'json'], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...base, ...shell },
  });
  if (run.status !== 0) throw new Error(`docker compose config failed: ${run.stderr}`);
  // `config` prints a file that can be read again: a `$` of a value is written as `$$`.
  const environment = JSON.parse(run.stdout).services.tests.environment as Record<string, string | null>;
  return Object.fromEntries(Object.entries(environment).map(([key, value]) => [key, value?.replaceAll('$$', '$') ?? null]));
}

describe.each(LANGUAGES)('the effective environment of compose.yaml, %s', (language) => {
  const FILE =
    "BASE_URL=https://file.example.test\nAUTH_ISSUER=https://idp.example.test\nAUTH_CLIENT_SECRET='fake$ecret'\nMY_OWN=1\n";
  const FROM_FILE = {
    BASE_URL: 'https://file.example.test',
    AUTH_ISSUER: 'https://idp.example.test',
    AUTH_CLIENT_SECRET: 'fake$ecret',
    MY_OWN: '1',
  };

  it('every value of .env.<ENV> reaches the container', (context) => {
    requireCompose(context);
    expect(effective(starter(language), { '.env.dev': FILE })).toMatchObject({ ENV: 'dev', ...FROM_FILE });
  });

  it('every variable that compose.env names reaches the container from the file and, over it, from the shell', (context) => {
    requireCompose(context);
    const tree = starter(language);
    const names = namesOf(tree);
    const all = (value: string): Record<string, string> => Object.fromEntries(names.map((name) => [name, value]));
    const file = names.map((name) => `${name}=file\n`).join('');
    expect(effective(tree, { '.env.dev': file })).toMatchObject(all('file'));
    expect(effective(tree, { '.env.dev': file }, all('shell'))).toMatchObject(all('shell'));
  });

  it('a shell value wins over the file and leaves the other values of the file alone', (context) => {
    requireCompose(context);
    const shell = { BASE_URL: 'https://shell.example.test' };
    expect(effective(starter(language), { '.env.dev': FILE }, shell)).toMatchObject({ ...FROM_FILE, ...shell });
  });

  it('works without a .env.<ENV> file: only the shell values and the fixed ones are there', (context) => {
    requireCompose(context);
    const shell = { BASE_URL: 'https://ci.example.test', AUTH_CLIENT_SECRET: 'fake-ci' };
    const environment = effective(starter(language), {}, shell);
    const set = Object.entries(environment).filter(([key]) => key !== 'PW_CHANNEL');
    expect(Object.fromEntries(set)).toEqual({ ENV: 'dev', ...shell });
  });

  it.for([
    ['the default environment is the first one of the project', {}, 'qa'],
    ['an empty ENV means the default environment', { ENV: '' }, 'qa'],
    ['ENV picks another file', { ENV: 'stage' }, 'stage'],
  ] as const)('%s', ([, shell, environment], context) => {
    requireCompose(context);
    const tree = starter(language, { environments: ['qa', 'stage'] });
    const files = { '.env.qa': 'MY_OWN=qa\n', '.env.stage': 'MY_OWN=stage\n', '.env.dev': 'MY_OWN=dev\n' };
    expect(effective(tree, files, shell)).toMatchObject({ ENV: environment, MY_OWN: environment });
  });

  if (language === 'typescript') {
    it('DEMO_SUT and DEMO_SUT_PORT reach the container from the shell and from the file', (context) => {
      requireCompose(context);
      const demo = { DEMO_SUT: 'false', DEMO_SUT_PORT: '4999' };
      expect(effective(starter(language), { '.env.dev': 'DEMO_SUT=true\n' }, demo)).toMatchObject(demo);
      expect(effective(starter(language), { '.env.dev': 'DEMO_SUT=false\nDEMO_SUT_PORT=4999\n' })).toMatchObject(demo);
    });
  }
});

describe('the files behind it (no Docker needed)', () => {
  /** Options the image excludes, by the constraints of the catalog: the rest must appear in one of the projects. */
  const NEVER_WITH_DOCKER = {
    python: ['axe-selenium', 'podman', 'selenium', 'selenium-grid', 'seleniumbase'],
    typescript: ['jest', 'podman', 'vitest'],
  };

  /** Projects with a container that together have every option its constraints allow: few, so the test stays cheap. */
  const projects = (language: Language) => {
    const catalog = catalogs[language];
    const starter = combo(STARTER[language]);
    const isMulti = (step: string): boolean => catalog.steps.find(({ id }) => id === step)?.select === 'multi';
    const withPlaywright = { runner: starter.choices.runner ?? [], web: ['playwright-web'], infrastructure: ['docker'] };
    const single = Object.fromEntries(Object.entries(starter.choices).filter(([step]) => !isMulti(step)));
    const bases: Selection['choices'][] = [
      starter.choices,
      // What other options need, and no host, browser or library of the starter in the way.
      { ...single, ...withPlaywright, ci: ['azure-pipelines'], db: ['postgresql'] },
      { ...single, ...withPlaywright, vcs: ['gitlab'] },
      ...(language === 'typescript' ? [{ ...single, ...withPlaywright, web: [] }] : []),
    ];
    let left = catalog.options.filter((option) => option.status !== 'hidden');
    const selections: Selection[] = [];
    const baseIssues: unknown[] = [];
    for (const base of bases) {
      baseIssues.push(...validateSelection(catalog, { ...starter, choices: base }));
      for (let progress = true; progress; ) {
        progress = false;
        let choices = base;
        const add = (option: (typeof left)[number]): boolean => {
          const chosen = choices[option.step];
          if (!isMulti(option.step) && chosen !== base[option.step]) return false;
          const next = { ...choices, [option.step]: [...new Set([...(isMulti(option.step) ? (chosen ?? []) : []), option.id])] };
          if (validateSelection(catalog, { ...starter, choices: next }).length > 0) return false;
          choices = next;
          return true;
        };
        // Again until nothing fits: an option may need one that comes later in the catalog.
        for (let count = -1; count !== left.length; ) {
          count = left.length;
          left = left.filter((option) => !add(option));
          progress ||= left.length < count;
        }
        if (progress) selections.push({ ...starter, choices });
      }
    }
    return { selections, baseIssues, never: left.map((option) => option.id).sort() };
  };

  describe.each(LANGUAGES)('compose.env of %s names every key of .env.example, once and without a value', (language) => {
    const { selections, baseIssues, never } = projects(language);

    it('in projects that together have every option a container allows', () => {
      expect(baseIssues).toEqual([]);
      expect(never).toEqual(NEVER_WITH_DOCKER[language]);
      expect(selections.length).toBeGreaterThan(0);
    });

    // One test per project (W5): generating all of them in one took most of its time limit on a busy machine.
    it.each(selections.map((selection, i) => [i + 1, selection] as const))('project %i', (_number, selection) => {
      const tree = gen(language, selection);
      const names = namesOf(tree);
      expect(names.filter((name) => !/^[A-Z][A-Z0-9_]*$/.test(name))).toEqual([]);
      expect(new Set(names).size).toBe(names.length);
      const documented = [...text(tree, '.env.example').matchAll(/^(?:# )?([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]!);
      expect(documented).toContain('BASE_URL');
      // compose.yaml itself sets ENV and, where the image lacks the branded browsers, clears PW_CHANNEL.
      const fixed = Object.keys(environmentOf(tree));
      expect(fixed).toContain('ENV');
      expect(fixed.filter((name) => names.includes(name))).toEqual([]);
      expect(documented.filter((name) => !names.includes(name) && !fixed.includes(name))).toEqual([]);
    });
  });

  /** The `environment` of the tests service; an entry without `=` is the defect of R-P682. */
  function environmentOf(tree: FileTree): Record<string, string> {
    const { tests } = parse(text(tree, 'compose.yaml')).services;
    const entries = tests.environment as string[];
    expect(entries.filter((entry) => !entry.includes('='))).toEqual([]);
    expect(tests.env_file.at(-1)).toEqual({ path: 'compose.env' });
    return Object.fromEntries(entries.map((entry) => [entry.slice(0, entry.indexOf('=')), entry.slice(entry.indexOf('=') + 1)]));
  }

  it.each(LANGUAGES)('compose.env of %s stays out of the image', (language) => {
    expect(text(starter(language), '.dockerignore').split('\n')).toContain('compose.env');
  });

  it('TypeScript clears PW_CHANNEL only when the image has no Microsoft Edge', () => {
    const base = combo(STARTER.typescript);
    const withBrowsers = (browsers: string[]): FileTree => gen('typescript', { ...base, choices: { ...base.choices, browsers } });
    expect(environmentOf(withBrowsers(['chrome']))).toEqual({ ENV: '${ENV:-dev}', PW_CHANNEL: '' });
    const edge = withBrowsers(['chrome', 'edge']);
    expect(environmentOf(edge)).toEqual({ ENV: '${ENV:-dev}' });
    expect(namesOf(edge)).toContain('PW_CHANNEL');
  });
});
