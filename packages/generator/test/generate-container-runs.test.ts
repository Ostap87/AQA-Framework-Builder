import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// R-T810..: Docker tests asked for by name fail without Docker, PW_CHANNEL does not reach a Playwright server, the images
// run without root, and every variable of .env.example is in compose.env (TypeScript and Python).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = join(ROOT, 'harness', 'combos');
const LANGUAGES = ['python', 'typescript'] as const;
type Language = (typeof LANGUAGES)[number];

const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

const combo = (name: string): Selection => readCombo(join(COMBOS, `${name}.json`)).selection as Selection;
const gen = (language: Language, selection: Selection): FileTree =>
  generate(resolve(catalogs[language], selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};

const folders: string[] = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

describe('dockerAvailable() of the @docker tests (TypeScript)', () => {
  /** What dockerAvailable() of the generated project answers with a container runtime, or without one. */
  function answer(runtime: boolean, environment: { [name: string]: string | undefined }): string {
    const folder = mkdtempSync(join(tmpdir(), 'fb-docker-'));
    folders.push(folder);
    const stub = join(folder, 'node_modules', 'testcontainers');
    mkdirSync(stub, { recursive: true });
    writeFileSync(join(stub, 'package.json'), '{"type":"module","exports":"./index.js"}');
    const result = runtime ? 'return {};' : "throw new Error('Could not find a working container runtime strategy');";
    writeFileSync(join(stub, 'index.js'), `export async function getContainerRuntimeClient() { ${result} }\n`);
    writeFileSync(join(folder, 'package.json'), '{"type":"module"}');
    writeFileSync(join(folder, 'dockerRuntime.ts'), text(gen('typescript', combo('ts-infra-docker-single')), 'src/docker/dockerRuntime.ts'));
    writeFileSync(
      join(folder, 'main.mjs'),
      "import { dockerAvailable } from './dockerRuntime.ts';\n" +
        'console.log(await dockerAvailable().then(String, (error) => `fails: ${error.message}`));\n',
    );
    const inherited = Object.entries(process.env).filter(([key]) => !/^(npm_lifecycle_event|require_docker|ci)$/i.test(key));
    const run = spawnSync(process.execPath, ['main.mjs'], {
      cwd: folder,
      encoding: 'utf8',
      env: { ...Object.fromEntries(inherited), ...environment },
    });
    if (run.status !== 0) throw new Error(run.stderr);
    return run.stdout.trim();
  }

  it('without Docker: false in an ordinary run, a clear failure when the Docker tests were asked for', () => {
    for (const ordinary of [{}, { npm_lifecycle_event: 'test' }, { CI: 'true' }, { npm_lifecycle_event: 'test:docker', REQUIRE_DOCKER: '0' }])
      expect(answer(false, ordinary), JSON.stringify(ordinary)).toBe('false');
    for (const asked of [{ npm_lifecycle_event: 'test:docker' }, { REQUIRE_DOCKER: '1' }, { REQUIRE_DOCKER: ' True ' }]) {
      const failure = answer(false, asked);
      expect(failure, JSON.stringify(asked)).toMatch(/^fails: Docker is required here .*Could not find a working container runtime strategy/);
      expect(failure).toContain('REQUIRE_DOCKER=0');
    }
  });

  it('with Docker: true, whatever was asked for', () => {
    expect(answer(true, {})).toBe('true');
    expect(answer(true, { npm_lifecycle_event: 'test:docker' })).toBe('true');
  });
});

describe('PW_CHANNEL and a Playwright server (TypeScript)', () => {
  it('the channel of this machine is not sent to the server', () => {
    for (const name of ['ts-infra-docker-single', 'ts-starter-web-infrastructure-single']) {
      const config = text(gen('typescript', combo(name)), 'playwright.config.ts');
      expect(config, name).toContain("const localChannel = env.browserWsEndpoint === '' ? env.browserChannel : undefined;");
      expect(config, name).toContain("use: { ...devices['Desktop Chrome'], channel: localChannel },");
      expect(config.match(/env\.browserChannel/g), name).toHaveLength(1);
    }
  });

  it('a project without a server keeps the plain setting', () => {
    const config = text(gen('typescript', combo('ts-infra-auth-multi')), 'playwright.config.ts');
    expect(config).toContain('channel: env.browserChannel');
    expect(config).not.toContain('localChannel');
  });
});

describe.each(LANGUAGES)('the container of the tests, %s', (language) => {
  const NAMES = {
    typescript: ['ts-infra-docker-single', 'ts-infra-cloud-single'],
    python: ['py-infrastructure-single', 'py-pip-podman-clouds-multi'],
  };

  it('installs and runs as the unprivileged pwuser; any other user can write the reports', () => {
    for (const name of NAMES[language]) {
      const dockerfile = text(gen(language, combo(name)), 'Dockerfile');
      const users = [...dockerfile.matchAll(/^USER (\S+)$/gm)].map((match) => match[1]);
      expect(users.at(-1), name).toBe('pwuser');
      expect(dockerfile, name).toContain('COPY --chown=pwuser:pwuser . .');
      expect(dockerfile.indexOf('USER pwuser'), name).toBeLessThan(dockerfile.indexOf('COPY --chown=pwuser:pwuser . .'));
      expect(dockerfile, name).toMatch(/^RUN chmod a\+rwx \/tests$/m);
    }
  });

  it('Microsoft Edge is installed as root, and the tests still run as pwuser', () => {
    const selection = combo(NAMES[language][0]!);
    const dockerfile = text(gen(language, { ...selection, choices: { ...selection.choices, browsers: ['edge'] } }), 'Dockerfile');
    expect(dockerfile).toMatch(/USER root\nRUN .*playwright install msedge\nUSER pwuser\n/);
  });

  it('every variable of .env.example is passed to the container, whatever the options', () => {
    // compose.yaml sets these two itself.
    const fixed = new Set(['ENV', 'PW_CHANNEL']);
    const options = (selection: Selection): string[] => Object.values(selection.choices).flatMap((ids) => ids ?? []);
    const selections = readdirSync(COMBOS)
      .filter((name) => name.startsWith(language === 'python' ? 'py-' : 'ts-'))
      .map((file) => {
        const selection = combo(file.replace(/\.json$/, ''));
        const infrastructure = selection.choices['infrastructure'] ?? [];
        const container = infrastructure.includes('podman') ? infrastructure : [...new Set([...infrastructure, 'docker'])];
        return { file, selection: { ...selection, choices: { ...selection.choices, infrastructure: container } } };
      })
      .filter(({ selection }) => validateSelection(catalogs[language], selection).length === 0)
      .sort((a, b) => options(b.selection).length - options(a.selection).length || (a.file < b.file ? -1 : 1));
    // The variables come from the options: a combo is generated only when it has an option none before it had.
    const covered = new Set<string>();
    const seen = new Set<string>();
    for (const { file, selection } of selections) {
      if (options(selection).every((id) => covered.has(id))) continue;
      for (const id of options(selection)) covered.add(id);
      const tree = gen(language, selection);
      const names = (path: string, pattern: RegExp): string[] => [...text(tree, path).matchAll(pattern)].map((match) => match[1]!);
      const passed = new Set(names('compose.env', /^([A-Z][A-Z0-9_]*)$/gm));
      const documented = names('.env.example', /^(?:# )?([A-Z][A-Z0-9_]*)=/gm);
      expect(documented.filter((name) => !passed.has(name) && !fixed.has(name)), file).toEqual([]);
      for (const name of documented) seen.add(name);
    }
    expect(covered.size).toBeGreaterThan(100);
    expect([...seen]).toEqual(expect.arrayContaining(['VAULT_ADDR', 'VAULT_TOKEN', 'AWS_REGION', 'AWS_SECRET_ID', 'AUTH_CLIENT_SECRET', 'DB_URL']));
  });
});
