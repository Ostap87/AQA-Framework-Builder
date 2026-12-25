import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection } from '@fb/engine';
import type { ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { languageDirs, run } from '../src/main.ts';

// Plan 7a, Task 1: the CLI picks catalog/<language> and templates/<language>; `fb validate` checks every catalog.
// Plan 9a: the same for Python, the third language.

const REPO = join(import.meta.dirname, '..', '..', '..');
const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev'],
  includeExamples: true,
};

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

/**
 * A minimal catalog in `<root>/catalog/<language>` with a `build` and a `runner` option, both using the template folder
 * `core` (created in `<root>/templates/<language>`). The TypeScript and Python ones support single-module projects only.
 */
function writeCatalog(root: string, language: 'java' | 'typescript' | 'python', build: string, runner: string): void {
  const dir = join(root, 'catalog', language);
  mkdirSync(join(dir, 'steps'), { recursive: true });
  mkdirSync(join(dir, 'options', 'build'), { recursive: true });
  mkdirSync(join(dir, 'options', 'runner'), { recursive: true });
  cpSync(join(REPO, 'catalog', 'java', 'schema'), join(dir, 'schema'), { recursive: true });
  const structures = language === 'java' ? {} : { structures: ['single'] };
  writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ catalogVersion: '2026.12.1', language, ...structures }));
  const step = (id: string, order: number) => `id: ${id}\norder: ${order}\ntitle: { en: ${id}, uk: ${id} }\nselect: single\nrequired: true\n`;
  writeFileSync(join(dir, 'steps', 'build.yaml'), step('build', 1));
  writeFileSync(join(dir, 'steps', 'runner.yaml'), step('runner', 2));
  const option = (id: string, stepId: string, version: string) =>
    [
      `id: ${id}`,
      `step: ${stepId}`,
      `name: ${id}`,
      'summary: { en: s, uk: s }',
      'details: { en: d, uk: d }',
      'status: active',
      'pricing: { model: free }',
      'license: { spdx: MIT }',
      'default: true',
      'depth: full',
      'module: root',
      'versions:',
      '  - label: current',
      `    version: "${version}"`,
      '    artifacts: []',
      ...(language === 'java' ? [] : [`    packages: [{ name: ${id}, version: "${version}.0.0", dev: true }]`]),
      // Plan 7g: a TypeScript project needs exactly one option with a testRunner (the runner).
      ...(language === 'typescript' && stepId === 'runner'
        ? ['    testRunner: { command: playwright test, tagFilter: grep, serial: --workers=1, passWithNoTests: --pass-with-no-tests, configFile: playwright.config.ts }']
        : []),
      'templates: [core]',
      'verifiedAt: "2026-12-12"',
      'sourceUrls: ["https://www.npmjs.com/"]',
      '',
    ].join('\n');
  writeFileSync(join(dir, 'options', 'build', `${build}.yaml`), option(build, 'build', build.replace(/^\D+/, '')));
  writeFileSync(join(dir, 'options', 'runner', `${runner}.yaml`), option(runner, 'runner', '1'));
  mkdirSync(join(root, 'templates', language, 'core'), { recursive: true });
}

const writeTsCatalog = (root: string): void => {
  writeCatalog(root, 'typescript', 'node-24', 'playwright-test');
  // Plan 7a Task 3: the TypeScript generator needs a non-empty core folder.
  writeFileSync(join(root, 'templates', 'typescript', 'core', 'README.md.hbs'), '# {{project.name}}\n');
};

let tmp: string;
let javaSelection: Selection;
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-lang-'));
  javaSelection = defaultSelection(await loadCatalogFromDir(join(REPO, 'catalog', 'java')), project);
  writeTsCatalog(tmp);
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function selectionFile(name: string, selection: object): string {
  const file = join(tmp, `${name}.json`);
  writeFileSync(file, JSON.stringify(selection));
  return file;
}

const tsSelection = { language: 'typescript', project, structure: 'single', choices: { build: ['node-24'], runner: ['playwright-test'] } };

// Each generation loads the whole Java catalog, which is slow under a parallel `npm test`.
describe('fb generate picks the catalog by language (plan 7a)', { timeout: 60_000 }, () => {
  it('maps a language to catalog/<language> and templates/<language>', () => {
    expect(languageDirs('java', '/repo')).toEqual({ catalog: join('/repo', 'catalog', 'java'), templates: join('/repo', 'templates', 'java') });
    expect(languageDirs('typescript', '/repo')).toEqual({
      catalog: join('/repo', 'catalog', 'typescript'),
      templates: join('/repo', 'templates', 'typescript'),
    });
    expect(languageDirs('python', '/repo')).toEqual({ catalog: join('/repo', 'catalog', 'python'), templates: join('/repo', 'templates', 'python') });
  });

  it('uses selection.language: a TypeScript selection reaches the TypeScript generator through catalog/typescript', async () => {
    const c = capture();
    const code = await run(['generate', '--selection', selectionFile('ts', tsSelection), '--out', join(tmp, 'out-ts')], c.io, { repoRoot: tmp });
    expect(c.out.stderr).toBe('');
    expect(code).toBe(0);
    const manifest = JSON.parse(readFileSync(join(tmp, 'out-ts', 'demo-tests', 'package.json'), 'utf8')) as { engines: unknown };
    expect(manifest.engines).toEqual({ node: '>=24' });
    expect(readFileSync(join(tmp, 'out-ts', 'demo-tests', 'README.md'), 'utf8')).toBe(`# ${project.name}\n`);
  });

  it('--language overrides the selection: typescript for a selection without language', async () => {
    const { language: _language, ...bare } = tsSelection;
    const c = capture();
    const argv = ['generate', '--selection', selectionFile('ts-bare', bare), '--out', join(tmp, 'out-ts-bare'), '--language', 'typescript'];
    expect(await run(argv, c.io, { repoRoot: tmp })).toBe(0);
    expect(existsSync(join(tmp, 'out-ts-bare', 'demo-tests', 'package.json'))).toBe(true);
    const stamp = JSON.parse(readFileSync(join(tmp, 'out-ts-bare', 'demo-tests', 'package.json'), 'utf8')) as { name: string };
    expect(stamp.name).toBe('demo-tests');
  });

  it('a selection without language is Java: catalog/java and templates/java of the repository', async () => {
    const c = capture();
    const out = join(tmp, 'out-java');
    expect(await run(['generate', '--selection', selectionFile('java', javaSelection), '--out', out], c.io)).toBe(0);
    expect(c.out.stderr).toBe('');
    expect(existsSync(join(out, 'demo-tests', 'pom.xml'))).toBe(true);
    expect(JSON.parse(readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8')).selection).not.toHaveProperty('language');
  });

  it('--language java wins over a typescript selection and writes no language key', async () => {
    const c = capture();
    const out = join(tmp, 'out-java-flag');
    const argv = ['generate', '--selection', selectionFile('java-ts', { ...javaSelection, language: 'typescript' }), '--out', out, '--language', 'java'];
    expect(await run(argv, c.io)).toBe(0);
    expect(JSON.parse(readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8')).selection).not.toHaveProperty('language');
  });

  it('a TypeScript selection against an explicit Java --catalog exits 2 with LANGUAGE_MISMATCH', async () => {
    const c = capture();
    const argv = [
      'generate', '--selection', selectionFile('ts-java', { ...javaSelection, language: 'typescript' }), '--out', join(tmp, 'out-mismatch'),
      '--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java'),
    ];
    expect(await run(argv, c.io)).toBe(2);
    expect(c.out.stderr).toContain('[LANGUAGE_MISMATCH]');
  });

  it('--language python against an explicit Java --catalog exits 2 with LANGUAGE_MISMATCH (plan 9a)', async () => {
    const c = capture();
    const argv = [
      'generate', '--selection', selectionFile('py-java', javaSelection), '--out', join(tmp, 'out-py-mismatch'), '--language', 'python',
      '--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java'),
    ];
    expect(await run(argv, c.io)).toBe(2);
    expect(c.out.stderr).toContain('[LANGUAGE_MISMATCH]');
  });

  it('exits 64 for an unknown --language and 2 for an unknown language in the selection', async () => {
    let c = capture();
    expect(await run(['generate', '--selection', selectionFile('j', javaSelection), '--out', join(tmp, 'x'), '--language', 'cobol'], c.io)).toBe(64);
    expect(c.out.stderr).toContain('--language must be one of java, typescript, python, csharp');
    c = capture();
    expect(await run(['generate', '--selection', selectionFile('cobol', { ...javaSelection, language: 'cobol' }), '--out', join(tmp, 'y')], c.io)).toBe(2);
    expect(c.out.stderr).toContain('"cobol"');
  });
});

describe('fb validate without --catalog checks every catalog/*/catalog.json folder (plans 7a, 9a)', { timeout: 60_000 }, () => {
  it('validates each language catalog with its own templates and the combos of its language', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fb-lang-validate-'));
    try {
      writeCatalog(root, 'java', 'java-21', 'junit6');
      writeTsCatalog(root);
      writeCatalog(root, 'python', 'python-314', 'pytest');
      mkdirSync(join(root, 'catalog', 'notes')); // no catalog.json: not a catalog
      mkdirSync(join(root, 'harness', 'combos'), { recursive: true });
      const javaCombo = { project: { ...project, artifactId: 'java-smoke' }, structure: 'single', choices: { build: ['java-21'], runner: ['junit6'] } };
      writeFileSync(join(root, 'harness', 'combos', 'java-smoke.json'), JSON.stringify(javaCombo));
      const validate = async (args: string[] = []) => {
        const c = capture();
        const code = await run(['validate', ...args], c.io, { repoRoot: root, cwd: root, now: () => new Date('2026-12-12T10:00:00Z') });
        // The fixture catalogs have no changelog files; only the other lines matter here.
        return { code, lines: c.out.stdout.trimEnd().split('\n').filter((l) => !l.includes('changelog')) };
      };

      // Each catalog finds its template folder in templates/<language>; the Java combo covers the Java options only, so
      // the TypeScript and Python options are uncovered and the Java combo is not checked against the other catalogs.
      const first = await validate();
      expect(first.lines).toEqual([
        expect.stringMatching(/^java: fb validate: \d+ problems?\.$/),
        "catalog/python/options/build/python-314.yaml:1:1: option 'python-314' is in no harness combo: add it to one in harness/combos (or add a combo) so the harness builds it.",
        "catalog/python/options/runner/pytest.yaml:1:1: option 'pytest' is in no harness combo: add it to one in harness/combos (or add a combo) so the harness builds it.",
        expect.stringMatching(/^python: fb validate: \d+ problems\.$/),
        "catalog/typescript/options/build/node-24.yaml:1:1: option 'node-24' is in no harness combo: add it to one in harness/combos (or add a combo) so the harness builds it.",
        "catalog/typescript/options/runner/playwright-test.yaml:1:1: option 'playwright-test' is in no harness combo: add it to one in harness/combos (or add a combo) so the harness builds it.",
        expect.stringMatching(/^typescript: fb validate: \d+ problems\.$/),
      ]);
      expect(first.code).toBe(1);

      // A TypeScript and a Python combo cover their options and are not checked against the other catalogs.
      writeFileSync(join(root, 'harness', 'combos', 'ts-smoke.json'), JSON.stringify({ ...tsSelection, project: { ...project, artifactId: 'ts-smoke' } }));
      const pyCombo = { language: 'python', project: { ...project, artifactId: 'py-smoke' }, structure: 'single', choices: { build: ['python-314'], runner: ['pytest'] } };
      writeFileSync(join(root, 'harness', 'combos', 'py-smoke.json'), JSON.stringify(pyCombo));
      expect((await validate()).lines).toEqual([
        expect.stringMatching(/^java: fb validate: \d+ problems?\.$/),
        expect.stringMatching(/^python: fb validate: \d+ problems?\.$/),
        expect.stringMatching(/^typescript: fb validate: \d+ problems?\.$/),
      ]);

      // --catalog validates one catalog, without a language prefix; its templates are templates/<catalog.json language>.
      expect((await validate(['--catalog', join(root, 'catalog', 'typescript')])).lines).toEqual([expect.stringMatching(/^fb validate: \d+ problems?\.$/)]);
      expect((await validate(['--catalog', join(root, 'catalog', 'python')])).lines).toEqual([expect.stringMatching(/^fb validate: \d+ problems?\.$/)]);
      expect((await validate(['--templates', join(root, 'templates', 'java')])).code).toBe(64);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
