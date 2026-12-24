import { describe, expect, it } from 'vitest';
import type { FileTree } from '../src/generate.ts';
import { needsAttention, planUpgrade, renderUpgradeReport } from '../src/index.ts';
import type { UpgradeInput, UpgradePlan } from '../src/index.ts';

const tree = (files: Record<string, string>): FileTree => new Map(Object.entries(files).map(([path, content]) => [path, { content }]));
const disk = (files: Record<string, string>) => new Map(Object.entries(files));
const plan = (base: Record<string, string> | null, theirs: Record<string, string>, ours: Record<string, string>, sideFiles: string[] = []) =>
  planUpgrade({ base: base && tree(base), theirs: tree(theirs), ours: disk(ours), sideFiles: new Set(sideFiles) } satisfies UpgradeInput);
const report = (p: UpgradePlan) =>
  renderUpgradeReport(p, { toCatalogVersion: '2', baseSource: 'x', addedOptions: [], removedOptions: [], changelog: [], notes: [], dryRun: false });

const MARKED = 'a\n<<<<<<< yours\nMINE\n=======\nTHEIRS\n>>>>>>> generated\nc\n';

describe('planUpgrade: the stamp comes last (plan z2b)', () => {
  it('is not one of the actions but a write of its own', () => {
    const p = plan({ 'framework-builder.json': '1\n', 'a.txt': 'a\n' }, { 'framework-builder.json': '2\n', 'a.txt': 'b\n' }, { 'framework-builder.json': '1\r\n', 'a.txt': 'a\n' });
    expect(p.actions.map((a) => a.path)).toEqual(['a.txt']);
    expect(p.stamp).toEqual({ kind: 'write', path: 'framework-builder.json', content: '2\r\n' });
    expect(p.entries).toContainEqual({ path: 'framework-builder.json', status: 'stamp' });
  });

  it('is null when the generation has no stamp', () => {
    expect(plan({}, { 'a.txt': 'a\n' }, {}).stamp).toBeNull();
  });
});

describe('planUpgrade: .fb-new files of an earlier upgrade (plan z2b)', () => {
  it('keeps reporting a differing file while its .fb-new file exists, whatever BASE says, and refreshes that file', () => {
    const cases: [string, Record<string, string> | null][] = [
      ['BASE equals THEIRS', { 'a.txt': 'new\n' }],
      ['BASE equals the file', { 'a.txt': 'mine\n' }],
      ['BASE differs from both', { 'a.txt': 'old\n' }],
      ['BASE has no such file', {}],
      ['no BASE', null],
    ];
    for (const [name, base] of cases) {
      const p = plan(base, { 'a.txt': 'new\n' }, { 'a.txt': 'mine\n' }, ['a.txt']);
      expect(p.entries, name).toEqual([{ path: 'a.txt', status: 'side-file', sideFile: 'a.txt.fb-new' }]);
      expect(p.actions, name).toEqual([{ kind: 'write', path: 'a.txt.fb-new', content: 'new\n' }]);
      expect(p.residue, name).toEqual([]);
      expect(needsAttention(p), name).toBe(true);
    }
  });

  it('without the .fb-new file the same file is just kept', () => {
    const p = plan({ 'a.txt': 'new\n' }, { 'a.txt': 'new\n' }, { 'a.txt': 'mine\n' });
    expect(p.entries).toEqual([{ path: 'a.txt', status: 'kept' }]);
    expect(needsAttention(p)).toBe(false);
  });

  it('lists a .fb-new file nothing depends on as residue: not deleted, no attention, named in the report', () => {
    const p = plan(
      { 'same.txt': 's\n', 'deleted.txt': 'd\n', 'dropped.txt': 'x\n', 'dropped-edited.txt': 'x\n' },
      { 'same.txt': 's\n', 'deleted.txt': 'd2\n' },
      { 'same.txt': 's\n', 'dropped.txt': 'x\n', 'dropped-edited.txt': 'mine\n' },
      ['same.txt', 'deleted.txt', 'dropped.txt', 'dropped-edited.txt'],
    );
    expect(Object.fromEntries(p.entries.map((e) => [e.path, e.status]))).toEqual({
      'same.txt': 'current',
      'deleted.txt': 'deleted-by-you',
      'dropped.txt': 'removed',
      'dropped-edited.txt': 'no-longer-generated',
    });
    expect(p.actions).toEqual([{ kind: 'delete', path: 'dropped.txt' }]);
    expect(p.residue).toEqual(['deleted.txt.fb-new', 'dropped-edited.txt.fb-new', 'dropped.txt.fb-new', 'same.txt.fb-new']);
    expect(needsAttention(p)).toBe(false);
    const md = report(p);
    expect(md).toMatch(/^- .*delete.*`deleted\.txt\.fb-new`.*`same\.txt\.fb-new`/m);
    expect(report(plan({}, { 'a.txt': 'a\n' }, {}))).not.toContain('.fb-new');
  });

  it('the report tells how a side file is resolved', () => {
    const md = report(plan(null, { 'a.txt': 'new\n' }, { 'a.txt': 'mine\n' }, ['a.txt']));
    expect(md).toContain('earlier upgrade');
    expect(md).toContain('delete the `.fb-new` file when you are done');
  });
});

describe('planUpgrade: conflict markers of an earlier upgrade (plan z2b)', () => {
  it('reports a file that still has the markers as a conflict and leaves it alone', () => {
    const two = `${MARKED}${MARKED}`;
    const p = plan({ 'a.txt': 'a\nTHEIRS\nc\n' }, { 'a.txt': 'a\nTHEIRS\nc\n' }, { 'a.txt': two.replace(/\n/g, '\r\n') });
    expect(p.entries).toEqual([{ path: 'a.txt', status: 'conflict', conflicts: 2 }]);
    expect(p.actions).toEqual([]);
    expect(needsAttention(p)).toBe(true);
    expect(report(p)).toContain('- `a.txt` (2 conflicts)');
  });

  it('does not merge a marked file again: no nested markers when the old stamp is still there', () => {
    const base = { 'a.txt': 'a\nb\nc\n' };
    const theirs = { 'a.txt': 'a\nTHEIRS\nc\n' };
    const first = plan(base, theirs, { 'a.txt': 'a\nMINE\nc\n' });
    expect(first.actions).toEqual([{ kind: 'write', path: 'a.txt', content: MARKED }]);
    const second = plan(base, theirs, { 'a.txt': MARKED });
    expect(second.entries).toEqual([{ path: 'a.txt', status: 'conflict', conflicts: 1 }]);
    expect(second.actions).toEqual([]);
  });

  it('puts a newer generation next to a marked file that does not have it yet, so it is not lost', () => {
    const p = plan({ 'a.txt': 'a\nTHEIRS\nc\n' }, { 'a.txt': 'a\nTHEIRS\nc\nnewer\n' }, { 'a.txt': MARKED });
    expect(p.entries).toEqual([{ path: 'a.txt', status: 'conflict', conflicts: 1, sideFile: 'a.txt.fb-new' }]);
    expect(p.actions).toEqual([{ kind: 'write', path: 'a.txt.fb-new', content: 'a\nTHEIRS\nc\nnewer\n' }]);
  });

  it('needs both marker lines, and ignores markers the generation itself has', () => {
    const t = { 'a.txt': 'x\n' };
    for (const text of ['<<<<<<< yours\nmine\n', 'mine\n>>>>>>> generated\n', 'a <<<<<<< yours\nb >>>>>>> generated\n']) {
      expect(plan(t, t, { 'a.txt': text }).entries, text).toEqual([{ path: 'a.txt', status: 'kept' }]);
    }
    expect(plan({ 'a.txt': MARKED }, { 'a.txt': MARKED }, { 'a.txt': `${MARKED}mine\n` }).entries).toEqual([{ path: 'a.txt', status: 'kept' }]);
  });
});
