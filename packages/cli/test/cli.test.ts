import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { defaultSelection } from '@fb/engine';
import type { ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { isEntryPoint, run, SUPPORTED_NODE } from '../src/main.ts';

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

let tmp: string;
let selectionFile: string;
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-cli-'));
  const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
  selectionFile = join(tmp, 'selection.json');
  writeFileSync(selectionFile, JSON.stringify(defaultSelection(catalog, project)));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function capture() {
  let out = '';
  let err = '';
  return {
    io: {
      stdout: (s: string) => {
        out += s;
      },
      stderr: (s: string) => {
        err += s;
      },
    },
    out: () => out,
    err: () => err,
  };
}

/** A tiny catalog whose `testng` runner requires Java 25, so selecting it with Java 17 is invalid. */
function writeFixtureCatalog(dir: string): void {
  mkdirSync(join(dir, 'steps'), { recursive: true });
  mkdirSync(join(dir, 'options'), { recursive: true });
  writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ catalogVersion: 'test', language: 'java' }));
  const step = (id: string, order: number) =>
    `id: ${id}\norder: ${order}\ntitle: { en: ${id}, uk: ${id} }\nselect: single\nrequired: true\n`;
  writeFileSync(join(dir, 'steps', 'build.yaml'), step('build', 1));
  writeFileSync(join(dir, 'steps', 'runner.yaml'), step('runner', 2));
  const option = (id: string, stepId: string, extra = '') =>
    `id: ${id}\nstep: ${stepId}\nname: ${id}\nstatus: active\nmodule: root\nversions: []\n${extra}`;
  writeFileSync(join(dir, 'options', 'java-17.yaml'), option('java-17', 'build'));
  const constraint =
    'constraints:\n  - type: requiresAnyOf\n    options: [java-25]\n    reason: { en: Needs Java 25, uk: Needs Java 25 }\n    fixStep: build\n';
  writeFileSync(join(dir, 'options', 'testng.yaml'), option('testng', 'runner', constraint));
}

describe('fb generate (run)', () => {
  it('writes the project tree into <out>/<artifactId> with defaults', async () => {
    const out = join(tmp, 'out-tree');
    const c = capture();
    const code = await run(['generate', '--selection', selectionFile, '--out', out], c.io);
    expect(c.err()).toBe('');
    expect(code).toBe(0);
    expect(existsSync(join(out, 'demo-tests', 'pom.xml'))).toBe(true);
    expect(c.out()).toContain(join(out, 'demo-tests'));
    if (process.platform !== 'win32') {
      expect(statSync(join(out, 'demo-tests', 'mvnw')).mode & 0o777).toBe(0o755);
    }
  });

  it('refuses a non-empty target directory with exit 1', async () => {
    const out = join(tmp, 'out-tree');
    const c = capture();
    expect(await run(['generate', '--selection', selectionFile, '--out', out], c.io)).toBe(1);
    expect(c.err()).toMatch(/not empty/i);
  });

  it('writes <out>/<artifactId>.zip with --zip', async () => {
    const out = join(tmp, 'out-zip');
    const c = capture();
    expect(await run(['generate', '--selection', selectionFile, '--out', out, '--zip'], c.io)).toBe(0);
    const zipPath = join(out, 'demo-tests.zip');
    expect(c.out()).toContain(zipPath);
    const zip = await JSZip.loadAsync(readFileSync(zipPath));
    expect(zip.file('demo-tests/pom.xml')).not.toBeNull();
    expect(readdirSync(out)).toEqual(['demo-tests.zip']);
  });

  it('exits 2 and prints SELECTED_DISABLED for an invalid selection', async () => {
    const catalogDir = join(tmp, 'fixture-catalog');
    writeFixtureCatalog(catalogDir);
    const selection: Selection = {
      project,
      structure: 'single',
      choices: { build: ['java-17'], runner: ['testng'] },
    };
    const file = join(tmp, 'bad-selection.json');
    writeFileSync(file, JSON.stringify(selection));
    const c = capture();
    const code = await run(
      ['generate', '--selection', file, '--out', join(tmp, 'out-bad'), '--catalog', catalogDir],
      c.io,
    );
    expect(code).toBe(2);
    expect(c.err()).toContain('[SELECTED_DISABLED] runner/testng: Needs Java 25 (fix: build)');
    expect(existsSync(join(tmp, 'out-bad'))).toBe(false);
  });

  it('exits 2 and prints project errors', async () => {
    const file = join(tmp, 'bad-project.json');
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
    writeFileSync(file, JSON.stringify(defaultSelection(catalog, { ...project, name: '' })));
    const c = capture();
    expect(await run(['generate', '--selection', file, '--out', join(tmp, 'out-bad2')], c.io)).toBe(2);
    expect(c.err()).toContain('[PROJECT_INVALID] project.name: Project name must not be empty.');
  });

  it('exits 2 for a non-boolean includeExamples instead of writing it to framework-builder.json', async () => {
    const file = join(tmp, 'bad-examples.json');
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
    const selection = defaultSelection(catalog, project);
    writeFileSync(file, JSON.stringify({ ...selection, project: { ...selection.project, includeExamples: ['yes'] } }));
    const c = capture();
    const out = join(tmp, 'out-bad-examples');
    expect(await run(['generate', '--selection', file, '--out', out], c.io)).toBe(2);
    expect(c.err()).toContain('[PROJECT_INVALID] project.includeExamples: Include examples must be true or false.');
    expect(existsSync(out)).toBe(false);
  });

  it('keeps the preset key of a file as a label: Domain notes, no extra options (plan 3l)', async () => {
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
    const file = join(tmp, 'labelled.json');
    writeFileSync(file, JSON.stringify({ ...defaultSelection(catalog, project), preset: 'finance' }));
    const out = join(tmp, 'out-labelled');
    const c = capture();
    expect(await run(['generate', '--selection', file, '--out', out], c.io)).toBe(0);
    expect(readFileSync(join(out, 'demo-tests', 'README.md'), 'utf8')).toContain('## Domain notes: Finance / Banking / FinTech');
    const stamp = JSON.parse(readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8'));
    expect(stamp.selection.preset).toBe('finance');
    expect(stamp.selection.choices.protocols ?? []).not.toContain('prowide-swift');
  });

  it('--preset applies the domain recommendations to the selection (plan 3l)', async () => {
    const out = join(tmp, 'out-preset');
    const c = capture();
    expect(await run(['generate', '--selection', selectionFile, '--out', out, '--preset', 'finance'], c.io)).toBe(0);
    expect(c.err()).toBe('');
    const stamp = JSON.parse(readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8'));
    expect(stamp.selection.preset).toBe('finance');
    expect(stamp.selection.choices.protocols).toContain('prowide-swift');
    expect(Object.values<string[]>(stamp.selection.choices).flat()).not.toContain('hashicorp-vault');
    expect(existsSync(join(out, 'demo-tests', 'src/main/java/com/example/demo/swift/SwiftMessages.java'))).toBe(true);
  });

  it('exits 2 for an unknown preset, given by flag or in the file (plan 3l)', async () => {
    const byFlag = capture();
    expect(await run(['generate', '--selection', selectionFile, '--out', join(tmp, 'out-np1'), '--preset', 'nope'], byFlag.io)).toBe(2);
    expect(byFlag.err()).toContain('Unknown domain preset "nope".');
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
    const file = join(tmp, 'unknown-preset.json');
    writeFileSync(file, JSON.stringify({ ...defaultSelection(catalog, project), preset: 'nope' }));
    const inFile = capture();
    expect(await run(['generate', '--selection', file, '--out', join(tmp, 'out-np2')], inFile.io)).toBe(2);
    expect(inFile.err()).toContain('[UNKNOWN_PRESET] preset');
    expect(existsSync(join(tmp, 'out-np1'))).toBe(false);
    expect(existsSync(join(tmp, 'out-np2'))).toBe(false);
  });

  it('exits 64 with usage on missing flags or unknown command', async () => {
    const cases = [['generate', '--out', 'x'], ['generate', '--selection', 'x'], ['bogus'], []];
    for (const argv of cases) {
      const c = capture();
      expect(await run(argv, c.io)).toBe(64);
      expect(c.err()).toContain('Usage:');
    }
  });

  it('exits 1 when the selection file is missing', async () => {
    const c = capture();
    expect(await run(['generate', '--selection', join(tmp, 'nope.json'), '--out', join(tmp, 'o')], c.io)).toBe(1);
    expect(c.err()).not.toBe('');
  });
});

describe('fb generate (selection file formats)', () => {
  /** Generates a ZIP from `content` written to a fresh file; returns the exit code, stderr and the ZIP bytes. */
  async function zipFrom(name: string, content: string) {
    const file = join(tmp, `${name}.json`);
    writeFileSync(file, content);
    const out = join(tmp, `formats-${name}`);
    const c = capture();
    const code = await run(['generate', '--selection', file, '--out', out, '--zip'], c.io);
    const zipPath = join(out, 'demo-tests.zip');
    return { code, err: c.err(), bytes: existsSync(zipPath) ? readFileSync(zipPath) : undefined };
  }

  const bare = () => readFileSync(selectionFile, 'utf8');
  const envelope = (formatVersion: unknown = 1, format = 'aqa-framework-builder/selection') =>
    JSON.stringify({ format, formatVersion, catalogVersion: 'x', selection: JSON.parse(bare()) }, null, 2);

  it('accepts the wizard export envelope and writes the same bytes as the bare selection', async () => {
    const expected = await zipFrom('bare', bare());
    const actual = await zipFrom('envelope', envelope());
    expect(expected.code).toBe(0);
    expect(actual.err).toBe('');
    expect(actual.code).toBe(0);
    expect(actual.bytes?.equals(expected.bytes as Buffer)).toBe(true);
  });

  it('does not copy unknown top-level keys of the selection file into framework-builder.json', async () => {
    const withExtras = JSON.stringify({ ...JSON.parse(bare()), expect: { smokeTestsMin: 1 }, note: 'x' });
    const expected = await zipFrom('bare-extras', bare());
    const actual = await zipFrom('extras', withExtras);
    expect(actual.code).toBe(0);
    expect(actual.bytes?.equals(expected.bytes as Buffer)).toBe(true);
    const out = join(tmp, 'formats-extras-tree');
    const file = join(tmp, 'extras-tree.json');
    writeFileSync(file, withExtras);
    expect(await run(['generate', '--selection', file, '--out', out], capture().io)).toBe(0);
    const stamp = readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8');
    expect(stamp).not.toContain('smokeTestsMin');
    expect(Object.keys(JSON.parse(stamp).selection)).toEqual(['project', 'structure', 'choices']);
  });

  it('ignores a leading UTF-8 BOM (Windows PowerShell 5.1)', async () => {
    const expected = await zipFrom('bare-2', bare());
    for (const [name, text] of [['bom-envelope', envelope()], ['bom-bare', bare()]] as const) {
      const actual = await zipFrom(name, '\uFEFF' + text);
      expect(actual.err, name).toBe('');
      expect(actual.code, name).toBe(0);
      expect(actual.bytes?.equals(expected.bytes as Buffer), name).toBe(true);
    }
  });

  it("accepts a generated project's framework-builder.json", async () => {
    const out = join(tmp, 'formats-stamp-tree');
    expect(await run(['generate', '--selection', selectionFile, '--out', out], capture().io)).toBe(0);
    const stamp = readFileSync(join(out, 'demo-tests', 'framework-builder.json'), 'utf8');
    expect(Object.keys(JSON.parse(stamp))).toEqual(['generatorVersion', 'catalogVersion', 'selection']);
    const expected = await zipFrom('bare-3', bare());
    const actual = await zipFrom('stamp', stamp);
    expect(actual.err).toBe('');
    expect(actual.code).toBe(0);
    expect(actual.bytes?.equals(expected.bytes as Buffer)).toBe(true);
  });

  it('exits 1 for an unsupported format or format version', async () => {
    for (const [name, text] of [
      ['v2', envelope(2)],
      ['v0', envelope(0)],
      ['foreign', envelope(1, 'something-else')],
    ] as const) {
      const r = await zipFrom(name, text);
      expect(r.code, name).toBe(1);
      expect(r.err, name).toContain('unsupported format or format version');
      expect(r.bytes, name).toBeUndefined();
    }
  });

  it('exits 1 for invalid JSON or an unknown shape', async () => {
    const invalid = await zipFrom('invalid', '{not json');
    expect(invalid.code).toBe(1);
    expect(invalid.err).toContain('not valid JSON');
    const shape = await zipFrom('shape', '{"hello":"world"}');
    expect(shape.code).toBe(1);
    expect(shape.err).toContain('does not contain a framework selection');
  });
});

describe('fb CLI process', () => {
  it('runs end to end via node native type stripping', () => {
    const out = join(tmp, 'out-spawn');
    const r = spawnSync(
      process.execPath,
      [join(REPO, 'packages', 'cli', 'src', 'main.ts'), 'generate', '--selection', selectionFile, '--out', out],
      { encoding: 'utf8', cwd: tmp },
    );
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(existsSync(join(out, 'demo-tests', 'pom.xml'))).toBe(true);
  });
});

describe('Node.js version guard', () => {
  it('fails loudly when import.meta.main is not provided (older Node.js)', () => {
    expect(() => isEntryPoint(undefined, 'v22.12.0')).toThrow(
      'fb needs Node.js ^22.18.0 || >=24.3.0; v22.12.0 does not provide import.meta.main.',
    );
    expect(isEntryPoint(true)).toBe(true);
    expect(isEntryPoint(false)).toBe(false);
  });

  it('matches the engines range of the root package.json', () => {
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as { engines: { node: string } };
    expect(pkg.engines.node).toBe(SUPPORTED_NODE);
  });

  it('applies the default of a required step missing from --selection instead of failing', async () => {
    const catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
    const { runner: _runner, ...choices } = defaultSelection(catalog, project).choices;
    const file = join(tmp, 'no-runner.json');
    writeFileSync(file, JSON.stringify({ project, structure: 'single', choices }));
    const out = join(tmp, 'out-no-runner');
    const c = capture();
    expect(await run(['generate', '--selection', file, '--out', out], c.io)).toBe(0);
    expect(c.err()).toBe('');
    expect(existsSync(join(out, 'demo-tests', 'pom.xml'))).toBe(true);
  });
});
