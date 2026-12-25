import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.ts';
import { MAX_GIT_CANDIDATES } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const UV_SINGLE = 'py-defaults-single';
const POETRY_MULTI = 'py-poetry-gitlab-renames-multi';
const PIP_SINGLE = 'py-9e-pip-zephyr-hypothesis-single';
const LOCK_TEXT = '# a lockfile the user made; fb upgrade must not touch it\n';
const OWN_TEST = 'def test_our_own() -> None:\n    assert True\n';

let tmp: string;
const pristine = new Map<string, string>();
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-upgrade-py-'));
  const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
  for (const combo of [UV_SINGLE, POETRY_MULTI, PIP_SINGLE]) {
    const out = join(tmp, 'pristine', combo);
    expect(await run(['generate', '--selection', join(REPO, 'harness', 'combos', `${combo}.json`), '--out', out], io)).toBe(0);
    pristine.set(combo, join(out, combo));
  }
}, 120_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let counter = 0;
/** A fresh copy of a generated project. */
function project(combo: string): string {
  const dir = join(tmp, `p${++counter}`);
  cpSync(pristine.get(combo)!, dir, { recursive: true });
  return dir;
}

/** Runs `fb upgrade`; old commits are not rebuilt unless `maxGitCandidates` says so (R-P32 of plan 9a). */
async function upgrade(args: string[], maxGitCandidates = 0, repoRoot = REPO) {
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
const write = (dir: string, path: string, text: string) => {
  mkdirSync(join(dir, ...path.split('/'), '..'), { recursive: true });
  writeFileSync(join(dir, ...path.split('/')), text);
};

describe('fb upgrade of a Python project (same catalog version)', { timeout: 120_000 }, () => {
  it('reports every file current and says nothing about the lockfile when nothing changed', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    const result = await upgrade([dir]);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('the current generator');
    expect(report).not.toContain('uv lock');
  });

  it('uv: adds an option, merges the pyproject.toml edit, keeps own tests and uv.lock, names `uv lock`', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    const pyproject = read(dir, 'pyproject.toml');
    expect(pyproject).toContain('[tool.uv]');
    write(dir, 'pyproject.toml', `${pyproject}\n[tool.our-team]\nowner = "qa"\n`);
    write(dir, 'tests/test_our_own.py', OWN_TEST);

    const result = await upgrade([dir, '--add', 'hypothesis']);
    expect(result.code, result.err).toBe(0);
    const merged = read(dir, 'pyproject.toml');
    expect(merged).toMatch(/"hypothesis==[^"]+"/i);
    expect(merged).toContain('[tool.our-team]');
    expect(merged).not.toContain('<<<<<<<');
    expect(read(dir, 'tests/test_our_own.py')).toBe(OWN_TEST);
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    expect(JSON.parse(read(dir, 'framework-builder.json')).selection.choices.data).toContain('hypothesis');
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('Options added: Hypothesis (property-based tests) (hypothesis)');
    expect(report).toContain('fb upgrade does not edit `uv.lock`');
    expect(report).toContain('run `uv lock`');
    expect(report).not.toContain('tests/test_our_own.py');
    expect(result.out).toContain('`uv lock`');
  });

  it('uv: --preset adds a domain preset (plan 9i, QN1-2): its options, the preset in the stamp, the README Domain notes', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    expect(read(dir, 'README.md')).not.toContain('## Domain notes');

    const result = await upgrade([dir, '--preset', 'medical']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'pyproject.toml')).toMatch(/"fhir\.resources==[^"]+"/i);
    const selection = JSON.parse(read(dir, 'framework-builder.json')).selection;
    expect(selection.preset).toBe('medical');
    expect(selection.choices.data).toContain('faker');
    expect(read(dir, 'README.md')).toContain('## Domain notes: Medical / Healthcare');
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    expect(read(dir, 'UPGRADE.md')).toContain('run `uv lock`');
  });

  it('from 2026.12.9, UPGRADE.md lists SNMP under "Your options changed" (2026.12.10 changed its generated output, R-P644)', async () => {
    const dir = project(UV_SINGLE);
    const stamp = JSON.parse(read(dir, 'framework-builder.json'));
    write(dir, 'framework-builder.json', `${JSON.stringify({ ...stamp, catalogVersion: '2026.12.9' }, null, 2)}\n`);

    const result = await upgrade([dir, '--add', 'snmp']);
    expect([0, 3], result.err).toContain(result.code);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('- 2026.12.10 (');
    // 2026.12.12 (design patterns parity) changed the output of Playwright browser tests and of the ADRs (a default since 2026.12.13) too;
    // 2026.12.15 (CI backlog) changed the output of GitHub and GitHub Actions.
    expect(report).toMatch(
      /Your options changed in these releases:\n\n- Playwright browser tests \(playwright-web\)\n- GitHub \(github\)\n- GitHub Actions \(github-actions\)\n- Architecture decision records \(ADRs\) \(adr\)\n- SNMP \(pysnmp\) \(snmp\)\n/,
    );
  });

  it('uv: a new Python version updates .python-version and pyproject.toml', async () => {
    const dir = project(UV_SINGLE);
    expect(read(dir, '.python-version').trim()).toBe('3.14');
    const result = await upgrade([dir, '--add', 'python-313']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, '.python-version').trim()).toBe('3.13');
    expect(read(dir, 'pyproject.toml')).toContain('>=3.13');
    expect(read(dir, 'UPGRADE.md')).toContain('run `uv lock`');
  });

  it('uv: the lockfile note says "changed" only in the run that wrote the conflict markers (plan z2b)', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'pyproject.toml', read(dir, 'pyproject.toml').replace(/^requires-python = .*$/m, 'requires-python = ">=3.14,<3.15" # ours'));
    for (const [args, what] of [[['--add', 'python-313'], 'changed'], [[], 'has unresolved conflicts']] as const) {
      expect((await upgrade([dir, ...args])).code).toBe(3);
      const note = read(dir, 'UPGRADE.md').split('\n').find((line) => line.startsWith('- Lockfile:'));
      expect(note).toContain(`\`pyproject.toml\` ${what}: resolve the conflicts in \`pyproject.toml\` first, then run \`uv lock\``);
    }
  });

  it('Poetry multi-module: module edits merge, path dependencies stay, poetry.lock is left alone', async () => {
    const dir = project(POETRY_MULTI);
    write(dir, 'poetry.lock', LOCK_TEXT);
    const root = read(dir, 'pyproject.toml');
    expect(root).toContain('develop = true');
    const modules = [...root.matchAll(/path = "([^"]+)"/g)].map((m) => m[1]!);
    expect(modules.length).toBeGreaterThan(1);
    const module = `${modules.at(-1)}/pyproject.toml`;
    write(dir, module, `${read(dir, module)}\n[tool.our-team]\nowner = "qa"\n`);

    const result = await upgrade([dir, '--add', 'faker']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, module)).toContain('[tool.our-team]');
    const after = read(dir, 'pyproject.toml');
    for (const path of modules) expect(after).toContain(`path = "${path}"`);
    expect(after).toContain('develop = true');
    for (const path of [module, 'pyproject.toml']) expect(read(dir, path)).not.toContain('<<<<<<<');
    expect(read(dir, 'poetry.lock')).toBe(LOCK_TEXT);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('fb upgrade does not edit `poetry.lock`');
    expect(report).toContain('run `poetry lock`');
    expect(report).toContain('`poetry install`');
  });

  it('pip: no lockfile, so no lockfile note', async () => {
    const dir = project(PIP_SINGLE);
    const result = await upgrade([dir, '--add', 'faker']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'pyproject.toml')).toMatch(/faker==/i);
    expect(read(dir, 'UPGRADE.md')).not.toMatch(/Lockfile:|uv lock|poetry lock/);
  });

  it('a package manager change keeps the old lockfile and says to delete it', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    const result = await upgrade([dir, '--add', 'poetry']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    expect(existsSync(join(dir, 'poetry.lock'))).toBe(false);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toContain('from uv to Poetry');
    expect(report).toContain('`uv.lock`');
    expect(report).toContain('run `poetry lock`');
  });

  it('merges the user’s own dependencies in pyproject.toml with an added option', async () => {
    const dir = project(UV_SINGLE);
    const pyproject = read(dir, 'pyproject.toml');
    const own = pyproject
      .replace('dependencies = []', 'dependencies = ["our-lib==1.0"]')
      .replace(/^( {4}"python-dotenv==[^"]+",\n)/m, '$1    "our-dev-tool==2.0",\n');
    expect(own).not.toBe(pyproject);
    expect(own).toContain('"our-dev-tool==2.0"');
    write(dir, 'pyproject.toml', own);

    const result = await upgrade([dir, '--add', 'hypothesis']);
    expect(result.code, result.err).toBe(0);
    const merged = read(dir, 'pyproject.toml');
    expect(merged).not.toContain('<<<<<<<');
    expect(merged).toContain('dependencies = ["our-lib==1.0"]');
    expect(merged).toMatch(/dev = \[\n[\s\S]*"hypothesis==[^"]+",\n[\s\S]*"python-dotenv==[^"]+",\n {4}"our-dev-tool==2\.0",\n/i);
    expect(read(dir, 'UPGRADE.md')).toContain('`pyproject.toml` changed: run `uv lock` to refresh `uv.lock`');
  });

  it('a conflict in pyproject.toml: the note says to resolve it before `uv lock`', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    // A local edit next to where the added package goes (the dev group is sorted: faker, hypothesis, loguru, ...).
    write(dir, 'pyproject.toml', read(dir, 'pyproject.toml').replace(/"faker==[^"]+"/, '"faker==1.0.0"'));

    const result = await upgrade([dir, '--add', 'hypothesis']);
    expect(result.code, result.err).toBe(3);
    expect(read(dir, 'pyproject.toml')).toContain('<<<<<<<');
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    expect(read(dir, 'UPGRADE.md')).toContain(
      '`pyproject.toml` changed: resolve the conflicts in `pyproject.toml` first, then run `uv lock`',
    );
  });

  it('says nothing about deleting the old lockfile when there is none', async () => {
    const dir = project(UV_SINGLE);
    const result = await upgrade([dir, '--add', 'poetry']);
    expect(result.code, result.err).toBe(0);
    const report = read(dir, 'UPGRADE.md');
    expect(report).not.toContain('from uv to Poetry');
    expect(report).not.toContain('`uv.lock`');
    expect(report).toContain('run `poetry lock`');
  });

  it('without a merge base the note points at pyproject.toml.fb-new and does not claim pyproject.toml changed', async () => {
    const dir = project(UV_SINGLE);
    write(dir, 'uv.lock', LOCK_TEXT);
    const pyproject = read(dir, 'pyproject.toml');
    const stamp = JSON.parse(read(dir, 'framework-builder.json'));
    write(dir, 'framework-builder.json', `${JSON.stringify({ ...stamp, catalogVersion: '2099.01.1' }, null, 2)}\n`);

    const result = await upgrade([dir, '--add', 'hypothesis']);
    expect(result.code, result.err).toBe(3);
    expect(read(dir, 'pyproject.toml')).toBe(pyproject);
    expect(read(dir, 'pyproject.toml.fb-new')).toMatch(/"hypothesis==/i);
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    const note = /^- Lockfile: .+$/m.exec(read(dir, 'UPGRADE.md'))?.[0];
    expect(note).toContain('The new version of `pyproject.toml` is in `pyproject.toml.fb-new`');
    expect(note).toContain('take the changes you want from `pyproject.toml.fb-new` first, then run `uv lock`');
    expect(note).not.toContain('`pyproject.toml` changed');
    expect(note).not.toContain('conflicts');
  });
});

describe('fb upgrade of a Python project with BASE rebuilt from git history', () => {
  // cb73d89: main's first commit with a Python catalog version (2026.12.8) that this branch's generator moved past.
  const OLD = 'cb73d89';
  const hasHistory = (() => {
    try {
      execFileSync('git', ['cat-file', '-e', `${OLD}^{commit}`], { cwd: REPO, stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  })();

  // Old commits are rebuilt in `<repoRoot>/.fb-upgrade`, which upgrade-command.test.ts checks is gone after its own
  // rebuild. Files run in parallel, so this test rebuilds in an empty git repository of its own that borrows this
  // repository's objects (alternates) and node_modules (a link): nothing here creates `<this repository>/.fb-upgrade`
  // (integration QA QI-1).
  let isolated: string;
  beforeAll(() => {
    if (!hasHistory) return;
    isolated = join(tmp, 'repo');
    execFileSync('git', ['init', '-q', isolated], { stdio: 'pipe' });
    const objects = resolve(REPO, execFileSync('git', ['rev-parse', '--git-path', 'objects'], { cwd: REPO, encoding: 'utf8' }).trim());
    writeFileSync(join(isolated, '.git', 'objects', 'info', 'alternates'), `${objects}\n`);
    symlinkSync(join(REPO, 'node_modules'), join(isolated, 'node_modules'), 'junction');
  });
  afterAll(() => {
    // The link goes first, so removing the temporary folder can never reach this repository's node_modules.
    const link = isolated === undefined ? undefined : join(isolated, 'node_modules');
    if (link !== undefined && existsSync(link) && lstatSync(link).isSymbolicLink()) unlinkSync(link);
  });

  it.skipIf(!hasHistory)('merges with the commit given by --base-ref and keeps the user edits', { timeout: 300_000 }, async () => {
    const { generateAtCommit } = await import('../src/upgrade/git-source.ts');
    const combo = JSON.parse(readFileSync(join(REPO, 'harness', 'combos', `${UV_SINGLE}.json`), 'utf8'));
    const tree = await generateAtCommit(isolated, OLD, 'python', combo.selection ?? combo);
    const dir = join(tmp, 'from-git');
    for (const [path, file] of tree) {
      const target = join(dir, ...path.split('/'));
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, file.content);
    }
    const old = JSON.parse(read(dir, 'framework-builder.json')).catalogVersion as string;
    write(dir, 'uv.lock', LOCK_TEXT);
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    write(dir, 'pyproject.toml', `${read(dir, 'pyproject.toml')}\n[tool.our-team]\nowner = "qa"\n`);
    write(dir, 'tests/test_our_own.py', OWN_TEST);

    const result = await upgrade(
      [dir, '--base-ref', OLD, '--catalog', join(REPO, 'catalog', 'python'), '--templates', join(REPO, 'templates', 'python')],
      MAX_GIT_CANDIDATES,
      isolated,
    );
    expect(result.code, result.err).toBe(0);
    const report = read(dir, 'UPGRADE.md');
    expect(report).toMatch(/git commit [0-9a-f]{7,40}/);
    expect(report).toContain(`${old} → `);
    expect(read(dir, 'README.md')).toContain('Our note.');
    expect(read(dir, 'README.md')).not.toContain(`catalog ${old}`);
    expect(read(dir, 'pyproject.toml')).toContain('[tool.our-team]');
    expect(read(dir, 'tests/test_our_own.py')).toBe(OWN_TEST);
    expect(read(dir, 'uv.lock')).toBe(LOCK_TEXT);
    expect(JSON.parse(read(dir, 'framework-builder.json')).catalogVersion).not.toBe(old);
    expect(existsSync(join(isolated, '.fb-upgrade'))).toBe(false);
  });
});
