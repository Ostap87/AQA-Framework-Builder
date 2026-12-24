import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FileTree } from '@fb/generator';
import { run } from '../src/main.ts';
import { chooseBase } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';
import { applyActions } from '../src/upgrade/disk.ts';

// Plan z2b: an upgrade that stops half-way can be run again, and what an upgrade left for the user stays reported.
const REPO = join(import.meta.dirname, '..', '..', '..');
const COMBO = join(REPO, 'harness', 'combos', 'api-only-multi.json');
const README_LINE = 'The e-mail address of `user()` always starts with that id';
const STAMP = 'framework-builder.json';
const PROPERTIES = 'framework/framework-core/src/main/resources/config/dev.properties';

let tmp: string;
let pristine: string;
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-upgrade-resume-'));
  const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
  expect(await run(['generate', '--selection', COMBO, '--out', join(tmp, 'pristine')], io)).toBe(0);
  pristine = join(tmp, 'pristine', 'api-only-multi');
}, 60_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }), 60_000);

let counter = 0;
function copy(from: string): string {
  const dir = join(tmp, `p${++counter}`);
  cpSync(from, dir, { recursive: true });
  return dir;
}

async function upgrade(args: string[], repoRoot = REPO) {
  let out = '';
  let err = '';
  const code = await upgradeCommand(args, {
    repoRoot,
    maxGitCandidates: 0,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

const at = (dir: string, path: string) => join(dir, ...path.split('/'));
const read = (dir: string, path: string) => readFileSync(at(dir, path), 'utf8');
const write = (dir: string, path: string, text: string) => writeFileSync(at(dir, path), text);

/** Every file of `dir` (base64) except the report, whose lists legitimately differ between a full run and a rerun. */
function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else files[relative(dir, full).split(sep).join('/')] = readFileSync(full).toString('base64');
    }
  };
  walk(dir);
  delete files['UPGRADE.md'];
  return files;
}

describe('fb upgrade that fails half-way (plan z2b)', { timeout: 120_000 }, () => {
  // `gradlew` is new with this option, sorts after framework-builder.json and before settings.gradle.kts.
  const ARGS = ['--add', 'gradle'];
  const BLOCKED = 'gradlew';

  /** Runs the upgrade with a directory in the way of `gradlew`; returns the error message. */
  async function failOnce(dir: string): Promise<string> {
    const stamp = readFileSync(at(dir, STAMP));
    mkdirSync(at(dir, BLOCKED));
    let message = '';
    await upgrade([dir, ...ARGS]).catch((error: Error) => {
      message = error.message;
    });
    expect(message).not.toBe('');
    expect(readFileSync(at(dir, STAMP)).equals(stamp)).toBe(true);
    // It really stopped in the middle: earlier paths are written and deleted, later ones are not.
    expect(existsSync(at(dir, 'build.gradle.kts'))).toBe(true);
    expect(existsSync(at(dir, '.mvn/wrapper/maven-wrapper.properties'))).toBe(false);
    expect(existsSync(at(dir, 'settings.gradle.kts'))).toBe(false);
    expect(existsSync(at(dir, 'UPGRADE.md'))).toBe(false);
    rmSync(at(dir, BLOCKED), { recursive: true });
    return message;
  }

  it('keeps framework-builder.json, says what to do, and the rerun ends where an undisturbed upgrade ends', async () => {
    const start = copy(pristine);
    write(start, 'README.md', `${read(start, 'README.md')}\n## Our team notes\n\nRun the API tests before merging.\n`);
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...ARGS])).code).toBe(0);
    expect(read(full, 'UPGRADE.md')).toMatch(/## Merged[^\n]*\n[\s\S]*`README\.md`/);

    const message = await failOnce(broken);
    expect(message).toContain(`"${BLOCKED}"`);
    expect(message).toContain(`${STAMP} was not updated`);
    expect(message).toContain('run the same command again');
    expect(read(broken, 'README.md')).toBe(read(full, 'README.md'));

    const rerun = await upgrade([broken, ...ARGS]);
    expect(rerun.code, rerun.err).toBe(0);
    expect(snapshot(broken)).toEqual(snapshot(full));
  });

  it('converges with a conflict and a side file too: no nested markers', async () => {
    const start = copy(pristine);
    write(start, 'README.md', read(start, 'README.md').replace(README_LINE, 'Our rule'));
    write(start, 'README.md', read(start, 'README.md').replace('./mvnw', './our-mvnw'));
    write(start, 'build.gradle.kts', '// our own file\n');
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...ARGS])).code).toBe(3);
    expect(read(full, 'README.md')).toContain('<<<<<<< yours\n');
    expect(existsSync(at(full, 'build.gradle.kts.fb-new'))).toBe(true);
    await failOnce(broken);
    expect((await upgrade([broken, ...ARGS])).code).toBe(3);
    expect(snapshot(broken)).toEqual(snapshot(full));
    expect(read(broken, 'UPGRADE.md')).toMatch(/## Conflicts[^\n]*\n[\s\S]*`README\.md`/);
  });

  it('the CLI prints the error and exits 1; a git work tree gets the --force hint', async () => {
    const dir = copy(pristine);
    mkdirSync(at(dir, BLOCKED));
    let err = '';
    const io = { stdout: () => {}, stderr: (s: string) => (err += s) };
    expect(await run(['upgrade', dir, ...ARGS], io)).toBe(1);
    expect(err).toMatch(/^Error: Could not write "gradlew"/);
    expect(err).not.toContain('--force');

    const inGit = copy(pristine);
    const { execFileSync } = await import('node:child_process');
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.autocrlf=false', ...args], { cwd: inGit, stdio: 'pipe' });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'generated');
    // An empty directory does not make the work tree dirty.
    mkdirSync(at(inGit, BLOCKED));
    await expect(upgrade([inGit, ...ARGS])).rejects.toThrow(/--force/);
    rmSync(at(inGit, BLOCKED), { recursive: true });
    expect((await upgrade([inGit, ...ARGS])).code).toBe(1);
    expect((await upgrade([inGit, ...ARGS, '--force'])).code).toBe(0);
  });
});

describe('applyActions with the stamp (plan z2b)', () => {
  const stamp = { kind: 'write' as const, path: STAMP, content: 'new\n' };

  it('replaces the stamp after the other actions and leaves no temporary file', async () => {
    const root = join(tmp, 'apply-ok');
    mkdirSync(root);
    writeFileSync(join(root, STAMP), 'old\n');
    await applyActions(root, [{ kind: 'write', path: 'z.txt', content: 'z\n' }], stamp);
    expect(readdirSync(root).sort()).toEqual([STAMP, 'z.txt']);
    expect(read(root, STAMP)).toBe('new\n');
  });

  it('removes the temporary file when the stamp cannot be replaced', async () => {
    const root = join(tmp, 'apply-fail');
    mkdirSync(join(root, STAMP), { recursive: true });
    await expect(applyActions(root, [{ kind: 'write', path: 'z.txt', content: 'z\n' }], stamp)).rejects.toThrow(/Could not write "framework-builder\.json"/);
    expect(readdirSync(root).sort()).toEqual([STAMP, 'z.txt']);
  });

  it('checks every target, the stamp included, before the first change', async () => {
    const root = join(tmp, 'apply-check');
    mkdirSync(root);
    await expect(applyActions(root, [{ kind: 'write', path: 'a.txt', content: 'a\n' }], { ...stamp, path: '../x' })).rejects.toThrow(/Unsafe/);
    expect(readdirSync(root)).toEqual([]);
  });
});

describe('chooseBase after a partial upgrade (plan z2b)', () => {
  it('still takes the generation the not yet updated files come from, not the one the upgrade is writing', async () => {
    const tree = (v: string, paths: string[]): FileTree => new Map([[STAMP, { content: 's' }], ...paths.map((p) => [p, { content: `${p}${v}` }] as const)]);
    const paths = ['a', 'b', 'c', 'd'];
    const [old, current] = [tree('old', paths), tree('new', paths)];
    const candidates = [
      { label: 'current', generate: async () => current },
      { label: 'original', generate: async () => old },
    ];
    // Same stamp for both candidates (a template change without a new catalog version); a, b and c are already updated.
    const ours = async (path: string) => (path === 'd' ? old : current).get(path)?.content;
    expect((await chooseBase(candidates, ours, current)).source).toBe('original');
    expect((await chooseBase(candidates, async (p) => old.get(p)?.content, current)).source).toBe('original');
    expect((await chooseBase(candidates, async (p) => current.get(p)?.content, current)).source).toBe('current');
  });
});

describe('fb upgrade again while something is unresolved (plan z2b)', { timeout: 120_000 }, () => {
  it('two-way mode: exits 3 until the .fb-new files are deleted', async () => {
    const dir = copy(pristine);
    const stamp = JSON.parse(read(dir, STAMP));
    write(dir, STAMP, `${JSON.stringify({ ...stamp, catalogVersion: '2026.01.01' }, null, 2)}\n`);
    write(dir, PROPERTIES, `${read(dir, PROPERTIES)}my.custom=1\n`);
    write(dir, 'pom.xml', `${read(dir, 'pom.xml')}<!-- ours -->\n`);
    const notGit = join(tmp, 'not-a-repo');
    mkdirSync(notGit, { recursive: true });
    const again = () => upgrade([dir, '--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java')], notGit);

    expect((await again()).code).toBe(3);
    const files = snapshot(dir);
    for (let i = 0; i < 2; i++) {
      expect((await again()).code).toBe(3);
      expect(snapshot(dir)).toEqual(files);
      const report = read(dir, 'UPGRADE.md');
      expect(report).toContain(`\`${PROPERTIES}\` (new version: \`${PROPERTIES}.fb-new\`)`);
      expect(report).toContain('`pom.xml` (new version: `pom.xml.fb-new`)');
    }

    // One file resolved by deleting the .fb-new file only, the other by taking the new version.
    rmSync(at(dir, `${PROPERTIES}.fb-new`));
    expect((await again()).code).toBe(3);
    write(dir, 'pom.xml', read(dir, 'pom.xml.fb-new'));
    const residue = await again();
    expect(residue.code).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toMatch(/^- .*delete.*`pom\.xml\.fb-new`/m);
    expect(existsSync(at(dir, 'pom.xml.fb-new'))).toBe(true);
    rmSync(at(dir, 'pom.xml.fb-new'));
    expect((await again()).code).toBe(0);
    expect(read(dir, 'UPGRADE.md')).not.toContain('.fb-new');
    expect(read(dir, PROPERTIES)).toContain('my.custom=1');
  });

  it('three-way mode: exits 3 until the conflict markers are resolved', async () => {
    const dir = copy(pristine);
    write(dir, 'README.md', read(dir, 'README.md').replace(README_LINE, 'Our rule'));
    expect((await upgrade([dir, '--add', 'datafaker'])).code).toBe(3);
    const marked = read(dir, 'README.md');
    const again = await upgrade([dir]);
    expect(again.code).toBe(3);
    expect(again.out).toContain('need your attention');
    expect(read(dir, 'README.md')).toBe(marked);
    expect(read(dir, 'UPGRADE.md')).toMatch(/## Conflicts[^\n]*\n[\s\S]*`README\.md` \(1 conflict\)/);
    write(dir, 'README.md', marked.replace(/<<<<<<< yours\n([\s\S]*?)=======\n[\s\S]*?>>>>>>> generated\n/g, '$1'));
    expect((await upgrade([dir])).code).toBe(0);
    expect(read(dir, 'README.md')).toContain('Our rule');
  });
});
