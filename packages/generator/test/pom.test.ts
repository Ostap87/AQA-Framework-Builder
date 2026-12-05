import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, MavenArtifact, ModuleKind, ModuleNode, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { buildPom, PLUGIN_VERSIONS, versionProperties } from '../src/pom.ts';

const project: ProjectInfo = {
  name: 'Demo & <Tests>',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Tests for "demo" & friends',
  environments: ['dev'],
  includeExamples: true,
};

const NO_FRAGMENTS = { plugins: [], profiles: [], dependencies: [] };
const ARRAYS = new Set(['dependency', 'module', 'plugin', 'profile', 'execution', 'exclusion']);
const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  isArray: (name) => ARRAYS.has(name),
});

/* eslint-disable @typescript-eslint/no-explicit-any */
type X = any;

function parse(xml: string): X {
  expect(XMLValidator.validate(xml)).toBe(true);
  return parser.parse(xml).project;
}

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
});

function resolveWith(structure: 'single' | 'multi', choices: Record<string, string[]> = {}): ResolvedProject {
  const base = defaultSelection(catalog, project);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return resolve(catalog, selection);
}

function walk(node: ModuleNode): ModuleNode[] {
  return [node, ...node.children.flatMap(walk)];
}

function moduleNamed(r: ResolvedProject, name: string): ModuleNode {
  const m = walk(r.modules).find((n) => n.name === name);
  if (!m) throw new Error(`no module ${name}`);
  return m;
}

const deps = (pom: X): X[] => pom.dependencies?.dependency ?? [];
const managed = (pom: X): X[] => pom.dependencyManagement?.dependencies?.dependency ?? [];
const plugin = (plugins: X[] | undefined, artifactId: string): X =>
  (plugins ?? []).find((p: X) => p.artifactId === artifactId);
const profile = (pom: X, id: string): X => (pom.profiles?.profile ?? []).find((p: X) => p.id === id);

describe('buildPom — single module, catalog defaults', () => {
  let resolved: ResolvedProject;
  let xml: string;
  let pom: X;
  beforeAll(() => {
    resolved = resolveWith('single');
    xml = buildPom(resolved, resolved.modules, NO_FRAGMENTS);
    pom = parse(xml);
  });

  it('starts with an XML declaration and uses the 4.0.0 schema', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<project ')).toBe(true);
    expect(pom['@_xsi:schemaLocation']).toBe(
      'http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd',
    );
    expect(pom.modelVersion).toBe('4.0.0');
    expect(xml).toMatch(/\n  <modelVersion>4\.0\.0<\/modelVersion>\n/);
  });

  it('declares project coordinates with escaped name and description', () => {
    expect(pom.groupId).toBe('com.example');
    expect(pom.artifactId).toBe('demo-tests');
    expect(pom.version).toBe('0.1.0-SNAPSHOT');
    expect(pom.packaging).toBe('jar');
    expect(pom.name).toBe('Demo & <Tests>');
    expect(xml).toContain('<name>Demo &amp; &lt;Tests&gt;</name>');
    expect(xml).toContain('<description>Tests for "demo" &amp; friends</description>');
  });

  it('sets maven.compiler.release, encoding and one property per library version', () => {
    expect(pom.properties['maven.compiler.release']).toBe('21');
    expect(pom.properties['project.build.sourceEncoding']).toBe('UTF-8');
    expect(pom.properties['junit.version']).toBe('6.1.3');
    expect(pom.properties['aspectj.version']).toBe('1.9.27');
    expect(pom.properties['allure.version']).toBe('3.1.1');
    expect(pom.properties['slf4j-logback.version']).toBe('1.6.8');
    expect(pom.properties['slf4j-api.version']).toBe('2.0.20');
  });

  it('declares an empty argLine property so @{argLine} always resolves (R13)', () => {
    expect(pom.properties.argLine).toBe('');
    expect(xml).toContain('<argLine></argLine>');
  });

  it('imports junit-bom in dependencyManagement and manages every artifact via a property', () => {
    const bom = managed(pom).find((d: X) => d.artifactId === 'junit-bom');
    expect(bom).toMatchObject({ groupId: 'org.junit', version: '${junit.version}', type: 'pom', scope: 'import' });
    const allureBom = managed(pom).find((d: X) => d.artifactId === 'allure-bom');
    expect(allureBom).toMatchObject({ scope: 'import', type: 'pom' });
    const ids = managed(pom).map((d: X) => d.artifactId);
    for (const a of ['junit-jupiter', 'playwright', 'rest-assured', 'jackson-databind', 'assertj-core',
      'slf4j-api', 'logback-classic', 'allure-jupiter', 'aspectjweaver']) {
      expect(ids).toContain(a);
    }
    for (const d of managed(pom)) expect(d.version).toMatch(/^\$\{[\w.-]+\.version\}$/);
    expect(managed(pom).find((d: X) => d.artifactId === 'slf4j-api').version).toBe('${slf4j-api.version}');
    expect(managed(pom).find((d: X) => d.artifactId === 'junit-jupiter').scope).toBeUndefined();
  });

  it('declares project dependencies without versions; test-scoped ones with scope test', () => {
    const byId = Object.fromEntries(deps(pom).map((d: X) => [d.artifactId, d]));
    for (const d of deps(pom)) expect(d.version).toBeUndefined();
    expect(byId['junit-jupiter'].scope).toBe('test');
    expect(byId['assertj-core'].scope).toBe('test');
    expect(byId['allure-jupiter'].scope).toBe('test');
    expect(byId['playwright'].scope).toBeUndefined();
    expect(byId['rest-assured']).toBeDefined();
    expect(byId['logback-classic']).toBeDefined();
    expect(byId['junit-bom']).toBeUndefined();
    expect(byId['allure-bom']).toBeUndefined();
    expect(byId['aspectjweaver']).toBeUndefined();
  });

  it('configures compiler, surefire (aspectj agent), resources and allure-maven in pluginManagement', () => {
    const pm = pom.build.pluginManagement.plugins.plugin;
    expect(plugin(pm, 'maven-compiler-plugin')).toMatchObject({
      groupId: 'org.apache.maven.plugins', version: '3.16.0', configuration: { release: '${maven.compiler.release}' },
    });
    expect(plugin(pm, 'maven-resources-plugin').version).toBe('3.5.0');
    expect(plugin(pm, 'allure-maven')).toMatchObject({ groupId: 'io.qameta.allure', version: '3.2.0' });
    const surefire = plugin(pm, 'maven-surefire-plugin');
    expect(surefire.version).toBe('3.6.1');
    expect(xml).toContain('<argLine>@{argLine} ${argLine} -javaagent:"${settings.localRepository}/');
    expect(surefire.configuration.argLine).toBe(
      '@{argLine} ${argLine} -javaagent:"${settings.localRepository}/org/aspectj/aspectjweaver/${aspectj.version}/aspectjweaver-${aspectj.version}.jar"',
    );
    expect(surefire.dependencies.dependency[0]).toMatchObject({
      groupId: 'org.aspectj', artifactId: 'aspectjweaver', version: '${aspectj.version}',
    });
  });

  it('binds the enforcer with the global-constraint rules', () => {
    expect(plugin(pom.build.pluginManagement.plugins.plugin, 'maven-enforcer-plugin').version).toBe('3.7.0');
    const enforcer = plugin(pom.build.plugins.plugin, 'maven-enforcer-plugin');
    expect(enforcer.version).toBeUndefined();
    const exec = enforcer.executions.execution[0];
    expect(exec.goals.goal).toBe('enforce');
    const rules = exec.configuration.rules;
    expect(rules.requireJavaVersion.version).toBe('[21,)');
    expect(rules.requireMavenVersion.version).toBe('[3.9.0,)');
    expect(rules).toHaveProperty('dependencyConvergence');
    expect(rules).toHaveProperty('banDuplicatePomDependencyVersions');
  });

  it('has a smoke profile filtering by group/tag and a regression profile running everything', () => {
    const smoke = profile(pom, 'smoke');
    expect(plugin(smoke.build.pluginManagement.plugins.plugin, 'maven-surefire-plugin').configuration.groups)
      .toBe('smoke');
    const regression = profile(pom, 'regression');
    expect(regression).toBeDefined();
    expect(JSON.stringify(regression)).not.toContain('groups');
  });

  it('has no modules and no parent', () => {
    expect(pom.modules).toBeUndefined();
    expect(pom.parent).toBeUndefined();
  });
});

describe('buildPom — variants', () => {
  it('java 17 sets release and requireJavaVersion to 17', () => {
    const r = resolveWith('single', { build: ['java-17'] });
    const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
    expect(pom.properties['maven.compiler.release']).toBe('17');
    const enforcer = plugin(pom.build.plugins.plugin, 'maven-enforcer-plugin');
    expect(enforcer.executions.execution[0].configuration.rules.requireJavaVersion.version).toBe('[17,)');
  });

  it('testng manages testng, uses allure-testng and has no junit-bom', () => {
    const r = resolveWith('single', { runner: ['testng'] });
    const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
    const ids = managed(pom).map((d: X) => d.artifactId);
    expect(ids).toContain('testng');
    expect(ids).not.toContain('junit-bom');
    expect(pom.properties['testng.version']).toBe('7.12.0');
    const testng = deps(pom).find((d: X) => d.artifactId === 'testng');
    expect(testng.scope).toBe('test');
    expect(deps(pom).map((d: X) => d.artifactId)).toContain('allure-testng');
  });

  it('testng uses the same smoke group filter (Surefire 3.6 rejects suiteXmlFiles)', () => {
    const r = resolveWith('single', { runner: ['testng'] });
    const xml = buildPom(r, r.modules, NO_FRAGMENTS);
    const smoke = profile(parse(xml), 'smoke');
    expect(plugin(smoke.build.pluginManagement.plugins.plugin, 'maven-surefire-plugin').configuration.groups)
      .toBe('smoke');
    expect(xml).not.toContain('suiteXmlFile');
  });

  it('without allure there is no aspectj agent, no allure-maven and no Surefire configuration', () => {
    const r = resolveWith('single', { reports: [] });
    const xml = buildPom(r, r.modules, NO_FRAGMENTS);
    expect(xml).not.toContain('aspectj');
    expect(xml).not.toContain('allure');
    const surefire = plugin(parse(xml).build.pluginManagement.plugins.plugin, 'maven-surefire-plugin');
    expect(surefire.configuration).toBeUndefined();
  });

  it('with allure, Surefire (pluginManagement) points every module at the root allure-results', () => {
    const r = resolveWith('single');
    const surefire = plugin(parse(buildPom(r, r.modules, NO_FRAGMENTS)).build.pluginManagement.plugins.plugin, 'maven-surefire-plugin');
    expect(surefire.configuration.systemPropertyVariables).toEqual({
      'allure.results.directory': '${maven.multiModuleProjectDirectory}/target/allure-results',
    });
  });

  it('inserts fragments into plugins, profiles and dependencies', () => {
    const r = resolveWith('single');
    const xml = buildPom(r, r.modules, {
      plugins: ['<plugin>\n  <groupId>org.example</groupId>\n  <artifactId>frag-plugin</artifactId>\n</plugin>'],
      profiles: ['<profile>\n  <id>frag-profile</id>\n</profile>'],
      dependencies: ['<dependency>\n  <groupId>org.example</groupId>\n  <artifactId>frag-dep</artifactId>\n</dependency>'],
    });
    const pom = parse(xml);
    expect(plugin(pom.build.plugins.plugin, 'frag-plugin')).toBeDefined();
    expect(profile(pom, 'frag-profile')).toBeDefined();
    expect(deps(pom).map((d: X) => d.artifactId)).toContain('frag-dep');
    expect(xml).toContain('\n      <artifactId>frag-dep</artifactId>\n'); // re-indented to its level
  });
});

describe('buildPom — multi module, catalog defaults', () => {
  let r: ResolvedProject;
  const poms = new Map<string, X>();
  const xmls = new Map<string, string>();
  beforeAll(() => {
    r = resolveWith('multi');
    for (const m of walk(r.modules)) {
      const xml = buildPom(r, m, NO_FRAGMENTS);
      xmls.set(m.name, xml);
      poms.set(m.name, parse(xml));
    }
  });

  it('root is a pom aggregator listing the group dirs and holding no dependencies', () => {
    const root = poms.get('demo-tests');
    expect(root.packaging).toBe('pom');
    expect(root.modules.module).toEqual(['framework', 'tests']);
    expect(root.dependencies).toBeUndefined();
    expect(managed(root).length).toBeGreaterThan(0);
    expect(poms.get('framework').modules.module).toEqual(['framework-core', 'framework-ui', 'framework-api']);
    expect(poms.get('tests').modules.module).toEqual(['ui-tests', 'api-tests', 'e2e-tests']);
  });

  it('children reference their direct parent and inherit groupId/version', () => {
    expect(poms.get('framework').parent).toEqual({
      groupId: 'com.example', artifactId: 'demo-tests', version: '0.1.0-SNAPSHOT',
    });
    expect(poms.get('api-tests').parent).toEqual({
      groupId: 'com.example', artifactId: 'demo-tests-tests', version: '0.1.0-SNAPSHOT',
    });
    for (const m of walk(r.modules).slice(1)) {
      const pom = poms.get(m.name);
      expect(pom.artifactId).toBe(`demo-tests-${m.name}`);
      expect(pom.groupId).toBeUndefined();
      expect(pom.version).toBeUndefined();
      expect(pom.dependencyManagement).toBeUndefined();
      expect(pom.build?.pluginManagement).toBeUndefined();
      expect(pom.properties).toBeUndefined();
    }
  });

  it('child POMs hard-code no library version inside <dependencies>', () => {
    for (const m of walk(r.modules).slice(1)) {
      for (const d of deps(poms.get(m.name))) {
        if (d.version !== undefined) {
          expect(d).toMatchObject({ groupId: '${project.groupId}', version: '${project.version}' });
        }
      }
    }
  });

  it('api-tests depends on framework-api; e2e-tests on framework-ui and framework-api (prefixed artifactIds)', () => {
    const reactor = (name: string) =>
      deps(poms.get(name)).filter((d: X) => d.groupId === '${project.groupId}').map((d: X) => d.artifactId);
    expect(reactor('api-tests')).toEqual(['demo-tests-framework-api']);
    expect(reactor('ui-tests')).toEqual(['demo-tests-framework-ui']);
    expect(reactor('e2e-tests')).toEqual(['demo-tests-framework-ui', 'demo-tests-framework-api']);
    expect(reactor('framework-ui')).toEqual(['demo-tests-framework-core']);
  });

  it('prefixes module artifactIds with the project artifactId, keeping directory names in <modules>', () => {
    // Two projects with the default groupId must not overwrite each other's framework-core in ~/.m2.
    expect(poms.get('framework-core').artifactId).toBe('demo-tests-framework-core');
    expect(poms.get('framework-core').parent.artifactId).toBe('demo-tests-framework');
    expect(poms.get('framework').modules.module).toEqual(['framework-core', 'framework-ui', 'framework-api']);
  });

  it('places artifacts per R6', () => {
    const ids = (name: string) => deps(poms.get(name)).map((d: X) => d.artifactId);
    expect(ids('framework-ui')).toContain('playwright');
    expect(ids('framework-api')).toContain('rest-assured');
    expect(ids('framework-core')).toEqual(expect.arrayContaining(['jackson-databind', 'slf4j-api', 'logback-classic']));
    for (const t of ['ui-tests', 'api-tests', 'e2e-tests']) {
      const testDeps = deps(poms.get(t)).filter((d: X) => d.scope === 'test').map((d: X) => d.artifactId);
      expect(testDeps).toEqual(expect.arrayContaining(['junit-jupiter', 'assertj-core', 'allure-jupiter']));
      expect(ids(t)).not.toContain('playwright');
    }
    for (const f of ['framework-core', 'framework-ui', 'framework-api']) {
      expect(ids(f)).not.toContain('junit-jupiter');
    }
    for (const m of walk(r.modules)) expect(ids(m.name)).not.toContain('aspectjweaver');
  });

  it('only the root binds the enforcer and declares profiles', () => {
    expect(plugin(poms.get('demo-tests').build.plugins.plugin, 'maven-enforcer-plugin')).toBeDefined();
    for (const m of walk(r.modules).slice(1)) {
      expect(poms.get(m.name).build).toBeUndefined();
      expect(poms.get(m.name).profiles).toBeUndefined();
    }
  });

  it('jar children omit <packaging>, pom children declare it', () => {
    expect(poms.get('framework').packaging).toBe('pom');
    expect(poms.get('framework-core').packaging).toBeUndefined();
  });

  it('a collapsed tree (api only) keeps parent links correct', () => {
    const api = resolveWith('multi', { web: [] });
    const apiTests = moduleNamed(api, 'api-tests');
    const pom = parse(buildPom(api, apiTests, NO_FRAGMENTS));
    expect(pom.parent.artifactId).toBe('demo-tests');
    expect(parse(buildPom(api, api.modules, NO_FRAGMENTS)).modules.module).toEqual(['framework', 'api-tests']);
  });

  it('without any tests module, test-scoped artifacts go to framework-core', () => {
    const bare = resolveWith('multi', { web: [], api: [] });
    expect(bare.modules.children.map((c) => c.name)).toEqual(['framework-core']);
    const core = parse(buildPom(bare, moduleNamed(bare, 'framework-core'), NO_FRAGMENTS));
    expect(deps(core).find((d: X) => d.artifactId === 'junit-jupiter').scope).toBe('test');
    expect(deps(core).map((d: X) => d.artifactId)).toContain('logback-classic');
  });

  it('exposes the version properties used by the root POM', () => {
    expect(versionProperties(r)).toMatchObject({ 'junit.version': '6.1.3', 'rest-assured.version': '6.3.0' });
  });

  it('declares a library two options share once, and throws when they ask for different versions', () => {
    const both = resolveWith('single', { web: ['selenium', 'selenide'] });
    const boms = both.options.flatMap(({ variant }) => variant.artifacts.filter((x) => x.artifactId === 'selenium-bom'));
    expect(boms).toHaveLength(2);
    const root = parse(buildPom(both, both.modules, NO_FRAGMENTS));
    expect(managed(root).filter((d: X) => d.artifactId === 'selenium-bom')).toHaveLength(1);
    // Drift: the Selenide import now asks for another Selenium line.
    const original = boms[1]!.version; // the artifact may be shared with the loaded catalog: restore it afterwards
    boms[1]!.version = '4.0.0';
    try {
      expect(() => buildPom(both, both.modules, NO_FRAGMENTS)).toThrow(
        /org\.seleniumhq\.selenium:selenium-bom:pom is requested in versions 4\.54\.0 and 4\.0\.0/,
      );
      expect(() => versionProperties(both)).toThrow(/selenium-bom/);
    } finally {
      boms[1]!.version = original;
    }
  });
});

describe('buildPom — shared coordinates between options', () => {
  const shared = (over: Partial<MavenArtifact> = {}): MavenArtifact => ({
    groupId: 'org.example',
    artifactId: 'shared-lib',
    scope: 'test',
    bomManaged: true,
    ...over,
  });
  function withShared(first: MavenArtifact, second: MavenArtifact, secondModule?: ModuleKind): ResolvedProject {
    const both = resolveWith('single', { web: ['selenium', 'selenide'] });
    const [a, b] = both.options.filter((o) => o.option.id === 'selenium' || o.option.id === 'selenide');
    const clone = (o: typeof a, artifact: MavenArtifact, version: string, module?: ModuleKind) => ({
      ...o!,
      option: { ...o!.option, module: module ?? o!.option.module },
      variant: { ...o!.variant, version, artifacts: [artifact] },
    });
    const options = both.options.map((o) =>
      o === a ? clone(a, first, '1.0.0') : o === b ? clone(b, second, '2.0.0', secondModule) : o,
    );
    return { ...both, options };
  }
  const count = (xml: string): number => (xml.match(/<artifactId>shared-lib<\/artifactId>/g) ?? []).length;

  it('does not compare option versions for bomManaged artifacts', () => {
    const r = withShared(shared(), shared());
    const xml = buildPom(r, r.modules, NO_FRAGMENTS);
    expect(count(xml)).toBe(1);
    expect(() => versionProperties(r)).not.toThrow();
  });

  it('throws when the same coordinate is placed in different scopes', () => {
    const r = withShared(shared(), shared({ scope: 'compile' }));
    expect(() => buildPom(r, r.modules, NO_FRAGMENTS)).toThrow(/shared-lib:jar is requested with scope test by selen\w+ and compile by selen\w+/);
  });

  it('declares a coordinate requested from different modules in each of them, with one managed entry and property (real catalog)', () => {
    // Playwright (web, ui module, versioned) next to the Playwright API client (api module, bomManaged).
    const r = resolveWith('multi', { web: ['playwright'], api: ['playwright-api'] });
    const rootPom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
    const isPlaywright = (d: X) => d.groupId === 'com.microsoft.playwright' && d.artifactId === 'playwright';
    expect(managed(rootPom).filter(isPlaywright)).toHaveLength(1);
    expect(managed(rootPom).find(isPlaywright).version).toBe('${playwright.version}');
    expect(Object.keys(versionProperties(r)).filter((k) => k === 'playwright.version')).toHaveLength(1);
    expect(Object.keys(rootPom.properties).filter((k) => k === 'playwright.version')).toHaveLength(1);
    for (const name of ['framework-ui', 'framework-api']) {
      const pom = parse(buildPom(r, moduleNamed(r, name), NO_FRAGMENTS));
      const dep = deps(pom).filter(isPlaywright);
      expect(dep, name).toHaveLength(1);
      expect(dep[0].version, name).toBeUndefined();
    }
    expect(deps(parse(buildPom(r, moduleNamed(r, 'framework-core'), NO_FRAGMENTS))).filter(isPlaywright)).toHaveLength(0);
  });

  describe('merging several requests of one coordinate', () => {
    const lib = (over: Partial<MavenArtifact> = {}): MavenArtifact => ({
      groupId: 'org.example',
      artifactId: 'merged-lib',
      ...over,
    });
    const IDS = ['playwright', 'selenium', 'selenide'];
    function requests(...artifacts: MavenArtifact[]): ResolvedProject {
      const base = resolveWith('single', { web: IDS });
      let i = 0;
      const options = base.options.map((o) => {
        if (!IDS.includes(o.option.id)) return o;
        const artifact = artifacts[IDS.indexOf(o.option.id)];
        return artifact ? { ...o, variant: { ...o.variant, version: `${++i}.0.0`, artifacts: [artifact] } } : o;
      });
      return { ...base, options };
    }

    it('a bomManaged request first, then a versioned one: the versioned request owns the property', () => {
      const r = requests(lib({ bomManaged: true }), lib({ version: '3.2.1' }));
      const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
      expect(pom.properties['merged-lib.version']).toBe('3.2.1');
      expect(managed(pom).find((d: X) => d.artifactId === 'merged-lib')).toMatchObject({ version: '${merged-lib.version}' });
      expect(deps(pom).filter((d: X) => d.artifactId === 'merged-lib')).toHaveLength(1);
    });

    it('a bomManaged request first does not hide a later version drift', () => {
      const r = requests(lib({ bomManaged: true }), lib({ version: '1.0.0' }), lib({ version: '2.0.0' }));
      expect(() => buildPom(r, r.modules, NO_FRAGMENTS)).toThrow(/merged-lib:jar is requested in versions (1\.0\.0 and 2\.0\.0|2\.0\.0 and 1\.0\.0)/);
    });

    it('a managedOnly pin merged with a regular request is declared as a dependency', () => {
      for (const pair of [
        [lib({ version: '1.0.0', managedOnly: true }), lib({ version: '1.0.0' })],
        [lib({ version: '1.0.0' }), lib({ version: '1.0.0', managedOnly: true })],
      ]) {
        const r = requests(...pair);
        const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
        expect(deps(pom).filter((d: X) => d.artifactId === 'merged-lib')).toHaveLength(1);
        expect(managed(pom).filter((d: X) => d.artifactId === 'merged-lib')).toHaveLength(1);
      }
    });

    it('two managedOnly pins stay management-only', () => {
      const r = requests(lib({ version: '1.0.0', managedOnly: true }), lib({ version: '1.0.0', managedOnly: true }));
      const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
      expect(deps(pom).map((d: X) => d.artifactId)).not.toContain('merged-lib');
      expect(managed(pom).filter((d: X) => d.artifactId === 'merged-lib')).toHaveLength(1);
    });
  });

  it('still throws when the same coordinate is placed with different versions', () => {
    const r = withShared(shared({ bomManaged: false, version: '1.0.0' }), shared({ bomManaged: false, version: '2.0.0' }));
    expect(() => buildPom(r, r.modules, NO_FRAGMENTS)).toThrow(/shared-lib:jar is requested in versions 1\.0\.0 and 2\.0\.0/);
  });

  it('a managedOnly artifact is managed with a version property and declared by no module', () => {
    const base = resolveWith('single', { web: ['selenium'] });
    const pin: MavenArtifact = { groupId: 'org.example', artifactId: 'pinned-lib', version: '9.9.9', managedOnly: true };
    const r: ResolvedProject = {
      ...base,
      options: base.options.map((o) =>
        o.option.id === 'selenium' ? { ...o, variant: { ...o.variant, artifacts: [...o.variant.artifacts, pin] } } : o,
      ),
    };
    const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
    expect(managed(pom).find((d: X) => d.artifactId === 'pinned-lib')).toMatchObject({
      groupId: 'org.example',
      version: '${pinned-lib.version}',
    });
    expect(versionProperties(r)['pinned-lib.version']).toBe('9.9.9');
    expect(deps(pom).map((d: X) => d.artifactId)).not.toContain('pinned-lib');
  });
});

describe('buildPom — JUnit 5 runner with Allure', () => {
  it('imports junit-bom 5.14.5 with the Allure 2.35.x adapter and no JUnit 6 anywhere', () => {
    const resolved = resolveWith('single', { runner: ['junit5'], reports: ['allure'] });
    const xml = buildPom(resolved, resolved.modules, NO_FRAGMENTS);
    const pom = parse(xml);
    expect(pom.properties['junit.version']).toBe('5.14.5');
    expect(pom.properties['allure.version']).toMatch(/^2\.35\./);
    const bom = managed(pom).find((d: X) => d.artifactId === 'junit-bom');
    expect(bom).toMatchObject({ groupId: 'org.junit', version: '${junit.version}', type: 'pom', scope: 'import' });
    const allure = deps(pom).find((d: X) => d.artifactId === 'allure-jupiter');
    expect(allure.scope).toBe('test');
    expect(xml).not.toMatch(/allure-junit5/);
    expect(xml.match(/<junit[\w.-]*\.version>[^<]*</g)).toEqual(['<junit.version>5.14.5<']);
    expect(xml).not.toMatch(/3\.1\.1/);
  });
});

describe('buildPom — BDD approach (Cucumber, Serenity)', () => {
  const pomOf = (choices: Record<string, string[]>) => {
    const resolved = resolveWith('single', choices);
    const xml = buildPom(resolved, resolved.modules, NO_FRAGMENTS);
    return { xml, pom: parse(xml) };
  };
  const depIds = (pom: X): string[] => deps(pom).map((d: X) => d.artifactId);

  it('classic (default) adds no BDD artifacts', () => {
    const { xml } = pomOf({});
    expect(xml).not.toMatch(/cucumber|serenity/);
  });

  it('cucumber with JUnit 6: BOM 8.1.0, JUnit Platform engine and the suite engine from the JUnit line', () => {
    const { pom } = pomOf({ approach: ['cucumber'] });
    expect(pom.properties['cucumber.version']).toBe('8.1.0');
    expect(pom.properties['junit-platform-suite.version']).toBeUndefined();
    // Version comes from the junit-bom the runner imports: no managed entry of its own.
    expect(managed(pom).find((d: X) => d.artifactId === 'junit-platform-suite')).toBeUndefined();
    expect(deps(pom).find((d: X) => d.artifactId === 'junit-platform-suite').version).toBeUndefined();
    expect(managed(pom).find((d: X) => d.artifactId === 'cucumber-bom')).toMatchObject({
      groupId: 'io.cucumber', version: '${cucumber.version}', type: 'pom', scope: 'import',
    });
    expect(depIds(pom)).toEqual(expect.arrayContaining(['cucumber-java', 'cucumber-junit-platform-engine', 'junit-platform-suite']));
    expect(depIds(pom)).not.toContain('cucumber-testng');
    for (const id of ['cucumber-java', 'cucumber-junit-platform-engine', 'junit-platform-suite']) {
      expect(deps(pom).find((d: X) => d.artifactId === id).scope).toBe('test');
    }
  });

  it('cucumber with JUnit 5: 7.34.9 with the Platform 1.14.5 suite, Allure on 2.35.6, no 8.x/3.x artifact', () => {
    const { xml, pom } = pomOf({ runner: ['junit5'], approach: ['cucumber'], reports: ['allure'] });
    expect(pom.properties['cucumber.version']).toBe('7.34.9');
    expect(pom.properties['junit-platform-suite.version']).toBeUndefined();
    expect(pom.properties['allure.version']).toBe('2.35.6');
    expect(xml).not.toMatch(/8\.1\.0|3\.1\.1|6\.1\.3/);
    expect(depIds(pom).filter((id: string) => id.startsWith('allure-cucumber'))).toEqual(['allure-cucumber7-jvm']);
    // The adapter version comes from allure-bom: no managed entry and no property of its own.
    expect(managed(pom).find((d: X) => d.artifactId === 'allure-cucumber7-jvm')).toBeUndefined();
    expect(pom.properties['allure-cucumber.version']).toBeUndefined();
  });

  it('cucumber 8 with Allure: exactly one adapter, allure-cucumber8-jvm, managed by allure-bom 3.1.1', () => {
    for (const runner of ['junit6', 'testng']) {
      const { pom } = pomOf({ runner: [runner], approach: ['cucumber'], reports: ['allure'] });
      expect(depIds(pom).filter((id: string) => id.startsWith('allure-cucumber')), runner).toEqual(['allure-cucumber8-jvm']);
      expect(pom.properties['allure.version'], runner).toBe('3.1.1');
    }
  });

  it('cucumber with TestNG: cucumber-testng instead of the JUnit Platform engine', () => {
    const { pom } = pomOf({ runner: ['testng'], approach: ['cucumber'] });
    expect(pom.properties['cucumber.version']).toBe('8.1.0');
    expect(depIds(pom)).toContain('cucumber-testng');
    expect(depIds(pom)).not.toContain('cucumber-junit-platform-engine');
    expect(depIds(pom)).not.toContain('junit-platform-suite');
  });

  it('serenity: 5.4.2 with JUnit 6, one version property', () => {
    const six = pomOf({ web: ['selenium'], approach: ['serenity'] });
    expect(six.pom.properties['serenity.version']).toBe('5.4.2');
    expect(depIds(six.pom)).toEqual(expect.arrayContaining(['serenity-core', 'serenity-junit5', 'serenity-cucumber']));
  });
});

describe('buildPom: Allure Report runtime (allure-maven reportVersion)', () => {
  const reportVersion = (choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): string | undefined => {
    const r = resolveWith(structure, choices);
    const pom = parse(buildPom(r, r.modules, NO_FRAGMENTS));
    return plugin(pom.build.pluginManagement.plugins.plugin, 'allure-maven')?.configuration?.reportVersion;
  };

  it('pins Allure Report 2.46.2 with allure alone', () => {
    expect(PLUGIN_VERSIONS.allureReport2).toBe('2.46.2');
    expect(reportVersion({ reports: ['allure'] })).toBe('2.46.2');
    expect(reportVersion({ reports: ['allure'] }, 'multi')).toBe('2.46.2');
  });

  it('the catalog defaults (allure) pin Allure Report 2', () => {
    expect(reportVersion({})).toBe('2.46.2');
  });

  it('allure + allure3 selects Allure Report 3.33.0', () => {
    expect(PLUGIN_VERSIONS.allureReport3).toBe('3.33.0');
    expect(reportVersion({ reports: ['allure', 'allure3'] })).toBe('3.33.0');
    expect(reportVersion({ reports: ['allure', 'allure3'] }, 'multi')).toBe('3.33.0');
  });

  it('keeps allure-maven out of the POM without allure', () => {
    const r = resolveWith('single', { reports: [] });
    expect(buildPom(r, r.modules, NO_FRAGMENTS)).not.toContain('allure-maven');
  });

  it('the allure3 catalog variant equals PLUGIN_VERSIONS.allureReport3 (R-P4)', () => {
    const allure3 = catalog.options.find((o) => o.id === 'allure3');
    expect(allure3?.versions.map((v) => v.version)).toEqual([PLUGIN_VERSIONS.allureReport3]);
  });
});
