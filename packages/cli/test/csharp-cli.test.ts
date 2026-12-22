import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.ts';

// Plan 10a: `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` know Maven Central, npm and PyPI only, so they
// stop with an error for the C# catalog and C# projects until plan 10i teaches them NuGet.

const REPO = join(import.meta.dirname, '..', '..', '..');
const CATALOG = join(REPO, 'catalog', 'csharp');
const tmp = mkdtempSync(join(tmpdir(), 'fb-csharp-cli-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

describe('C# in the CLI (plan 10a)', () => {
  it.each([
    ['freshness', 'catalogs'],
    ['metrics', 'catalogs'],
    ['status', 'catalogs'],
  ])('fb %s refuses the C# catalog', async (command, subject) => {
    const c = capture();
    expect(await run([command, '--catalog', CATALOG], c.io)).toBe(1);
    expect(c.out.stderr).toContain(`fb ${command} does not support C# ${subject} yet (plan 10a; NuGet support comes in plan 10i)`);
  });

  it('generates a C# project, and fb upgrade refuses it', async () => {
    let c = capture();
    const selection = join(REPO, 'harness', 'combos', 'cs-starter-minimal-single.json');
    expect(await run(['generate', '--selection', selection, '--out', tmp], c.io)).toBe(0);
    c = capture();
    expect(await run(['upgrade', join(tmp, 'cs-starter-minimal-single'), '--dry-run'], c.io)).toBe(1);
    expect(c.out.stderr).toContain('fb upgrade does not support C# projects yet (plan 10a; NuGet support comes in plan 10i)');
  });
});