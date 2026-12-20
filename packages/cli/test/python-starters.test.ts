import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateCatalog, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Starter } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const PY_DIR = join(REPO, 'catalog', 'python');
const JAVA_DIR = join(REPO, 'catalog', 'java');
const COMBOS = join(REPO, 'harness', 'combos');

/** The Python starters of plan 9i (N2): Java starters in the Java order, without those of JAVA_ONLY. */
const PY_STARTERS = ['web-api', 'api-only', 'minimal', 'api-db', 'hardware-qat', 'protocols', 'web-nonfunctional', 'web-infrastructure'];
/** Java starters without a Python analog: no BDD step, no second runner, no mobile testing. */
const JAVA_ONLY = ['bdd-cucumber', 'legacy-testng', 'mobile-api'];

const comboOf = (starter: Starter): { project: ProjectInfo } =>
  JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
const resolveStarter = (starter: Starter): ResolvedProject =>
  resolve(py, { language: 'python', project: comboOf(starter).project, structure: starter.structure, choices: starter.choices });

let py: Catalog;
let java: Catalog;
beforeAll(async () => {
  py = await loadCatalogFromDir(PY_DIR);
  java = await loadCatalogFromDir(JAVA_DIR);
});

describe('Python catalog starters (plan 9i, N2)', () => {
  it('has the starters in the Java order with the Java titles, the Java starters without a Python analog left out', () => {
    const starters = py.starters ?? [];
    expect(starters.map((s) => s.id)).toEqual(PY_STARTERS);
    expect(starters.map((s) => s.order)).toEqual(PY_STARTERS.map((_, i) => i));
    expect(PY_STARTERS.filter((id) => JAVA_ONLY.includes(id))).toEqual([]);
    // Each Python starter is a Java one, in the same relative order; new Java starters do not break this test.
    const javaIds = java.starters!.map((s) => s.id);
    const positions = PY_STARTERS.map((id) => javaIds.indexOf(id));
    expect(positions.every((p) => p >= 0), positions.join()).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const starter of starters) {
      expect(starter.title, starter.id).toEqual(java.starters!.find((s) => s.id === starter.id)!.title);
    }
  });

  it('each equals its py-starter combo, lists every Python step, runs pytest on Python 3.14 with uv on GitHub and is valid', () => {
    const steps = py.steps.map((s) => s.id);
    for (const starter of py.starters ?? []) {
      expect(starter.harnessCombo, starter.id).toBe(`py-starter-${starter.id}-${starter.structure}`);
      const combo = JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
      expect(combo.language, starter.id).toBe('python');
      expect({ structure: starter.structure, choices: starter.choices }, starter.id).toEqual({ structure: combo.structure, choices: combo.choices });
      // Every step is listed, so applying a starter never falls back to the step defaults.
      expect(Object.keys(starter.choices), starter.id).toEqual(steps);
      const c = starter.choices;
      expect([c['build'], c['buildtool'], c['runner'], c['vcs']], starter.id).toEqual([['python-314'], [], ['pytest'], ['github']]);
      expect(validateSelection(py, { language: 'python', project: combo.project, structure: starter.structure, choices: c }), starter.id).toEqual([]);
    }
  });

  it('has en / uk texts in Cyrillic without question marks, naming the licence of a restrictive option', () => {
    for (const starter of py.starters ?? []) {
      const uk = `${starter.title.uk} ${starter.summary.uk}`;
      expect(uk, starter.id).toMatch(/[Ѐ-ӿ]/);
      // A Ukrainian text saved through a non-UTF-8 shell turns into question marks.
      expect(uk, starter.id).not.toMatch(/\?\?/);
      expect(starter.summary.en, starter.id).not.toMatch(/\b(Java|JUnit|Maven|Node\.js|npm)\b/);
      // Over the resolved selection: an auto-included option ships with the project too.
      const resolved = resolveStarter(starter);
      const restrictive = resolved.options.map((r) => r.option).filter((o) => o.license.restrictive === true);
      for (const option of restrictive) {
        expect(starter.summary.en, `${starter.id} ${option.id}`).toContain(option.license.spdx);
        expect(starter.summary.uk, `${starter.id} ${option.id}`).toContain(option.license.spdx);
      }
    }
  });

  it('web-api is exactly the Python defaults (empty steps ignored)', () => {
    const webApi = py.starters!.find((s) => s.id === 'web-api')!;
    const nonEmpty = (choices: Record<string, string[]>): Record<string, string[]> =>
      Object.fromEntries(Object.entries(choices).filter(([, ids]) => ids.length > 0));
    const defaults = defaultSelection(py, comboOf(webApi).project).choices;
    expect(nonEmpty(webApi.choices)).toEqual(nonEmpty(defaults));
  });

  it('uses active options only; what they auto-include is not deprecated', () => {
    for (const starter of py.starters ?? []) {
      const chosen = Object.values(starter.choices).flat();
      for (const id of chosen) expect(py.options.find((o) => o.id === id)!.status, `${starter.id} ${id}`).toBe('active');
      const resolved = resolveStarter(starter);
      for (const r of resolved.options.filter((o) => o.auto)) expect(r.option.status, `${starter.id} ${r.option.id}`).not.toBe('deprecated');
    }
  });

  it('keeps the catalog valid against its schemas', async () => {
    // The changelog entry and the catalogVersion bump of the new starters come with the plan 9i integration;
    // catalog:validate checks the changelog.
    const issues = validateCatalog(py, await loadSchemas(PY_DIR)).filter((i) => i.entity !== 'changelog');
    expect(issues).toEqual([]);
  });
});
