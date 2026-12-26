import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JOURNAL_PATH } from '@fb/generator';
import { run } from '../src/main.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';

// Plan z2b: an upgrade that did everything except deleting its journal. The deletion is made to fail here.
const deletion = vi.hoisted(() => ({ fails: false }));
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  const rm: typeof fs.rm = async (path, options) => {
    if (deletion.fails && String(path).endsWith('.fb-upgrade.json')) throw new Error('EBUSY');
    return fs.rm(path, options);
  };
  return { ...fs, default: fs, rm };
});

const REPO = join(import.meta.dirname, '..', '..', '..');
const README = 'README.md';
const SIDE = 'README.md.fb-new';
let tmp: string;
let pristine: string;
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-upgrade-finished-'));
  const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
  const combo = join(REPO, 'harness', 'combos', 'api-only-multi.json');
  expect(await run(['generate', '--selection', combo, '--out', join(tmp, 'pristine')], io)).toBe(0);
  pristine = join(tmp, 'pristine', 'api-only-multi');
}, 60_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }), 60_000);

async function upgrade(dir: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await upgradeCommand([dir, ...args], {
    repoRoot: REPO,
    maxGitCandidates: 0,
    stdout: (s) => (out += s),
    stderr: (s) => (err += s),
  });
  return { code, out, err };
}
const read = (dir: string, path: string) => readFileSync(join(dir, path), 'utf8');

describe('fb upgrade whose journal could not be deleted (plan z2b)', { timeout: 120_000 }, () => {
  /** A run that leaves the stamp as it was, writes README.md.fb-new and cannot delete its journal; then the user resolves. */
  async function resolved(name: string): Promise<string> {
    const dir = join(tmp, name);
    cpSync(pristine, dir, { recursive: true });
    writeFileSync(join(dir, README), `${read(dir, README)}ours\n`);
    writeFileSync(join(dir, SIDE), 'left by an earlier upgrade\n');
    deletion.fails = true;
    try {
      const { code, out } = await upgrade(dir);
      expect(code).toBe(3);
      expect(out).toContain(`${JOURNAL_PATH} could not be deleted`);
    } finally {
      deletion.fails = false;
    }
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    expect(journal.oldStamp).toBe(journal.newStamp);
    rmSync(join(dir, SIDE));
    return dir;
  }

  it('the same command only deletes the journal, whatever the user did to the files since', async () => {
    const dir = await resolved('same');
    writeFileSync(join(dir, 'pom.xml'), `${read(dir, 'pom.xml')}<!-- later -->\n`);
    const report = read(dir, 'UPGRADE.md');
    const dry = await upgrade(dir, '--dry-run');
    expect(dry.code).toBe(0);
    expect(dry.out).toContain('already complete');
    expect(existsSync(join(dir, JOURNAL_PATH))).toBe(true);
    writeFileSync(join(dir, `${JOURNAL_PATH}.fb-upgrade-tmp`), '{"cut');
    const result = await upgrade(dir);
    expect(result.code).toBe(0);
    expect(result.out).toContain('already complete');
    expect(existsSync(join(dir, SIDE))).toBe(false);
    expect(read(dir, 'UPGRADE.md')).toBe(report);
    expect(existsSync(join(dir, JOURNAL_PATH))).toBe(false);
    expect(existsSync(join(dir, `${JOURNAL_PATH}.fb-upgrade-tmp`))).toBe(false);
  });

  it('another command runs as usual', async () => {
    const dir = await resolved('other');
    const result = await upgrade(dir, '--add', 'datafaker');
    expect(result.code, result.err).toBe(0);
    expect(result.out).not.toContain('Resuming');
    expect(existsSync(join(dir, SIDE))).toBe(false);
    expect(read(dir, 'framework-builder.json')).toContain('datafaker');
    expect(existsSync(join(dir, JOURNAL_PATH))).toBe(false);
  });

  it('a project restored to its state before that upgrade is upgraded again, not taken for finished', async () => {
    const dir = await resolved('restored');
    const journal = JSON.parse(read(dir, JOURNAL_PATH));
    writeFileSync(join(dir, JOURNAL_PATH), JSON.stringify({ ...journal, newStamp: 'f'.repeat(64) }));
    writeFileSync(join(dir, SIDE), 'x\n');
    const result = await upgrade(dir);
    expect(result.code, result.err).toBe(3);
    expect(result.out).toContain('Upgraded');
  });
});
