import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.ts';
import { MAX_GIT_CANDIDATES } from '../src/upgrade/base.ts';
import { upgradeCommand } from '../src/upgrade/command.ts';
import { hasCommit, isolatedRepository } from './history.ts';

// Plan 10i: `fb upgrade` of C# projects: Directory.Packages.props, the project files and the lock files of a team.
const REPO = join(import.meta.dirname, '..', '..', '..');
const SINGLE = 'cs-defaults-single';
const MULTI = 'cs-starter-web-api-multi';
const PROPS = 'Directory.Packages.props';
const API_TESTS = 'tests/CsStarterWebApiMulti.Api.Tests';
const API_CSPROJ = `${API_TESTS}/CsStarterWebApiMulti.Api.Tests.csproj`;
const LOCK_TEXT = '{ "version": 2, "dependencies": {} }\n';
const OWN_VERSION = '    <PackageVersion Include="Humanizer.Core" Version="3.0.1" />';
const OWN_REFERENCE = '    <PackageReference Include="Humanizer.Core" />';

let tmp: string;
const pristine = new Map<string, string>();
beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-upgrade-cs-'));
  const io = { stdout: () => {}, stderr: (s: string) => process.stderr.write(s) };
  for (const combo of [SINGLE, MULTI]) {
    const out = join(tmp, 'pristine', combo);
    expect(await run(['generate', '--selection', join(REPO, 'harness', 'combos', `${combo}.json`), '--out', out], io)).toBe(0);
    pristine.set(combo, join(out, combo));
  }
}, 120_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let counter = 0;
function project(combo: string): string {
  const dir = join(tmp, `p${++counter}`);
  cpSync(pristine.get(combo)!, dir, { recursive: true });
  return dir;
}

/** Runs `fb upgrade`; old commits are not rebuilt unless `maxGitCandidates` says so. */
async function upgrade(args: string[], maxGitCandidates = 0, repoRoot = REPO) {
  let out = '';
  let err = '';
  const code = await upgradeCommand(args, { repoRoot, maxGitCandidates, stdout: (s) => void (out += s), stderr: (s) => void (err += s) });
  return { code, out, err };
}

const read = (dir: string, path: string) => readFileSync(join(dir, ...path.split('/')), 'utf8');
const write = (dir: string, path: string, text: string) => {
  mkdirSync(join(dir, ...path.split('/'), '..'), { recursive: true });
  writeFileSync(join(dir, ...path.split('/')), text);
};
/** Puts `line` directly above the line of the package `id`. */
const addAbove = (dir: string, path: string, id: string, line: string) => {
  const text = read(dir, path);
  const next = text.replace(new RegExp(`^ *<Package\\w+ Include="${id.replace(/\./g, '\\.')}".*$`, 'm'), (hit) => `${line}\n${hit}`);
  expect(next).not.toBe(text);
  write(dir, path, next);
};
const lockNote = (dir: string) => /^- Lockfile: .+$/m.exec(read(dir, 'UPGRADE.md'))?.[0];
const packageIds = (text: string) => [...text.matchAll(/<PackageVersion Include="([^"]+)"/g)].map((m) => m[1]!.toLowerCase());

describe('fb upgrade of a C# project (same catalog version)', { timeout: 120_000 }, () => {
  it('reports every file current and says nothing about a lock file when nothing changed', async () => {
    const dir = project(SINGLE);
    write(dir, 'tests/CsDefaultsSingle.Tests/packages.lock.json', LOCK_TEXT);
    const result = await upgrade([dir]);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toContain('the current generator');
    expect(lockNote(dir)).toBeUndefined();
  });

  it('adds an option next to packages of yours: both stay in Directory.Packages.props and in the project file', async () => {
    const dir = project(MULTI);
    // Mapster and Dapper sort next to the lines below, where a merge by lines would mark a conflict.
    addAbove(dir, PROPS, 'JunitXml.TestLogger', OWN_VERSION);
    addAbove(dir, API_CSPROJ, 'JunitXml.TestLogger', OWN_REFERENCE);
    write(dir, `${API_TESTS}/OurOwnTests.cs`, '// ours\n');
    const result = await upgrade([dir, '--add', 'njsonschema', '--add', 'autofixture']);
    expect(result.code, result.err + result.out).toBe(0);
    const props = read(dir, PROPS);
    expect(props).toContain(OWN_VERSION);
    expect(props).toMatch(/Include="NJsonSchema" Version="/);
    expect(props).toMatch(/Include="AutoFixture" Version="/);
    expect(new Set(packageIds(props)).size).toBe(packageIds(props).length);
    expect(read(dir, API_CSPROJ)).toContain(OWN_REFERENCE);
    expect(read(dir, `${API_TESTS}/OurOwnTests.cs`)).toBe('// ours\n');
    // No lock file in the project: nothing can be out of date.
    expect(lockNote(dir)).toBeUndefined();
  });

  it('leaves every lock file alone, names it and the command that refreshes it', async () => {
    const dir = project(MULTI);
    const locks = [`${API_TESTS}/packages.lock.json`, 'src/CsStarterWebApiMulti.Framework/packages.lock.json', 'tools/Ours/packages.Ours.lock.json'];
    for (const path of locks) write(dir, path, LOCK_TEXT);
    write(dir, `${API_TESTS}/obj/packages.lock.json`, LOCK_TEXT);
    const result = await upgrade([dir, '--add', 'njsonschema']);
    expect(result.code, result.err).toBe(0);
    for (const path of locks) expect(read(dir, path)).toBe(LOCK_TEXT);
    const note = lockNote(dir)!;
    expect(note).toContain(`does not edit \`${locks[1]}\`, \`${locks[0]}\`, \`${locks[2]}\``);
    expect(note).toContain('`Directory.Packages.props`');
    expect(note).toContain('run `dotnet restore --force-evaluate`');
    expect(note).not.toContain('obj/');
    expect(result.out).toContain('`dotnet restore --force-evaluate`');
  });

  it('a version both sides changed is a conflict, and the note says to resolve it first', async () => {
    const dir = project(SINGLE);
    write(dir, 'tests/CsDefaultsSingle.Tests/packages.lock.json', LOCK_TEXT);
    // The team added the package itself, in another version than the catalog's.
    addAbove(dir, PROPS, 'JunitXml.TestLogger', '    <PackageVersion Include="NJsonSchema" Version="11.0.0" />');
    const result = await upgrade([dir, '--add', 'njsonschema']);
    expect(result.code, result.err).toBe(3);
    expect(read(dir, PROPS)).toMatch(/<<<<<<< yours\n.*NJsonSchema" Version="11\.0\.0".*\n=======\n.*NJsonSchema" Version="(?!11\.0\.0").*\n>>>>>>> generated/);
    expect(lockNote(dir)).toContain('resolve the conflicts in `Directory.Packages.props` first, then run `dotnet restore --force-evaluate`');
  });

  it('goes on after an interruption: the stamp last, the merged package lines once', async () => {
    const edit = (dir: string) => addAbove(dir, PROPS, 'JunitXml.TestLogger', OWN_VERSION);
    const args = ['--add', 'njsonschema'];
    const [whole, dir] = [project(MULTI), project(MULTI)];
    for (const each of [whole, dir]) edit(each);
    expect((await upgrade([whole, ...args])).code).toBe(0);
    // A file the option adds, and a folder in its place: the run stops there.
    const added = /^## Added[\s\S]*?^- `([^`]+)`/m.exec(read(whole, 'UPGRADE.md'))?.[1];
    expect(added).toBeDefined();
    const stamp = read(dir, 'framework-builder.json');
    mkdirSync(join(dir, ...added!.split('/')), { recursive: true });
    await expect(upgrade([dir, ...args])).rejects.toThrow('framework-builder.json was not updated');
    expect(read(dir, 'framework-builder.json')).toBe(stamp);
    expect(read(dir, PROPS)).toBe(read(whole, PROPS));
    rmSync(join(dir, ...added!.split('/')), { recursive: true });

    const result = await upgrade([dir, ...args]);
    expect(result.code, result.err).toBe(0);
    for (const path of [PROPS, API_CSPROJ, added!, 'framework-builder.json']) expect(read(dir, path)).toBe(read(whole, path));
    expect(existsSync(join(dir, '.fb-upgrade.json'))).toBe(false);
  });

  it('a dry run writes nothing and shows the note', async () => {
    const dir = project(SINGLE);
    write(dir, 'tests/CsDefaultsSingle.Tests/packages.lock.json', LOCK_TEXT);
    const before = read(dir, PROPS);
    const result = await upgrade([dir, '--add', 'njsonschema', '--dry-run']);
    expect(result.code, result.err).toBe(0);
    expect(read(dir, PROPS)).toBe(before);
    expect(existsSync(join(dir, 'UPGRADE.md'))).toBe(false);
    expect(result.out).toContain('`dotnet restore --force-evaluate`');
  });
});

describe('fb upgrade of a C# project with BASE rebuilt from git history', () => {
  // d96fde08 (#94, main): C# catalog 2026.12.3.
  const OLD = 'd96fde08';
  const hasHistory = hasCommit(REPO, OLD);
  let isolated: string;
  let unlink: (() => void) | undefined;
  beforeAll(() => {
    if (hasHistory) ({ dir: isolated, unlink } = isolatedRepository(REPO, join(tmp, 'repo')));
  });
  afterAll(() => unlink?.());

  it.skipIf(!hasHistory)('merges with the commit given by --base-ref and keeps the packages of the team', { timeout: 300_000 }, async () => {
    const { generateAtCommit } = await import('../src/upgrade/git-source.ts');
    const { expect: _expect, ...selection } = JSON.parse(readFileSync(join(REPO, 'harness', 'combos', `${MULTI}.json`), 'utf8'));
    const tree = await generateAtCommit(isolated, OLD, 'csharp', selection);
    const dir = join(tmp, 'from-git');
    for (const [path, file] of tree) {
      const target = join(dir, ...path.split('/'));
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, file.content);
    }
    const old = JSON.parse(read(dir, 'framework-builder.json')).catalogVersion as string;
    expect(old).toBe('2026.12.3');
    addAbove(dir, PROPS, 'NUnit', OWN_VERSION);
    addAbove(dir, API_CSPROJ, 'NUnit', OWN_REFERENCE);
    write(dir, 'README.md', `${read(dir, 'README.md')}\nOur note.\n`);
    const result = await upgrade(
      [dir, '--base-ref', OLD, '--catalog', join(REPO, 'catalog', 'csharp'), '--templates', join(REPO, 'templates', 'csharp')],
      MAX_GIT_CANDIDATES,
      isolated,
    );
    expect(result.code, result.err + result.out).toBe(0);
    expect(read(dir, 'UPGRADE.md')).toMatch(/git commit [0-9a-f]{7,40}/);
    expect(read(dir, PROPS)).toContain(OWN_VERSION);
    expect(read(dir, API_CSPROJ)).toContain(OWN_REFERENCE);
    expect(read(dir, 'README.md')).toContain('Our note.');
    expect(JSON.parse(read(dir, 'framework-builder.json')).catalogVersion).not.toBe(old);
  });
});
