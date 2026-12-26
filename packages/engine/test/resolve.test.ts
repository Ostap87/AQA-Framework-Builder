import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Option, ProjectInfo, Selection } from '../src/types.ts';
import { defaultSelection, evaluate, validateSelection } from '../src/evaluate.ts';
import { activeVariant, pickVariant } from '../src/versions.ts';
import { ResolveError, resolve } from '../src/resolve.ts';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';

const project: ProjectInfo = {
  name: 'Demo',
  artifactId: 'demo',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'demo',
  environments: ['dev'],
  includeExamples: true,
};

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
});

function sel(runner: string, extra: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, runner: [runner], ...extra } };
}

const find = (r: ReturnType<typeof resolve>, id: string) => r.options.find((o) => o.option.id === id);

describe('activeVariant (R-J670)', () => {
  const artifact = (over: object) => ({ groupId: 'g', artifactId: 'a', version: '1', managedOnly: true, ...over });
  const variant = (...artifacts: ReturnType<typeof artifact>[]) => ({ label: 'current' as const, version: '1', artifacts });
  const kept = (over: object, ...ids: string[]) => activeVariant(variant(artifact(over)), new Set(ids)).artifacts.length;

  it('keeps an artifact whose conditions hold', () => {
    expect(kept({ ifSelected: ['x', 'y'] }, 'y')).toBe(1);
    expect(kept({ ifSelected: ['x', 'y'] }, 'z')).toBe(0);
    expect(kept({ unlessSelected: ['x', 'y'] }, 'z')).toBe(1);
    expect(kept({ unlessSelected: ['x', 'y'] }, 'y')).toBe(0);
  });

  it('returns the same object when nothing is left out', () => {
    const v = variant(artifact({}));
    expect(activeVariant(v, new Set())).toBe(v);
  });
});

describe('resolve', () => {
  it('allure with testng picks the allure-testng variant', () => {
    const r = resolve(catalog, sel('testng', { reports: ['allure'] }));
    expect(find(r, 'allure')?.variant.artifacts.some((a) => a.artifactId === 'allure-testng')).toBe(true);
    expect(r.runner).toBe('testng');
  });

  it('allure with junit6 picks the allure-jupiter variant', () => {
    const r = resolve(catalog, sel('junit6', { reports: ['allure'] }));
    expect(find(r, 'allure')?.variant.artifacts.some((a) => a.artifactId === 'allure-jupiter')).toBe(true);
  });

  it('rest-assured: default 6.3.0, newer 7.0.0', () => {
    const s = sel('junit6', { api: ['rest-assured'] });
    expect(find(resolve(catalog, s), 'rest-assured')?.variant.version).toBe('6.3.0');
    expect(find(resolve(catalog, s, { 'rest-assured': 'newer' }), 'rest-assured')?.variant.version).toBe('7.0.0');
  });

  describe('Log4j 2 logging backend', () => {
    const artifactsOf = (r: ReturnType<typeof resolve>, id: string) => find(r, id)?.variant.artifacts ?? [];

    it('log4j2 imports log4j-bom 2.26.1 and adds the SLF4J 2 bridge and log4j-core without versions', () => {
      const r = resolve(catalog, sel('junit6', { logging: ['log4j2'] }));
      expect(find(r, 'log4j2')?.variant.version).toBe('2.26.1');
      const arts = artifactsOf(r, 'log4j2');
      expect(arts.find((a) => a.artifactId === 'log4j-bom')).toMatchObject({ groupId: 'org.apache.logging.log4j', scope: 'import', type: 'pom' });
      for (const id of ['log4j-slf4j2-impl', 'log4j-core']) {
        const a = arts.find((x) => x.artifactId === id);
        expect(a).toMatchObject({ groupId: 'org.apache.logging.log4j', scope: 'compile' });
        expect(a?.version).toBeUndefined();
      }
      expect(arts.find((a) => a.artifactId === 'slf4j-api')).toMatchObject({ groupId: 'org.slf4j', version: '2.0.20' });
      expect(arts.some((a) => a.artifactId === 'logback-classic')).toBe(false);
    });

    it('the previous variant is the 2.25.6 LTS line', () => {
      const r = resolve(catalog, sel('junit6', { logging: ['log4j2'] }), { log4j2: 'previous' });
      expect(find(r, 'log4j2')?.variant.version).toBe('2.25.6');
    });

    it('log4j2 and slf4j-logback cannot both be selected (single-select step)', () => {
      const problems = validateSelection(catalog, sel('junit6', { logging: ['log4j2', 'slf4j-logback'] }));
      expect(problems.length).toBeGreaterThan(0);
    });
  });

  it('auto-includes aspectj for allure and jackson2 for rest-assured', () => {
    const r = resolve(catalog, sel('junit6', { reports: ['allure'], api: ['rest-assured'] }));
    expect(find(r, 'aspectj')?.auto).toBe(true);
    expect(find(r, 'jackson2')?.auto).toBe(true);
    expect(find(r, 'allure')?.auto).toBe(false);
  });

  describe('JSON libraries', () => {
    it('Gson replaces the automatic Jackson 2', () => {
      const r = resolve(catalog, sel('junit6', { api: ['rest-assured', 'gson'] }));
      expect(find(r, 'gson')?.auto).toBe(false);
      expect(find(r, 'jackson2')).toBeUndefined();
      expect(find(r, 'jackson3')).toBeUndefined();
    });

    it('Jackson 3 replaces the automatic Jackson 2', () => {
      const r = resolve(catalog, sel('junit6', { api: ['rest-assured', 'jackson3'] }));
      expect(find(r, 'jackson3')?.variant.version).toBe('3.1.9');
      expect(find(r, 'jackson2')).toBeUndefined();
    });

    it('REST Assured 5.5.7 has no Jackson 3, so Jackson 3 keeps the current variant even when previous is preferred', () => {
      const s = sel('junit6', { api: ['rest-assured', 'jackson3'] });
      expect(find(resolve(catalog, s, { 'rest-assured': 'previous' }), 'rest-assured')?.variant.version).toBe('6.3.0');
      const withGson = sel('junit6', { api: ['rest-assured', 'gson'] });
      expect(find(resolve(catalog, withGson, { 'rest-assured': 'previous' }), 'rest-assured')?.variant.version).toBe('5.5.7');
      const withJackson2 = sel('junit6', { api: ['rest-assured'] });
      expect(find(resolve(catalog, withJackson2, { 'rest-assured': 'previous' }), 'rest-assured')?.variant.version).toBe('5.5.7');
    });

    it('every REST Assured variant imports rest-assured-bom with its own version', () => {
      const ra = catalog.options.find((o) => o.id === 'rest-assured')!;
      expect(ra.versions.map((v) => v.version)).toEqual(['6.3.0', '7.0.0', '5.5.7']);
      for (const v of ra.versions) {
        const bom = v.artifacts.find((a) => a.artifactId === 'rest-assured-bom');
        expect(bom, v.version).toMatchObject({ groupId: 'io.rest-assured', scope: 'import', type: 'pom' });
        expect(bom?.version, v.version).toBeUndefined();
      }
    });

    it('Jackson 2 together with Gson or Jackson 3 is a selection error; Jackson 3 with Gson too', () => {
      const issues = (api: string[]) =>
        validateSelection(catalog, sel('junit6', { api })).filter((i) => i.code === 'SELECTED_DISABLED');
      expect(issues(['rest-assured', 'jackson2', 'gson']).map((i) => i.optionId)).toContain('jackson2');
      expect(issues(['rest-assured', 'jackson2', 'jackson3']).map((i) => i.optionId)).toContain('jackson2');
      expect(issues(['rest-assured', 'jackson3', 'gson']).map((i) => i.optionId).sort()).toEqual(['gson', 'jackson3']);
      expect(issues(['rest-assured', 'jackson2'])).toEqual([]);
      expect(issues(['rest-assured', 'jackson3'])).toEqual([]);
    });

    it('Gson is deprecated (maintenance mode); the others are active', () => {
      const states = evaluate(catalog, sel('junit6', { api: ['rest-assured'] }));
      expect(states['gson']?.state).toBe('enabled');
      const gson = catalog.options.find((o) => o.id === 'gson')!;
      expect(gson.status).toBe('deprecated');
      expect(gson.deprecatedNote?.en).toBe('In maintenance mode: bugs are fixed, large new features are not planned.');
      expect(gson.deprecatedNote?.uk).toBe('У режимі підтримки: помилки виправляють, великих нових можливостей не планують.');
      expect(catalog.options.find((o) => o.id === 'jackson3')!.status).toBe('active');
    });
  });

  describe('HTTP clients (java-httpclient, okhttp, retrofit)', () => {
    const artifactIds = (r: ReturnType<typeof resolve>, id: string) => find(r, id)?.variant.artifacts.map((a) => a.artifactId);

    it('Jackson 2 is auto-included with each client; Gson or Jackson 3 replaces it', () => {
      for (const client of ['java-httpclient', 'okhttp', 'retrofit']) {
        expect(find(resolve(catalog, sel('junit6', { api: [client] })), 'jackson2')?.auto, client).toBe(true);
      }
      expect(find(resolve(catalog, sel('junit6', { api: ['okhttp', 'gson'] })), 'jackson2')).toBeUndefined();
      expect(find(resolve(catalog, sel('junit6', { api: ['java-httpclient', 'jackson3'] })), 'jackson2')).toBeUndefined();
    });

    it('java-httpclient is the JDK client: version JDK, only WireMock as artifact', () => {
      const r = resolve(catalog, sel('junit6', { api: ['java-httpclient'] }));
      expect(find(r, 'java-httpclient')?.variant.version).toBe('JDK');
      expect(artifactIds(r, 'java-httpclient')).toEqual(['wiremock-standalone']);
    });

    it('okhttp is 4.12.0 (the 4.x line Retrofit uses)', () => {
      const r = resolve(catalog, sel('junit6', { api: ['okhttp'] }));
      expect(find(r, 'okhttp')?.variant.version).toBe('4.12.0');
      expect(artifactIds(r, 'okhttp')).toEqual(expect.arrayContaining(['okhttp', 'wiremock-standalone']));
    });

    it('retrofit with Gson uses converter-gson, with Jackson 2 converter-jackson', () => {
      const gson = resolve(catalog, sel('junit6', { api: ['retrofit', 'gson'] }));
      expect(find(gson, 'retrofit')?.variant.version).toBe('3.0.0');
      expect(artifactIds(gson, 'retrofit')).toContain('converter-gson');
      expect(artifactIds(gson, 'retrofit')).not.toContain('converter-jackson');
      const jackson = resolve(catalog, sel('junit6', { api: ['retrofit'] }));
      expect(artifactIds(jackson, 'retrofit')).toContain('converter-jackson');
      expect(artifactIds(jackson, 'retrofit')).not.toContain('converter-gson');
      const previous = resolve(catalog, sel('junit6', { api: ['retrofit', 'gson'] }), { retrofit: 'previous' });
      expect(find(previous, 'retrofit')?.variant.version).toBe('2.12.0');
      expect(artifactIds(previous, 'retrofit')).toContain('converter-gson');
    });

    it('retrofit with Jackson 3 is disabled (no Jackson 3 converter), with alternatives', () => {
      const states = evaluate(catalog, sel('junit6', { api: ['retrofit', 'jackson3'] }));
      const state = states['retrofit'];
      expect(state?.state).toBe('disabled');
      if (state?.state !== 'disabled') return;
      expect(state.reasons).toHaveLength(1);
      expect(state.reasons[0]).toMatchObject({ fixStep: 'api', alternatives: ['okhttp', 'java-httpclient', 'rest-assured'] });
      expect(state.reasons[0]?.reason.en.length).toBeGreaterThan(10);
      expect(state.reasons[0]?.reason.uk.length).toBeGreaterThan(10);
      expect(states['okhttp']?.state).toBe('enabled');
      expect(
        validateSelection(catalog, sel('junit6', { api: ['retrofit', 'jackson3'] })).map((i) => [i.code, i.optionId]),
      ).toContainEqual(['SELECTED_DISABLED', 'retrofit']);
    });

    it('every client is a full-depth API option', () => {
      for (const id of ['java-httpclient', 'okhttp', 'retrofit']) {
        const o = catalog.options.find((x) => x.id === id)!;
        expect(o, id).toMatchObject({ step: 'api', depth: 'full', module: 'api' });
        expect(o.templates, id).toEqual(['api-common', `api-${id === 'java-httpclient' ? 'httpclient' : id}`]);
      }
    });
  });

  describe('playwright-api (Playwright APIRequestContext)', () => {
    it('is disabled without Playwright: reason names Playwright, fixStep web, alternatives', () => {
      const states = evaluate(catalog, sel('junit6', { web: [], api: ['playwright-api'] }));
      const state = states['playwright-api'];
      expect(state?.state).toBe('disabled');
      if (state?.state !== 'disabled') return;
      expect(state.reasons).toHaveLength(1);
      expect(state.reasons[0]).toMatchObject({ fixStep: 'web', alternatives: ['java-httpclient', 'rest-assured'] });
      expect(state.reasons[0]?.reason.en).toContain('Playwright');
      expect(state.reasons[0]?.reason.uk).toContain('Playwright');
      expect(
        validateSelection(catalog, sel('junit6', { web: [], api: ['playwright-api'] })).map((i) => [i.code, i.optionId]),
      ).toContainEqual(['SELECTED_DISABLED', 'playwright-api']);
    });

    it('is enabled next to Playwright and takes the version from the playwright option (bomManaged)', () => {
      const states = evaluate(catalog, sel('junit6', { web: ['playwright'], api: ['playwright-api'] }));
      expect(states['playwright-api']?.state).toBe('enabled');
      const r = resolve(catalog, sel('junit6', { web: ['playwright'], api: ['playwright-api'] }, 'multi'));
      const api = find(r, 'playwright-api')!;
      expect(api.variant.version).toBe('1.66.0');
      expect(api.variant.artifacts.find((a) => a.artifactId === 'playwright')).toMatchObject({
        groupId: 'com.microsoft.playwright',
        bomManaged: true,
      });
      expect(find(r, 'playwright')?.variant.version).toBe('1.66.0');
    });

    it('auto-includes Jackson 2 unless Jackson 3 or Gson is chosen, and ships WireMock', () => {
      const web = { web: ['playwright'] };
      expect(find(resolve(catalog, sel('junit6', { ...web, api: ['playwright-api'] })), 'jackson2')?.auto).toBe(true);
      expect(find(resolve(catalog, sel('junit6', { ...web, api: ['playwright-api', 'gson'] })), 'jackson2')).toBeUndefined();
      const r = resolve(catalog, sel('junit6', { ...web, api: ['playwright-api'] }));
      expect(find(r, 'playwright-api')?.variant.artifacts.map((a) => a.artifactId)).toContain('wiremock-standalone');
    });

    it('is a full-depth API option with the api-common and api-playwright templates', () => {
      const o = catalog.options.find((x) => x.id === 'playwright-api')!;
      expect(o).toMatchObject({ step: 'api', depth: 'full', module: 'api' });
      expect(o.templates).toEqual(['api-common', 'api-playwright']);
    });
  });

  describe('Karate', () => {
    const karate = (runner: string, extra: Record<string, string[]> = {}) =>
      evaluate(catalog, sel(runner, { build: ['java-21'], api: ['karate'], data: [], ...extra }))['karate'];
    const disabledReasons = (state: ReturnType<typeof karate>) => {
      expect(state?.state).toBe('disabled');
      if (state?.state !== 'disabled') throw new Error('unreachable');
      return state.reasons;
    };

    it('is enabled with JUnit 6 and Java 21', () => {
      expect(karate('junit6')?.state).toBe('enabled');
      expect(evaluate(catalog, sel('junit6', { build: ['java-25'], api: ['karate'] }))['karate']?.state).toBe('enabled');
    });

    it('is disabled with TestNG, with the runner fix step', () => {
      const reasons = disabledReasons(karate('testng'));
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'runner' });
      expect(reasons[0]?.reason.en).toMatch(/JUnit 6 only/);
      expect(reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    });

    it('is disabled with JUnit 5, with the runner fix step', () => {
      const reasons = disabledReasons(karate('junit5'));
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'runner' });
    });

    it('is disabled with Java 17, with the build fix step', () => {
      const reasons = disabledReasons(
        evaluate(catalog, sel('junit6', { build: ['java-17'], api: ['karate'] }))['karate'],
      );
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'build' });
      expect(reasons[0]?.reason.en).toMatch(/Java 21 or newer/);
      expect(reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    });

    it('is disabled with Cucumber, with the approach fix step', () => {
      const reasons = disabledReasons(karate('junit6', { approach: ['cucumber'] }));
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'approach' });
      expect(reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    });

    it('is disabled with Serenity, with the approach fix step', () => {
      const reasons = disabledReasons(karate('junit6', { web: ['selenium'], approach: ['serenity'] }));
      expect(reasons.map((r) => r.fixStep)).toContain('approach');
    });

    it('resolves to 2.1.4 with karate-junit6 and WireMock, and auto-includes no JSON library', () => {
      const r = resolve(catalog, sel('junit6', { build: ['java-21'], api: ['karate'], data: [] }));
      const k = find(r, 'karate');
      expect(k?.variant.version).toBe('2.1.4');
      expect(k?.variant.artifacts.map((a) => [a.groupId, a.artifactId, a.scope])).toEqual(
        expect.arrayContaining([
          ['io.karatelabs', 'karate-junit6', 'test'],
          ['org.wiremock', 'wiremock-standalone', 'compile'],
        ]),
      );
      for (const id of ['jackson2', 'jackson3', 'gson']) expect(find(r, id), id).toBeUndefined();
    });

    it('is a full-depth freemium API option with the api-common and api-karate templates', () => {
      const o = catalog.options.find((x) => x.id === 'karate')!;
      expect(o).toMatchObject({ step: 'api', depth: 'full', module: 'api', pricing: { model: 'freemium' } });
      expect(o.license.spdx).toBe('MIT');
      expect(o.templates).toEqual(['api-common', 'api-karate']);
    });
  });

  describe('API extras (JSON Schema Validator, JsonUnit, Pact JVM)', () => {
    const state = (id: string, runner: string, api: string[], extra: Record<string, string[]> = {}) =>
      evaluate(catalog, sel(runner, { build: ['java-21'], api, data: [], ...extra }))[id];
    const reasonsOf = (s: ReturnType<typeof state>) => {
      expect(s?.state).toBe('disabled');
      if (s?.state !== 'disabled') throw new Error('unreachable');
      return s.reasons;
    };

    it('json-schema-validator is disabled without REST Assured (fixStep api) and enabled with it', () => {
      const reasons = reasonsOf(state('json-schema-validator', 'junit5', ['okhttp']));
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'api' });
      expect(reasons[0]?.reason.en).toContain('REST Assured');
      expect(reasons[0]?.reason.uk).toContain('REST Assured');
      expect(state('json-schema-validator', 'junit5', ['rest-assured'])?.state).toBe('enabled');
    });

    it('json-schema-validator is a bomManaged test artifact that follows the REST Assured BOM', () => {
      const r = resolve(catalog, sel('junit5', { api: ['rest-assured', 'json-schema-validator'] }));
      const v = find(r, 'json-schema-validator')!;
      expect(v.variant.artifacts).toEqual([
        { groupId: 'io.rest-assured', artifactId: 'json-schema-validator', scope: 'test', bomManaged: true },
      ]);
      expect(v.option).toMatchObject({ depth: 'wired', module: 'tests-api', templates: ['api-json-schema'] });
    });

    it('jsonunit is disabled when no JSON library is present (Karate only), fixStep api', () => {
      const reasons = reasonsOf(state('jsonunit', 'junit6', ['karate']));
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatchObject({ fixStep: 'api' });
      expect(reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    });

    it('jsonunit is enabled with an auto-included Jackson 2, with Jackson 3 and with Gson', () => {
      expect(state('jsonunit', 'junit5', ['java-httpclient'])?.state).toBe('enabled');
      expect(state('jsonunit', 'junit5', ['java-httpclient', 'jackson3'])?.state).toBe('enabled');
      expect(state('jsonunit', 'junit5', ['okhttp', 'gson'])?.state).toBe('enabled');
      const r = resolve(catalog, sel('junit5', { api: ['java-httpclient', 'jsonunit'] }));
      expect(find(r, 'jsonunit')?.variant.version).toBe('6.4.1');
      expect(find(r, 'jsonunit')?.variant.artifacts.map((a) => [a.groupId, a.artifactId, a.scope])).toEqual([
        ['net.javacrumbs.json-unit', 'json-unit-assertj', 'test'],
      ]);
      expect(find(r, 'jsonunit')?.option).toMatchObject({ depth: 'dependency', module: 'tests-api' });
    });

    it('pact is disabled with JUnit 6 and with TestNG (fixStep runner) and enabled with JUnit 5', () => {
      for (const runner of ['junit6', 'testng']) {
        const reasons = reasonsOf(state('pact', runner, ['java-httpclient']));
        expect(reasons, runner).toHaveLength(1);
        expect(reasons[0], runner).toMatchObject({ fixStep: 'runner' });
        expect(reasons[0]?.reason.en).toMatch(/JUnit 5 only/);
        expect(reasons[0]?.reason.uk.length).toBeGreaterThan(10);
      }
      expect(state('pact', 'junit5', ['java-httpclient'])?.state).toBe('enabled');
    });

    it('pact resolves to 4.7.7 with the consumer junit5 test artifact', () => {
      const r = resolve(catalog, sel('junit5', { api: ['java-httpclient', 'pact'] }));
      const p = find(r, 'pact')!;
      expect(p.variant.version).toBe('4.7.7');
      expect(p.variant.artifacts.find((a) => a.artifactId === 'junit5')).toMatchObject({
        groupId: 'au.com.dius.pact.consumer',
        scope: 'test',
      });
      expect(p.option).toMatchObject({ depth: 'wired', module: 'tests-api', templates: ['api-pact'] });
    });
  });

  describe('approach step (BDD)', () => {
    const ids = (r: ReturnType<typeof resolve>, id: string) => find(r, id)?.variant.artifacts.map((a) => a.artifactId);

    it('defaults to classic', () => {
      expect(find(resolve(catalog, sel('junit6')), 'classic')?.variant.artifacts).toEqual([]);
    });

    it('cucumber with junit6 is 8.1.0 on the JUnit Platform engine', () => {
      const r = resolve(catalog, sel('junit6', { approach: ['cucumber'] }));
      expect(find(r, 'cucumber')?.variant.version).toBe('8.1.0');
      expect(ids(r, 'cucumber')).toEqual([
        'cucumber-bom', 'cucumber-java', 'cucumber-junit-platform-engine', 'junit-platform-suite',
        // Cucumber 8 needs a JSON library for its html and json reports.
        'jackson-bom', 'jackson-datatype-jdk8',
      ]);
    });

    it('cucumber with junit5 is 7.34.9', () => {
      const r = resolve(catalog, sel('junit5', { approach: ['cucumber'] }));
      expect(find(r, 'cucumber')?.variant.version).toBe('7.34.9');
      expect(ids(r, 'cucumber')).toContain('cucumber-junit-platform-engine');
    });

    it('cucumber with testng is 8.1.0 on cucumber-testng and is enabled with one warning', () => {
      const s = sel('testng', { approach: ['cucumber'] });
      const r = resolve(catalog, s);
      expect(find(r, 'cucumber')?.variant.version).toBe('8.1.0');
      expect(ids(r, 'cucumber')).toContain('cucumber-testng');
      expect(ids(r, 'cucumber')).not.toContain('cucumber-junit-platform-engine');
      const state = evaluate(catalog, s)['cucumber'];
      expect(state?.state).toBe('enabled');
      if (state?.state !== 'enabled') throw new Error('unreachable');
      expect(state.warnings).toHaveLength(1);
      expect(state.warnings[0]?.en).toMatch(/deprecated for removal/);
    });

    it('serenity: 5.4.2 with junit6, with its Cucumber line and the JUnit Platform engine', () => {
      const r = resolve(catalog, sel('junit6', { web: ['selenium'], approach: ['serenity'] }));
      expect(find(r, 'serenity')?.variant.version).toBe('5.4.2');
      expect(ids(r, 'serenity')).toEqual([
        'cucumber-bom',
        'jackson-bom',
        'serenity-core',
        'serenity-junit5',
        'serenity-cucumber',
        'cucumber-junit-platform-engine',
        'junit-platform-suite',
        'jsoup',
      ]);
    });

    it('serenity is disabled with testng and with junit5 (fix: runner, alternative cucumber)', () => {
      for (const runner of ['testng', 'junit5']) {
        const state = evaluate(catalog, sel(runner, { web: ['selenium'] }))['serenity'];
        expect(state?.state, runner).toBe('disabled');
        if (state?.state !== 'disabled') throw new Error('unreachable');
        expect(state.reasons.length, runner).toBeGreaterThan(0);
        for (const reason of state.reasons) {
          expect(reason, runner).toMatchObject({ fixStep: 'runner', alternatives: ['cucumber'] });
        }
      }
      // One card, one reason per runner: TestNG used to get the requiresAnyOf and a separate conflictsWith reason.
      const testng = evaluate(catalog, sel('testng', { web: ['selenium'] }))['serenity'];
      if (testng?.state !== 'disabled') throw new Error('unreachable');
      expect(testng.reasons).toHaveLength(1);
      const junit5 = evaluate(catalog, sel('junit5', { web: ['selenium'] }))['serenity'];
      if (junit5?.state !== 'disabled') throw new Error('unreachable');
      expect(junit5.reasons.map((r) => r.reason.en)).toEqual([expect.stringMatching(/Serenity 5 requires JUnit 6/)]);
    });

    it('serenity is disabled with playwright (fix: web, alternative cucumber)', () => {
      const state = evaluate(catalog, sel('junit6', { web: ['playwright'] }))['serenity'];
      expect(state).toMatchObject({ state: 'disabled', reasons: [{ fixStep: 'web', alternatives: ['cucumber'] }] });
      expect(evaluate(catalog, sel('junit6', { web: ['selenium'] }))['serenity']?.state).toBe('enabled');
    });

    it('allure-cucumber is auto-included only with both Allure and Cucumber, matching the runner line', () => {
      const adapter = (runner: string, approach: string, reports: string[]) =>
        find(resolve(catalog, sel(runner, { approach: [approach], reports })), 'allure-cucumber');
      const six = adapter('junit6', 'cucumber', ['allure']);
      expect(six?.auto).toBe(true);
      expect([six?.variant.version, six?.variant.artifacts.map((a) => a.artifactId)]).toEqual(['3.1.1', ['allure-cucumber8-jvm']]);
      expect(adapter('testng', 'cucumber', ['allure'])?.variant.artifacts[0]?.artifactId).toBe('allure-cucumber8-jvm');
      const five = adapter('junit5', 'cucumber', ['allure']);
      expect([five?.variant.version, five?.variant.artifacts.map((a) => a.artifactId)]).toEqual(['2.35.6', ['allure-cucumber7-jvm']]);
      expect(adapter('junit6', 'classic', ['allure'])).toBeUndefined();
      expect(adapter('junit6', 'cucumber', [])).toBeUndefined();
    });

    it('switching the runner moves cucumber and allure to the matching lines', () => {
      const pick = (runner: string) => {
        const r = resolve(catalog, sel(runner, { approach: ['cucumber'], reports: ['allure'] }));
        return [find(r, 'cucumber')?.variant.version, find(r, 'allure')?.variant.version];
      };
      expect(pick('junit6')).toEqual(['8.1.0', '3.1.1']);
      expect(pick('junit5')).toEqual(['7.34.9', '2.35.6']);
    });
  });

  it('invalid selection throws ResolveError carrying issues', () => {
    const s = sel('junit6');
    s.choices.runner = [];
    try {
      resolve(catalog, s);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ResolveError);
      expect((e as ResolveError).issues[0]?.code).toBe('REQUIRED_STEP_EMPTY');
    }
  });

  it('defaults resolve to java 21 with a module tree', () => {
    const r = resolve(catalog, defaultSelection(catalog, project));
    expect(r.javaVersion).toBe(21);
    expect(r.catalogVersion).toBe(catalog.catalogVersion);
    expect(r.modules.name).toBe('demo');
  });

  it('works with structure multi', () => {
    const r = resolve(catalog, sel('junit6', { web: ['playwright'] }, 'multi'));
    expect(r.modules.packaging).toBe('pom');
  });

  describe('Database step: JDBC, HikariCP and relational drivers', () => {
    it('a driver without an access library is disabled, with the reason and fix step', () => {
      const states = evaluate(catalog, sel('junit6', { db: ['postgresql'] }));
      const state = states['postgresql'];
      expect(state?.state).toBe('disabled');
      if (state?.state !== 'disabled') return;
      expect(state.reasons).toHaveLength(1);
      expect(state.reasons[0]).toMatchObject({ fixStep: 'db' });
      expect(state.reasons[0]?.reason.en).toBe('A JDBC driver needs a database access library.');
      expect(state.reasons[0]?.reason.uk).toBe('JDBC-драйверу потрібна бібліотека доступу до БД.');
      expect(states['jdbc']?.state).toBe('enabled');
    });

    it('every relational driver is disabled without an access library', () => {
      const states = evaluate(catalog, sel('junit6', { db: [] }));
      for (const id of ['postgresql', 'mysql', 'mariadb', 'oracle', 'mssql', 'sqlite', 'h2']) {
        expect(states[id]?.state, id).toBe('disabled');
      }
    });

    it('jdbc auto-includes postgresql, h2 and hikaricp', () => {
      const r = resolve(catalog, sel('junit6', { db: ['jdbc'] }));
      for (const id of ['postgresql', 'h2', 'hikaricp']) expect(find(r, id)?.auto, id).toBe(true);
      expect(find(r, 'jdbc')?.auto).toBe(false);
      expect(find(r, 'h2')?.variant.version).toBe('2.4.240');
      expect(find(r, 'hikaricp')?.variant.version).toBe('7.1.0');
    });

    it('jdbc with mysql does not add postgresql, but still adds the h2 demo database', () => {
      const r = resolve(catalog, sel('junit6', { db: ['jdbc', 'mysql'] }));
      expect(find(r, 'postgresql')).toBeUndefined();
      expect(find(r, 'mysql')?.variant.version).toBe('26.10.0');
      expect(find(r, 'h2')?.auto).toBe(true);
    });

    it.each(['jdbc', 'spring-jdbc', 'jdbi', 'mybatis', 'hibernate'])('%s with an explicit h2 does not add postgresql', (access) => {
      const r = resolve(catalog, sel('junit6', { db: [access, 'h2'] }));
      expect(find(r, 'postgresql')).toBeUndefined();
      expect(find(r, 'h2')?.auto).toBe(false);
    });

    it.each(['mariadb', 'oracle', 'mssql', 'sqlite'])('jdbc with %s does not add postgresql', (driver) => {
      const r = resolve(catalog, sel('junit6', { db: ['jdbc', driver] }));
      expect(find(r, 'postgresql')).toBeUndefined();
      expect(find(r, driver)?.auto).toBe(false);
    });

    it('hikaricp is hidden and no database option is a default', () => {
      const states = evaluate(catalog, sel('junit6', { db: [] }));
      expect(states['hikaricp']?.state).toBe('hidden');
      expect(defaultSelection(catalog, project).choices['db'] ?? []).toEqual([]);
    });

    it('mysql and oracle are marked restrictive with the agreed SPDX expressions', () => {
      const get = (id: string) => catalog.options.find((o) => o.id === id);
      expect(get('mysql')?.license).toMatchObject({
        spdx: 'GPL-2.0-only WITH Universal-FOSS-exception-1.0',
        restrictive: true,
      });
      expect(get('oracle')?.license).toMatchObject({ spdx: 'LicenseRef-Oracle-Free-Distribution-Hosting-Use', restrictive: true });
      // QA I-3: the terms of META-INF/license.txt that limit a user beyond "free to use".
      const note = get('oracle')?.license?.note;
      for (const clause of ['nontransferable', 'economic sanctions', 'Oracle license agreement']) expect(note?.en).toContain(clause);
      for (const clause of ['непередавана', 'економічні санкції', 'ліцензійною угодою з Oracle']) expect(note?.uk).toContain(clause);
    });
  });
});

describe('configuration file layers', () => {
  const issues = (config: string[]) =>
    validateSelection(catalog, sel('junit6', { config })).filter((i) => i.code === 'SELECTED_DISABLED');

  it('typesafe-config, smallrye-config and owner conflict pairwise', () => {
    const layers = ['typesafe-config', 'smallrye-config', 'owner'];
    for (const a of layers) {
      for (const b of layers.filter((x) => x !== a)) {
        expect(issues([a, b]).map((i) => i.optionId), `${a} + ${b}`).toContain(a);
      }
      expect(issues([a]), a).toEqual([]);
      expect(issues([a, 'dotenv']), `${a} + dotenv`).toEqual([]);
    }
  });

  it('every conflict reason is given in en and uk and points to the config step', () => {
    const states = evaluate(catalog, sel('junit6', { config: ['owner'] }));
    for (const id of ['typesafe-config', 'smallrye-config']) {
      const state = states[id];
      expect(state?.state, id).toBe('disabled');
      if (state?.state !== 'disabled') throw new Error('unreachable');
      expect(state.reasons[0]).toMatchObject({ fixStep: 'config' });
      expect(state.reasons[0]?.reason.en.length).toBeGreaterThan(10);
      expect(state.reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    }
  });

  it('dotenv is a default; the three file layers are not', () => {
    expect(defaultSelection(catalog, project).choices['config']).toEqual(['dotenv']);
  });

  it('owner is deprecated with the warning note in en and uk', () => {
    const owner = catalog.options.find((o) => o.id === 'owner')!;
    expect(owner.status).toBe('deprecated');
    expect(owner.deprecatedNote?.en.length).toBeGreaterThan(10);
    expect(owner.deprecatedNote?.uk.length).toBeGreaterThan(10);
  });
});

describe('dependency injection containers (classic projects)', () => {
  const stateOf = (id: string, runner: string, extra: Record<string, string[]> = {}) =>
    evaluate(catalog, sel(runner, extra))[id];
  const disabledReasons = (id: string, runner: string, extra: Record<string, string[]> = {}) => {
    const state = stateOf(id, runner, extra);
    if (state?.state !== 'disabled') throw new Error(`${id} is ${state?.state}, expected disabled`);
    return state.reasons;
  };
  const disabledIssues = (config: string[], extra: Record<string, string[]> = {}) =>
    validateSelection(catalog, sel('junit6', { config, ...extra })).filter((i) => i.code === 'SELECTED_DISABLED');

  it('spring-di needs JUnit 6 or TestNG: with JUnit 5 it is disabled, fixStep runner, alternative guice', () => {
    const [reason] = disabledReasons('spring-di', 'junit5');
    expect(reason).toMatchObject({ fixStep: 'runner', alternatives: ['guice'] });
    expect(reason?.reason.en).toContain('JUnit 6');
    expect(reason?.reason.uk.length).toBeGreaterThan(10);
    expect(stateOf('spring-di', 'junit6')?.state).toBe('enabled');
    expect(stateOf('spring-di', 'testng')?.state).toBe('enabled');
  });

  it('spring-di resolves to Spring 7.1.0: spring-context compile, spring-test test, in step with spring-jdbc', () => {
    const r = resolve(catalog, sel('junit6', { config: ['spring-di'], db: ['spring-jdbc'] }));
    const spring = find(r, 'spring-di')!;
    expect(spring.variant.version).toBe('7.1.0');
    const artifacts = spring.variant.artifacts.map((a) => `${a.artifactId}:${a.scope}`);
    expect(artifacts).toEqual(expect.arrayContaining(['spring-context:compile', 'spring-test:test']));
    expect(find(r, 'spring-jdbc')?.variant.version).toBe('7.1.0');
  });

  it('serenity disables spring-di and guice (R-P4)', () => {
    for (const id of ['spring-di', 'guice']) {
      const [reason] = disabledReasons(id, 'junit6', { approach: ['serenity'], config: [id] });
      expect(reason?.fixStep, id).toBe('approach');
      expect(reason?.reason.en).toContain('PicoContainer');
      expect(reason?.reason.uk.length).toBeGreaterThan(10);
    }
  });

  it('spring-di and guice conflict with each other, and each works alone', () => {
    expect(disabledIssues(['spring-di', 'guice']).map((i) => i.optionId).sort()).toEqual(['guice', 'spring-di']);
    for (const id of ['spring-di', 'guice']) {
      expect(disabledIssues([id]), id).toEqual([]);
      const [reason] = disabledReasons(id, 'junit6', { config: ['spring-di', 'guice'] });
      expect(reason).toMatchObject({ fixStep: 'config' });
    }
  });

  it('guice is deprecated with the warning note in en and uk and states the release date', () => {
    const guice = catalog.options.find((o) => o.id === 'guice')!;
    expect(guice.status).toBe('deprecated');
    expect(guice.deprecatedNote?.en.startsWith('⚠')).toBe(true);
    expect(guice.deprecatedNote?.uk.startsWith('⚠')).toBe(true);
    expect(guice.details.en).toContain('2023-05-12');
    expect(guice.details.uk).toContain('2023-05-12');
    expect(guice.versions[0]?.version).toBe('7.0.0');
  });

  it('neither container is a default', () => {
    expect(defaultSelection(catalog, project).choices['config']).toEqual(['dotenv']);
  });

  it('guice pins guava on 33.8.0-jre (Selenium brings it; Guice alone would bring 31.0.1-jre), managedOnly', () => {
    const r = resolve(catalog, sel('junit6', { config: ['guice'], web: ['selenium'] }));
    expect(find(r, 'guice')?.variant.version).toBe('7.0.0');
    const guava = find(r, 'guice')?.variant.artifacts.find((a) => a.artifactId === 'guava');
    expect(guava).toMatchObject({ version: '33.8.0-jre', managedOnly: true });
  });

  it('every guava pin in the catalog has the same version', () => {
    const versions = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) => v.artifacts.filter((a) => a.artifactId === 'guava' && a.managedOnly).map((a) => a.version)),
    );
    expect(versions.length).toBeGreaterThanOrEqual(2);
    expect(new Set(versions).size).toBe(1);
  });

  it('every commons-logging pin in the catalog has the same version', () => {
    const versions = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) => v.artifacts.filter((a) => a.artifactId === 'commons-logging' && a.managedOnly).map((a) => a.version)),
    );
    expect(versions.length).toBeGreaterThanOrEqual(2);
    expect(new Set(versions).size).toBe(1);
  });
});

describe('dependency injection for BDD (PicoContainer, cucumber-spring, cucumber-guice)', () => {
  const ids = (r: ReturnType<typeof resolve>) => r.options.map((o) => o.option.id);

  it('cucumber alone auto-includes picocontainer and the hidden cucumber-picocontainer', () => {
    const r = resolve(catalog, sel('junit6', { approach: ['cucumber'] }));
    expect(find(r, 'picocontainer')?.auto).toBe(true);
    expect(find(r, 'cucumber-picocontainer')?.auto).toBe(true);
    expect(find(r, 'cucumber-picocontainer')?.variant.version).toBe('8.1.0');
    expect(ids(r)).not.toContain('cucumber-spring');
    expect(ids(r)).not.toContain('cucumber-guice');
  });

  it('cucumber-picocontainer follows the Cucumber line (7.34.9 with JUnit 5, 8.1.0 with TestNG, 8.0.4 with Serenity) and has no version in the POM', () => {
    expect(find(resolve(catalog, sel('junit5', { approach: ['cucumber'] })), 'cucumber-picocontainer')?.variant.version).toBe('7.34.9');
    expect(find(resolve(catalog, sel('testng', { approach: ['cucumber'] })), 'cucumber-picocontainer')?.variant.version).toBe('8.1.0');
    const serenity = resolve(catalog, sel('junit6', { approach: ['serenity'], web: ['selenium'] }));
    expect(find(serenity, 'cucumber-picocontainer')?.variant.version).toBe('8.0.4');
    for (const r of [serenity, resolve(catalog, sel('junit6', { approach: ['cucumber'] }))]) {
      const artifacts = find(r, 'cucumber-picocontainer')!.variant.artifacts;
      expect(artifacts).toHaveLength(1);
      expect(artifacts[0]).toMatchObject({ groupId: 'io.cucumber', artifactId: 'cucumber-picocontainer', bomManaged: true, scope: 'test' });
    }
  });

  it('the picocontainer version follows the Cucumber line', () => {
    expect(find(resolve(catalog, sel('junit6', { approach: ['cucumber'] })), 'picocontainer')?.variant.version).toBe('2.16');
    expect(find(resolve(catalog, sel('junit5', { approach: ['cucumber'] })), 'picocontainer')?.variant.version).toBe('2.15.2');
    expect(find(resolve(catalog, sel('junit6', { approach: ['serenity'], web: ['selenium'] })), 'picocontainer')?.variant.version).toBe('2.16');
  });

  it('serenity auto-includes picocontainer too', () => {
    const r = resolve(catalog, sel('junit6', { approach: ['serenity'], web: ['selenium'] }));
    expect(find(r, 'picocontainer')?.auto).toBe(true);
    expect(find(r, 'cucumber-picocontainer')?.auto).toBe(true);
  });

  it('an explicit picocontainer is selected, not auto, and cucumber-picocontainer still follows it', () => {
    const r = resolve(catalog, sel('junit6', { approach: ['cucumber'], config: ['dotenv', 'picocontainer'] }));
    expect(find(r, 'picocontainer')?.auto).toBe(false);
    expect(find(r, 'cucumber-picocontainer')?.auto).toBe(true);
  });

  it('cucumber + spring-di gives cucumber-spring and no picocontainer', () => {
    const r = resolve(catalog, sel('junit6', { approach: ['cucumber'], config: ['spring-di'] }));
    expect(find(r, 'cucumber-spring')?.auto).toBe(true);
    expect(find(r, 'cucumber-spring')?.variant.version).toBe('8.1.0');
    expect(ids(r)).not.toContain('picocontainer');
    expect(ids(r)).not.toContain('cucumber-picocontainer');
    expect(ids(r)).not.toContain('cucumber-guice');
  });

  it('cucumber + guice gives cucumber-guice on the Cucumber line of the runner, and no picocontainer', () => {
    for (const [runner, version] of [['junit6', '8.1.0'], ['testng', '8.1.0'], ['junit5', '7.34.9']] as const) {
      const r = resolve(catalog, sel(runner, { approach: ['cucumber'], config: ['guice'] }));
      expect(find(r, 'cucumber-guice')?.variant.version, runner).toBe(version);
      expect(ids(r), runner).not.toContain('picocontainer');
      expect(ids(r), runner).not.toContain('cucumber-picocontainer');
    }
  });

  it('spring-di and guice without BDD add no Cucumber module and no picocontainer', () => {
    for (const id of ['spring-di', 'guice']) {
      const r = resolve(catalog, sel('junit6', { approach: ['classic'], config: [id] }));
      expect(ids(r), id).not.toContain('cucumber-spring');
      expect(ids(r), id).not.toContain('cucumber-guice');
      expect(ids(r), id).not.toContain('picocontainer');
    }
  });

  it('classic projects get no DI container', () => {
    const r = resolve(catalog, sel('junit6', { approach: ['classic'] }));
    expect(ids(r)).not.toContain('picocontainer');
    expect(ids(r)).not.toContain('cucumber-picocontainer');
  });

  it('picocontainer without BDD is disabled, fixStep approach', () => {
    const s = sel('junit6', { approach: ['classic'], config: ['picocontainer'] });
    const state = evaluate(catalog, s)['picocontainer'];
    if (state?.state !== 'disabled') throw new Error(`picocontainer is ${state?.state}`);
    expect(state.reasons[0]).toMatchObject({ fixStep: 'approach' });
    expect(state.reasons[0]?.reason.en.length).toBeGreaterThan(10);
    expect(state.reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    expect(() => resolve(catalog, s)).toThrow(ResolveError);
  });

  it('picocontainer is enabled with Cucumber and with Serenity', () => {
    expect(evaluate(catalog, sel('junit6', { approach: ['cucumber'] }))['picocontainer']?.state).toBe('enabled');
    expect(evaluate(catalog, sel('junit6', { approach: ['serenity'], web: ['selenium'] }))['picocontainer']?.state).toBe('enabled');
  });

  it('the hidden Cucumber DI modules are hidden', () => {
    const states = evaluate(catalog, sel('junit6', { approach: ['cucumber'] }));
    for (const id of ['cucumber-picocontainer', 'cucumber-spring', 'cucumber-guice']) expect(states[id]?.state, id).toBe('hidden');
  });

  it('spring-di and guice conflict with each other on both sides, fixStep config', () => {
    const s = sel('junit6', { approach: ['cucumber'], config: ['spring-di', 'guice'] });
    const issues = validateSelection(catalog, s).filter((i) => i.code === 'SELECTED_DISABLED');
    expect(issues.map((i) => i.optionId).sort()).toEqual(['guice', 'spring-di']);
    const states = evaluate(catalog, s);
    for (const id of ['spring-di', 'guice']) {
      const state = states[id];
      if (state?.state !== 'disabled') throw new Error(`${id} is ${state?.state}`);
      expect(state.reasons.some((r) => r.fixStep === 'config'), id).toBe(true);
    }
  });

  it('an explicit picocontainer next to spring-di or guice is rejected, on the picocontainer option', () => {
    for (const id of ['spring-di', 'guice']) {
      const s = sel('junit6', { approach: ['cucumber'], config: [id, 'picocontainer'] });
      const issues = validateSelection(catalog, s).filter((i) => i.code === 'SELECTED_DISABLED');
      expect(issues.map((i) => i.optionId), id).toEqual(['picocontainer']);
      expect(issues[0]?.fixStep).toBe('config');
      expect(() => resolve(catalog, s)).toThrow(ResolveError);
    }
  });

  describe('wizard order: Spring and Guice stay selectable next to Cucumber (evaluate on the real catalog)', () => {
    const state = (runner: string, choices: Record<string, string[]>, id: string) => evaluate(catalog, sel(runner, choices))[id]?.state;
    const valid = (runner: string, choices: Record<string, string[]>) => validateSelection(catalog, sel(runner, choices));

    it.each([['junit6'], ['testng'], ['junit5']])('cucumber alone (%s): the auto-included picocontainer does not disable spring-di or guice', (runner) => {
      const choices = { approach: ['cucumber'] };
      expect(state(runner, choices, 'guice')).toBe('enabled');
      expect(state(runner, choices, 'picocontainer')).toBe('enabled');
      if (runner !== 'junit5') expect(state(runner, choices, 'spring-di')).toBe('enabled');
    });

    it('serenity alone: spring-di and guice stay disabled (R-P4), picocontainer is enabled', () => {
      const choices = { approach: ['serenity'], web: ['selenium'] };
      expect(state('junit6', choices, 'spring-di')).toBe('disabled');
      expect(state('junit6', choices, 'guice')).toBe('disabled');
      expect(state('junit6', choices, 'picocontainer')).toBe('enabled');
    });

    it.each([['spring-di', 'cucumber-spring'], ['guice', 'cucumber-guice']])('cucumber -> %s: valid, resolves, picocontainer drops out', (id, module) => {
      const choices = { approach: ['cucumber'], config: [id] };
      expect(valid('junit6', choices)).toEqual([]);
      const r = resolve(catalog, sel('junit6', choices));
      expect(ids(r)).toContain(module);
      expect(ids(r)).not.toContain('picocontainer');
    });

    it.each([['spring-di'], ['guice']])('spring-di / guice first, then cucumber (%s): the same valid result', (id) => {
      const choices = { config: [id], approach: ['cucumber'] };
      expect(valid('junit6', choices)).toEqual([]);
      expect(ids(resolve(catalog, sel('junit6', choices)))).not.toContain('picocontainer');
    });

    it.each([['spring-di'], ['guice']])('cucumber -> picocontainer -> %s: the picocontainer card is the one rejected, spring-di / guice stay clickable', (id) => {
      const choices = { approach: ['cucumber'], config: ['picocontainer', id] };
      expect(state('junit6', choices, id)).toBe('enabled');
      expect(state('junit6', choices, 'picocontainer')).toBe('disabled');
      expect(valid('junit6', choices).map((i) => i.optionId)).toEqual(['picocontainer']);
      // Un-ticking picocontainer gives the valid selection of the previous test.
      expect(valid('junit6', { approach: ['cucumber'], config: [id] })).toEqual([]);
    });
  });

  it('serenity with spring-di or guice: both sides are disabled (the conflict is declared on both options)', () => {
    for (const id of ['spring-di', 'guice']) {
      const states = evaluate(catalog, sel('junit6', { approach: ['serenity'], web: ['selenium'], config: [id] }));
      const container = states[id];
      const serenity = states['serenity'];
      if (container?.state !== 'disabled') throw new Error(`${id} is ${container?.state}`);
      if (serenity?.state !== 'disabled') throw new Error(`serenity is ${serenity?.state} next to ${id}`);
      expect(container.reasons[0]).toMatchObject({ fixStep: 'approach', alternatives: ['picocontainer'] });
      expect(serenity.reasons[0]).toMatchObject({ fixStep: 'config', alternatives: ['cucumber'] });
      expect(serenity.reasons[0]?.reason.en).toContain('PicoContainer');
      expect(serenity.reasons[0]?.reason.uk.length).toBeGreaterThan(10);
    }
  });

  it('spring-di chosen first, then serenity: the selection is invalid on both options and does not resolve', () => {
    const s = sel('junit6', { approach: ['serenity'], web: ['selenium'], config: ['spring-di'] });
    const issues = validateSelection(catalog, s).filter((i) => i.code === 'SELECTED_DISABLED').map((i) => i.optionId).sort();
    expect(issues).toEqual(['serenity', 'spring-di']);
    expect(() => resolve(catalog, s)).toThrow(ResolveError);
  });

  it('every conflictsWith among the BDD, DI and approach options is declared on both sides, except toward picocontainer', () => {
    // picocontainer is auto-included with Cucumber and Serenity, and a conflict with an auto-included option would disable
    // spring-di and guice in the wizard: only picocontainer declares its conflict with them (the other side is not mirrored).
    const scope = new Set(['serenity', 'cucumber', 'picocontainer', 'spring-di', 'guice']);
    const conflicts = (id: string) =>
      (catalog.options.find((o) => o.id === id)?.constraints ?? []).flatMap((c) => (c.type === 'conflictsWith' ? c.options : []));
    for (const id of scope) {
      for (const other of conflicts(id).filter((o) => scope.has(o))) {
        if (other === 'picocontainer' || id === 'picocontainer') continue;
        expect(conflicts(other), `${other} should also conflict with ${id}`).toContain(id);
      }
    }
    expect(conflicts('picocontainer').sort()).toEqual(['guice', 'spring-di']);
    expect(conflicts('spring-di')).not.toContain('picocontainer');
    expect(conflicts('guice')).not.toContain('picocontainer');
  });
});

describe('pickVariant', () => {
  const option = {
    id: 'x',
    versions: [
      { label: 'current', version: '2', artifacts: [], requiresAnyOf: ['a'] },
      { label: 'previous', version: '1', artifacts: [] },
    ],
  } as unknown as Parameters<typeof pickVariant>[0];

  it('falls back when preferred label is unsatisfied', () => {
    expect(pickVariant(option, new Set()).version).toBe('1');
    expect(pickVariant(option, new Set(['a'])).version).toBe('2');
  });

  it('throws naming the option when nothing matches', () => {
    const none = {
      id: 'y',
      versions: [{ label: 'current', version: '1', artifacts: [], requiresAnyOf: ['a'] }],
    } as unknown as typeof option;
    expect(() => pickVariant(none, new Set())).toThrow(/y/);
  });
});

describe('resolve auto-include rules', () => {
  const o = (id: string, step: string, autoInclude?: Option['autoInclude']) =>
    ({
      id,
      step,
      status: 'active',
      module: 'core',
      autoInclude,
      versions: [{ label: 'current', version: id === 'java-21' ? '21' : '1', artifacts: [] }],
    }) as unknown as Option;
  const synthetic: Catalog = {
    catalogVersion: 't',
    language: 'java',
    steps: [
      { id: 'build', order: 1, select: 'single', required: true },
      { id: 'runner', order: 2, select: 'single', required: true },
      { id: 's1', order: 3, select: 'multi', required: false },
      { id: 's2', order: 4, select: 'multi', required: false },
    ] as Catalog['steps'],
    options: [
      o('java-21', 'build'),
      o('junit6', 'runner'),
      o('A', 's1', ['E', 'B']),
      o('E', 's2'),
      o('B', 's2', ['C', 'A']),
      o('C', 's2'),
      o('G', 's2', [{ option: 'H', ifSelected: ['A'] }]),
      o('H', 's2'),
      o('I', 's2', [{ option: 'J', ifSelected: ['K'] }]),
      o('J', 's2'),
      o('K', 's2', ['L']),
      o('L', 's2'),
      o('M', 's2', ['K']),
      o('U', 's2', [{ option: 'V', unlessSelected: ['W'] }]),
      o('V', 's2'),
      o('W', 's2'),
      o('X', 's2', ['W']),
    ],
  };

  it('transitive, no duplicates, selected target keeps its own position with auto:false', () => {
    const s: Selection = {
      project,
      structure: 'single',
      choices: { build: ['java-21'], runner: ['junit6'], s1: ['A'], s2: ['E'] },
    };
    const r = resolve(synthetic, s);
    expect(r.options.map((x) => [x.option.id, x.auto])).toEqual([
      ['java-21', false],
      ['junit6', false],
      ['A', false],
      ['B', true],
      ['C', true],
      ['E', false],
    ]);
  });

  describe('conditional autoInclude { option, unlessSelected } looks at the explicit selection only', () => {
    const ids = (s2: string[]) =>
      resolve(synthetic, { project, structure: 'single', choices: { build: ['java-21'], runner: ['junit6'], s2 } }).options.map(
        (x) => x.option.id,
      );

    it('includes the target when the blocker is absent', () => {
      expect(ids(['U'])).toContain('V');
    });

    it('excludes the target when the blocker is selected explicitly', () => {
      expect(ids(['U', 'W'])).not.toContain('V');
    });

    it('keeps the target when the blocker is only auto-included, whatever the order', () => {
      for (const s2 of [['U', 'X'], ['X', 'U']]) {
        const r = ids(s2);
        expect(r, s2.join()).toContain('V');
        expect(r, s2.join()).toContain('W');
      }
    });
  });

  describe('conditional autoInclude { option, ifSelected }', () => {
    const pick = (s1: string[], s2: string[]) =>
      resolve(synthetic, { project, structure: 'single', choices: { build: ['java-21'], runner: ['junit6'], s1, s2 } }).options.map(
        (x) => [x.option.id, x.auto],
      );

    it('includes the target when a listed option is selected, even if the owner comes first', () => {
      expect(pick(['A'], ['G'])).toContainEqual(['H', true]);
    });

    it('does not include the target when no listed option is selected', () => {
      expect(pick([], ['G']).map(([id]) => id)).toEqual(['java-21', 'junit6', 'G']);
    });

    it('counts options that are themselves auto-included as selected', () => {
      // M (explicit) auto-includes K, and K satisfies I's condition for J.
      const ids = pick([], ['I', 'M']).map(([id]) => id);
      expect(ids).toEqual(expect.arrayContaining(['K', 'L', 'J']));
    });

    it('does not include a conditional target when only its owner is auto-included without the trigger', () => {
      expect(pick([], ['I']).map(([id]) => id)).not.toContain('J');
    });
  });
});
