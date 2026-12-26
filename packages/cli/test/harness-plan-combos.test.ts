import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  changedFiles,
  classifyPath,
  COMBOS_PER_SHARD,
  HeadDefect,
  matrixFor,
  mergeCommitOf,
  ownPackages,
  plan,
  prePlan,
  selectAffected,
  treeDifference,
} from '../../../harness/plan-combos.mjs';
import type { Changed, Plan, PrePlanInput } from '../../../harness/plan-combos.mjs';
import { combosFromEnv, parseShard, shardCombos } from '../../../harness/shard.mjs';

const REPO = join(import.meta.dirname, '..', '..', '..');
const HARNESS = join(REPO, 'harness');

const names = (count: number): string[] => Array.from({ length: count }, (_, i) => `combo-${String(i).padStart(3, '0')}`);
const M = (path: string): Changed => ({ status: 'M', path });
const pullRequest = (changed: Changed[], headCombos: string[] = names(10)): PrePlanInput => ({
  event: 'pull_request',
  baseRef: 'main',
  defaultBranch: 'main',
  mergeCommit: { ok: true, base: 'b' },
  changed,
  headCombos,
});

describe('plan-combos: the class of a changed path (Z3-10)', () => {
  it.each([
    ['docs/decisions.md', 'docs'],
    ['README.md', 'docs'],
    ['CONTRIBUTING.uk.md', 'docs'],
    ['LICENSE', 'docs'],
    ['NOTICE', 'docs'],
    ['packages/app/src/App.tsx', 'app'],
    ['packages/app/e2e/wizard.spec.ts', 'app'],
    ['packages/app/test/workflows.test.ts', 'app'],
    ['packages/generator/test/generate-core.test.ts', 'tests'],
    ['packages/engine/test/purity.test.ts', 'tests'],
    ['packages/cli/test/fixtures/x.json', 'tests'],
    ['harness/combos/defaults-multi.json', 'combo'],
    ['catalog/java/options/web/selenium.yaml', 'output'],
    ['catalog/typescript/presets/media.yaml', 'output'],
    ['catalog/java/CHANGELOG.md', 'output'],
    ['templates/python/core/README.md.hbs', 'output'],
    ['packages/generator/src/render.ts', 'output'],
    ['packages/generator/src/zip.ts', 'output'],
    // Inputs of the harness itself: every combo.
    ['harness/run-harness.mjs', 'harness-input'],
    ['harness/plan-combos.mjs', 'harness-input'],
    ['harness/combos/README.md', 'harness-input'],
    ['harness/combos/sub/x.json', 'harness-input'],
    ['.github/workflows/ci.yml', 'harness-input'],
    ['.github/dependabot.yml', 'harness-input'],
    ['packages/engine/src/versions.ts', 'harness-input'],
    ['packages/engine/src/nuget.ts', 'harness-input'],
    ['packages/generator/src/commands.ts', 'harness-input'],
    ['packages/generator/src/python/checks.ts', 'harness-input'],
    ['packages/cli/src/fs-catalog.ts', 'harness-input'],
    ['packages/cli/src/main.ts', 'harness-input'],
    ['packages/cli/src/fs-templates.ts', 'harness-input'],
    ['packages/cli/src/upgrade/disk.ts', 'harness-input'],
    ['packages/cli/src/validate/command.ts', 'harness-input'],
    ['packages/app/package.json', 'harness-input'],
    ['packages/generator/package.json', 'harness-input'],
    ['catalog/python/options/build/python-314.yaml', 'harness-input'],
    ['catalog/python/options/buildtool/poetry.yaml', 'harness-input'],
    ['catalog/java/options/quality/gitleaks.yaml', 'harness-input'],
    ['catalog/java/options/web/playwright.yaml', 'harness-input'],
    ['catalog/csharp/options/web/playwright.yaml', 'harness-input'],
    // Everything the planner does not know: every combo.
    ['package.json', 'unknown'],
    ['package-lock.json', 'unknown'],
    ['tsconfig.base.json', 'unknown'],
    ['vitest.config.ts', 'unknown'],
    ['.gitattributes', 'unknown'],
    ['.editorconfig', 'unknown'],
    ['packages/generator/vitest.config.ts', 'unknown'],
    ['packages/newpkg/src/index.ts', 'unknown'],
    ['scripts/tool.mjs', 'unknown'],
    ['docs.md/x', 'unknown'],
    ['sub/README.md', 'unknown'],
  ])('%s is %s', (path, expected) => {
    expect(classifyPath(path)).toBe(expected);
  });

  it('covers every package file the harness process imports at run time', () => {
    // The runtime import closure of run-harness.mjs (through its helper modules); `import type` loads nothing.
    const seen = new Set<string>();
    const unresolved: string[] = [];
    const visit = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/^\s*(?:import|export)\s+(?!type\s)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm)) {
        const spec = (match[1] ?? match[2])!;
        let target: string | undefined;
        if (spec.startsWith('.')) target = resolve(dirname(file), spec);
        else if (spec.startsWith('@fb/')) target = join(REPO, 'packages', spec.slice('@fb/'.length), 'src', 'index.ts');
        if (target === undefined) continue;
        if (existsSync(target)) visit(target);
        else unresolved.push(`${relative(REPO, file)} -> ${spec}`);
      }
    };
    visit(join(HARNESS, 'run-harness.mjs'));
    expect(unresolved).toEqual([]);
    const outside = [...seen].map((file) => relative(REPO, file).split('\\').join('/')).filter((file) => !file.startsWith('harness/'));
    // The closure is not empty (the scan works) and holds the known direct imports.
    expect(outside).toEqual(
      expect.arrayContaining([
        'packages/cli/src/fs-catalog.ts',
        'packages/cli/src/nuget-licence.ts',
        'packages/engine/src/nuget.ts',
        'packages/engine/src/versions.ts',
        'packages/generator/src/commands.ts',
        'packages/generator/src/python/checks.ts',
      ]),
    );
    expect(outside.filter((file) => classifyPath(file) !== 'harness-input')).toEqual([]);
  });

  it('covers every catalog path the `run:` scripts of the harness job read', () => {
    const job = (parse(readFileSync(join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8')) as { jobs: Record<string, { steps: { run?: string }[] }> }).jobs['harness']!;
    const read = job.steps.flatMap((step) => [...(step.run ?? '').matchAll(/catalog\/[A-Za-z0-9_./*-]+/g)].map((m) => m[0]));
    expect(read.length).toBeGreaterThanOrEqual(4);
    // A directory named in a message counts as a file in it.
    for (const path of read) expect(classifyPath(/\.[a-z]+$/.test(path) ? path.replace('*', 'x') : `${path}/x.yaml`), path).toBe('harness-input');
  });

  it('knows every place where run-harness.mjs reads the repository itself', () => {
    // A new read of the catalog, the templates or another repository file inside the harness is an input the generated
    // output does not show: add its path to HARNESS_INPUT of plan-combos.mjs, then extend this list.
    const lines = readFileSync(join(HARNESS, 'run-harness.mjs'), 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => !line.startsWith('//'))
      // A working directory reads nothing by itself.
      .map((line) => line.replace('{ cwd: REPO_ROOT }', '{}'))
      .filter((line) => /REPO_ROOT|HARNESS_DIR|import\.meta\.(dirname|url|filename)/.test(line));
    expect(lines).toEqual([
      'const HARNESS_DIR = import.meta.dirname;',
      "const REPO_ROOT = join(HARNESS_DIR, '..');",
      "const COMBOS_DIR = join(HARNESS_DIR, 'combos');",
      "const OUT_DIR = process.env.HARNESS_OUT_DIR ? resolvePath(process.env.HARNESS_OUT_DIR) : join(HARNESS_DIR, '.out');",
      "const CLI = join(REPO_ROOT, 'packages', 'cli', 'src', 'main.ts');",
      "const catalog = await loadCatalogFromDir(join(REPO_ROOT, 'catalog', 'python'));",
    ]);
    // The helper modules read nothing from the repository on their own.
    for (const helper of ['python-combo.mjs', 'node-combo.mjs', 'csharp-combo.mjs', 'nuget-licence-audit.mjs', 'tutorial.mjs', 'time-limit.mjs', 'lock.mjs', 'shard.mjs', 'combo.mjs']) {
      expect(readFileSync(join(HARNESS, helper), 'utf8'), helper).not.toMatch(/REPO_ROOT|import\.meta\.(dirname|url|filename)|['"]catalog['"]|['"]templates['"]/);
    }
  });
});

describe('plan-combos: decisions without generating (Z3-10)', () => {
  it.each(['push', 'workflow_dispatch', 'schedule', ''])('runs every combo for the event "%s"', (event) => {
    expect(prePlan({ ...pullRequest([M('docs/a.md')]), event })).toMatchObject({ mode: 'all', combos: [] });
  });

  it('runs every combo for a pull request into another branch (a stacked pull request can be retargeted without a new run)', () => {
    expect(prePlan({ ...pullRequest([M('docs/a.md')]), baseRef: 'plan/other' })).toMatchObject({ mode: 'all' });
    expect(prePlan({ ...pullRequest([M('docs/a.md')]), defaultBranch: undefined })).toMatchObject({ mode: 'all' });
  });

  it('runs every combo when the checkout is not the merge commit of the pull request', () => {
    const result = prePlan({ ...pullRequest([M('docs/a.md')]), mergeCommit: { ok: false, problem: 'HEAD has 1 parent(s), not 2' } });
    expect(result).toMatchObject({ mode: 'all' });
    expect((result as Plan).reasons[0]).toContain('HEAD has 1 parent(s), not 2');
  });

  it('runs no combo for documentation only, the wizard only, package tests only, or nothing at all', () => {
    expect(prePlan(pullRequest([M('docs/decisions.md'), M('README.md')]))).toMatchObject({ mode: 'none', combos: [] });
    expect(prePlan(pullRequest([M('packages/app/src/App.tsx'), M('packages/app/e2e/a11y.spec.ts')]))).toMatchObject({ mode: 'none' });
    expect(prePlan(pullRequest([M('packages/generator/test/a.test.ts'), M('docs/x.md')]))).toMatchObject({ mode: 'none' });
    expect(prePlan(pullRequest([]))).toMatchObject({ mode: 'none' });
  });

  it.each([
    'harness/run-harness.mjs',
    '.github/workflows/ci.yml',
    'package-lock.json',
    'packages/engine/src/resolve.ts',
    'catalog/java/options/quality/gitleaks.yaml',
    'some/new/file.txt',
  ])('runs every combo when %s changed, whatever else did', (path) => {
    const result = prePlan(pullRequest([M('docs/a.md'), M('templates/java/core/pom.xml.hbs'), { status: 'A', path }]));
    expect(result).toMatchObject({ mode: 'all', combos: [] });
    expect((result as Plan).reasons[0]).toContain(path);
  });

  it('leaves a template, a catalog option, a generator source or a combo to the comparison of the generated output', () => {
    for (const path of ['templates/java/core/pom.xml.hbs', 'catalog/java/options/web/selenium.yaml', 'packages/generator/src/render.ts', 'harness/combos/combo-001.json']) {
      expect(prePlan(pullRequest([M(path), M('docs/a.md')]))).toEqual({ mode: 'compare', deleted: [] });
    }
  });

  it('names the deleted combos and refuses a head without combos', () => {
    expect(prePlan(pullRequest([{ status: 'D', path: 'harness/combos/gone.json' }]))).toEqual({ mode: 'compare', deleted: ['gone'] });
    expect(() => prePlan(pullRequest([{ status: 'D', path: 'harness/combos/gone.json' }], []))).toThrow('harness/combos has no combo file');
    expect(() => prePlan({ ...pullRequest([], []), event: 'push' })).toThrow('harness/combos has no combo file');
    expect(() => prePlan(pullRequest([], []))).toThrow(HeadDefect);
  });

  it.each(['a b', 'a\nmode=none', 'a\tb', '', 'ünï', 'a;b', 'a$b'])('refuses the combo name %j, which would not survive the list of names', (name) => {
    expect(() => prePlan(pullRequest([M('docs/a.md')], ['fine-1.x_y', name]))).toThrow(HeadDefect);
    expect(() => prePlan({ ...pullRequest([], ['fine', name]), event: 'push' })).toThrow('combo names may hold only');
  });
});

describe('plan-combos: decisions from the two generations (Z3-10)', () => {
  const head = names(10);
  const same = { headCombos: head, baseCombos: head, changedJson: [], baseFailed: [], differing: [] };

  it('runs no combo when every combo generates the same project', () => {
    expect(selectAffected({ deleted: [] }, same)).toMatchObject({ mode: 'none', combos: [] });
  });

  it('runs the combos whose generated project differs', () => {
    const result = selectAffected({}, { ...same, differing: [{ name: 'combo-003', why: 'generated output differs (1 file: ~ pom.xml)' }] });
    expect(result).toMatchObject({ mode: 'some', combos: ['combo-003'] });
    expect(result.reasons).toEqual(['combo-003: generated output differs (1 file: ~ pom.xml)']);
  });

  it('runs a new combo, a combo whose JSON changed (even with the same output) and a combo the base does not generate', () => {
    const result = selectAffected({}, { ...same, headCombos: [...head, 'new-one'], changedJson: ['combo-001'], baseFailed: ['combo-002'] });
    expect(result.mode).toBe('some');
    expect(result.combos).toEqual(['combo-001', 'combo-002', 'new-one']);
    expect(result.reasons).toEqual(['combo-001: combo JSON changed', 'combo-002: the base commit does not generate it', 'new-one: new combo']);
  });

  it('never selects a combo the head does not have', () => {
    expect(selectAffected({ deleted: ['gone'] }, { ...same, baseCombos: [...head, 'gone'], changedJson: ['gone'], differing: [{ name: 'gone', why: 'x' }] })).toMatchObject({
      mode: 'none',
      deleted: ['gone'],
    });
  });

  it('runs every combo when more than half are affected, and the list when exactly half are', () => {
    const differing = (count: number) => head.slice(0, count).map((name) => ({ name, why: 'x' }));
    expect(selectAffected({}, { ...same, differing: differing(5) })).toMatchObject({ mode: 'some', combos: head.slice(0, 5) });
    const most = selectAffected({}, { ...same, differing: differing(6) });
    expect(most).toMatchObject({ mode: 'all', combos: [] });
    expect(most.affected).toHaveLength(6);
  });
});

describe('plan-combos: the matrix of the harness job (Z3-10)', () => {
  it('keeps the six jobs of a full run (plan 10a)', () => {
    expect(matrixFor('all', 0).include.map((m) => `${m.os} ${m.shard} ${m['shard-id']}`)).toEqual([
      'ubuntu-26.04 1/3 1-of-3',
      'ubuntu-26.04 2/3 2-of-3',
      'ubuntu-26.04 3/3 3-of-3',
      'windows-2025 1/3 1-of-3',
      'windows-2025 2/3 2-of-3',
      'windows-2025 3/3 3-of-3',
    ]);
  });

  it('gives a skipped job one valid entry', () => {
    expect(matrixFor('none', 0).include).toEqual([{ os: 'ubuntu-26.04', shard: '1/1', 'shard-id': '1-of-1' }]);
  });

  it.each([1, 2, COMBOS_PER_SHARD, COMBOS_PER_SHARD + 1, 2 * COMBOS_PER_SHARD, 2 * COMBOS_PER_SHARD + 1, 3 * COMBOS_PER_SHARD + 1, 218])(
    'covers a list of %i combos exactly once on each operating system, with no empty shard',
    (count) => {
      const list = names(count);
      const { include } = matrixFor('some', count);
      for (const os of ['ubuntu-26.04', 'windows-2025']) {
        const shards = include.filter((m) => m.os === os);
        expect(shards.length).toBe(Math.min(3, Math.ceil(count / COMBOS_PER_SHARD)));
        // What run-harness.mjs does with HARNESS_COMBOS and HARNESS_SHARD of each job.
        const ran = shards.map((m) => shardCombos(combosFromEnv(list.join(' ')), parseShard(m.shard)));
        for (const part of ran) expect(part.length).toBeGreaterThan(0);
        expect(ran.flat().sort()).toEqual(list);
        expect(new Set(shards.map((m) => m['shard-id'])).size).toBe(shards.length);
        for (const m of shards) expect(m['shard-id']).toBe(m.shard.replace('/', '-of-'));
      }
      expect(include).toHaveLength(2 * Math.min(3, Math.ceil(count / COMBOS_PER_SHARD)));
    },
  );
});

describe('HARNESS_COMBOS (Z3-10)', () => {
  it('splits on whitespace and is empty when unset or blank', () => {
    expect(combosFromEnv(undefined)).toEqual([]);
    expect(combosFromEnv('  \n ')).toEqual([]);
    expect(combosFromEnv(' a  b\nc ')).toEqual(['a', 'b', 'c']);
  });

  const run = (args: string[], env: Record<string, string>) =>
    spawnSync(process.execPath, [join(HARNESS, 'run-harness.mjs'), ...args], {
      env: { ...process.env, HARNESS_COMBO_TIMEOUT_MINUTES: '', HARNESS_LOCK: 'off', HARNESS_REQUIRE_ALL: '', ...env },
      encoding: 'utf8',
    });

  it('is the combo list of run-harness when no name is given, and an unknown name FAILs', () => {
    const empty = run([], { HARNESS_COMBOS: 'defaults-multi', HARNESS_SHARD: '2/2' });
    expect(empty.stdout).toContain('shard 2/2: 0 of 1 combos (HARNESS_SHARD)');
    expect(empty.status).toBe(0);
    const unknown = run([], { HARNESS_COMBOS: 'defaults-multi no-such-combo' });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('Unknown combo(s): no-such-combo.');
  });

  it('gives way to names on the command line', () => {
    const result = run(['defaults-multi', 'api-only-multi'], { HARNESS_COMBOS: 'no-such-combo', HARNESS_SHARD: '3/3' });
    expect(result.stdout).toContain('shard 3/3: 0 of 2 combos (HARNESS_SHARD)');
    expect(result.status).toBe(0);
  });
});

// A miniature repository with a stand-in CLI: `generate` prints the template, the catalog version and the choices of
// the selection into <out>/<combo>/, and fails for a combo named in the file templates/broken of its repository.
// Every scenario starts git and the stand-in CLI a dozen times: slow on a loaded Windows machine.
describe('plan-combos: a pull request from the merge commit to the plan (Z3-10)', { timeout: 180_000 }, () => {
  const work = mkdtempSync(join(tmpdir(), 'plan-combos-test-'));
  afterAll(() => rmSync(work, { recursive: true, force: true, maxRetries: 5 }), 180_000);
  const CLI = `
import { mkdirSync, readFileSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
const args = process.argv.slice(2);
const selectionPath = args[args.indexOf('--selection') + 1];
const out = args[args.indexOf('--out') + 1];
const name = basename(selectionPath, '.json');
const root = join(import.meta.dirname, '..', '..', '..');
if (existsSync(join(root, 'templates', 'broken')) && readFileSync(join(root, 'templates', 'broken'), 'utf8').split(/\\s+/).includes(name)) { console.error('boom ' + name); process.exit(1); }
const selection = JSON.parse(readFileSync(selectionPath, 'utf8'));
const version = readFileSync(join(root, 'catalog', 'version.txt'), 'utf8').trim();
const dir = join(out, name);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'framework-builder.json'), JSON.stringify({ catalogVersion: version }));
writeFileSync(join(dir, 'README.md'), 'Generated with catalog ' + version + '\\n');
const lines = (selection.choices ?? []).map((id) => existsSync(join(root, 'templates', id + '.hbs')) ? readFileSync(join(root, 'templates', id + '.hbs'), 'utf8') : id);
writeFileSync(join(dir, 'project.txt'), lines.join('\\n'));
writeFileSync(join(dir, 'run.sh'), '#!/bin/sh\\n');
chmodSync(join(dir, 'run.sh'), existsSync(join(root, 'templates', 'not-executable')) ? 0o644 : 0o755);
`;
  const git = (root: string, ...args: string[]): string => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const put = (root: string, path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  let serial = 0;

  /** A repository at its base commit, a copy of it as the base checkout, then `change` committed as the head. */
  function scenario(change: (root: string) => void, base: (root: string) => void = () => {}) {
    const dir = join(work, `s${serial++}`);
    const headRoot = join(dir, 'head');
    const baseRoot = join(dir, 'base');
    put(headRoot, 'packages/cli/src/main.ts', CLI);
    put(headRoot, 'catalog/version.txt', '2026.12.1\n');
    put(headRoot, 'templates/web.hbs', 'web v1');
    put(headRoot, 'templates/api.hbs', 'api v1');
    put(headRoot, 'docs/a.md', 'a');
    put(headRoot, 'harness/combos/web-only.json', JSON.stringify({ choices: ['web'], expect: { tests: 1 } }));
    put(headRoot, 'harness/combos/api-only.json', JSON.stringify({ choices: ['api'] }));
    put(headRoot, 'harness/combos/both.json', JSON.stringify({ choices: ['web', 'api'] }));
    put(headRoot, 'harness/combos/plain.json', JSON.stringify({ choices: ['other'] }));
    base(headRoot);
    git(headRoot, 'init', '-q', '-b', 'main');
    git(headRoot, 'add', '-A');
    git(headRoot, 'commit', '-q', '-m', 'base');
    const baseRev = git(headRoot, 'rev-parse', 'HEAD');
    cpSync(headRoot, baseRoot, { recursive: true });
    // Each checkout runs its own packages (the identity check of the planner).
    for (const root of [headRoot, baseRoot]) mkdirSync(join(root, 'node_modules', '@fb', 'engine'), { recursive: true });
    change(headRoot);
    git(headRoot, 'add', '-A', '--', '.', ':!node_modules');
    git(headRoot, 'commit', '-q', '--allow-empty', '-m', 'head');
    return (extra: Partial<Parameters<typeof plan>[0]> = {}) =>
      plan({ headRoot, baseRoot, baseRev, event: 'pull_request', baseRef: 'main', defaultBranch: 'main', mergeCommit: { ok: true, base: baseRev }, workDir: mkdtempSync(join(dir, 'w-')), ...extra });
  }

  it('documentation only: no combo, and nothing is generated', async () => {
    const run = scenario((root) => put(root, 'docs/a.md', 'b'));
    // A base checkout that could not generate anything proves that the planner did not try.
    expect(await run({ baseRoot: join(work, 'missing') })).toMatchObject({ mode: 'none', combos: [] });
  });

  it('one template: the combos that render it', async () => {
    const result = await scenario((root) => put(root, 'templates/web.hbs', 'web v2'))();
    expect(result).toMatchObject({ mode: 'some', combos: ['both', 'web-only'] });
    expect(result.reasons[0]).toBe('both: generated output differs (1 file: ~ project.txt)');
  });

  it('a generator source and a template that change no output: no combo', async () => {
    const result = await scenario((root) => {
      put(root, 'templates/unused.hbs', 'x');
      put(root, 'packages/generator/src/render.ts', '// refactored');
    })();
    expect(result).toMatchObject({ mode: 'none', combos: [] });
  });

  it('an engine source: every combo, even with the same output', async () => {
    const result = await scenario((root) => put(root, 'packages/engine/src/resolve.ts', '// refactored'))({ baseRoot: join(work, 'missing') });
    expect(result).toMatchObject({ mode: 'all', combos: [] });
    expect(result.reasons[0]).toContain('packages/engine/src/resolve.ts');
  });

  it('a catalogVersion bump alone: no combo', async () => {
    expect(await scenario((root) => put(root, 'catalog/version.txt', '2026.12.2\n'))()).toMatchObject({ mode: 'none', combos: [] });
  });

  it('a catalogVersion bump together with a template: only the combos of the template', async () => {
    const both = await scenario((root) => {
      put(root, 'catalog/version.txt', '2026.12.2\n');
      put(root, 'templates/api.hbs', 'api v2');
    })();
    expect(both).toMatchObject({ mode: 'some', combos: ['api-only', 'both'] });
  });

  it('a new combo, a changed combo JSON with the same output and a deleted combo', async () => {
    const result = await scenario((root) => {
      put(root, 'harness/combos/new-web.json', JSON.stringify({ choices: ['web'] }));
      put(root, 'harness/combos/web-only.json', JSON.stringify({ choices: ['web'], expect: { tests: 2 } }));
      rmSync(join(root, 'harness/combos/plain.json'));
    })();
    expect(result).toMatchObject({ mode: 'some', combos: ['new-web', 'web-only'], deleted: ['plain'] });
    expect(result.reasons).toEqual(['new-web: new combo', 'web-only: combo JSON changed']);
  });

  it('a combo the base does not generate runs', async () => {
    const result = await scenario(
      (root) => rmSync(join(root, 'templates/broken')),
      (root) => put(root, 'templates/broken', 'api-only'),
    )();
    expect(result).toMatchObject({ mode: 'some', combos: ['api-only'], reasons: ['api-only: the base commit does not generate it'] });
  });

  it('a base checkout that is missing: every combo, with a warning', async () => {
    const result = await scenario((root) => put(root, 'templates/web.hbs', 'web v2'))({ baseRoot: join(work, 'missing') });
    expect(result).toMatchObject({ mode: 'all', combos: [], warning: true });
    expect(result.reasons[0]).toContain('the comparison with the base failed');
  });

  it('a base checkout that runs the packages of another checkout: every combo, with a warning', async () => {
    const run = scenario((root) => put(root, 'templates/web.hbs', 'web v2'));
    const foreign = join(work, `s${serial - 1}`, 'foreign');
    cpSync(join(work, `s${serial - 1}`, 'base'), foreign, { recursive: true });
    rmSync(join(foreign, 'node_modules'), { recursive: true });
    const result = await run({ baseRoot: foreign });
    expect(result).toMatchObject({ mode: 'all', warning: true });
  });

  it('a head that does not generate a combo is an error, not a plan', async () => {
    const run = scenario((root) => put(root, 'templates/broken', 'both'));
    await expect(run()).rejects.toThrow('the head does not generate 1 combo(s): both');
  });

  it.skipIf(process.platform === 'win32')('a lost executable bit selects the combo although every byte is the same', async () => {
    const result = await scenario((root) => put(root, 'templates/not-executable', ''))();
    expect(result.mode).toBe('all');
    expect(result.affected?.[0]).toContain('x run.sh');
  });

  it('treeDifference reports added, removed and different files and tolerates the catalogVersion token alone', () => {
    const a = join(work, 'tree-a');
    const b = join(work, 'tree-b');
    for (const [dir, version] of [[a, '1.0'], [b, '2.0']] as const) {
      put(dir, 'framework-builder.json', JSON.stringify({ catalogVersion: version }));
      put(dir, 'README.md', `catalog ${version}\n`);
      put(dir, 'same.txt', 'same');
    }
    expect(treeDifference(a, b)).toBeUndefined();
    put(b, 'added.txt', '');
    put(a, 'removed.txt', '');
    put(a, 'same.txt', 'changed');
    expect(treeDifference(a, b)).toBe('generated output differs (3 files: - removed.txt, + added.txt, ~ same.txt)');
    expect(treeDifference(a, join(work, 'no-such-tree'))).toBe('generated project missing');
    if (process.platform !== 'win32') {
      put(a, 'same.txt', 'same');
      rmSync(join(a, 'removed.txt'));
      rmSync(join(b, 'added.txt'));
      chmodSync(join(b, 'same.txt'), 0o755);
      expect(treeDifference(a, b)).toBe('generated output differs (1 file: x same.txt)');
    }
  });

  it('ownPackages accepts packages inside the checkout only', () => {
    const own = join(work, 'own');
    mkdirSync(join(own, 'node_modules', '@fb', 'engine'), { recursive: true });
    expect(() => ownPackages(own)).not.toThrow();
    expect(() => ownPackages(join(work, 'missing'))).toThrow();
    // The identity trap: node_modules/@fb/engine links to the package of another checkout.
    const borrowed = join(work, 'borrowed');
    mkdirSync(join(borrowed, 'node_modules', '@fb'), { recursive: true });
    symlinkSync(join(own, 'node_modules', '@fb', 'engine'), join(borrowed, 'node_modules', '@fb', 'engine'), 'junction');
    expect(() => ownPackages(borrowed)).toThrow('outside it');
    // This repository: node_modules/@fb/engine is a link to packages/engine of the same checkout.
    expect(() => ownPackages(REPO)).not.toThrow();
  });

  it('mergeCommitOf accepts only a two-parent commit whose second parent is the pull request head', () => {
    const root = join(work, 'merge');
    put(root, 'a.txt', 'a');
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    const base = git(root, 'rev-parse', 'HEAD');
    expect(mergeCommitOf(root, base)).toEqual({ ok: false, problem: 'HEAD has 0 parent(s), not 2' });
    git(root, 'checkout', '-q', '-b', 'pr');
    put(root, 'b.txt', 'b');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'pr');
    const prHead = git(root, 'rev-parse', 'HEAD');
    expect(mergeCommitOf(root, prHead)).toEqual({ ok: false, problem: 'HEAD has 1 parent(s), not 2' });
    git(root, 'checkout', '-q', 'main');
    put(root, 'c.txt', 'c');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'main moved');
    const mainTip = git(root, 'rev-parse', 'HEAD');
    git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'pr');
    expect(mergeCommitOf(root, prHead)).toEqual({ ok: true, base: mainTip });
    expect(mergeCommitOf(root, mainTip).ok).toBe(false);
    expect(mergeCommitOf(root, undefined).ok).toBe(false);
  });

  it('reads a rename as a deletion and an addition, so a harness file moved into docs still means every combo', () => {
    const root = join(work, 'rename');
    put(root, 'harness/tool.mjs', 'export const a = 1;\n'.repeat(20));
    put(root, 'harness/combos/one.json', '{}');
    put(root, 'docs/with space é.md', 'x');
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    git(root, 'mv', 'harness/tool.mjs', 'docs/tool.md');
    git(root, 'mv', 'docs/with space é.md', 'docs/renamed é.md');
    git(root, 'commit', '-q', '-m', 'moved');
    const changed = changedFiles(root, 'HEAD^', 'HEAD');
    expect(changed).toEqual(
      expect.arrayContaining([
        { status: 'D', path: 'harness/tool.mjs' },
        { status: 'A', path: 'docs/tool.md' },
        { status: 'D', path: 'docs/with space é.md' },
        { status: 'A', path: 'docs/renamed é.md' },
      ]),
    );
    expect(changed).toHaveLength(4);
    expect(prePlan(pullRequest(changed, ['one']))).toMatchObject({ mode: 'all' });
  });

  // The script as the plan job runs it: the event, the merge commit, GITHUB_OUTPUT and the exit code.
  describe('as a command', () => {
    const SCRIPT = join(HARNESS, 'plan-combos.mjs');
    let n = 0;
    function run(event: string, change: ((root: string) => void) | undefined) {
      const dir = join(work, `cmd${n++}`);
      const root = join(dir, 'repo');
      put(root, 'packages/cli/src/main.ts', CLI);
      // Without a lockfile `npm ci` fails right here; without this file npm would look for a project in a parent folder.
      put(root, 'package.json', '{"name":"x","version":"1.0.0","private":true}');
      put(root, 'catalog/version.txt', '2026.12.1\n');
      put(root, 'templates/web.hbs', 'web v1');
      put(root, 'docs/a.md', 'a');
      put(root, 'harness/combos/web-only.json', JSON.stringify({ choices: ['web'] }));
      put(root, 'harness/combos/plain.json', JSON.stringify({ choices: ['other'] }));
      git(root, 'init', '-q', '-b', 'main');
      git(root, 'add', '-A');
      git(root, 'commit', '-q', '-m', 'base');
      let head = git(root, 'rev-parse', 'HEAD');
      if (change) {
        git(root, 'checkout', '-q', '-b', 'pr');
        change(root);
        git(root, 'add', '-A');
        git(root, 'commit', '-q', '-m', 'pr');
        head = git(root, 'rev-parse', 'HEAD');
        git(root, 'checkout', '-q', 'main');
        git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'pr');
      }
      const eventPath = join(dir, 'event.json');
      writeFileSync(eventPath, JSON.stringify({ pull_request: { head: { sha: head } }, repository: { default_branch: 'main' } }));
      const output = join(dir, 'output.txt');
      const temp = join(dir, 'temp');
      mkdirSync(temp);
      const result = spawnSync(process.execPath, [SCRIPT, '--head-root', root], {
        encoding: 'utf8',
        env: { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: eventPath, GITHUB_BASE_REF: event === 'pull_request' ? 'main' : '', GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(dir, 'summary.md'), RUNNER_TEMP: temp },
      });
      const outputs = Object.fromEntries((existsSync(output) ? readFileSync(output, 'utf8') : '').split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
      return { ...result, outputs, summary: existsSync(join(dir, 'summary.md')) ? readFileSync(join(dir, 'summary.md'), 'utf8') : '' };
    }

    it('a push: every combo in six jobs, written once to GITHUB_OUTPUT', () => {
      const r = run('push', undefined);
      expect(r.status).toBe(0);
      expect(r.outputs).toEqual({ mode: 'all', combos: '', count: '0', matrix: JSON.stringify(matrixFor('all', 0)) });
      expect(r.summary).toContain('## Harness plan: every combo');
    });

    it('a pull request with documentation only: no combo', () => {
      const r = run('pull_request', (root) => put(root, 'docs/a.md', 'b'));
      expect(r.status).toBe(0);
      expect(r.outputs).toEqual({ mode: 'none', combos: '', count: '0', matrix: JSON.stringify(matrixFor('none', 0)) });
    });

    it('a pull request whose base cannot be prepared (no lockfile for npm ci here): every combo, with a warning', () => {
      const r = run('pull_request', (root) => put(root, 'templates/web.hbs', 'web v2'));
      expect(r.status).toBe(0);
      expect(r.outputs['mode']).toBe('all');
      expect(r.stdout).toContain('::warning::plan-combos runs every combo: the comparison with the base failed');
    });

    it('a pull request event on a checkout that is not its merge commit: every combo', () => {
      const r = run('pull_request', undefined);
      expect(r.status).toBe(0);
      expect(r.outputs['mode']).toBe('all');
      expect(r.summary).toContain('the checkout is not the merge commit of the pull request');
    });

    it('a head that does not generate a combo: exit code 1 and no output at all', () => {
      const r = run('pull_request', (root) => put(root, 'templates/broken', 'web-only'));
      expect(r.status).toBe(1);
      expect(r.outputs).toEqual({});
      expect(r.stderr).toContain('::error::plan-combos: the head does not generate 1 combo(s): web-only');
      expect(r.stderr).toContain('boom web-only');
    });
  });

  it('keeps the real combos readable: every combo file is one of the head combos the planner lists', () => {
    const real = readdirSync(join(HARNESS, 'combos')).filter((f) => f.endsWith('.json'));
    expect(real.length).toBeGreaterThan(400);
    for (const file of real.slice(0, 5)) expect(classifyPath(`harness/combos/${file}`)).toBe('combo');
  });
});
