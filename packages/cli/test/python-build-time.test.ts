import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { PYTHON_MODELS, pinnedPackageManagers, pythonBuildTime } from '../../../harness/python-build-time.mjs';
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
  run({ 'py-defaults-single': t('uv', 6, 4), 'py-poetry-gitlab-single': t('uv', 8, 2), 'py-protocols-pip-multi': t('uv', 15, 5) }),
  run({ 'py-poetry-gitlab-single': t('uv', 9, 3) }),
  run({ 'py-poetry-gitlab-single': t('uv', 25, 5) }),
];
const POETRY_RUNS = [run({ 'py-poetry-gitlab-single': t('poetry', 25, 5) }), run({ 'py-poetry-gitlab-single': t('poetry', 37, 5) })];
const PIP_RUN = run({ 'py-protocols-pip-multi': t('pip', 130, 10) });
const build = (files: PythonTimingsFile[], allowUnpaired?: boolean) =>
  pythonBuildTime({ catalog, files, selectionOf, measuredAt: '2026-12-20', allowUnpaired });

describe('pythonBuildTime', () => {
  it('takes the median of repeated runs, adds the Poetry offset to uv and scales uv by the pip factor', () => {
    expect(pinnedPackageManagers(catalog)).toEqual(['pip', 'poetry']);
    expect(PYTHON_MODELS).toEqual({ poetry: 'offset', pip: 'factor' });
    const { buildTime, estimates } = build([...UV_RUNS, ...POETRY_RUNS, PIP_RUN]);
    // uv: 10, median(10, 12, 30) = 12, 20; poetry median(30, 42) = 36 = 12 + 24; pip 140 = 7 × 20.
    expect(estimates).toEqual({ pip: { from: 'uv', model: 'factor', factor: 7, pairs: 1 }, poetry: { from: 'uv', model: 'offset', seconds: 24, pairs: 1 } });
    expect(buildTime.estimates).toEqual(estimates);
    // The complexity counts PyPI packages (audit P1-3): the defaults and the Poetry combo are moderate, the pip one heavy.
    expect(buildTime.levels).toEqual({
      moderate: { combos: 2, minSeconds: 10, medianSeconds: 11, maxSeconds: 12 },
      heavy: { combos: 1, minSeconds: 20, medianSeconds: 20, maxSeconds: 20 },
    });
    // Additive, not ×3: 10 + 24, 12 + 24, 20 + 24 (a factor would give 30, 36, 60).
    expect(buildTime.packageManagers?.poetry).toEqual({
      moderate: { combos: 2, minSeconds: 34, medianSeconds: 35, maxSeconds: 36 },
      heavy: { combos: 1, minSeconds: 44, medianSeconds: 44, maxSeconds: 44 },
    });
    expect(buildTime.packageManagers?.pip).toEqual({
      moderate: { combos: 2, minSeconds: 70, medianSeconds: 77, maxSeconds: 84 },
      heavy: { combos: 1, minSeconds: 140, medianSeconds: 140, maxSeconds: 140 },
    });
    expect(buildTime.host).toBe('win32 x64, 8 CPUs, Node.js v24.0.0');
    expect(buildTime.basis.en).toContain('of 3 Python harness combos with uv');
    expect(buildTime.basis.en).toContain('a single run for 2 combos, the median of 3 runs for 1 combos');
    expect(buildTime.basis.en).toContain(
      'pip = uv time × 7.00 (median ratio over 1 paired combos); poetry = uv time + 24 s (median difference over 1 paired combos).',
    );
    expect(buildTime.basis.uk).toContain('pip = час uv × 7.00 (медіана відношення на 1 парних комбінаціях); poetry = час uv + 24 с (медіана різниці на 1 парних комбінаціях).');
    expect(buildTime.basis.en).not.toContain('Not paired');
  });

  it('rejects a pinned package manager without a model in PYTHON_MODELS', () => {
    // pip@… pinned as hatch@…: a tool the harness would not know how to estimate from uv.
    const hatch = {
      ...catalog,
      options: catalog.options.map((o) =>
        o.step !== 'buildtool' ? o : { ...o, versions: o.versions.map((v) => (v.packageManager?.startsWith('pip@') ? { ...v, packageManager: v.packageManager.replace('pip@', 'hatch@') } : v)) },
      ),
    } as typeof catalog;
    expect(pinnedPackageManagers(hatch)).toEqual(['hatch', 'poetry']);
    expect(() => pythonBuildTime({ catalog: hatch, files: [...UV_RUNS, ...POETRY_RUNS, PIP_RUN], selectionOf, measuredAt: '2026-12-20', allowUnpaired: true })).toThrow(
      /no estimate model \(offset or factor\) for hatch in PYTHON_MODELS/,
    );
  });

  it('rejects timings from more than one host', () => {
    const other = run({ 'py-defaults-single': t('uv', 30, 5) }, { ...HOST, cpus: 16 });
    expect(() => build([...UV_RUNS, ...POETRY_RUNS, PIP_RUN, other])).toThrow(/2 hosts/);
  });

  it('rejects a pinned package manager without a uv pair unless --allow-unpaired', () => {
    expect(() => build([...UV_RUNS, ...POETRY_RUNS])).toThrow(/no run of pip is paired with a uv run.*--allow-unpaired/);
    expect(() => build(UV_RUNS)).toThrow(/no run of pip, poetry is paired/);
    const { buildTime, estimates } = build([...UV_RUNS, ...POETRY_RUNS], true);
    expect(Object.keys(estimates)).toEqual(['poetry']);
    expect(Object.keys(buildTime.packageManagers ?? {})).toEqual(['uv', 'poetry']);
    expect(buildTime.basis.en).toContain('Not paired with uv, shown with the uv time: pip.');
    expect(buildTime.basis.uk).toContain('Без пари з uv, показано час uv: pip.');
    const uvOnly = build(UV_RUNS, true).buildTime;
    expect(uvOnly.basis.en).not.toContain('Estimated from the uv times');
    expect(uvOnly.estimates).toBeUndefined();
  });
});
