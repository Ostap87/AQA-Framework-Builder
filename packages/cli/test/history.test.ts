import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasCommit } from './history.ts';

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
