import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection } from '@fb/engine';
import type { ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const COMMANDS = ['generate', 'upgrade', 'freshness', 'metrics', 'status', 'changelog', 'validate'];

async function fb(...argv: string[]) {
  let out = '';
  let err = '';
  const code = await run(argv, { stdout: (s) => (out += s), stderr: (s) => (err += s) });
  return { code, out, err };
}

describe('fb help', () => {
  it('prints an overview with every command to stdout and exits 0', async () => {
    for (const argv of [['--help'], ['-h'], ['help']]) {
      const r = await fb(...argv);
      expect([r.code, r.err], argv.join(' ')).toEqual([0, '']);
      expect(r.out).toMatch(/^Usage: fb <command>/);
      for (const command of COMMANDS) expect(r.out).toMatch(new RegExp(`^  ${command} +\\S`, 'm'));
    }
  });

  it('prints the usage of one command, wherever --help stands, and does nothing else', async () => {
    for (const command of COMMANDS) {
      for (const argv of [[command, '--help'], [command, '-h'], ['help', command], [command, '--catalog', 'nowhere', '--help']]) {
        const r = await fb(...argv);
        expect([r.code, r.err], argv.join(' ')).toEqual([0, '']);
        expect(r.out, argv.join(' ')).toMatch(new RegExp(`^Usage: fb ${command}\\b`));
        expect(r.out.match(/^Usage: /gm)).toHaveLength(1);
      }
    }
  });

  it('takes --help after "--" or as the value of a flag literally', async () => {
    expect((await fb('upgrade', '--', '--help')).code).not.toBe(0);
    expect((await fb('generate', '--selection=--help', '--out', 'x')).code).not.toBe(0);
  });
});

describe('fb usage errors', () => {
  it('names an unknown command, suggests the closest one and lists the commands (exit 64)', async () => {
    const typo = await fb('genrate');
    expect([typo.code, typo.out]).toEqual([64, '']);
    expect(typo.err).toMatch(/^Unknown command "genrate"\. Did you mean "generate"\?\n/);
    expect(typo.err).toContain('Usage: fb <command>');
    const far = await fb('bogus');
    expect(far.err).toMatch(/^Unknown command "bogus"\.\n/);
    expect((await fb('help', 'bogus')).code).toBe(64);
    expect((await fb()).code).toBe(64);
  });

  it('names an unknown flag, suggests the closest one and shows the usage of that command only (exit 64)', async () => {
    const r = await fb('generate', '--slection', 'x.json');
    expect([r.code, r.out]).toEqual([64, '']);
    expect(r.err).toMatch(/^Unknown option "--slection" of fb generate\. Did you mean "--selection"\?\n/);
    expect(r.err).toContain('Usage: fb generate');
    expect(r.err).not.toContain('Usage: fb freshness');
    for (const command of COMMANDS) {
      const other = await fb(command, '--zzzzzzzz');
      expect(other.code, command).toBe(64);
      expect(other.err, command).toMatch(new RegExp(`^Unknown option "--zzzzzzzz" of fb ${command}\\.\\n`));
    }
  });

  it('explains a flag without its value', async () => {
    const r = await fb('generate', '--selection');
    expect(r.code).toBe(64);
    expect(r.err).toMatch(/--selection/);
  });
});

describe('fb generate and upgrade with a wrong selection', () => {
  let tmp: string;
  let good: Selection;
  const project: ProjectInfo = {
    name: 'Demo Tests', artifactId: 'demo-tests', groupId: 'com.example', basePackage: 'com.example.demo', version: '0.1.0',
    description: '', environments: ['dev'], includeExamples: true,
  };
  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'fb-cli-help-'));
    good = defaultSelection(await loadCatalogFromDir(join(REPO, 'catalog', 'java')), project);
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  let n = 0;
  async function generateFrom(content: unknown, ...extra: string[]) {
    const file = join(tmp, `s${n++}.json`);
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    const outDir = join(tmp, `out${n}`);
    return { file, outDir, ...(await fb('generate', '--selection', file, '--out', outDir, ...extra)) };
  }

  it('says which file is damaged, where, and what to do (exit 1)', async () => {
    const cut = await generateFrom(JSON.stringify(good, null, 2).slice(0, 200));
    expect(cut.code).toBe(1);
    expect(cut.err).toContain(`Error: Selection file "${cut.file}": The file is not valid JSON.`);
    expect(cut.err).toMatch(/line \d+/);
    expect(cut.err).toMatch(/export the selection from the wizard again/i);
    // Node gives no position for these; the message still says where.
    const quotes = await generateFrom('{\n  "project": {},\n  "structure": \'single\'\n}');
    expect(quotes.err).toContain('The error is at line 3, column 16.');
    expect((await generateFrom('{"choices": {"web": [playwright]}}')).err).toContain('The error is at line 1, column 22.');
    expect((await generateFrom('{"choices":\n {"web": ["playwright",]}}')).err).toContain('The error is at line 2, column 24.');
    const empty = await generateFrom('');
    expect(empty.err).toContain('The file is empty.');
    const utf16 = join(tmp, 'utf16.json');
    writeFileSync(utf16, Buffer.from(`\uFEFF${JSON.stringify(good)}`, 'utf16le'));
    const wide = await fb('generate', '--selection', utf16, '--out', join(tmp, 'out-utf16'));
    expect(wide.code).toBe(1);
    expect(wide.err).toMatch(/saved as UTF-16 .*Save it as UTF-8/);
    const missing = await fb('generate', '--selection', join(tmp, 'nope.json'), '--out', tmp);
    expect(missing.code).toBe(1);
    expect(missing.err).toContain(`Selection file "${join(tmp, 'nope.json')}" does not exist.`);
    const folder = await fb('generate', '--selection', tmp, '--out', tmp);
    expect(folder.code).toBe(1);
    expect(folder.err).toContain(`Selection file "${tmp}" is a folder.`);
  });

  it('lists the wrong fields instead of a TypeError (exit 2)', async () => {
    const r = await generateFrom({ ...good, project: { ...project, name: undefined }, choices: { ...good.choices, web: 'playwright' } });
    expect(r.code).toBe(2);
    expect(r.err).toContain(`Selection file "${r.file}"`);
    expect(r.err).toContain('"project.name" is missing: it must be a text.');
    expect(r.err).toContain('"choices.web" must be a list of option ids');
    expect(r.err).not.toMatch(/Cannot read|is not a function|undefined/);
    expect(existsSync(r.outDir)).toBe(false);
  });

  it('rejects a wrong structure, a reserved Windows name and the name of the default build tool (exit 2)', async () => {
    const structure = await generateFrom({ ...good, structure: 'single-module' });
    expect(structure.code).toBe(2);
    expect(structure.err).toContain('[UNSUPPORTED_STRUCTURE] structure: ');
    const reserved = await generateFrom({ ...good, project: { ...project, artifactId: 'nul' } });
    expect(reserved.code).toBe(2);
    expect(reserved.err).toContain('[PROJECT_INVALID] project.artifactId: Artifact ID "nul" is a reserved device name on Windows');
    const maven = await generateFrom({ ...good, choices: { ...good.choices, buildtool: ['maven'] } });
    expect(maven.code).toBe(2);
    expect(maven.err).toMatch(/\[UNKNOWN_OPTION\] buildtool\/maven: Maven is what step "buildtool" uses/);
    for (const r of [structure, reserved, maven]) expect(existsSync(r.outDir)).toBe(false);
  });

  it('names the file with an unknown language, and the fields --language java needs (exit 2)', async () => {
    const unknown = await generateFrom({ ...good, language: 'ruby' });
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain(`Selection file "${unknown.file}" has wrong fields:`);
    expect(unknown.err).toContain('"language" must be one of java, typescript, python, csharp, not "ruby".');
    expect(unknown.err).not.toContain('Usage:');
    const { basePackage: _b, ...own } = project;
    const java = await generateFrom({ ...good, language: 'typescript', project: own }, '--language', 'java');
    expect(java.code).toBe(2);
    expect(java.err).toContain('"project.basePackage" is missing');
    const nested = await generateFrom({ ...good, structure: { a: 1 } });
    expect(nested.code).toBe(2);
    expect(nested.err).toContain('Unknown project structure; choose');
  });

  it('generates a TypeScript project from a file without the Java-only fields', async () => {
    const { groupId: _g, basePackage: _b, ...own } = project;
    const ts = defaultSelection(await loadCatalogFromDir(join(REPO, 'catalog', 'typescript')), own as ProjectInfo);
    const r = await generateFrom({ ...ts, language: 'typescript' });
    expect([r.code, r.err]).toEqual([0, '']);
    // The same file without its language: --language decides.
    const flag = await generateFrom(ts.language === undefined ? ts : { ...ts, language: undefined }, '--language', 'typescript');
    expect([flag.code, flag.err]).toEqual([0, '']);
  });

  it('takes null for a step without a choice, also when that project is upgraded', async () => {
    const r = await generateFrom({ ...good, choices: { ...good.choices, web: null, 'no-such-step': null } });
    expect([r.code, r.err]).toEqual([0, '']);
    const upgrade = await fb('upgrade', join(r.outDir, 'demo-tests'), '--add', 'playwright', '--dry-run');
    expect([upgrade.code, upgrade.err]).toEqual([0, '']);
  });

  it('fb upgrade explains --add and --remove of the default build tool, and a damaged stamp', async () => {
    const generated = await generateFrom({ ...good, choices: { ...good.choices, buildtool: ['gradle'] } });
    const dir = join(generated.outDir, 'demo-tests');
    const add = await fb('upgrade', dir, '--add', 'maven', '--dry-run');
    expect(add.code).toBe(2);
    expect(add.err).toContain('Unknown option "maven". Maven is what step "buildtool" uses');
    expect(add.err).toContain('To switch to it, use --remove gradle.');
    const both = await fb('upgrade', dir, '--remove', 'gradle', '--add', 'maven', '--dry-run');
    expect(both.err).toContain('To switch to it, --remove gradle is enough: drop --add maven.');
    const remove = await fb('upgrade', dir, '--remove', 'maven', '--dry-run');
    expect(remove.err).toContain('The project does not use it: drop --remove maven.');
    const mavenProject = await generateFrom(good);
    const leave = await fb('upgrade', join(mavenProject.outDir, 'demo-tests'), '--remove', 'maven', '--dry-run');
    expect(leave.err).toContain('To leave it, add another choice instead: --add gradle.');
    const swap = await fb('upgrade', join(mavenProject.outDir, 'demo-tests'), '--remove', 'maven', '--add', 'gradle', '--dry-run');
    expect(swap.err).toContain('To leave it, --add gradle is enough: drop --remove maven.');
    const already = await fb('upgrade', join(mavenProject.outDir, 'demo-tests'), '--add', 'maven', '--dry-run');
    expect(already.err).toContain('The project already uses it: drop --add maven.');
    const typo = await fb('upgrade', dir, '--add', 'playwrigth', '--dry-run');
    expect(typo.err).toContain('Did you mean "playwright"?');

    const stampFile = join(dir, 'framework-builder.json');
    const stamp = JSON.parse(readFileSync(stampFile, 'utf8'));
    writeFileSync(stampFile, JSON.stringify({ ...stamp, selection: { ...stamp.selection, choices: { build: 21 } } }));
    const damaged = await fb('upgrade', dir, '--dry-run');
    expect(damaged.code).toBe(2);
    expect(damaged.err).toContain('"choices.build" must be a list of option ids');
    writeFileSync(stampFile, JSON.stringify({ ...stamp, selection: { ...stamp.selection, project: { ...project, environments: ['aux'] } } }));
    const reserved = await fb('upgrade', dir, '--dry-run');
    expect(reserved.code).toBe(2);
    expect(reserved.err).toContain('To change the project fields, pass a corrected copy of framework-builder.json: --selection <file>.');
    writeFileSync(stampFile, JSON.stringify(stamp));
    mkdirSync(join(tmp, 'other'));
    const folder = await fb('upgrade', dir, '--selection', join(tmp, 'other'));
    expect([folder.code, folder.err]).toEqual([1, `Error: Selection file "${join(tmp, 'other')}" is a folder. Give the path of the JSON file in it.\n`]);
  });
});
