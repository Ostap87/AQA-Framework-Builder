import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.ts';
import { MAX_GIT_CANDIDATES } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';
import { safeTarget } from '../src/upgrade/disk.ts';
import { removeWorkspace } from '../src/upgrade/git-source.ts';
import { hasCommit, isolatedRepository } from './history.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const COMBO = join(REPO, 'harness', 'combos', 'api-only-multi.json');
const README_LINE = 'The e-mail address of `user()` always starts with that id';

let tmp: string;
let pristine: string;
// One full generation, and removing every project the tests copied: on a loaded machine either can take longer than
// Vitest's default 10 s hook timeout, so both hooks get the same 60 s the tests below have.
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-upgrade-'));
  const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
  expect(await run(['generate', '--selection', COMBO, '--out', join(tmp, 'pristine')], io)).toBe(0);
  pristine = join(tmp, 'pristine', 'api-only-multi');
}, 60_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }), 60_000);

let counter = 0;
/** A fresh copy of the generated project. */
function project(): string {
  const dir = join(tmp, `p${++counter}`);
  cpSync(pristine, dir, { recursive: true });
  return dir;
}

/**
 * Runs `fb upgrade`. Old commits are not rebuilt unless `maxGitCandidates` says so: this branch's first-parent history
 * would otherwise decide how long a same-version test takes (R-P32 of plan 9a).
 */
async function upgrade(args: string[], repoRoot = REPO, maxGitCandidates = 0) {
  let out = '';
  let err = '';
  const code = await upgradeCommand(args, {
    repoRoot,
    maxGitCandidates,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

const read = (dir: string, path: string) => readFileSync(join(dir, ...path.split('/')), 'utf8');
const write = (dir: string, path: string, text: string) => writeFileSync(join(dir, ...path.split('/')), text);

function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.set(relative(dir, full).split(sep).join('/'), readFileSync(full).toString('base64'));
    }
  };
  walk(dir);
  return files;
}

describe('fb upgrade (same catalog version, BASE from the current generator)', { timeout: 60_000 }, () => {
  it('reports every file current when nothing changed', async () => {
    const dir = project();
    const before = snapshot(dir);
    const result = await upgrade([dir]);
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/0 updated|current/);
    const after = snapshot(dir);
    after.delete('UPGRADE.md');
    expect(after).toEqual(before);
    expect(read(dir, 'UPGRADE.md')).toContain('the current generator');
  });

  it('adds an option, keeps user edits, files and deletions, and rewrites framework-builder.json', async () => {
    const dir = project();
    const properties = 'framework/framework-core/src/main/resources/config/dev.properties';
    const deleted = 'api-tests/src/test/java/com/example/apionly/tests/api/UserLifecycleTest.java';
    const mine = 'api-tests/src/test/java/com/example/apionly/tests/MyOwnTest.java';
    write(dir, properties, `${read(dir, properties)}my.custom=1\n`);
    rmSync(join(dir, ...deleted.split('/')));
    write(dir, mine, 'class MyOwnTest {}\n');
    write(dir, 'README.md', `${read(dir, 'README.md')}\n## Our team notes\n\nRun the API tests before merging.\n`);

    const result = await upgrade([dir, '--add', 'datafaker']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, properties)).toContain('my.custom=1');
    expect(existsSync(join(dir, ...deleted.split('/')))).toBe(false);
    expect(read(dir, mine)).toBe('class MyOwnTest {}\n');
    const readme = read(dir, 'README.md');
    expect(readme).toContain('## Our team notes');
    expect(readme).toContain('| Datafaker |');
    expect(readme).not.toContain('<<<<<<<');
    expect(read(dir, 'framework/framework-core/pom.xml')).toContain('<artifactId>datafaker</artifactId>');
    const stamp = JSON.parse(read(dir, 'framework-builder.json'));
    expect(stamp.selection.choices.data).toContain('datafaker');
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('Options added: Datafaker (datafaker)');
    expect(report).toMatch(/## Merged[^\n]*\n[\s\S]*`README\.md`/);
    expect(report).toContain(`\`${deleted}\``);
    expect(report).not.toContain(mine);
  });

  it('marks a conflict, exits 3 and lists it in the report', async () => {
    const dir = project();
    const readme = read(dir, 'README.md');
    expect(readme).toContain(README_LINE);
    write(dir, 'README.md', readme.replace(README_LINE, 'Our e-mail rule: the address of `user()` starts with that id'));
    const result = await upgrade([dir, '--add', 'datafaker']);
    expect(result.code).toBe(3);
    const merged = read(dir, 'README.md');
    expect(merged).toContain('<<<<<<< yours\n');
    expect(merged).toContain('Our e-mail rule');
    expect(merged).toContain('>>>>>>> generated\n');
    expect(merged).toContain('| Datafaker |');
    expect(read(dir, 'UPGRADE.md')).toMatch(/## Conflicts[^\n]*\n[\s\S]*`README\.md`/);
  });

  it('keeps CRLF line endings of a merged file', async () => {
    const dir = project();
    const crlf = `${read(dir, 'README.md')}\nOur note.\n`.replace(/\n/g, '\r\n');
    write(dir, 'README.md', crlf);
    expect((await upgrade([dir, '--add', 'datafaker'])).code).toBe(0);
    const merged = read(dir, 'README.md');
    expect(merged).toContain('| Datafaker |');
    expect(merged).toContain('Our note.');
    expect(merged.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('removes unchanged files the new selection no longer generates and gives new ones their mode', async () => {
    const dir = project();
    write(dir, 'mvnw.cmd', `${read(dir, 'mvnw.cmd')}\r\nREM ours\r\n`);
    const result = await upgrade([dir, '--add', 'gradle']);
    expect(result.code, result.err).toBe(0);
    expect(existsSync(join(dir, 'mvnw'))).toBe(false);
    expect(existsSync(join(dir, 'mvnw.cmd'))).toBe(true);
    expect(existsSync(join(dir, 'build.gradle.kts'))).toBe(true);
    if (process.platform !== 'win32') expect(statSync(join(dir, 'gradlew')).mode & 0o111).not.toBe(0);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toMatch(/## Removed[^\n]*\n[\s\S]*`mvnw`/);
    expect(report).toMatch(/`mvnw\.cmd`/);
  });

  it('writes nothing on --dry-run and prints the report', async () => {
    const dir = project();
    write(dir, 'README.md', read(dir, 'README.md').replace(README_LINE, 'changed'));
    const before = snapshot(dir);
    const result = await upgrade([dir, '--add', 'datafaker', '--dry-run']);
    expect(result.code).toBe(3);
    expect(result.out).toContain('**Dry run:** nothing was written.');
    expect(snapshot(dir)).toEqual(before);
  });

  it('replaces its own earlier report but not a UPGRADE.md of the user', async () => {
    const dir = project();
    expect((await upgrade([dir])).code).toBe(0);
    expect((await upgrade([dir])).code).toBe(0);
    expect(existsSync(join(dir, 'UPGRADE.fb.md'))).toBe(false);
    const other = project();
    write(other, 'UPGRADE.md', '# How we upgrade Java\n');
    expect((await upgrade([other])).code).toBe(0);
    expect(read(other, 'UPGRADE.md')).toBe('# How we upgrade Java\n');
    expect(read(other, 'UPGRADE.fb.md')).toContain('# Upgrade report');
  });

  it('starts from --selection and applies --remove and --preset', async () => {
    const dir = project();
    const selection = join(tmp, 'selection.json');
    writeFileSync(selection, read(dir, 'framework-builder.json'));
    const result = await upgrade([dir, '--selection', selection, '--remove', 'adr', '--preset', 'finance', '--dry-run']);
    expect(result.code, result.err).toBeLessThan(2);
    expect(result.out).toContain('Options removed: ');
    expect(result.out).toMatch(/Options removed: [^\n]*\(adr\)/);
  });
});

describe('fb upgrade errors', { timeout: 60_000 }, () => {
  it('exits 2 for an unknown option or preset', async () => {
    const dir = project();
    const option = await upgrade([dir, '--add', 'no-such-option']);
    expect(option.code).toBe(2);
    expect(option.err).toContain('Unknown option "no-such-option"');
    expect((await upgrade([dir, '--preset', 'no-such-preset'])).code).toBe(2);
    expect(existsSync(join(dir, 'UPGRADE.md'))).toBe(false);
  });

  it('fails without framework-builder.json and on usage errors', async () => {
    const empty = join(tmp, 'empty');
    mkdirSync(empty);
    let err = '';
    const io = { stdout: () => {}, stderr: (s: string) => (err += s) };
    expect(await run(['upgrade', empty], io)).toBe(1);
    expect(err).toContain('framework-builder.json');
    expect(await run(['upgrade'], io)).toBe(64);
    expect(await run(['upgrade', empty, '--bogus'], io)).toBe(64);
  });

  it('refuses a project with uncommitted git changes unless --force', async () => {
    const dir = project();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], {
        cwd: dir,
        stdio: 'pipe',
      });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'generated');
    write(dir, 'notes.txt', 'wip\n');
    const refused = await upgrade([dir]);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('uncommitted changes');
    expect(existsSync(join(dir, 'UPGRADE.md'))).toBe(false);
    expect((await upgrade([dir, '--force'])).code).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toContain('--force');
  });

  it('upgrades a Python uv project: UPGRADE.md names `uv lock` and uv.lock stays as it was (R-P14 lifted in plan 9i)', async () => {
    const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
    const out = join(tmp, 'python');
    expect(await run(['generate', '--selection', join(REPO, 'harness', 'combos', 'py-api-only-single.json'), '--out', out], io)).toBe(0);
    const dir = join(out, 'py-api-only-single');
    const lock = 'version = 1\n# the lockfile of the user\n';
    write(dir, 'uv.lock', lock);
    const result = await upgrade([dir, '--add', 'loguru']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'pyproject.toml')).toContain('loguru');
    expect(read(dir, 'UPGRADE.md')).toContain('`uv lock`');
    expect(read(dir, 'uv.lock')).toBe(lock);
  });
});

describe('fb upgrade without a BASE (two-way mode)', { timeout: 60_000 }, () => {
  it('keeps every differing file and writes the generated one next to it', async () => {
    const dir = project();
    const stamp = JSON.parse(read(dir, 'framework-builder.json'));
    stamp.catalogVersion = '2026.01.01';
    write(dir, 'framework-builder.json', `${JSON.stringify(stamp, null, 2)}\n`);
    const properties = 'framework/framework-core/src/main/resources/config/dev.properties';
    write(dir, properties, `${read(dir, properties)}my.custom=1\n`);
    const notGit = join(tmp, 'not-a-repo');
    mkdirSync(notGit, { recursive: true });
    const result = await upgrade(
      [dir, '--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java')],
      notGit,
    );
    expect(result.code).toBe(3);
    expect(read(dir, properties)).toContain('my.custom=1');
    expect(read(dir, `${properties}.fb-new`)).not.toContain('my.custom=1');
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('2026.01.01');
    expect(report).toMatch(/two-way|no merge base/i);
    expect(JSON.parse(read(dir, 'framework-builder.json')).catalogVersion).not.toBe('2026.01.01');
  });
});

describe('fb upgrade with BASE rebuilt from git history', () => {
  const OLD = '0bd43e5';
  const hasHistory = hasCommit(REPO, OLD);

  let isolated: string;
  let unlink: (() => void) | undefined;
  beforeAll(() => {
    if (hasHistory) ({ dir: isolated, unlink } = isolatedRepository(REPO, join(tmp, 'repo')));
  });
  afterAll(() => unlink?.());

  it.skipIf(!hasHistory)('finds the commit of the stamped catalog version and merges with it', { timeout: 180_000 }, async () => {
    const { generateAtCommit } = await import('../src/upgrade/git-source.ts');
    const combo = JSON.parse(readFileSync(COMBO, 'utf8'));
    const tree = await generateAtCommit(isolated, OLD, 'java', combo.selection ?? combo);
    const dir = join(tmp, 'from-git');
    for (const [path, file] of tree) {
      const target = join(dir, ...path.split('/'));
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, file.content);
    }
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    const sources = ['--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java')];
    const result = await upgrade([dir, ...sources], isolated, MAX_GIT_CANDIDATES);
    expect(result.code, result.err).toBe(0);
    const report = read(dir, 'UPGRADE.md');
    // The newest commit stamped 2026.12.23 is the merge base: 0bd43e5 on main, or a later branch commit with the same
    // catalogVersion and the same Java output (e.g. plan 7a before its main merge).
    const base = /git commit ([0-9a-f]{7,40})/.exec(report)?.[1];
    expect(base, report).toBeDefined();
    const stamped = execFileSync('git', ['show', `${base}:catalog/java/catalog.json`], { cwd: isolated, encoding: 'utf8' });
    expect(JSON.parse(stamped).catalogVersion).toBe('2026.12.23');
    expect(report).toContain('2026.12.23 → ');
    expect(read(dir, 'README.md')).toContain('Our note.');
    expect(read(dir, 'README.md')).not.toContain('catalog 2026.12.23');
    expect(existsSync(join(isolated, '.fb-upgrade'))).toBe(false);
  });
});

describe('upgrade file safety', () => {
  it('refuses targets outside the project, also through a link', async () => {
    const root = join(tmp, 'safe-root');
    const outside = join(tmp, 'safe-outside');
    mkdirSync(root, { recursive: true });
    mkdirSync(outside, { recursive: true });
    symlinkSync(outside, join(root, 'linked'), 'junction');
    await expect(safeTarget(root, '../x.txt')).rejects.toThrow();
    await expect(safeTarget(root, 'linked/x.txt')).rejects.toThrow(/outside/);
    expect(await safeTarget(root, 'a/b.txt')).toBe(join(root, 'a', 'b.txt'));
  });

  it('removes only workspaces inside their parent folder', async () => {
    const parent = join(tmp, 'ws-parent');
    const keep = join(tmp, 'ws-keep');
    mkdirSync(keep, { recursive: true });
    writeFileSync(join(keep, 'file.txt'), 'x');
    await expect(removeWorkspace(keep, parent)).rejects.toThrow(/Refusing/);
    expect(existsSync(join(keep, 'file.txt'))).toBe(true);
    const work = join(parent, 'base-1');
    mkdirSync(join(work, 'src', 'node_modules', '@fb'), { recursive: true });
    symlinkSync(keep, join(work, 'src', 'node_modules', '@fb', 'engine'), 'junction');
    await removeWorkspace(work, parent);
    expect(existsSync(parent)).toBe(false);
    expect(existsSync(join(keep, 'file.txt'))).toBe(true);
  });
});
