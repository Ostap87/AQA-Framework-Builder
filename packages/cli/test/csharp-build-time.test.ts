import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTimeFor, validateCatalog } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { csharpBuildTime } from '../../../harness/csharp-build-time.mjs';
import type { CsharpTimingsFile } from '../../../harness/csharp-build-time.mjs';

// Plan 10i: build-times.mjs --language csharp on fixture timings files.
const ROOT = join(import.meta.dirname, '..', '..', '..');
const DIR = join(ROOT, 'catalog', 'csharp');
const catalog = await loadCatalogFromDir(DIR);
const selectionOf = (name: string) => readCombo(join(ROOT, 'harness', 'combos', `${name}.json`)).selection;
const HOST = { os: 'win32-x64', cpus: 8, node: 'v24.0.0' };
const t = (restoreSeconds: number, buildSeconds: number, smokeSeconds: number) => ({ restoreSeconds, buildSeconds, smokeSeconds });
const run = (csharp: CsharpTimingsFile['csharp'], host = HOST): CsharpTimingsFile => ({ host, csharp });
const build = (files: CsharpTimingsFile[]) => csharpBuildTime({ catalog, files, selectionOf, measuredAt: '2026-12-26' });

describe('csharpBuildTime', () => {
  it('adds restore, build and smoke run, takes the median of repeated runs and groups by complexity level', () => {
    const files = [
      run({ 'cs-starter-minimal-single': t(2, 6, 4), 'cs-db-sqlite-ado-single': t(3, 9, 6), 'cs-quality-analyzers-single': t(5, 25, 10) }),
      run({ 'cs-starter-minimal-single': t(3, 9, 6) }),
      run({ 'cs-starter-minimal-single': t(20, 50, 30) }),
    ];
    const buildTime = build(files);
    expect(buildTime.levels).toEqual({
      lean: { combos: 2, minSeconds: 18, medianSeconds: 18, maxSeconds: 18 },
      heavy: { combos: 1, minSeconds: 40, medianSeconds: 40, maxSeconds: 40 },
    });
    expect(buildTime.packageManagers).toBeUndefined();
    expect(buildTime.host).toBe('win32-x64, 8 CPUs, Node.js v24.0.0');
    expect(buildTime.basis.en).toContain('of 3 C# harness combos');
    expect(buildTime.basis.en).toContain('The median of the repeated runs for 1 of them.');
    expect(buildTime.basis.uk).toContain('3 контрольних C#-комбінацій');
    // What the wizard asks for: a catalog without packageManagers falls back to the level.
    expect(buildTimeFor(buildTime, 'lean', 'dotnet')?.medianSeconds).toBe(18);
  });

  it('writes what the schema of the C# catalog accepts', async () => {
    const buildTime = build([run({ 'cs-starter-minimal-single': t(2, 6, 4) })]);
    const schemas = await loadSchemas(DIR);
    // Compared with the catalog as it is, so an unrelated issue of the catalog does not fail this test.
    const { buildTime: _measured, ...rest } = catalog;
    expect(validateCatalog({ ...rest, buildTime }, schemas)).toEqual(validateCatalog(rest, schemas));
    expect(validateCatalog({ ...rest, buildTime: { ...buildTime, levels: { huge: buildTime.levels.lean! } } as never }, schemas)).not.toEqual(
      validateCatalog(rest, schemas),
    );
  });

  it('refuses timings without the compile time, without C# combos, or of two hosts', () => {
    expect(() => build([run({ 'cs-starter-minimal-single': { restoreSeconds: 2, smokeSeconds: 4 } })])).toThrow(/cs-starter-minimal-single have no buildSeconds/);
    expect(() => build([run({})])).toThrow(/no C# combos/);
    expect(() => build([run({ 'cs-starter-minimal-single': t(1, 1, 1) }), run({}, { ...HOST, cpus: 4 })])).toThrow(/2 hosts/);
  });
});
