import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FileTree } from '../src/generate.ts';
import {
  assertSafeTreePath,
  needsAttention,
  planUpgrade,
  renderUpgradeReport,
  REPORT_MARKER,
  summarizeUpgrade,
} from '../src/index.ts';
import type { FileContent, UpgradeAction, UpgradePlan } from '../src/index.ts';
import { applyStyle, decodeText, equivalent, normalizeText, textStyle } from '../src/upgrade/text.ts';

const tree = (files: Record<string, FileContent | { content: FileContent; mode: number }>): FileTree =>
  new Map(
    Object.entries(files).map(([path, value]) => [
      path,
      typeof value === 'string' || value instanceof Uint8Array ? { content: value } : value,
    ]),
  );
const disk = (files: Record<string, FileContent>) =>
  new Map(Object.entries(files).map(([path, c]) => [path, typeof c === 'string' ? new TextEncoder().encode(c) : c]));

const status = (plan: UpgradePlan) => Object.fromEntries(plan.entries.map((e) => [e.path, e.status]));
const writes = (plan: UpgradePlan) =>
  Object.fromEntries(
    plan.actions
      .filter((a): a is Extract<UpgradeAction, { kind: 'write' }> => a.kind === 'write')
      .map((a) => [a.path, typeof a.content === 'string' ? a.content : decodeText(a.content) ?? a.content]),
  );
const deletes = (plan: UpgradePlan) => plan.actions.filter((a) => a.kind === 'delete').map((a) => a.path);

const STAMP_OLD = '{"catalogVersion":"1"}\n';
const STAMP_NEW = '{"catalogVersion":"2"}\n';

describe('planUpgrade: classification (plan 8a)', () => {
  const base = tree({
    'framework-builder.json': STAMP_OLD,
    'same.txt': 'same\n',
    'untouched.txt': 'old\n',
    'edited-only-by-you.txt': 'x\n',
    'both.txt': 'a\nb\nc\nd\ne\n',
    'clash.txt': 'a\nb\nc\n',
    'deleted.txt': 'gone\n',
    'dropped.txt': 'dropped\n',
    'dropped-edited.txt': 'dropped\n',
    'dropped-deleted.txt': 'dropped\n',
  });
  const theirs = tree({
    'framework-builder.json': STAMP_NEW,
    'same.txt': 'same\n',
    'untouched.txt': 'new\n',
    'edited-only-by-you.txt': 'x\n',
    'both.txt': 'a\nb\nc\nd\nE\n',
    'clash.txt': 'a\nTHEIRS\nc\n',
    'deleted.txt': 'gone but changed\n',
    'fresh.txt': 'fresh\n',
    'occupied.txt': 'generated\n',
    'occupied-same.txt': 'same\n',
  });
  const ours = disk({
    'framework-builder.json': STAMP_OLD,
    'same.txt': 'same\n',
    'untouched.txt': 'old\n',
    'edited-only-by-you.txt': 'mine\n',
    'both.txt': 'A\nb\nc\nd\ne\n',
    'clash.txt': 'a\nMINE\nc\n',
    'dropped.txt': 'dropped\n',
    'dropped-edited.txt': 'dropped and edited\n',
    'occupied.txt': 'my own file\n',
    'occupied-same.txt': 'same\n',
    'my-own.txt': 'never touched\n',
  });
  const plan = planUpgrade({ base, theirs, ours });

  it('gives every path of BASE and THEIRS its status', () => {
    expect(plan.mode).toBe('three-way');
    expect(status(plan)).toEqual({
      'both.txt': 'merged',
      'clash.txt': 'conflict',
      'deleted.txt': 'deleted-by-you',
      'dropped-edited.txt': 'no-longer-generated',
      'dropped.txt': 'removed',
      'edited-only-by-you.txt': 'kept',
      'framework-builder.json': 'stamp',
      'fresh.txt': 'added',
      'occupied-same.txt': 'current',
      'occupied.txt': 'side-file',
      'same.txt': 'current',
      'untouched.txt': 'updated',
    });
  });

  it('writes updates, merges, conflicts, side files and the stamp; deletes only unchanged dropped files', () => {
    expect(writes(plan)).toEqual({
      'both.txt': 'A\nb\nc\nd\nE\n',
      'clash.txt': 'a\n<<<<<<< yours\nMINE\n=======\nTHEIRS\n>>>>>>> generated\nc\n',
      'fresh.txt': 'fresh\n',
      'occupied.txt.fb-new': 'generated\n',
      'untouched.txt': 'new\n',
    });
    expect(plan.stamp).toEqual({ kind: 'write', path: 'framework-builder.json', content: STAMP_NEW });
    expect(deletes(plan)).toEqual(['dropped.txt']);
    expect(plan.entries.find((e) => e.path === 'clash.txt')?.conflicts).toBe(1);
    expect(plan.entries.find((e) => e.path === 'occupied.txt')?.sideFile).toBe('occupied.txt.fb-new');
    expect(needsAttention(plan)).toBe(true);
  });

  it('never reads or writes files outside BASE and THEIRS', () => {
    const touched = plan.actions.map((a) => a.path);
    expect(touched).not.toContain('my-own.txt');
    expect(plan.entries.map((e) => e.path)).not.toContain('my-own.txt');
  });

  it('needs no attention when everything merges cleanly', () => {
    const clean = planUpgrade({
      base: tree({ 'a.txt': '1\n2\n3\n4\n' }),
      theirs: tree({ 'a.txt': '1\n2\n3\nfour\n' }),
      ours: disk({ 'a.txt': 'one\n2\n3\n4\n' }),
    });
    expect(status(clean)).toEqual({ 'a.txt': 'merged' });
    expect(needsAttention(clean)).toBe(false);
  });
});

describe('planUpgrade: line endings, binary files, modes (plan 8a)', () => {
  it('compares CRLF and LF as equal and writes in the style of the file on disk', () => {
    const plan = planUpgrade({
      base: tree({ 'a.txt': 'x\ny\n', 'b.txt': 'one\ntwo\nthree\n', 'c.txt': 'same\n' }),
      theirs: tree({ 'a.txt': 'x\nY\n', 'b.txt': 'one\ntwo\nTHREE\n', 'c.txt': 'same\n' }),
      ours: disk({ 'a.txt': 'x\r\ny\r\n', 'b.txt': '\uFEFFONE\r\ntwo\r\nthree\r\n', 'c.txt': 'same\r\n' }),
    });
    expect(status(plan)).toEqual({ 'a.txt': 'updated', 'b.txt': 'merged', 'c.txt': 'current' });
    expect(writes(plan)).toEqual({ 'a.txt': 'x\r\nY\r\n', 'b.txt': '\uFEFFONE\r\ntwo\r\nTHREE\r\n' });
  });

  it('keeps the generator bytes (CRLF .cmd) for new files', () => {
    const plan = planUpgrade({ base: tree({}), theirs: tree({ 'mvnw.cmd': 'a\r\nb\r\n' }), ours: disk({}) });
    expect(writes(plan)).toEqual({ 'mvnw.cmd': 'a\r\nb\r\n' });
  });

  it('writes a side file instead of markers for a changed binary file', () => {
    const bytes = (...b: number[]) => new Uint8Array(b);
    const plan = planUpgrade({
      base: tree({ 'w.jar': bytes(0, 1, 2), 'same.jar': bytes(0, 9), 'upd.jar': bytes(0, 5) }),
      theirs: tree({ 'w.jar': bytes(0, 1, 3), 'same.jar': bytes(0, 9), 'upd.jar': bytes(0, 6) }),
      ours: disk({ 'w.jar': bytes(0, 1, 4), 'same.jar': bytes(0, 9), 'upd.jar': bytes(0, 5) }),
    });
    expect(status(plan)).toEqual({ 'w.jar': 'conflict', 'same.jar': 'current', 'upd.jar': 'updated' });
    expect(plan.entries.find((e) => e.path === 'w.jar')?.sideFile).toBe('w.jar.fb-new');
    expect(writes(plan)['w.jar.fb-new']).toEqual(bytes(0, 1, 3));
    expect(writes(plan)['upd.jar']).toEqual(bytes(0, 6));
  });

  it('carries the executable mode of the generation into written files', () => {
    const plan = planUpgrade({
      base: tree({ mvnw: { content: 'old\n', mode: 0o755 } }),
      theirs: tree({ mvnw: { content: 'new\n', mode: 0o755 }, gradlew: { content: 'g\n', mode: 0o755 } }),
      ours: disk({ mvnw: 'old\n' }),
    });
    expect(plan.actions).toEqual([
      { kind: 'write', path: 'gradlew', content: 'g\n', mode: 0o755 },
      { kind: 'write', path: 'mvnw', content: 'new\n', mode: 0o755 },
    ]);
  });
});

describe('planUpgrade: two-way mode and safety (plan 8a)', () => {
  it('without BASE keeps differing files, writes side files, adds missing ones and deletes nothing', () => {
    const plan = planUpgrade({
      base: null,
      theirs: tree({ 'framework-builder.json': STAMP_NEW, 'a.txt': 'new\n', 'b.txt': 'same\n', 'c.txt': 'c\n' }),
      ours: disk({ 'framework-builder.json': STAMP_OLD, 'a.txt': 'old\n', 'b.txt': 'same\n', 'gone.txt': 'x\n' }),
    });
    expect(plan.mode).toBe('two-way');
    expect(status(plan)).toEqual({ 'framework-builder.json': 'stamp', 'a.txt': 'side-file', 'b.txt': 'current', 'c.txt': 'added' });
    expect(Object.keys(writes(plan)).sort()).toEqual(['a.txt.fb-new', 'c.txt']);
    expect(plan.stamp).toEqual({ kind: 'write', path: 'framework-builder.json', content: STAMP_NEW });
    expect(deletes(plan)).toEqual([]);
  });

  it('refuses unsafe paths in a tree', () => {
    for (const path of ['../evil', '/abs', 'a/../b', 'C:/x', 'a\\b', 'a//b', './a', '']) {
      expect(() => assertSafeTreePath(path), path).toThrow(/Unsafe path/);
      expect(() => planUpgrade({ base: null, theirs: tree({ [path]: 'x' }), ours: disk({}) }), path).toThrow(/Unsafe path/);
    }
    expect(() => assertSafeTreePath('src/test/java/A.java')).not.toThrow();
  });
});

describe('text helpers (plan 8a)', () => {
  it('detect binary content, line endings and BOM', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x00]))).toBeNull();
    expect(decodeText(new Uint8Array([0x61, 0x00]))).toBeNull();
    expect(decodeText(new TextEncoder().encode('ü\n'))).toBe('ü\n');
    expect(textStyle('a\r\nb\r\nc\n')).toEqual({ bom: false, eol: '\r\n' });
    expect(textStyle('\uFEFFa\nb')).toEqual({ bom: true, eol: '\n' });
    expect(normalizeText('\uFEFFa\r\nb\rc\n')).toBe('a\nb\nc\n');
    expect(applyStyle('a\nb\n', { bom: true, eol: '\r\n' })).toBe('\uFEFFa\r\nb\r\n');
    expect(equivalent('a\n', new TextEncoder().encode('a\r\n'))).toBe(true);
    expect(equivalent('a\n', new Uint8Array([0x61, 0x00]))).toBe(false);
  });
});

describe('upgrade report (plan 8a)', () => {
  const plan = planUpgrade({
    base: tree({ 'a.txt': 'a\nb\n', 'old.txt': 'x\n' }),
    theirs: tree({ 'a.txt': 'a\nB\n', 'new.txt': 'n\n' }),
    ours: disk({ 'a.txt': 'a\nmine\n', 'old.txt': 'x\n' }),
  });

  it('lists versions, options, files by status and the changelog', () => {
    const md = renderUpgradeReport(plan, {
      fromCatalogVersion: '2026.12.23',
      toCatalogVersion: '2026.12.24',
      baseSource: 'git commit 0bd43e5',
      addedOptions: ['jackson'],
      removedOptions: [],
      changelog: ['- 2026.12.24: Gradle for the remaining options'],
      notes: ['The project directory is not a git repository.'],
      dryRun: true,
    });
    expect(md.split('\n')[0]).toBe(REPORT_MARKER);
    expect(md).toContain('**Dry run:** nothing was written.');
    expect(md).toContain('- Catalog version: 2026.12.23 → 2026.12.24');
    expect(md).toContain('- Original generation (merge base): git commit 0bd43e5');
    expect(md).toContain('- Options added: jackson');
    expect(md).toContain('## Conflicts (1)');
    expect(md).toContain('- `a.txt` (1 conflict)');
    expect(md).toContain('## Added (1)');
    expect(md).toContain('## Removed (1)');
    expect(md).toContain('- 2026.12.24: Gradle for the remaining options');
    expect(summarizeUpgrade(plan)).toBe('1 conflict, 1 added, 1 removed, 0 current');
  });

  it('explains two-way mode', () => {
    const md = renderUpgradeReport(planUpgrade({ base: null, theirs: tree({}), ours: disk({}) }), {
      toCatalogVersion: '2',
      baseSource: null,
      noBaseReason: 'no commit with catalog version 1',
      addedOptions: [],
      removedOptions: [],
      changelog: [],
      notes: [],
      dryRun: false,
    });
    expect(md).toContain('not available (no commit with catalog version 1)');
    expect(md).toContain('Two-way mode');
  });
});

describe('upgrade core purity (plan 8a)', () => {
  it('uses no Node.js modules, so the browser can run it (plan 8b)', () => {
    const dir = join(import.meta.dirname, '..', 'src', 'upgrade');
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), 'utf8');
      expect(source, file).not.toMatch(/from ['"](node:|fs|path|os|child_process)/);
      expect(source, file).not.toMatch(/\bprocess\.|\bBuffer\b|\brequire\(/);
    }
  });
});
