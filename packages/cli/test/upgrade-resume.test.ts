import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JOURNAL_PATH } from '@fb/generator';
import type { FileTree } from '@fb/generator';
import { run } from '../src/main.ts';
import { chooseBase } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';
import { applyActions } from '../src/upgrade/disk.ts';
import { parseJournal } from '../src/upgrade/journal.ts';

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

const sha = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');

/**
 * Runs an upgrade with a directory in the way of `blocked` (a file the upgrade adds), checks that it failed half-way
 * with the old stamp and a journal, removes the directory and returns the error message.
 */
async function failOnce(dir: string, args: string[], blocked: string): Promise<string> {
  const stamp = readFileSync(at(dir, STAMP));
  mkdirSync(at(dir, blocked), { recursive: true });
  let message = '';
  await upgrade([dir, ...args]).catch((error: Error) => {
    message = error.message;
  });
  expect(message).toContain(`Could not write "${blocked}"`);
  expect(readFileSync(at(dir, STAMP)).equals(stamp)).toBe(true);
  expect(existsSync(at(dir, 'UPGRADE.md'))).toBe(false);
  expect(existsSync(at(dir, JOURNAL_PATH))).toBe(true);
  rmSync(at(dir, blocked), { recursive: true });
  return message;
}

const GRADLE = ['--add', 'gradle'];
// New with GRADLE, sorts after framework-builder.json and before settings.gradle.kts.
const GRADLEW = 'gradlew';

describe('fb upgrade that fails half-way (plan z2b)', { timeout: 120_000 }, () => {
  it('says what to do, and the same command ends where an undisturbed upgrade ends', async () => {
    const start = copy(pristine);
    write(start, 'README.md', `${read(start, 'README.md')}\n## Our team notes\n\nRun the API tests before merging.\n`);
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...GRADLE])).code).toBe(0);
    expect(existsSync(at(full, JOURNAL_PATH))).toBe(false);

    const message = await failOnce(broken, GRADLE, GRADLEW);
    expect(message).toContain(`${STAMP} was not updated`);
    expect(message).toContain('run the same command again');
    expect(message).toContain(JOURNAL_PATH);
    // It really stopped in the middle: earlier paths are written and deleted, later ones are not.
    expect(existsSync(at(broken, 'build.gradle.kts'))).toBe(true);
    expect(existsSync(at(broken, '.mvn/wrapper/maven-wrapper.properties'))).toBe(false);
    expect(existsSync(at(broken, 'settings.gradle.kts'))).toBe(false);

    const rerun = await upgrade([broken, ...GRADLE]);
    expect(rerun.code, rerun.err).toBe(0);
    expect(rerun.out).toContain('Resuming');
    expect(snapshot(broken)).toEqual(snapshot(full));
    const report = read(broken, 'UPGRADE.md');
    expect(report).toContain('interrupted upgrade');
    // The files of the first run are listed as what happened to them.
    const sections = (dir: string) => read(dir, 'UPGRADE.md').split('\n## ').slice(1);
    expect(sections(broken)).toEqual(sections(full));
  });

  it('converges with a conflict and a side file too, also when it is interrupted twice', async () => {
    const start = copy(pristine);
    write(start, 'README.md', read(start, 'README.md').replace(README_LINE, 'Our rule').replace('./mvnw', './our-mvnw'));
    write(start, 'build.gradle.kts', '// our own file\n');
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...GRADLE])).code).toBe(3);
    expect(read(full, 'README.md')).toContain('<<<<<<< yours\n');
    expect(existsSync(at(full, 'build.gradle.kts.fb-new'))).toBe(true);
    await failOnce(broken, GRADLE, GRADLEW);
    await failOnce(broken, GRADLE, 'settings.gradle.kts');
    expect((await upgrade([broken, ...GRADLE])).code).toBe(3);
    expect(snapshot(broken)).toEqual(snapshot(full));
  });

  // Merging api-tests/pom.xml a second time conflicts with itself: its dependency blocks repeat the same lines.
  const POM = 'api-tests/pom.xml';
  const POM_ARGS = ['--remove', 'assertj', '--add', 'datafaker'];
  const POM_BLOCKED = 'api-tests/src/test/java/com/example/apionly/tests/data/DatafakerExampleTest.java';
  function editedPom(): string {
    const dir = copy(pristine);
    const lines = read(dir, POM).split('\n');
    lines.splice(18, 0, '    <!-- ours -->');
    write(dir, POM, lines.join('\n'));
    return dir;
  }

  it('does not merge a finished file with repeated lines again: the journal knows it is done', async () => {
    const start = editedPom();
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...POM_ARGS])).code).toBe(0);
    expect(read(full, POM)).toContain('<!-- ours -->');
    expect(read(full, POM)).not.toContain('assertj');
    await failOnce(broken, POM_ARGS, POM_BLOCKED);
    expect(read(broken, POM)).toBe(read(full, POM));

    const without = copy(broken);
    rmSync(at(without, JOURNAL_PATH));
    await upgrade([without, ...POM_ARGS]);
    expect(read(without, POM)).not.toBe(read(full, POM));

    expect((await upgrade([broken, ...POM_ARGS])).code).toBe(0);
    expect(snapshot(broken)).toEqual(snapshot(full));
  });

  it('leaves a file you changed after the interruption alone and writes the generation next to it', async () => {
    const dir = editedPom();
    await failOnce(dir, POM_ARGS, POM_BLOCKED);
    const mine = `${read(dir, POM)}<!-- after the failure -->\n`;
    write(dir, POM, mine);
    // Interrupted once more: the journal still knows that the file was changed, also without the .fb-new file.
    await failOnce(dir, POM_ARGS, POM_BLOCKED);
    rmSync(at(dir, `${POM}.fb-new`));
    expect((await upgrade([dir, ...POM_ARGS])).code).toBe(3);
    expect(read(dir, POM)).toBe(mine);
    expect(existsSync(at(dir, `${POM}.fb-new`))).toBe(true);
  });

  it('refuses another command, changes nothing and names the interrupted one', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const before = snapshot(dir);
    for (const args of [[], ['--dry-run'], ['--add', 'datafaker']]) {
      const result = await upgrade([dir, ...args]);
      expect(result.code).toBe(1);
      expect(result.err).toContain('interrupted');
      expect(result.err).toContain('--add gradle');
      expect(result.err).toContain(`delete ${JOURNAL_PATH}`);
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('refuses when the stamp was changed by something else', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    write(dir, STAMP, `${read(dir, STAMP)}\n`);
    const before = snapshot(dir);
    const result = await upgrade([dir, ...GRADLE]);
    expect(result.code).toBe(1);
    expect(result.err).toContain(`${STAMP} was changed`);
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses a journal it cannot read', async () => {
    for (const text of ['', '{"version":1', '{"version":2}', '[]']) {
      const dir = copy(pristine);
      write(dir, JOURNAL_PATH, text);
      const before = snapshot(dir);
      const result = await upgrade([dir]);
      expect(result.code, text).toBe(1);
      expect(result.err).toContain('cannot be read');
      expect(result.err).toContain(`delete ${JOURNAL_PATH}`);
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('--dry-run shows the resume, writes nothing and keeps the journal', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const before = snapshot(dir);
    const result = await upgrade([dir, ...GRADLE, '--dry-run']);
    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain('interrupted upgrade');
    expect(result.out).toContain('`settings.gradle.kts`');
    expect(snapshot(dir)).toEqual(before);
  });

  it('removes the journal of a run that finished except for that, and goes on as usual', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const journal = read(dir, JOURNAL_PATH);
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
    write(dir, JOURNAL_PATH, journal);
    expect((await upgrade([dir, '--dry-run'])).code).toBe(0);
    expect(existsSync(at(dir, JOURNAL_PATH))).toBe(true);
    const result = await upgrade([dir]);
    expect(result.code, result.err).toBe(0);
    expect(result.out).not.toContain('Resuming');
    expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
  });

  it('records the hashes, the command, the base and every planned change', async () => {
    const dir = copy(pristine);
    write(dir, 'build.gradle.kts', '// our own file\n');
    const oldPom = readFileSync(at(dir, 'pom.xml'));
    await failOnce(dir, GRADLE, GRADLEW);
    const journal = parseJournal(read(dir, JOURNAL_PATH))!;
    expect(journal.oldStamp).toBe(sha(readFileSync(at(dir, STAMP))));
    expect(journal.argv).toEqual([dir, ...GRADLE]);
    expect(journal.base).toEqual({ kind: 'current' });
    const change = (path: string) => journal.changes.find((c) => c.path === path);
    expect(change('build.gradle.kts.fb-new')).toEqual({ path: 'build.gradle.kts.fb-new', before: null, after: sha(readFileSync(at(dir, 'build.gradle.kts.fb-new'))) });
    expect(change('pom.xml')).toEqual({ path: 'pom.xml', before: sha(oldPom), after: null });
    expect(change('UPGRADE.md')?.before).toBeNull();
    expect(change(STAMP)).toBeUndefined();
    expect((await upgrade([dir, ...GRADLE])).code).toBe(3);
    expect(journal.newStamp).toBe(sha(readFileSync(at(dir, STAMP))));
  });

  it('the CLI prints the error and exits 1; a git work tree gets the --force hint', async () => {
    const dir = copy(pristine);
    mkdirSync(at(dir, GRADLEW));
    let err = '';
    const io = { stdout: () => {}, stderr: (s: string) => (err += s) };
    expect(await run(['upgrade', dir, ...GRADLE], io)).toBe(1);
    expect(err).toMatch(/^Error: Could not write "gradlew"/);
    expect(err).not.toContain('--force');

    const inGit = copy(pristine);
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args],
        { cwd: inGit, stdio: 'pipe' },
      );
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'generated');
    // An empty directory does not make the work tree dirty.
    expect(await failOnce(inGit, GRADLE, GRADLEW)).toContain('--force');
    const refused = await upgrade([inGit, ...GRADLE]);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('--force');
    expect((await upgrade([inGit, ...GRADLE, '--force'])).code).toBe(0);
  });
});

describe('fb upgrade that fails half-way with a BASE from git history (plan z2b)', () => {
  const OLD = '0bd43e5';
  const hasHistory = (() => {
    try {
      execFileSync('git', ['cat-file', '-e', `${OLD}^{commit}`], { cwd: REPO, stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!hasHistory)('resumes with the recorded commit', { timeout: 240_000 }, async () => {
    const { generateAtCommit } = await import('../src/upgrade/git-source.ts');
    const { expect: _expect, ...selection } = JSON.parse(readFileSync(COMBO, 'utf8'));
    const dir = join(tmp, 'from-git');
    for (const [path, file] of await generateAtCommit(REPO, OLD, 'java', selection)) {
      mkdirSync(join(at(dir, path), '..'), { recursive: true });
      writeFileSync(at(dir, path), file.content);
    }
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    await failOnce(dir, [...GRADLE, '--base-ref', OLD], GRADLEW);
    const readme = read(dir, 'README.md');
    expect(parseJournal(read(dir, JOURNAL_PATH))!.base).toEqual({ kind: 'commit', commit: expect.stringMatching(`^${OLD}`) });
    // No --base-ref: the journal names the commit.
    const result = await upgrade([dir, ...GRADLE]);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toContain(`git commit ${OLD}`);
    expect(read(dir, 'README.md')).toBe(readme);
    expect(readme).toContain('Our note.');
    expect(existsSync(at(dir, 'settings.gradle.kts'))).toBe(true);
    expect(existsSync(at(dir, 'pom.xml'))).toBe(false);
    expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
  });
});

describe('applyActions (plan z2b)', () => {
  const stamp = { kind: 'write' as const, path: STAMP, content: 'new\n' };
  const z = { kind: 'write' as const, path: 'z.txt', content: 'z\n' };
  const journal = '{"journal":1}\n';
  function root(name: string): string {
    const dir = join(tmp, name);
    mkdirSync(dir);
    writeFileSync(join(dir, STAMP), 'old\n');
    return dir;
  }

  it('replaces the stamp last, removes the journal and leaves no temporary file, not even a stale one', async () => {
    const dir = root('apply-ok');
    for (const stale of [`${STAMP}.fb-tmp`, 'z.txt.fb-tmp', 'other.txt.fb-tmp']) writeFileSync(join(dir, stale), 'cut sho');
    await applyActions(dir, { actions: [z], stamp, journal, stale: ['other.txt'] });
    expect(readdirSync(dir).sort()).toEqual([STAMP, 'z.txt']);
    expect(read(dir, STAMP)).toBe('new\n');
  });

  it('writes the journal before the first change and keeps it when a change fails', async () => {
    const dir = root('apply-journal');
    mkdirSync(join(dir, 'a.txt', 'in-the-way'), { recursive: true });
    await expect(applyActions(dir, { actions: [{ ...z, path: 'a.txt' }, z], stamp, journal })).rejects.toThrow(/Could not write "a\.txt"/);
    expect(readdirSync(dir).sort()).toEqual([JOURNAL_PATH, 'a.txt', STAMP].sort());
    expect(read(dir, JOURNAL_PATH)).toBe(journal);
    expect(read(dir, STAMP)).toBe('old\n');
  });

  it('changes nothing when the journal cannot be written', async () => {
    const dir = root('apply-no-journal');
    mkdirSync(join(dir, JOURNAL_PATH, 'in-the-way'), { recursive: true });
    await expect(applyActions(dir, { actions: [z], stamp, journal })).rejects.toThrow(/Nothing was changed/);
    expect(readdirSync(dir).sort()).toEqual([JOURNAL_PATH, STAMP]);
  });

  it('checks every target, the stamp included, before the first change', async () => {
    const dir = root('apply-check');
    await expect(applyActions(dir, { actions: [z], stamp: { ...stamp, path: '../x' }, journal })).rejects.toThrow(/Unsafe/);
    expect(readdirSync(dir)).toEqual([STAMP]);
  });

  // Root ignores file modes, so the check cannot be simulated there.
  it.skipIf(process.getuid?.() === 0)('fails on a read-only stamp before the first change', async () => {
    const dir = root('apply-read-only');
    chmodSync(join(dir, STAMP), 0o444);
    try {
      await expect(applyActions(dir, { actions: [z], stamp, journal })).rejects.toThrow(/framework-builder\.json is not writable.*Nothing was changed/s);
      expect(readdirSync(dir)).toEqual([STAMP]);
    } finally {
      chmodSync(join(dir, STAMP), 0o644);
    }
  });

  // Only Windows refuses to rename over a read-only file.
  it.skipIf(process.platform !== 'win32')('keeps the old content and no temporary file when the rename fails', async () => {
    const dir = root('apply-rename');
    writeFileSync(join(dir, 'z.txt'), 'old z\n');
    chmodSync(join(dir, 'z.txt'), 0o444);
    try {
      await expect(applyActions(dir, { actions: [z], stamp, journal })).rejects.toThrow(/Could not write "z\.txt"/);
      expect(read(dir, 'z.txt')).toBe('old z\n');
      expect(readdirSync(dir).sort()).toEqual([JOURNAL_PATH, STAMP, 'z.txt'].sort());
    } finally {
      chmodSync(join(dir, 'z.txt'), 0o644);
    }
  });
});

describe('chooseBase (plan z2b)', () => {
  it('takes the generation with the most files equal to disk, also when one file was reverted to an older text', async () => {
    const tree = (files: Record<string, string>): FileTree =>
      new Map(Object.entries({ [STAMP]: 's', ...files }).map(([path, content]) => [path, { content }]));
    const current = tree({ a: 'a', b: 'b', c: 'c new' });
    const older = tree({ a: 'a old', b: 'b old', c: 'c old' });
    const disk = tree({ a: 'a', b: 'b', c: 'c old' });
    const result = await chooseBase(
      [
        { label: 'older', identity: { kind: 'commit', commit: 'abcdef0' }, generate: async () => older },
        { label: 'current', identity: { kind: 'current' }, generate: async () => current },
      ],
      async (path) => disk.get(path)?.content,
    );
    expect(result.source).toBe('current');
    expect(result.identity).toEqual({ kind: 'current' });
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

    const first = await again();
    expect(first.code).toBe(3);
    expect(first.out).toContain('"Conflicts" and "Kept, new version next to it"');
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
    expect(residue.out).toMatch(/delete.*pom\.xml\.fb-new/);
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
    // Only one of the two marker lines removed: still unresolved.
    write(dir, 'README.md', marked.replace('<<<<<<< yours\n', ''));
    expect((await upgrade([dir])).code).toBe(3);
    write(dir, 'README.md', marked.replace(/<<<<<<< yours\n([\s\S]*?)=======\n[\s\S]*?>>>>>>> generated\n/g, '$1'));
    expect((await upgrade([dir])).code).toBe(0);
    expect(read(dir, 'README.md')).toContain('Our rule');
  });

  it('a marked file that is no longer generated is a conflict, not a success', async () => {
    const dir = copy(pristine);
    write(dir, 'mvnw.cmd', `<<<<<<< yours\n${read(dir, 'mvnw.cmd')}`);
    expect((await upgrade([dir, ...GRADLE])).code).toBe(3);
    expect(read(dir, 'UPGRADE.md')).toMatch(/## Conflicts[^\n]*\n[\s\S]*`mvnw\.cmd`/);
  });
});
