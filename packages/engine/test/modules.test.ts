import { describe, expect, it } from 'vitest';
import type { ModuleKind, Option, ResolvedOption } from '../src/types.ts';
import { buildModuleTree, multiModuleNames, validateModuleName } from '../src/modules.ts';
import type { ModuleNode } from '../src/modules.ts';

function ro(id: string, module: ModuleKind): ResolvedOption {
  const option = { id, module } as unknown as Option;
  return { option, variant: { label: 'current', version: '1', artifacts: [] }, auto: false };
}

const root = ro('java-21', 'root');
const core = ro('assertj', 'core');
const ui = ro('playwright', 'ui');
const api = ro('rest-assured', 'api');
const db = ro('jdbc', 'db');
const mobile = ro('appium-android', 'mobile');

function all(n: ModuleNode): ModuleNode[] {
  return [n, ...n.children.flatMap(all)];
}
function summary(n: ModuleNode): unknown {
  return { name: n.name, dir: n.dir, packaging: n.packaging, kind: n.kind, dependsOn: n.dependsOn, children: n.children.map(summary) };
}

describe('buildModuleTree', () => {
  it('single: jar root with all optionIds', () => {
    const t = buildModuleTree('demo', [root, ui, api], 'single');
    expect(t).toEqual({
      name: 'demo', dir: '', packaging: 'jar', kind: 'root', children: [], dependsOn: [],
      optionIds: ['java-21', 'playwright', 'rest-assured'],
    });
  });

  it('multi with ui+api: exact tree', () => {
    const t = buildModuleTree('demo', [root, core, ui, api], 'multi');
    expect(summary(t)).toEqual({
      name: 'demo', dir: '', packaging: 'pom', kind: 'root', dependsOn: [],
      children: [
        {
          name: 'framework', dir: 'framework', packaging: 'pom', kind: 'group', dependsOn: [],
          children: [
            { name: 'framework-core', dir: 'framework/framework-core', packaging: 'jar', kind: 'core', dependsOn: [], children: [] },
            { name: 'framework-ui', dir: 'framework/framework-ui', packaging: 'jar', kind: 'ui', dependsOn: ['framework-core'], children: [] },
            { name: 'framework-api', dir: 'framework/framework-api', packaging: 'jar', kind: 'api', dependsOn: ['framework-core'], children: [] },
          ],
        },
        {
          name: 'tests', dir: 'tests', packaging: 'pom', kind: 'group', dependsOn: [],
          children: [
            { name: 'ui-tests', dir: 'tests/ui-tests', packaging: 'jar', kind: 'tests-ui', dependsOn: ['framework-ui'], children: [] },
            { name: 'api-tests', dir: 'tests/api-tests', packaging: 'jar', kind: 'tests-api', dependsOn: ['framework-api'], children: [] },
            { name: 'e2e-tests', dir: 'tests/e2e-tests', packaging: 'jar', kind: 'tests-e2e', dependsOn: ['framework-ui', 'framework-api'], children: [] },
          ],
        },
      ],
    });
  });

  it('places optionIds by module kind', () => {
    const t = buildModuleTree('demo', [root, core, ui, api], 'multi');
    const by = Object.fromEntries(all(t).map((n) => [n.name, n.optionIds]));
    expect(by['demo']).toEqual(['java-21']);
    expect(by['framework-core']).toEqual(['assertj']);
    expect(by['framework-ui']).toEqual(['playwright']);
    expect(by['framework-api']).toEqual(['rest-assured']);
    expect(by['ui-tests']).toEqual([]);
    expect(by['framework']).toEqual([]);
  });

  it('api-only: framework group kept, tests group dropped, api-tests promoted to root', () => {
    const t = buildModuleTree('demo', [root, api], 'multi');
    expect(t.children.map((c) => c.name)).toEqual(['framework', 'api-tests']);
    const apiTests = t.children[1]!;
    expect(apiTests.dir).toBe('api-tests');
    expect(apiTests.dependsOn).toEqual(['framework-api']);
    expect(t.children[0]!.children.map((c) => c.name)).toEqual(['framework-core', 'framework-api']);
    for (const n of all(t)) if (n.kind === 'group') expect(n.children.length).toBeGreaterThanOrEqual(2);
  });

  it('ui-only: symmetric promotion of ui-tests', () => {
    const t = buildModuleTree('demo', [root, ui], 'multi');
    expect(t.children.map((c) => c.name)).toEqual(['framework', 'ui-tests']);
  });

  it('neither ui nor api: framework group collapses, core promoted to root', () => {
    const t = buildModuleTree('demo', [root, core], 'multi');
    expect(t.children.map((c) => [c.name, c.dir])).toEqual([['framework-core', 'framework-core']]);
    expect(all(t).some((n) => n.kind === 'group')).toBe(false);
  });

  it('no group has exactly one child anywhere; framework-* never depends on tests', () => {
    for (const opts of [[root], [root, ui], [root, api], [root, ui, api]]) {
      const t = buildModuleTree('demo', opts, 'multi');
      for (const n of all(t)) {
        if (n.kind === 'group') expect(n.children.length).toBeGreaterThanOrEqual(2);
        if (n.name.startsWith('framework-')) expect(n.dependsOn.some((d) => d.endsWith('-tests'))).toBe(false);
      }
    }
  });

  it('renames apply to name, last dir segment and dependsOn', () => {
    const t = buildModuleTree('demo', [root, ui, api], 'multi', {
      'framework-ui': 'web-lib', tests: 'suites', 'ui-tests': 'web-tests',
    });
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['web-lib']!.dir).toBe('framework/web-lib');
    expect(by['suites']!.dir).toBe('suites');
    expect(by['web-tests']!.dir).toBe('suites/web-tests');
    expect(by['web-tests']!.dependsOn).toEqual(['web-lib']);
    expect(by['e2e-tests']!.dependsOn).toEqual(['web-lib', 'framework-api']);
    expect(by['framework-ui']).toBeUndefined();
  });

  it('rename of a promoted module is reflected in dir', () => {
    const t = buildModuleTree('demo', [root, api], 'multi', { 'api-tests': 'svc-tests' });
    expect(t.children[1]).toMatchObject({ name: 'svc-tests', dir: 'svc-tests' });
  });

  it('throws on duplicate names, including the root artifactId', () => {
    expect(() => buildModuleTree('demo', [root, ui], 'multi', { 'ui-tests': 'framework-ui' })).toThrow(/duplicate/i);
    expect(() => buildModuleTree('demo', [root, ui], 'multi', { 'ui-tests': 'demo' })).toThrow(/duplicate/i);
  });

  it('throws on invalid rename value naming module and reason', () => {
    expect(() => buildModuleTree('demo', [root], 'multi', { 'framework-core': '../x' })).toThrow(/framework-core/);
  });

  it('throws on unknown rename key', () => {
    expect(() => buildModuleTree('demo', [root], 'multi', { nope: 'x' })).toThrow(/nope/);
  });
});

describe('validateModuleName', () => {
  it('accepts valid names', () => {
    for (const n of ['a', 'framework-core', 'api-tests2', 'x'.repeat(64)]) expect(validateModuleName(n)).toBeNull();
  });
  it('rejects invalid names with a message', () => {
    for (const n of ['', '../x', 'a/b', 'a\\b', 'src', 'target', 'test-results', 'allure-results', 'demo-sut', 'pacts', 'CON', 'con', 'nul', 'com1', 'x'.repeat(65), 'Abc', 'a_b', 'a b', 'café']) {
      const r = validateModuleName(n);
      expect(typeof r, n).toBe('string');
      expect(r!.length, n).toBeGreaterThan(0);
    }
  });
  it('rejects the names of root files without an extension, which clash on case-insensitive file systems', () => {
    for (const n of ['jenkinsfile', 'dockerfile', 'gradlew', 'mvnw']) expect(validateModuleName(n), n).toContain('reserved');
  });
});

describe('multiModuleNames', () => {
  const sources = (...r: ResolvedOption[]) => r.map((o) => o.option);

  it('lists the non-root modules of buildModuleTree, renames applied', () => {
    const renames = { 'ui-tests': 'web-tests' };
    const tree = buildModuleTree('demo', [root, core, ui, api], 'multi', renames);
    const expected = all(tree).slice(1).map((n) => n.name);
    expect(multiModuleNames(sources(root, core, ui, api), renames)).toEqual(expected);
    expect(expected).toContain('web-tests');
  });

  it('follows group collapsing: core only gives one module', () => {
    expect(multiModuleNames(sources(root, core))).toEqual(['framework-core']);
  });

  it('never throws, even for names buildModuleTree rejects', () => {
    const renames = { 'framework-core': 'bad/name', nope: 'x', 'ui-tests': 'api-tests' };
    expect(() => multiModuleNames(sources(root, core, ui, api), renames)).not.toThrow();
    expect(multiModuleNames(sources(root, core, ui, api), renames)).toContain('bad/name');
  });

  it('db option: framework-db after framework-core, db-tests depends on framework-db', () => {
    const t = buildModuleTree('demo', [root, core, db], 'multi');
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['framework-db']).toMatchObject({ kind: 'db', dependsOn: ['framework-core'], optionIds: ['jdbc'] });
    expect(by['db-tests']).toMatchObject({ kind: 'tests-db', dependsOn: ['framework-db'] });
    expect(by['e2e-tests']).toBeUndefined();
  });

  it('e2e-tests needs ui and api and never depends on framework-db', () => {
    const uiDb = buildModuleTree('demo', [root, core, ui, db], 'multi');
    expect(all(uiDb).some((n) => n.name === 'e2e-tests')).toBe(false);
    const full = buildModuleTree('demo', [root, core, ui, api, db], 'multi');
    const e2e = all(full).find((n) => n.name === 'e2e-tests')!;
    expect(e2e.dependsOn).toEqual(['framework-ui', 'framework-api']);
    expect(all(full).find((n) => n.name === 'db-tests')!.dependsOn).toEqual(['framework-db']);
  });

  it('mobile option: framework-mobile after framework-core, mobile-tests depends only on framework-mobile', () => {
    const t = buildModuleTree('demo', [root, core, ui, api, db, mobile], 'multi');
    const names = all(t).map((n) => n.name);
    expect(names.indexOf('framework-mobile')).toBe(names.indexOf('framework-db') + 1);
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['framework-mobile']).toMatchObject({ kind: 'mobile', dependsOn: ['framework-core'], optionIds: ['appium-android'] });
    expect(by['mobile-tests']).toMatchObject({ kind: 'tests-mobile', dependsOn: ['framework-mobile'] });
    expect(by['e2e-tests']!.dependsOn).toEqual(['framework-ui', 'framework-api']);
    const renamed = buildModuleTree('demo', [root, core, mobile], 'multi', { 'framework-mobile': 'app-lib', 'mobile-tests': 'app-tests' });
    expect(all(renamed).find((n) => n.name === 'app-tests')!.dependsOn).toEqual(['app-lib']);
  });

  it('hardware option: framework-hardware after framework-mobile, hardware-tests depends only on framework-hardware', () => {
    const hw = ro('modbus-j2mod', 'hardware');
    const t = buildModuleTree('demo', [root, core, ui, mobile, hw], 'multi');
    const names = all(t).map((n) => n.name);
    expect(names.indexOf('framework-hardware')).toBe(names.indexOf('framework-mobile') + 1);
    expect(names.indexOf('hardware-tests')).toBe(names.indexOf('mobile-tests') + 1);
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['framework-hardware']).toMatchObject({ kind: 'hardware', dependsOn: ['framework-core'], optionIds: ['modbus-j2mod'] });
    expect(by['hardware-tests']).toMatchObject({ kind: 'tests-hardware', dependsOn: ['framework-hardware'] });
    const renamed = buildModuleTree('demo', [root, core, hw], 'multi', { 'framework-hardware': 'bench-lib', 'hardware-tests': 'bench-tests' });
    expect(all(renamed).find((n) => n.name === 'bench-tests')!.dependsOn).toEqual(['bench-lib']);
  });

  it('protocols option: framework-protocols after framework-hardware, protocols-tests depends only on framework-protocols', () => {
    const hw = ro('modbus-j2mod', 'hardware');
    const proto = ro('grpc-java', 'protocols');
    const t = buildModuleTree('demo', [root, core, api, hw, proto], 'multi');
    const names = all(t).map((n) => n.name);
    expect(names.indexOf('framework-protocols')).toBe(names.indexOf('framework-hardware') + 1);
    expect(names.indexOf('protocols-tests')).toBe(names.indexOf('hardware-tests') + 1);
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['framework-protocols']).toMatchObject({ kind: 'protocols', dependsOn: ['framework-core'], optionIds: ['grpc-java'] });
    expect(by['protocols-tests']).toMatchObject({ kind: 'tests-protocols', dependsOn: ['framework-protocols'] });
    const renamed = buildModuleTree('demo', [root, core, proto], 'multi', { 'framework-protocols': 'wire-lib', 'protocols-tests': 'wire-tests' });
    expect(all(renamed).find((n) => n.name === 'wire-tests')!.dependsOn).toEqual(['wire-lib']);
  });

  it('non-functional test option: nonfunctional-tests after protocols-tests, before e2e-tests, depends on framework-core', () => {
    const proto = ro('grpc-java', 'protocols');
    const perf = ro('gatling', 'tests-nonfunctional');
    const t = buildModuleTree('demo', [root, core, ui, api, proto, perf], 'multi');
    const names = all(t).map((n) => n.name);
    expect(names.indexOf('nonfunctional-tests')).toBe(names.indexOf('protocols-tests') + 1);
    expect(names.indexOf('e2e-tests')).toBe(names.indexOf('nonfunctional-tests') + 1);
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['nonfunctional-tests']).toMatchObject({ kind: 'tests-nonfunctional', dependsOn: ['framework-core'], optionIds: [] });
    expect(all(t).some((n) => n.optionIds.includes('gatling'))).toBe(false);
    const renamed = buildModuleTree('demo', [root, core, perf], 'multi', { 'nonfunctional-tests': 'perf-tests' });
    expect(all(renamed).find((n) => n.name === 'perf-tests')!.dependsOn).toEqual(['framework-core']);
    expect(all(buildModuleTree('demo', [root, core, ui], 'multi')).some((n) => n.kind === 'tests-nonfunctional')).toBe(false);
  });

  it('db modules can be renamed', () => {
    const t = buildModuleTree('demo', [root, core, db], 'multi', { 'framework-db': 'data-lib', 'db-tests': 'data-tests' });
    const by = Object.fromEntries(all(t).map((n) => [n.name, n]));
    expect(by['data-tests']!.dependsOn).toEqual(['data-lib']);
  });
});
