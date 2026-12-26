import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hasCommit, isolatedRepository } from './history.ts';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const MISSING = '0123456789abcdef0123456789abcdef01234567';

describe('hasCommit', () => {
  it('finds a commit of this checkout', () => {
    expect(hasCommit(REPO, 'HEAD', true)).toBe(true);
  });

  it('lets a test skip locally without the commit, and fails on CI', () => {
    expect(hasCommit(REPO, MISSING, false)).toBe(false);
    expect(() => hasCommit(REPO, MISSING, true)).toThrow(/fetch-depth: 0/);
  });
});

describe('isolatedRepository', () => {
  it('ends the history of a shallow clone where the clone ends it (QA W5)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'fb-history-'));
    let unlink = () => {};
    try {
      const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
      const shallow = join(tmp, 'shallow');
      git(tmp, 'clone', '-q', '--depth', '1', '--no-checkout', pathToFileURL(REPO).href, shallow);
      const isolated = isolatedRepository(shallow, join(tmp, 'repo'));
      unlink = isolated.unlink;
      expect(git(isolated.dir, 'rev-list', '--first-parent', 'HEAD')).toBe(git(shallow, 'rev-parse', 'HEAD'));
    } finally {
      unlink();
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('has the commits and the packages of this checkout in a folder of its own, and removing it keeps both', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'fb-history-'));
    let unlink = () => {};
    try {
      const isolated = isolatedRepository(REPO, join(tmp, 'repo'));
      const { dir } = isolated;
      unlink = isolated.unlink;
      const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
      expect(git(dir, 'rev-parse', 'HEAD')).toBe(git(REPO, 'rev-parse', 'HEAD'));
      expect(resolve(git(dir, 'rev-parse', '--show-toplevel'))).toBe(dir);
      expect(existsSync(join(dir, 'node_modules', 'yaml', 'package.json'))).toBe(true);
      unlink();
      expect(existsSync(join(dir, 'node_modules'))).toBe(false);
    } finally {
      unlink();
      rmSync(tmp, { recursive: true, force: true });
    }
    expect(existsSync(join(REPO, 'node_modules', 'yaml', 'package.json'))).toBe(true);
  });
});
