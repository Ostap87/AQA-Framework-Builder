import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JOURNAL_PATH } from '@fb/generator';
import type { FileTree } from '@fb/generator';
import { run } from '../src/main.ts';
import { chooseBase } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';
import { applyActions, safeTarget } from '../src/upgrade/disk.ts';
import { contentHash, parseJournal } from '../src/upgrade/journal.ts';
import { hasCommit, isolatedRepository } from './history.ts';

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
      else if (entry.isFile()) files[relative(dir, full).split(sep).join('/')] = readFileSync(full).toString('base64');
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
async function failOnce(dir: string, args: string[], blocked: string, repoRoot = REPO): Promise<string> {
  const stamp = readFileSync(at(dir, STAMP));
  mkdirSync(at(dir, blocked), { recursive: true });
  let message = '';
  await upgrade([dir, ...args], repoRoot).catch((error: Error) => {
    message = error.message;
  });
  expect(message).toContain(`Could not write "${blocked}"`);
  expect(readFileSync(at(dir, STAMP)).equals(stamp)).toBe(true);
  expect(existsSync(at(dir, 'UPGRADE.md'))).toBe(false);
  expect(existsSync(at(dir, JOURNAL_PATH))).toBe(true);
  rmSync(at(dir, blocked), { recursive: true });
  return message;
}

/** Puts the journal of the interrupted run back after the upgrade finished, as if only its deletion had failed. */
function leaveJournal(dir: string, text: string): void {
  const journal = JSON.parse(text);
  journal.changes.find((c: { path: string }) => c.path === 'UPGRADE.md').after = sha(readFileSync(at(dir, 'UPGRADE.md')));
  write(dir, JOURNAL_PATH, JSON.stringify(journal));
}

/** An upgrade with GRADLE that is finished except for its journal. */
async function finishedWithJournal(dir: string, code: number): Promise<void> {
  await failOnce(dir, GRADLE, GRADLEW);
  const journal = read(dir, JOURNAL_PATH);
  expect((await upgrade([dir, ...GRADLE])).code).toBe(code);
  leaveJournal(dir, journal);
}

const gitIn = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8', stdio: 'pipe' },
  ).trim();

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
    expect(message).toMatch(/after [1-9]\d* change\(s\)/);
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
    const line = read(dir, 'UPGRADE.md').split('\n').find((l) => l.startsWith(`- \`${POM}\``));
    expect(line).toContain('changed after the upgrade was interrupted');
  });

  it('refuses another command, changes nothing and names the interrupted one', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const before = snapshot(dir);
    for (const args of [[], ['--dry-run'], ['--add', 'datafaker']]) {
      const result = await upgrade([dir, ...args]);
      expect(result.code).toBe(1);
      expect(result.err).toContain('interrupted');
      expect(result.err).toContain('  # "--add"\n  # "gradle"\n');
      expect(result.err).toContain('for this folder');
      expect(result.err).toContain(`delete ${JOURNAL_PATH}`);
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('names what really changed since the interruption, and only advises what can work', async () => {
    const [catalog, templates] = [join(tmp, 'own-catalog'), join(tmp, 'own-templates')];
    cpSync(join(REPO, 'catalog', 'java'), catalog, { recursive: true });
    cpSync(join(REPO, 'templates', 'java'), templates, { recursive: true });
    const args = [...GRADLE, '--catalog', catalog, '--templates', templates];
    const dir = copy(pristine);
    await failOnce(dir, args, GRADLEW);
    const before = snapshot(dir);
    const refused = async (more: string[] = []) => {
      const result = await upgrade([dir, ...args, ...more]);
      expect(result.code).toBe(1);
      expect(snapshot(dir)).toEqual(before);
      return result.err;
    };
    const builderChanged = (err: string) => {
      expect(err).toContain('the generator, the catalog or the templates have changed since');
      expect(err).toContain('Go back to the version of the builder');
      expect(err).toContain(`delete ${JOURNAL_PATH}`);
      expect(err).not.toMatch(/something else|records these options/);
    };

    const catalogFile = join(catalog, 'catalog.json');
    const original = readFileSync(catalogFile, 'utf8');
    writeFileSync(catalogFile, original.replace(/("catalogVersion"\s*:\s*")[^"]+/, '$19999.1.1'));
    // --force and --dry-run do not change what the command asks for.
    for (const more of [[], ['--dry-run'], ['--force']]) builderChanged(await refused(more));
    // Really another command: the journal's options are shown, as what the journal says.
    const other = await refused(['--add', 'datafaker']);
    expect(other).toContain('this command asks for something else');
    expect(other).toContain('The journal records these options');
    writeFileSync(catalogFile, original);

    const template = readdirSync(templates, { recursive: true }).map(String).find((path) => /(^|[\\/])README\.md(\.hbs)?$/.test(path))!;
    writeFileSync(join(templates, template), `${readFileSync(join(templates, template), 'utf8')}\nnew line\n`);
    builderChanged(await refused());

    // A stamp edited by hand: no command goes on from here.
    write(dir, STAMP, `${read(dir, STAMP)}\n`);
    const result = await upgrade([dir, ...args]);
    expect(result.code).toBe(1);
    expect(result.err).toContain(`${STAMP} was changed since`);
    expect(result.err).toMatch(/Restore the project/);
    expect(result.err).not.toMatch(/[Rr]un |options/);
  });

  it('prints the recorded options as inert data and never the recorded folder', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    expect(JSON.stringify(journal)).not.toContain(JSON.stringify(dir).slice(1, -1));
    journal.options = [
      ...['--selection', '"; rm -rf ~; "', '$(touch pwned)', '`touch pwned`', 'line\nbreak\u202e', './x.sh', 'a\\b'],
      // PowerShell takes the typographic quotes for real ones.
      ...['x\u201d; New-Item pwned; \u201c', '\u201e; New-Item pwned; \u201e', '\u2018; New-Item pwned; \u2019', '\u{1f600}'],
    ];
    write(dir, JOURNAL_PATH, JSON.stringify(journal));
    const { code, err } = await upgrade([dir]);
    expect(code).toBe(1);
    const options = err.split('\n').filter((line) => line.startsWith('  '));
    expect(options.map((line) => JSON.parse(line.replace(/^ {2}# /, '')))).toEqual(journal.options);
    // A comment in sh and PowerShell, printable ASCII only, and nothing in it ends the quotes or starts a substitution.
    for (const line of options) expect(line).toMatch(/^ {2}# "[ !#%-_a-~]*"$/);
  });

  it('refuses a --base-ref that is not the recorded original generation', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const before = snapshot(dir);
    for (const ref of ['HEAD', 'no-such-ref']) {
      const result = await upgrade([dir, ...GRADLE, '--base-ref', ref]);
      expect(result.code, ref).toBe(1);
      expect(result.err).toContain('the current generator');
      expect(result.err).toContain('without --base-ref');
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('refuses when the original generation cannot be rebuilt as it was, and says how to get out', async () => {
    const dir = copy(pristine);
    // Looking for the unknown commit creates .fb-upgrade in the repository for a moment: not in this one (history.ts).
    const { repo } = fakeRepo('fake-unknown-commit', '9999.01.01');
    const args = [...GRADLE, ...CATALOG];
    await failOnce(dir, args, GRADLEW, repo);
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    const cases = [
      { ...journal, baseTree: '0'.repeat(64) },
      { ...journal, base: { kind: 'commit', commit: '0'.repeat(40) } },
    ];
    for (const changed of cases) {
      write(dir, JOURNAL_PATH, JSON.stringify(changed));
      const before = snapshot(dir);
      await expect(upgrade([dir, ...args], repo)).rejects.toThrow(/Cannot resume.*version control or a backup.*delete \.fb-upgrade\.json.*run the upgrade again/s);
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('a file restored to its old content with CRLF and a BOM is not "changed after the interruption"', async () => {
    const start = editedPom();
    const [full, broken] = [copy(start), copy(start)];
    expect((await upgrade([full, ...POM_ARGS])).code).toBe(0);
    await failOnce(broken, POM_ARGS, POM_BLOCKED);
    write(broken, POM, `\uFEFF${read(start, POM).replace(/\n/g, '\r\n')}`);
    expect((await upgrade([broken, ...POM_ARGS])).code).toBe(0);
    expect(existsSync(at(broken, `${POM}.fb-new`))).toBe(false);
    expect(read(broken, POM).replace('\uFEFF', '').replace(/\r\n/g, '\n')).toBe(read(full, POM));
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
    for (const text of ['', '{"version":1', '{"version":2}', '[]', 'invented status']) {
      const dir = copy(pristine);
      if (text === 'invented status') {
        await failOnce(dir, GRADLE, GRADLEW);
        write(dir, JOURNAL_PATH, read(dir, JOURNAL_PATH).replace('"status": "current"', '"status": "fine"'));
      } else write(dir, JOURNAL_PATH, text);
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

  it('a finished run whose journal stayed: keeps UPGRADE.md, deletes the journal, says so, exits as that run', async () => {
    for (const code of [0, 3]) {
      const dir = copy(pristine);
      if (code === 3) write(dir, 'build.gradle.kts', '// our own file\n');
      const start = copy(dir);
      // The journal of the run that writes the report: taken from a twin that stops at its very last write.
      const twin = copy(start);
      mkdirSync(at(twin, 'UPGRADE.md'));
      await expect(upgrade([twin, ...GRADLE])).rejects.toThrow(/UPGRADE\.md/);
      expect((await upgrade([dir, ...GRADLE])).code).toBe(code);
      const report = read(dir, 'UPGRADE.md');
      const journal = JSON.parse(read(twin, JOURNAL_PATH));
      journal.changes.find((c: { path: string }) => c.path === 'UPGRADE.md').after = sha(report);
      write(dir, JOURNAL_PATH, JSON.stringify(journal));

      const dry = await upgrade([dir, ...GRADLE, '--dry-run']);
      expect(dry.code).toBe(code);
      expect(existsSync(at(dir, JOURNAL_PATH))).toBe(true);
      const files = snapshot(dir);
      delete files[JOURNAL_PATH];
      const result = await upgrade([dir, ...GRADLE]);
      expect(result.code, result.err).toBe(code);
      expect(result.out).toContain('already complete');
      expect(result.out).not.toContain('Resuming');
      expect(read(dir, 'UPGRADE.md')).toBe(report);
      expect(snapshot(dir)).toEqual(files);

      // Another command is not swallowed: the journal goes, the upgrade runs.
      write(dir, JOURNAL_PATH, JSON.stringify(journal));
      const next = await upgrade([dir, '--add', 'datafaker']);
      expect(next.code, next.err).toBe(code);
      expect(next.out).toMatch(/\.fb-upgrade\.json.*deleted/);
      expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
      expect(read(dir, STAMP)).toContain('datafaker');
    }
  });

  it('a run that leaves the stamp as it was: resumed while something is missing, complete otherwise', async () => {
    const dir = copy(pristine);
    // Same selection and version, so the stamp stays; only a side file and the report are written.
    write(dir, 'pom.xml', `${read(dir, 'pom.xml')}<!-- ours -->\n`);
    writeFileSync(at(dir, 'pom.xml.fb-new'), 'left by an earlier upgrade\n');
    mkdirSync(at(dir, 'UPGRADE.md'));
    await expect(upgrade([dir])).rejects.toThrow(/UPGRADE\.md/);
    rmSync(at(dir, 'UPGRADE.md'), { recursive: true });
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    expect(journal.newStamp).toBe(journal.oldStamp);
    const resumed = await upgrade([dir]);
    expect(resumed.code).toBe(3);
    expect(resumed.out).toContain('Resuming');
    journal.changes.find((c: { path: string }) => c.path === 'UPGRADE.md').after = sha(read(dir, 'UPGRADE.md'));
    write(dir, JOURNAL_PATH, JSON.stringify(journal));
    const complete = await upgrade([dir]);
    expect(complete.code).toBe(3);
    expect(complete.out).toContain('already complete');
  });

  it('records the hashes, the command, the base and every planned change', async () => {
    const dir = copy(pristine);
    write(dir, 'build.gradle.kts', '// our own file\n');
    const oldPom = readFileSync(at(dir, 'pom.xml'));
    await failOnce(dir, GRADLE, GRADLEW);
    const journal = parseJournal(read(dir, JOURNAL_PATH))!;
    expect(journal.oldStamp).toBe(sha(readFileSync(at(dir, STAMP))));
    expect(journal.options).toEqual(GRADLE);
    expect(journal.baseTree).toMatch(/^[0-9a-f]{64}$/);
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
    const git = (...args: string[]) => gitIn(inGit, ...args);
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
  const hasHistory = hasCommit(REPO, OLD);

  let isolated: string;
  let unlink: (() => void) | undefined;
  beforeAll(() => {
    if (hasHistory) ({ dir: isolated, unlink } = isolatedRepository(REPO, join(tmp, 'repo')));
  });
  afterAll(() => unlink?.());

  it.skipIf(!hasHistory)('resumes with the recorded commit', { timeout: 240_000 }, async () => {
    // The isolated repository has no work tree: the current catalog and templates come from this one.
    const TARGET = [...GRADLE, '--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java')];
    const { generateAtCommit } = await import('../src/upgrade/git-source.ts');
    const { expect: _expect, ...selection } = JSON.parse(readFileSync(COMBO, 'utf8'));
    const dir = join(tmp, 'from-git');
    for (const [path, file] of await generateAtCommit(isolated, OLD, 'java', selection)) {
      mkdirSync(join(at(dir, path), '..'), { recursive: true });
      writeFileSync(at(dir, path), file.content);
    }
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    await failOnce(dir, [...TARGET, '--base-ref', OLD], GRADLEW, isolated);
    const readme = read(dir, 'README.md');
    expect(parseJournal(read(dir, JOURNAL_PATH))!.base).toEqual({ kind: 'commit', commit: expect.stringMatching(`^${OLD}`) });
    const other = await upgrade([dir, ...TARGET, '--base-ref', 'HEAD'], isolated);
    expect(other.code).toBe(1);
    expect(other.err).toContain(`git commit ${OLD}`);
    // No --base-ref: the journal names the commit.
    const interrupted = read(dir, JOURNAL_PATH);
    const result = await upgrade([dir, ...TARGET], isolated);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toContain(`git commit ${OLD}`);
    expect(read(dir, 'README.md')).toBe(readme);
    expect(readme).toContain('Our note.');
    expect(existsSync(at(dir, 'settings.gradle.kts'))).toBe(true);
    expect(existsSync(at(dir, 'pom.xml'))).toBe(false);
    expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
    // The journal left over: OLD does not reproduce the new stamp, but the upgrade is complete and nothing is unresolved.
    leaveJournal(dir, interrupted);
    const complete = await upgrade([dir, ...TARGET, '--base-ref', OLD], isolated);
    expect(complete.code, complete.out).toBe(0);
    expect(complete.out).toContain('already complete');
  });
});

describe('applyActions (plan z2b)', () => {
  const stamp = { kind: 'write' as const, path: STAMP, content: 'new\n' };
  const z = { kind: 'write' as const, path: 'z.txt', content: 'z\n' };
  const journal = '{"journal":1}\n';
  const finishedJournal = '{"journal":2}\n';
  function root(name: string): string {
    const dir = join(tmp, name);
    mkdirSync(dir);
    writeFileSync(join(dir, STAMP), 'old\n');
    return dir;
  }

  const id = '0123456789abcdef';
  const TMP = `.fb-upgrade-${id}.tmp`;
  const JOURNAL_TMP = `${JOURNAL_PATH}.fb-upgrade-tmp`;

  it('replaces the stamp last and removes the journal; a stale temporary journal does not matter', async () => {
    const dir = root('apply-ok');
    writeFileSync(join(dir, JOURNAL_TMP), 'cut sho');
    writeFileSync(join(dir, 'z.txt.fb-upgrade-tmp'), 'a file of the user');
    await applyActions(dir, { actions: [z], stamp, journal, finishedJournal, id });
    expect(readdirSync(dir).sort()).toEqual([STAMP, 'z.txt', 'z.txt.fb-upgrade-tmp']);
    expect(read(dir, STAMP)).toBe('new\n');
  });

  it('resuming removes the temporary files of the interrupted run', async () => {
    const dir = root('apply-stale');
    for (const path of [STAMP, 'z.txt', 'other.txt']) writeFileSync(join(dir, `${path}${TMP}`), 'cut sho');
    const foreign = ['z.txt.fb-upgrade-tmp', 'other.txt.fb-upgrade-tmp', 'z.txt.fb-upgrade-fedcba9876543210.tmp'];
    for (const path of foreign) writeFileSync(join(dir, path), 'a file of the user');
    await applyActions(dir, { actions: [z], stamp, journal, finishedJournal, id, previous: { id, paths: ['z.txt', 'other.txt', STAMP], unfinished: true } });
    expect(readdirSync(dir).sort()).toEqual([STAMP, 'z.txt', ...foreign].sort());
  });

  it('otherwise a file or folder with a temporary name is not touched: fails before the first change and names it', async () => {
    for (const kind of ['file', 'folder']) {
      const dir = root(`apply-temp-${kind}`);
      if (kind === 'file') writeFileSync(join(dir, `z.txt${TMP}`), 'mine');
      else mkdirSync(join(dir, `z.txt${TMP}`));
      await expect(applyActions(dir, { actions: [z], stamp, journal, finishedJournal, id })).rejects.toThrow(/"z\.txt\.fb-upgrade-0123456789abcdef\.tmp".*Nothing was changed/s);
      expect(readdirSync(dir).sort()).toEqual([STAMP, `z.txt${TMP}`]);
    }
  });

  it('writes the journal before the first change and keeps it when a change fails', async () => {
    const dir = root('apply-journal');
    mkdirSync(join(dir, 'a.txt', 'in-the-way'), { recursive: true });
    await expect(applyActions(dir, { actions: [{ ...z, path: 'a.txt' }, z], stamp, journal, finishedJournal, id })).rejects.toThrow(/Could not write "a\.txt"/);
    expect(existsSync(join(dir, 'a.txt', 'in-the-way'))).toBe(true);
    expect(readdirSync(dir).sort()).toEqual([JOURNAL_PATH, 'a.txt', STAMP].sort());
    expect(read(dir, JOURNAL_PATH)).toBe(journal);
    expect(read(dir, STAMP)).toBe('old\n');
  });

  it('changes nothing when the journal cannot be written', async () => {
    const dir = root('apply-no-journal');
    mkdirSync(join(dir, JOURNAL_PATH, 'in-the-way'), { recursive: true });
    await expect(applyActions(dir, { actions: [z], stamp, journal, finishedJournal, id })).rejects.toThrow(/Nothing was changed/);
    expect(readdirSync(dir).sort()).toEqual([JOURNAL_PATH, STAMP]);
    // While resuming, "nothing was changed" would be wrong: the project is half upgraded.
    const resumed = applyActions(dir, { actions: [z], stamp, journal, finishedJournal, id, previous: { id, paths: [], unfinished: true } });
    await expect(resumed).rejects.toThrow(/still half upgraded.*keep \.fb-upgrade\.json/s);
    await expect(resumed).rejects.not.toThrow(/Nothing was changed/);
  });

  it('counts the changes made before a failure', async () => {
    const dir = root('apply-count');
    mkdirSync(join(dir, 'b.txt', 'in-the-way'), { recursive: true });
    const blocked = { ...z, path: 'b.txt' };
    await expect(applyActions(dir, { actions: [blocked, z], stamp, journal, finishedJournal, id })).rejects.toMatchObject({ applied: 0 });
    await expect(applyActions(dir, { actions: [z, blocked], stamp, journal, finishedJournal, id, previous: { id, paths: [], unfinished: true } })).rejects.toMatchObject({ applied: 1 });
  });

  it('checks every target, the stamp included, before the first change', async () => {
    const dir = root('apply-check');
    await expect(applyActions(dir, { actions: [z], stamp: { ...stamp, path: '../x' }, journal, finishedJournal, id })).rejects.toThrow(/Unsafe/);
    expect(readdirSync(dir)).toEqual([STAMP]);
  });

  // Root ignores file modes, so the check cannot be simulated there.
  it.skipIf(process.getuid?.() === 0)('fails on a read-only stamp, target or file to delete before the first change', async () => {
    for (const path of [STAMP, 'z.txt', 'gone.txt']) {
      const dir = root(`apply-read-only-${path}`);
      for (const file of ['z.txt', 'gone.txt']) writeFileSync(join(dir, file), 'old\n');
      const before = snapshot(dir);
      chmodSync(join(dir, path), 0o444);
      try {
        const run = applyActions(dir, { actions: [{ kind: 'delete', path: 'gone.txt' }, z], stamp, journal, finishedJournal, id });
        await expect(run, path).rejects.toThrow(new RegExp(`read-only.*"${path.replace('.', '\\.')}".*Nothing was changed`, 's'));
        expect(snapshot(dir)).toEqual(before);
      } finally {
        chmodSync(join(dir, path), 0o644);
      }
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

describe('fb upgrade and a journal of a finished upgrade (plan z2b)', { timeout: 120_000 }, () => {
  // Not in the new generation any more, so only the journal remembers the conflict.
  const marked = () => {
    const dir = copy(pristine);
    write(dir, 'mvnw.cmd', `<<<<<<< yours\n${read(dir, 'mvnw.cmd')}`);
    return dir;
  };

  it('the same command exits 3 while markers are left, 0 once they are gone; --dry-run agrees', async () => {
    const dir = marked();
    await finishedWithJournal(dir, 3);
    const journal = read(dir, JOURNAL_PATH);
    const { id } = JSON.parse(journal);
    const before = snapshot(dir);
    expect((await upgrade([dir, ...GRADLE, '--dry-run'])).code).toBe(3);
    expect(snapshot(dir)).toEqual(before);
    // Temporary files of that run go with the journal; other files with such names do not.
    for (const path of ['pom.xml', 'gradlew', STAMP]) write(dir, `${path}.fb-upgrade-${id}.tmp`, 'cut sho');
    write(dir, 'gradlew.fb-upgrade-tmp', 'mine');
    const complete = await upgrade([dir, ...GRADLE]);
    expect(complete.code).toBe(3);
    expect(complete.out).toContain('already complete');
    expect(complete.out).toContain('mvnw.cmd');
    const { [JOURNAL_PATH]: _journal, ...rest } = before;
    expect(snapshot(dir)).toEqual({ ...rest, 'gradlew.fb-upgrade-tmp': Buffer.from('mine').toString('base64') });

    write(dir, 'mvnw.cmd', read(dir, 'mvnw.cmd').replace('<<<<<<< yours\n', ''));
    write(dir, JOURNAL_PATH, journal);
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
    expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
  });

  it('the same command exits 3 while a .fb-new file differs, 0 once it equals the file', async () => {
    const dir = copy(pristine);
    write(dir, 'build.gradle.kts', '// our own file\n');
    await finishedWithJournal(dir, 3);
    const journal = read(dir, JOURNAL_PATH);
    expect((await upgrade([dir, ...GRADLE])).code).toBe(3);
    write(dir, JOURNAL_PATH, journal);
    write(dir, 'build.gradle.kts', read(dir, 'build.gradle.kts.fb-new'));
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
  });

  it('exits 0 when nothing is unresolved, also with a --base-ref that a new run could not merge with', async () => {
    const dir = copy(pristine);
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    await finishedWithJournal(dir, 0);
    const { repo, main, side } = fakeRepo('fake-complete', '9999.01.01');
    write(dir, JOURNAL_PATH, JSON.stringify({ ...JSON.parse(read(dir, JOURNAL_PATH)), baseRef: side }));
    const before = snapshot(dir);
    for (const ref of [main, 'no-such-ref']) {
      for (const more of [[], ['--dry-run']]) {
        const refused = await upgrade([dir, ...GRADLE, '--base-ref', ref, ...CATALOG, ...more], repo);
        expect(refused.code, ref).toBe(1);
        expect(refused.err).toContain('without --base-ref');
        expect(snapshot(dir)).toEqual(before);
      }
    }
    const result = await upgrade([dir, ...GRADLE, '--base-ref', side, ...CATALOG], repo);
    expect(result.code, result.out).toBe(0);
    expect(result.out).toContain('already complete');
  });

  it('a different command that is refused changes nothing: the journal stays', async () => {
    const other = ['--add', 'datafaker'];
    const refused: Record<string, (dir: string) => string[]> = {
      'read-only target': (dir) => (chmodSync(at(dir, 'README.md'), 0o444), other),
      'a folder in the way': (dir) => (mkdirSync(at(dir, `${JOURNAL_PATH}.fb-upgrade-tmp`)), other),
      'bogus --base-ref': () => [...other, '--base-ref', 'no-such-ref'],
      'bogus --base-ref, files edited since': (dir) => (write(dir, 'settings.gradle.kts', '// edit\n'), [...GRADLE, '--base-ref', 'no-such-ref']),
      'dirty git tree': (dir) => (gitIn(dir, 'init', '-q'), other),
      'dry run': () => [...other, '--dry-run'],
    };
    const start = copy(pristine);
    await finishedWithJournal(start, 0);
    for (const [name, prepare] of Object.entries(refused)) {
      if (name === 'read-only target' && process.getuid?.() === 0) continue;
      const dir = copy(start);
      const args = prepare(dir);
      const before = snapshot(dir);
      const report = read(dir, 'UPGRADE.md');
      const code = await upgrade([dir, ...args]).then((result) => result.code, () => 1);
      expect(code, name).toBe(name === 'dry run' ? 0 : 1);
      expect(existsSync(at(dir, JOURNAL_PATH)), name).toBe(true);
      expect(snapshot(dir), name).toEqual(before);
      expect(read(dir, 'UPGRADE.md'), name).toBe(report);
      if (name === 'read-only target') chmodSync(at(dir, 'README.md'), 0o644);
    }
  });

  it('a different command that succeeds still names the conflict only the journal knew, also when it is interrupted', async () => {
    const start = marked();
    await finishedWithJournal(start, 3);
    const blocked = 'api-tests/src/test/java/com/example/apionly/tests/data/DatafakerExampleTest.java';
    for (const interrupted of [false, true]) {
      const dir = copy(start);
      if (interrupted) {
        mkdirSync(at(dir, blocked), { recursive: true });
        await expect(upgrade([dir, '--add', 'datafaker'])).rejects.toThrow(/Could not write/);
        rmSync(at(dir, blocked), { recursive: true });
      }
      const result = await upgrade([dir, '--add', 'datafaker']);
      expect(result.code, result.err).toBe(3);
      expect(existsSync(at(dir, JOURNAL_PATH))).toBe(false);
      expect(read(dir, 'UPGRADE.md')).toMatch(/## Conflicts[^\n]*\n[\s\S]*`mvnw\.cmd` \(1 conflict/);
      if (!interrupted) expect(result.out).toMatch(/\.fb-upgrade\.json.*deleted/);
    }
    // Resolved in the meantime: not carried on.
    write(start, 'mvnw.cmd', read(start, 'mvnw.cmd').replace('<<<<<<< yours\n', ''));
    expect((await upgrade([start, '--add', 'datafaker'])).code).toBe(0);
  });
});

const CATALOG = ['--catalog', join(REPO, 'catalog', 'java'), '--templates', join(REPO, 'templates', 'java')];

/** A git repository whose `fb generate` only leaves a file `executed`; `side` is a commit outside the first-parent history. */
function fakeRepo(name: string, catalogVersion: string) {
  const repo = join(tmp, name);
  const executed = join(tmp, `${name}-executed`);
  const put = (path: string, text: string) => {
    mkdirSync(join(at(repo, path), '..'), { recursive: true });
    write(repo, path, text);
  };
  for (const pkg of ['engine', 'generator', 'cli']) put(`packages/${pkg}/package.json`, '{"type":"module"}\n');
  put('packages/cli/src/main.ts', `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(executed)}, '');\nprocess.exit(1);\n`);
  put('catalog/java/catalog.json', JSON.stringify({ catalogVersion }));
  put('templates/java/x.txt', 'x\n');
  gitIn(repo, 'init', '-q');
  gitIn(repo, 'add', '-A');
  gitIn(repo, 'commit', '-q', '-m', 'main');
  const main = gitIn(repo, 'rev-parse', 'HEAD');
  gitIn(repo, 'checkout', '-q', '--detach');
  gitIn(repo, 'commit', '-q', '--allow-empty', '-m', 'side');
  const side = gitIn(repo, 'rev-parse', 'HEAD');
  gitIn(repo, 'checkout', '-q', '--detach', main);
  // git prints the long form of a Windows path; the temporary folder may come in the 8.3 form.
  return { repo: realpathSync.native(repo), main, side, executed };
}

describe('fb upgrade: what a journal may decide (plan z2b)', { timeout: 120_000 }, () => {
  it('an interrupted two-way upgrade goes on with the same --base-ref, and without it', async () => {
    const start = copy(pristine);
    write(start, STAMP, `${JSON.stringify({ ...JSON.parse(read(start, STAMP)), catalogVersion: '2026.01.01' }, null, 2)}\n`);
    const { repo, main, side } = fakeRepo('fake-two-way', '2026.01.01');
    const args = [...GRADLE, ...CATALOG];
    const run2 = (dir: string, ...more: string[]) => upgrade([dir, ...args, ...more], repo);
    const full = copy(start);
    const { code } = await run2(full, '--base-ref', main);
    mkdirSync(at(start, GRADLEW));
    await expect(run2(start, '--base-ref', main)).rejects.toThrow(/Could not write "gradlew"/);
    rmSync(at(start, GRADLEW), { recursive: true });
    const journal = JSON.parse(read(start, JOURNAL_PATH));
    expect(journal.base.kind).toBe('none');
    // Free text of a journal is neither stored nor shown.
    write(start, JOURNAL_PATH, JSON.stringify({ ...journal, base: { kind: 'none', reason: 'forged text' } }));

    const before = snapshot(start);
    expect((await run2(start, '--base-ref', main, '--dry-run')).code).toBe(code);
    const refused = await run2(start, '--base-ref', side);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('none (two-way mode)');
    expect(snapshot(start)).toEqual(before);
    for (const more of [['--base-ref', main], []]) {
      const dir = copy(start);
      const result = await run2(dir, ...more);
      expect(result.code, result.err).toBe(code);
      expect(snapshot(dir)).toEqual(snapshot(full));
      expect(read(dir, 'UPGRADE.md')).not.toContain('forged');
      expect(read(dir, 'UPGRADE.md')).toContain('the interrupted run had none either');
    }
    expect(journal.base).toEqual({ kind: 'none' });
    expect(journal.baseRef).toBe(main);
  });

  it('does not run the generator of a commit the search would not find, unless --base-ref names it', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    const version = JSON.parse(read(dir, STAMP)).catalogVersion;
    const { repo, main, side, executed } = fakeRepo('fake-commit', version);
    const other = fakeRepo('fake-other-version', '2026.01.01');
    // The recorded ref alone is not enough: the journal may be made up, and a ref may have moved.
    const point = (commit: string) => write(dir, JOURNAL_PATH, JSON.stringify({ ...journal, base: { kind: 'commit', commit }, baseRef: 'HEAD' }));
    for (const [r, commit] of [[repo, side], [other.repo, other.main]] as const) {
      point(commit);
      const before = snapshot(dir);
      for (const more of [[], ['--dry-run'], ...(r === repo ? [['--base-ref', 'HEAD']] : [])]) {
        const result = await upgrade([dir, ...GRADLE, ...CATALOG, ...more], r);
        expect(result.code).toBe(1);
        expect(result.err).toContain(`--base-ref ${commit}`);
      }
      expect(snapshot(dir)).toEqual(before);
    }
    expect(existsSync(executed)).toBe(false);
    expect(existsSync(other.executed)).toBe(false);
    point(side);
    await expect(upgrade([dir, ...GRADLE, ...CATALOG, '--base-ref', side], repo)).rejects.toThrow(/Cannot resume/);
    expect(existsSync(executed)).toBe(true);
    rmSync(executed);
    point(main);
    await expect(upgrade([dir, ...GRADLE, ...CATALOG], repo)).rejects.toThrow(/Cannot resume/);
    expect(existsSync(executed)).toBe(true);
  });

  const isDamaged = async (dir: string, label: string, journal: unknown) => {
    write(dir, JOURNAL_PATH, JSON.stringify(journal));
    const before = snapshot(dir);
    for (const more of [[], ['--dry-run']]) {
      const result = await upgrade([dir, ...GRADLE, ...more]);
      expect(result.code, label).toBe(1);
      expect(result.err, label).toContain('Nothing was changed');
      expect(result.err, label).toMatch(/Restore the project.*delete \.fb-upgrade\.json/s);
      expect(snapshot(dir), label).toEqual(before);
    }
  };

  it('refuses a journal whose hashes are not those of the files this upgrade writes', async () => {
    const dir = copy(pristine);
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    await failOnce(dir, GRADLE, GRADLEW);
    const good = JSON.parse(read(dir, JOURNAL_PATH));
    const onDisk = (path: string) => (existsSync(at(dir, path)) ? contentHash(new Uint8Array(readFileSync(at(dir, path)))) : null);
    type Change = { path: string; before: string | null; after: string | null; original?: string };
    const edit = (fn: (change: Change) => Change) => ({ ...good, changes: good.changes.map(fn) });
    const only = (path: string, more: Partial<Change>) => edit((c) => (c.path === path ? { ...c, ...more } : c));
    await isDamaged(dir, 'after = what is on disk', edit((c) => ({ ...c, after: onDisk(c.path) })));
    await isDamaged(dir, 'one missing file as done', only('settings.gradle.kts', { after: null }));
    await isDamaged(dir, 'one missing file as deleted', only('settings.gradle.kts', { before: 'f'.repeat(64), after: null }));
    expect(good.changes.find((c: Change) => c.path === 'README.md').original).toContain('Our note.');
    await isDamaged(dir, 'a merge of another text', only('README.md', { before: sha('x\n'), original: 'x\n' }));
    await isDamaged(dir, 'a merge of a text without its hash', only('README.md', { original: 'x\n' }));
    write(dir, JOURNAL_PATH, JSON.stringify(good));
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
  });

  it('refuses a journal with a path that leads out of the project, or with fields of a wrong type', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const good = JSON.parse(read(dir, JOURNAL_PATH));
    const outside = join(tmp, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'x'), 'keep');
    symlinkSync(outside, at(dir, 'link'), 'junction');
    // Windows drops the dots and spaces at the end of a name, so these two mean `..` there.
    for (const path of ['link/x', ...(process.platform === 'win32' ? ['.. /outside/x', '.../outside/x'] : [])]) {
      await isDamaged(dir, path, { ...good, changes: [...good.changes, { path, before: null, after: null }] });
      await isDamaged(dir, path, { ...good, entries: [...good.entries, { path, status: 'conflict', conflicts: 1 }] });
    }
    expect(readFileSync(join(outside, 'x'), 'utf8')).toBe('keep');

    const entry = (more: object) => ({ ...good, entries: [{ path: 'a', status: 'conflict', ...more }, ...good.entries] });
    const cases: Record<string, unknown> = {
      conflicts: entry({ conflicts: '1\n- forged' }),
      'conflicts below 1': entry({ conflicts: 0.5 }),
      changedSince: entry({ changedSince: 'yes' }),
      sideFile: entry({ sideFile: 'b.fb-new' }),
      'sideFile with a status that needs nothing': entry({ status: 'current', sideFile: 'a.fb-new' }),
      'path with a line break': entry({ path: 'a\n- forged' }),
      baseRef: { ...good, baseRef: 1 },
      'too many options': { ...good, options: Array(65).fill('--add') },
      'an option that is too long': { ...good, options: ['a'.repeat(4097)] },
      finished: { ...good, finished: 'yes' },
      'short commit': { ...good, base: { kind: 'commit', commit: 'abcdef0' } },
      original: { ...good, changes: [{ ...good.changes[0], original: 1 }] },
      'no id': { ...good, id: undefined },
      'id with a path': { ...good, id: '../../../../../a' },
      'upper-case id': { ...good, id: 'ABCDEF0123456789' },
    };
    for (const [label, journal] of Object.entries(cases)) await isDamaged(dir, label, journal);
  });

  it('prints paths of the journal so that a pasted message runs nothing', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const good = JSON.parse(read(dir, JOURNAL_PATH));
    const evil = 'a$(New-Item pwned)`touch pwned`\u201d; touch pwned; \u201c';
    const shown = '"a\\u0024(New-Item pwned)\\u0060touch pwned\\u0060\\u201d; touch pwned; \\u201c';
    const change = { path: evil, before: null, after: 'f'.repeat(64) };
    write(dir, JOURNAL_PATH, JSON.stringify({ ...good, entries: [{ path: evil, status: 'added' }, ...good.entries], changes: [change, ...good.changes] }));
    expect((await upgrade([dir, ...GRADLE])).err).toContain(`${shown}"`);
    symlinkSync(tmp, at(dir, `${evil}`), 'junction');
    const linked = { ...change, path: `${evil}/x` };
    write(dir, JOURNAL_PATH, JSON.stringify({ ...good, changes: [linked, ...good.changes] }));
    expect((await upgrade([dir, ...GRADLE])).err).toContain(`${shown}/x"`);
    rmSync(at(dir, evil), { recursive: true });

    // Left unresolved according to a finished journal: in the output of the same command, in the report of another one.
    write(dir, JOURNAL_PATH, JSON.stringify(good));
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
    write(dir, evil, '<<<<<<< yours\n');
    const finished = JSON.stringify({ ...good, finished: true, entries: [{ path: evil, status: 'conflict' }, ...good.entries] });
    write(dir, JOURNAL_PATH, finished);
    const complete = await upgrade([dir, ...GRADLE]);
    expect(complete.code).toBe(3);
    expect(complete.out).toContain(`${shown}"`);
    write(dir, JOURNAL_PATH, finished);
    const other = await upgrade([dir, '--add', 'datafaker']);
    expect(other.code).toBe(3);
    for (const text of [other.out, read(dir, 'UPGRADE.md')]) expect(text).not.toContain('$(New-Item');
    expect(read(dir, 'UPGRADE.md')).toContain(shown.slice(1));
  });

  it('refuses more options than a journal may hold before it changes anything', async () => {
    const dir = copy(pristine);
    const before = snapshot(dir);
    for (const args of [Array(33).fill(GRADLE).flat(), ['--selection', 'a'.repeat(4097)]]) {
      await expect(upgrade([dir, ...args])).rejects.toThrow(/at most 64 .*4096/s);
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('resuming removes the temporary files of that run only', async () => {
    const dir = copy(pristine);
    await failOnce(dir, GRADLE, GRADLEW);
    const { id } = JSON.parse(read(dir, JOURNAL_PATH));
    const paths = ['README.md', 'pom.xml', 'settings.gradle.kts', STAMP];
    for (const path of paths) {
      write(dir, `${path}.fb-upgrade-tmp`, 'mine');
      write(dir, `${path}.fb-upgrade-${id}.tmp`, 'cut sho');
    }
    expect((await upgrade([dir, ...GRADLE])).code).toBe(0);
    for (const path of paths) {
      expect(read(dir, `${path}.fb-upgrade-tmp`)).toBe('mine');
      expect(existsSync(at(dir, `${path}.fb-upgrade-${id}.tmp`))).toBe(false);
    }
    expect(id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('a path below a file is missing, not an error', async () => {
    const dir = copy(pristine);
    expect(await safeTarget(dir, 'README.md/x/y')).toBe(at(dir, 'README.md/x/y'));
  });
});
