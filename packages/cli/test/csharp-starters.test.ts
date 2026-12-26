import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateCatalog, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Starter } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const CS_DIR = join(REPO, 'catalog', 'csharp');
const COMBOS = join(REPO, 'harness', 'combos');

/** Plan 10i: the Java starters in the Java order, with Reqnroll for Cucumber and `extended` after the default one. */
const CS_STARTERS = [
  'web-api', 'extended', 'api-only', 'bdd-reqnroll', 'minimal', 'api-db', 'mobile-api', 'hardware-qat', 'protocols',
  'web-nonfunctional', 'web-infrastructure',
];
/** Starters of C# only; the Java ones without a C# twin (`bdd-cucumber` is bdd-reqnroll, there is no second runner). */
const CS_ONLY = ['extended', 'bdd-reqnroll'];

type Combo = { language: string; structure: string; choices: Record<string, string[]>; project: ProjectInfo };
const comboOf = (starter: Starter): Combo => JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
const resolveStarter = (starter: Starter): ResolvedProject =>
  resolve(cs, { language: 'csharp', project: comboOf(starter).project, structure: starter.structure, choices: starter.choices });
const starterOf = (id: string): Starter => cs.starters!.find((s) => s.id === id)!;
/** The choices without empty steps; the order inside a step has no meaning. */
const nonEmpty = (choices: Record<string, string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(choices).filter(([, ids]) => ids.length > 0).map(([step, ids]) => [step, [...ids].sort()]));

let cs: Catalog;
let java: Catalog;
beforeAll(async () => {
  cs = await loadCatalogFromDir(CS_DIR);
  java = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
});

describe('C# catalog starters (plan 10i)', () => {
  it('has the starters in the Java order; those with a Java twin have its title', () => {
    const starters = cs.starters ?? [];
    expect(starters.map((s) => s.id)).toEqual(CS_STARTERS);
    expect(starters.map((s) => s.order)).toEqual(CS_STARTERS.map((_, i) => i));
    const javaIds = java.starters!.map((s) => s.id);
    const positions = CS_STARTERS.filter((id) => !CS_ONLY.includes(id)).map((id) => javaIds.indexOf(id));
    expect(positions.every((p) => p >= 0), positions.join()).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const starter of starters.filter((s) => !CS_ONLY.includes(s.id))) {
      expect(starter.title, starter.id).toEqual(java.starters!.find((s) => s.id === starter.id)!.title);
    }
  });

  it('each equals its cs-starter combo, lists the C# steps in order, runs NUnit on .NET 10 with GitHub and is valid', () => {
    const steps = cs.steps.map((s) => s.id);
    for (const starter of cs.starters ?? []) {
      expect(starter.harnessCombo, starter.id).toBe(`cs-starter-${starter.id}-${starter.structure}`);
      const combo = comboOf(starter);
      expect(combo.language, starter.id).toBe('csharp');
      expect({ structure: starter.structure, choices: starter.choices }, starter.id).toEqual({ structure: combo.structure, choices: combo.choices });
      // A step that is not listed has no default, so applying a starter never falls back to one.
      const listed = Object.keys(starter.choices);
      expect(listed, starter.id).toEqual(steps.filter((id) => listed.includes(id)));
      const missing = cs.options.filter((o) => o.default === true && !listed.includes(o.step)).map((o) => o.id);
      expect(missing, starter.id).toEqual([]);
      const c = starter.choices;
      expect([c['build'], c['runner'], c['vcs']], starter.id).toEqual([['dotnet-10'], ['nunit'], ['github']]);
      expect(validateSelection(cs, { language: 'csharp', project: combo.project, structure: starter.structure, choices: c }), starter.id).toEqual([]);
    }
  });

  it('has en / uk texts in Cyrillic without question marks, and no word of another language', () => {
    for (const starter of cs.starters ?? []) {
      const uk = `${starter.title.uk} ${starter.summary.uk}`;
      expect(uk, starter.id).toMatch(/[\u0400-\u04ff]/);
      // A Ukrainian text saved through a non-UTF-8 shell turns into question marks.
      expect(uk, starter.id).not.toMatch(/\?\?/);
      expect(starter.summary.en, starter.id).not.toMatch(/\b(Java|JUnit|Maven|Node\.js|npm|pytest|Cucumber)\b/);
    }
  });

  it('ships free options only: nothing paid, nothing under a restrictive licence, not even an auto-included one', () => {
    for (const starter of cs.starters ?? []) {
      const notFree = resolveStarter(starter).options.map((r) => r.option).filter((o) => o.pricing.model === 'paid' || o.license.restrictive === true);
      expect(notFree.map((o) => o.id), starter.id).toEqual([]);
    }
  });

  it('web-api is exactly the C# defaults (empty steps ignored)', () => {
    const webApi = starterOf('web-api');
    expect(nonEmpty(webApi.choices)).toEqual(nonEmpty(defaultSelection(cs, comboOf(webApi).project).choices));
  });

  it('extended has every default of web-api but the dependency bot, and more', () => {
    const ids = (starter: Starter) => Object.values(starter.choices).flat();
    const extended = ids(starterOf('extended'));
    const base = ids(starterOf('web-api'));
    expect(base.filter((id) => !extended.includes(id))).toEqual(['dependabot']);
    expect(extended).toContain('renovate');
    expect(extended.length).toBeGreaterThan(base.length + 5);
  });

  it('web-infrastructure has Chromium, Firefox and an API client, as in TypeScript and Python (plan Y3)', () => {
    const { choices, summary } = starterOf('web-infrastructure');
    expect(choices['browsers']).toEqual(['chrome', 'firefox']);
    expect(choices['api']).toEqual(['restsharp']);
    for (const text of [summary.en, summary.uk]) {
      for (const name of ['Chromium', 'Firefox', 'RestSharp']) expect(text).toContain(name);
    }
  });

  it('uses active options only; what they auto-include is not deprecated', () => {
    for (const starter of cs.starters ?? []) {
      for (const id of Object.values(starter.choices).flat()) {
        expect(cs.options.find((o) => o.id === id)!.status, `${starter.id} ${id}`).toBe('active');
      }
      for (const r of resolveStarter(starter).options.filter((o) => o.auto)) {
        expect(r.option.status, `${starter.id} ${r.option.id}`).not.toBe('deprecated');
      }
    }
  });

  it('keeps the catalog valid against its schemas and its changelog', async () => {
    expect(validateCatalog(cs, await loadSchemas(CS_DIR))).toEqual([]);
  });
});
