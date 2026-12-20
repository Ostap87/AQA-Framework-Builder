import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { pinnedPackageManagers, pythonBuildTime } from '../../../harness/python-build-time.mjs';
import type { PythonTimingsFile } from '../../../harness/python-build-time.mjs';

// Plan 9i (N4, review RN4-1/RN4-2): build-times.mjs --language python on fixture timings files.
const ROOT = join(import.meta.dirname, '..', '..', '..');
const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
const selectionOf = (name: string) => readCombo(join(ROOT, 'harness', 'combos', `${name}.json`)).selection;
const HOST = { os: 'win32 x64', cpus: 8, node: 'v24.0.0' };
type Entry = NonNullable<PythonTimingsFile['python']>[string];
const t = (packageManager: Entry['packageManager'], installSeconds: number, smokeSeconds: number): Entry => ({ packageManager, installSeconds, smokeSeconds });
const run = (python: PythonTimingsFile['python'], host = HOST): PythonTimingsFile => ({ host, python });

const UV_RUNS = [
  run({ 'py-defaults-single': t('uv', 6, 4), 'py-poetry-gitlab-single': t('uv', 8, 2), 'py-pip-jenkins-single': t('uv', 15, 5) }),
  run({ 'py-poetry-gitlab-single': t('uv', 9, 3) }),
  run({ 'py-poetry-gitlab-single': t('uv', 25, 5) }),
];
const POETRY_RUNS = [run({ 'py-poetry-gitlab-single': t('poetry', 25, 5) }), run({ 'py-poetry-gitlab-single': t('poetry', 37, 5) })];
const PIP_RUN = run({ 'py-pip-jenkins-single': t('pip', 130, 10) });
const build = (files: PythonTimingsFile[], allowUnpaired?: boolean) =>
  pythonBuildTime({ catalog, files, selectionOf, measuredAt: '2026-12-20', allowUnpaired });

describe('pythonBuildTime', () => {
  it('takes the median of repeated runs and grades Poetry and pip by their median ratio to uv', () => {
    expect(pinnedPackageManagers(catalog)).toEqual(['pip', 'poetry']);
    const { buildTime, factors } = build([...UV_RUNS, ...POETRY_RUNS, PIP_RUN]);
    // uv: 10, median(10, 12, 30) = 12, 20; poetry median(30, 42) = 36 = 3 × 12; pip 140 = 7 × 20.
    expect(factors).toEqual({ pip: { factor: 7, combos: 1 }, poetry: { factor: 3, combos: 1 } });
    expect(buildTime.levels).toEqual({ lean: { combos: 3, minSeconds: 10, medianSeconds: 12, maxSeconds: 20 } });
    expect(buildTime.packageManagers?.poetry).toEqual({ lean: { combos: 3, minSeconds: 30, medianSeconds: 36, maxSeconds: 60 } });
    expect(buildTime.packageManagers?.pip).toEqual({ lean: { combos: 3, minSeconds: 70, medianSeconds: 84, maxSeconds: 140 } });
    expect(buildTime.host).toBe('win32 x64, 8 CPUs, Node.js v24.0.0');
    expect(buildTime.basis.en).toContain('of 3 Python harness combos with uv');
    expect(buildTime.basis.en).toContain('a single run for 2 combos, the median of 3 runs for 1 combos');
    expect(buildTime.basis.en).toContain('(pip ×7.00 on 1, poetry ×3.00 on 1 combos)');
    expect(buildTime.basis.uk).toContain('(pip ×7.00 на 1, poetry ×3.00 на 1 комбінаціях)');
    expect(buildTime.basis.en).not.toContain('Not paired');
  });

  it('rejects timings from more than one host', () => {
    const other = run({ 'py-defaults-single': t('uv', 30, 5) }, { ...HOST, cpus: 16 });
    expect(() => build([...UV_RUNS, ...POETRY_RUNS, PIP_RUN, other])).toThrow(/2 hosts/);
  });

  it('rejects a pinned package manager without a uv pair unless --allow-unpaired', () => {
    expect(() => build([...UV_RUNS, ...POETRY_RUNS])).toThrow(/no run of pip is paired with a uv run.*--allow-unpaired/);
    expect(() => build(UV_RUNS)).toThrow(/no run of pip, poetry is paired/);
    const { buildTime, factors } = build([...UV_RUNS, ...POETRY_RUNS], true);
    expect(Object.keys(factors)).toEqual(['poetry']);
    expect(Object.keys(buildTime.packageManagers ?? {})).toEqual(['uv', 'poetry']);
    expect(buildTime.basis.en).toContain('Not paired with uv, shown with the uv time: pip.');
    expect(buildTime.basis.uk).toContain('Без пари з uv, показано час uv: pip.');
    expect(build(UV_RUNS, true).buildTime.basis.en).not.toContain('Poetry and pip:');
  });
});
