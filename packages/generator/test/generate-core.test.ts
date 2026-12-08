import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

/** Reads templates from disk; an absent folder lists as empty. */
function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

/** `base` without the files of the `hidden` folders, plus in-memory files (path → content). */
function withFiles(base: TemplateSource, files: Record<string, string>, hidden: string[] = []): TemplateSource {
  const hiddenFolder = (p: string): boolean => hidden.some((h) => p === h || p.startsWith(`${h}/`));
  return {
    list(folder) {
      const extra = Object.keys(files).filter((p) => p.startsWith(`${folder}/`));
      return [...(hiddenFolder(folder) ? [] : base.list(folder)), ...extra].sort();
    },
    read(path) {
      return files[path] ?? base.read(path);
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

/** Catalog defaults without web, api, reports and ci (those are covered by generate-web-api.test.ts), plus `choices` overrides. */
function resolveWith(structure: 'single' | 'multi', choices: Record<string, string[]> = {}): ResolvedProject {
  const base = defaultSelection(catalog, project);
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: [], reports: [], ci: [], ...choices },
  };
  return resolve(catalog, selection);
}

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const SRC_MAIN = 'src/main/java/com/example/demo';
const SRC_TEST = 'src/test/java/com/example/demo';

describe('generate — single module, JUnit 6 (core defaults)', () => {
  let resolved: ResolvedProject;
  let tree: FileTree;
  beforeAll(() => {
    resolved = resolveWith('single');
    tree = generate(resolved, templates, META);
  });

  it('emits the root files', () => {
    for (const path of [
      'pom.xml', 'README.md', '.gitignore', '.gitattributes', '.editorconfig', '.env.example',
      'framework-builder.json', 'mvnw', 'mvnw.cmd', '.mvn/wrapper/maven-wrapper.properties',
      'init-git.ps1', 'init-git.sh',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
  });

  it('marks mvnw and init-git.sh executable and leaves other modes unset', () => {
    expect(tree.get('mvnw')?.mode).toBe(0o755);
    expect(tree.get('init-git.sh')?.mode).toBe(0o755);
    expect(tree.get('mvnw.cmd')?.mode).toBeUndefined();
    expect(tree.get('README.md')?.mode).toBeUndefined();
  });

  it('uses CRLF in mvnw.cmd and LF everywhere else', () => {
    const cmd = text(tree, 'mvnw.cmd');
    expect(cmd).toContain('\r\n');
    expect(cmd.replace(/\r\n/g, '')).not.toContain('\n');
    for (const [path, { content }] of tree) {
      if (path.endsWith('.cmd') || typeof content !== 'string') continue;
      expect(content, path).not.toContain('\r');
    }
  });

  it('mvnw.cmd works with a hidden ~/.m2 (Get-Item -Force, backported from upstream maven-wrapper)', () => {
    const getItems = text(tree, 'mvnw.cmd').match(/\(Get-Item [^)]*\)/g) ?? [];
    expect(getItems).toHaveLength(2);
    for (const call of getItems) expect(call).toBe('(Get-Item -Path $MAVEN_M2_PATH -Force)');
  });

  it('pins Maven 3.9.16 and wrapper 3.3.4 (only-script)', () => {
    const props = text(tree, '.mvn/wrapper/maven-wrapper.properties');
    expect(props).toContain('wrapperVersion=3.3.4');
    expect(props).toContain('distributionType=only-script');
    expect(props).toContain('apache-maven-3.9.16-bin.zip');
  });

  it('writes framework-builder.json with versions and the selection, without a timestamp', () => {
    const json = JSON.parse(text(tree, 'framework-builder.json'));
    expect(json).toEqual({ generatorVersion: '0.1.0', catalogVersion: '2026.12.12', selection: resolved.selection });
    expect(text(tree, 'framework-builder.json')).toBe(
      `${JSON.stringify({ generatorVersion: '0.1.0', catalogVersion: '2026.12.12', selection: resolved.selection }, null, 2)}\n`,
    );
  });

  it('writes one config file per environment', () => {
    expect(text(tree, 'src/main/resources/config/dev.properties')).toMatch(/^env\.name=dev$/m);
    expect(text(tree, 'src/main/resources/config/stage.properties')).toMatch(/^env\.name=stage$/m);
    expect([...tree.keys()].filter((p) => p.startsWith('src/main/resources/config/'))).toHaveLength(2);
  });

  it('places config, demo SUT and its pages in src/main, runner code in src/test', () => {
    for (const path of [
      `${SRC_MAIN}/core/config/Config.java`,
      `${SRC_MAIN}/core/config/ConfigLoader.java`,
      `${SRC_MAIN}/core/DemoSut.java`,
      'src/main/resources/demo-sut/index.html',
      'src/main/resources/demo-sut/login.html',
      `${SRC_TEST}/tests/BaseTest.java`,
      `${SRC_TEST}/tests/FrameworkSmokeTest.java`,
      `${SRC_TEST}/tests/config/ConfigPrecedenceTest.java`,
      `${SRC_TEST}/tests/support/TestNameMdcExtension.java`,
      'src/test/resources/junit-platform.properties',
      'src/test/resources/logback-test.xml',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect([...tree.keys()].some((p) => p.includes('testng'))).toBe(false);
  });

  it('expands every path token and declares packages matching directories', () => {
    for (const [path, { content }] of tree) {
      expect(path, path).not.toMatch(/\{\{|\.hbs$|\\/);
      if (!path.endsWith('.java')) continue;
      const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
      expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
    }
  });

  it('contains no TODO markers and no non-empty password values', () => {
    for (const [path, { content }] of tree) {
      expect(content, path).not.toMatch(/TODO/);
      expect(content, path).not.toMatch(/password=(?!\s*$|''|"")/im);
    }
  });

  it('.env.example only lists keys with empty values', () => {
    const lines = text(tree, '.env.example').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#'));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/^[A-Z][A-Z0-9_]*=$/);
  });

  it('wires the MDC test name through logback-test.xml and the JUnit extension', () => {
    expect(text(tree, 'src/test/resources/logback-test.xml')).toContain('%X{testName}');
    expect(text(tree, 'src/test/resources/logback-test.xml')).toContain('target/logs/run.log');
    expect(text(tree, `${SRC_TEST}/tests/BaseTest.java`)).toContain('@ExtendWith(TestNameMdcExtension.class)');
    expect(text(tree, `${SRC_TEST}/tests/FrameworkSmokeTest.java`)).toContain('@Tag("smoke")');
    expect(text(tree, 'src/test/resources/junit-platform.properties')).toMatch(
      /^junit\.jupiter\.execution\.parallel\.enabled=false$/m,
    );
  });

  it('checks env.name in the environment file itself, so a host ENV_NAME variable cannot break the smoke test', () => {
    const smoke = text(tree, `${SRC_TEST}/tests/FrameworkSmokeTest.java`);
    expect(smoke).not.toContain('ConfigLoader.get("env.name")');
    expect(smoke).toContain('assertEquals(Config.env(), envNameInFile());');
    expect(smoke).toContain('return properties.getProperty("env.name");');
    expect(smoke).toContain('String resource = "config/" + Config.env() + ".properties";');
  });

  it('feeds the JUnit runner POM fragment into the project POM', () => {
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('JUnit5StatelessTestsetInfoReporter');
    expect(pom).toMatch(/<profile>\s*<id>smoke<\/id>[\s\S]*?<groups>smoke<\/groups>/);
  });

  it('writes a README with quick start, stack, structure and generator stamp', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('# Demo Tests');
    expect(readme).toContain('Automated tests for the demo product');
    expect(readme).toContain('./mvnw test -Psmoke -Denv=dev');
    expect(readme).toContain('mvnw.cmd test -Psmoke -Denv=dev');
    expect(readme).toContain('JDK 21');
    expect(readme).toMatch(/\| JUnit 6 \| .+ \| 6\.1\.3 \|/);
    expect(readme).toMatch(/\| SLF4J \+ Logback \| .+ \| 1\.6\.8 \|/);
    expect(readme).toContain('config/stage.properties');
    expect(readme).toContain('Generated by AQA Framework Builder 0.1.0, catalog 2026.12.12');
    expect(readme).not.toContain('Allure');
    // The GitHub option's stack row names GitHub Actions; the CI section itself is absent.
    expect(readme).not.toContain('## Continuous integration');
  });

  it('is deterministic', () => {
    const again = generate(resolved, templates, META);
    expect([...again.entries()]).toEqual([...tree.entries()]);
  });
});

describe('generate — TestNG', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = generate(resolveWith('single', { runner: ['testng'] }), templates, META);
  });

  it('emits TestNG suites instead of junit-platform.properties', () => {
    expect(tree.has('src/test/resources/testng-smoke.xml')).toBe(true);
    expect(tree.has('src/test/resources/testng-regression.xml')).toBe(true);
    expect(tree.has('src/test/resources/junit-platform.properties')).toBe(false);
    expect([...tree.keys()].some((p) => p.endsWith('TestNameMdcExtension.java'))).toBe(false);
  });

  it('smoke suite runs the smoke group over the base package', () => {
    const smoke = text(tree, 'src/test/resources/testng-smoke.xml');
    expect(smoke).toContain('<include name="smoke"/>');
    expect(smoke).toContain('<package name="com.example.demo.*"/>');
    expect(text(tree, 'src/test/resources/testng-regression.xml')).not.toContain('<include name="smoke"/>');
  });

  it('selects smoke by group in the POM, not by suite file (Surefire 3.6 runs TestNG on the JUnit Platform)', () => {
    const pom = new XMLParser({ isArray: (n) => n === 'profile' || n === 'plugin' }).parse(text(tree, 'pom.xml')).project;
    const smoke = pom.profiles.profile.find((p: { id: string }) => p.id === 'smoke');
    expect(smoke.build.pluginManagement.plugins.plugin[0].configuration.groups).toBe('smoke');
    expect(text(tree, 'pom.xml')).not.toContain('suiteXmlFile');
    expect(text(tree, 'pom.xml')).not.toContain('JUnit5StatelessTestsetInfoReporter');
  });

  it('uses TestNG groups in the smoke test', () => {
    expect(text(tree, `${SRC_TEST}/tests/FrameworkSmokeTest.java`)).toContain('groups = "smoke"');
    expect(text(tree, `${SRC_TEST}/tests/BaseTest.java`)).toContain('alwaysRun = true');
  });

  it('checks env.name in the environment file itself, so a host ENV_NAME variable cannot break the smoke test', () => {
    const smoke = text(tree, `${SRC_TEST}/tests/FrameworkSmokeTest.java`);
    expect(smoke).not.toContain('ConfigLoader.get("env.name")');
    expect(smoke).toContain('assertEquals(envNameInFile(), Config.env());');
  });
});

describe('generate — options toggle content', () => {
  it('without logging: no logback-test.xml and no MDC code', () => {
    const tree = generate(resolveWith('single', { logging: [] }), templates, META);
    expect(tree.has('src/test/resources/logback-test.xml')).toBe(false);
    expect([...tree.keys()].some((p) => p.endsWith('TestNameMdcExtension.java'))).toBe(false);
    expect(text(tree, `${SRC_TEST}/tests/BaseTest.java`)).not.toMatch(/MDC|slf4j|ExtendWith/);
  });

  it('README mentions reports and CI only when those options are chosen', () => {
    const tree = generate(resolveWith('single', { reports: ['allure'], ci: ['github-actions'] }), templates, META);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('Allure');
    expect(readme).toContain('GitHub Actions');
    expect(tree.has('src/test/resources/allure.properties')).toBe(true);
    expect(tree.has('.github/workflows/tests.yml')).toBe(true);
  });

  it('README lists Known caveats from warnWith constraints only when one applies', () => {
    const warned: Catalog = {
      ...catalog,
      options: catalog.options.map((o) =>
        o.id === 'junit6'
          ? {
              ...o,
              constraints: [
                ...(o.constraints ?? []),
                { type: 'warnWith', options: ['slf4j-logback'], reason: { en: 'Heads up & <care>.', uk: 'Увага.' } },
                { type: 'warnWith', options: ['testng'], reason: { en: 'Never shown.', uk: 'Ніколи.' } },
              ],
            }
          : o,
      ),
    };
    const base = defaultSelection(warned, project);
    const selection: Selection = { ...base, choices: { ...base.choices, web: [], api: [], reports: [], ci: [] } };
    const readme = text(generate(resolve(warned, selection), templates, META), 'README.md');
    expect(readme).toContain('## Known caveats');
    expect(readme).toContain('- JUnit 6: Heads up & <care>.');
    expect(readme).not.toContain('Never shown.');
    expect(readme.indexOf('## Known caveats')).toBeLessThan(readme.indexOf('Generated by AQA Framework Builder'));

    const without = { ...selection, choices: { ...selection.choices, logging: [] } };
    expect(text(generate(resolve(warned, without), templates, META), 'README.md')).not.toContain('Known caveats');
  });

  it('sets has.jupiter for junit5 and junit6 but not for testng; junit5 shares the Jupiter templates', () => {
    for (const runner of ['junit5', 'junit6']) {
      const tree = generate(resolveWith('single', { runner: [runner] }), templates, META);
      expect(tree.has('src/test/resources/junit-platform.properties'), runner).toBe(true);
      expect(text(tree, 'README.md'), runner).toContain(runner === 'junit5' ? 'JUnit 5' : 'JUnit 6');
    }
    const testng = generate(resolveWith('single', { runner: ['testng'] }), templates, META);
    expect(testng.has('src/test/resources/junit-platform.properties')).toBe(false);
  });

  it('throws a clear error when a template folder is missing', () => {
    expect(() => generate(resolveWith('single'), withFiles(templates, {}, ['runner-jupiter']), META)).toThrow(
      /Template folder "runner-jupiter".*"junit6"/,
    );
  });

  it('rejects unknown path tokens and unknown fragment files', () => {
    expect(() =>
      generate(resolveWith('single'), withFiles(templates, { 'core/{{nope}}/x.txt': 'x' }), META),
    ).toThrow(/\{\{nope\}\}/);
    expect(() =>
      generate(resolveWith('single'), withFiles(templates, { 'core/pom/build.xml': '<x/>' }), META),
    ).toThrow(/core\/pom\/build\.xml/);
  });
});

describe('generate — multi module', () => {
  it('without tests modules: library and runner code go to framework-core', () => {
    const resolved = resolveWith('multi');
    const tree = generate(resolved, templates, META);
    for (const path of [
      'pom.xml', 'README.md', 'mvnw', 'framework-builder.json',
      'framework-core/pom.xml',
      `framework-core/${SRC_MAIN}/core/config/ConfigLoader.java`,
      `framework-core/${SRC_MAIN}/core/DemoSut.java`,
      'framework-core/src/main/resources/demo-sut/index.html',
      'framework-core/src/main/resources/config/dev.properties',
      `framework-core/${SRC_TEST}/tests/BaseTest.java`,
      'framework-core/src/test/resources/logback-test.xml',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(tree.has('framework-core/README.md')).toBe(false);
    expect(tree.has('framework-core/mvnw')).toBe(false);
    expect(text(tree, 'README.md')).toMatch(/framework-core\//);
  });

  it('with an api module: src/main to framework-api, src/test and tests fragments to api-tests', () => {
    // Stand-ins replace the real api-rest-assured folder, so the routing rules are checked in isolation.
    const source = withFiles(templates, {
      'api-rest-assured/src/main/java/{{packagePath}}/api/ApiClient.java.hbs':
        'package {{project.basePackage}}.api;\n\npublic final class ApiClient {}\n',
      'api-rest-assured/src/test/java/{{packagePath}}/tests/api/UserSmokeTest.java.hbs':
        'package {{project.basePackage}}.tests.api;\n\nclass UserSmokeTest {}\n',
      'api-rest-assured/pom/library/dependencies.xml':
        '<dependency>\n  <groupId>org.example</groupId>\n  <artifactId>library-fragment</artifactId>\n</dependency>\n',
      'api-rest-assured/pom/tests/dependencies.xml.hbs':
        '{{#if has.allure}}<dependency><groupId>x</groupId><artifactId>never</artifactId></dependency>{{/if}}\n',
    }, ['api-rest-assured']);
    const tree = generate(resolveWith('multi', { api: ['rest-assured'] }), source, META);
    // framework-core + framework-api keep their `framework` group; the lone api-tests is promoted.
    expect(tree.has(`framework/framework-api/${SRC_MAIN}/api/ApiClient.java`)).toBe(true);
    expect(tree.has(`api-tests/${SRC_TEST}/tests/api/UserSmokeTest.java`)).toBe(true);
    expect(tree.has(`api-tests/${SRC_TEST}/tests/BaseTest.java`)).toBe(true);
    expect(tree.has('api-tests/src/test/resources/junit-platform.properties')).toBe(true);
    expect(tree.has(`framework/framework-core/${SRC_MAIN}/core/DemoSut.java`)).toBe(true);
    expect([...tree.keys()].some((p) => p.startsWith('framework/framework-core/src/test/'))).toBe(false);
    for (const pom of ['pom.xml', 'framework/pom.xml', 'framework/framework-core/pom.xml', 'framework/framework-api/pom.xml', 'api-tests/pom.xml']) {
      expect(tree.has(pom), pom).toBe(true);
    }
    expect(text(tree, 'framework/framework-api/pom.xml')).toContain('<artifactId>library-fragment</artifactId>');
    expect(text(tree, 'api-tests/pom.xml')).not.toContain('library-fragment');
    expect(text(tree, 'api-tests/pom.xml')).not.toContain('never');
    expect(text(tree, 'api-tests/pom.xml')).toContain('JUnit5StatelessTestsetInfoReporter');
  });
});

describe('generate — includeExamples: false (core only)', () => {
  const withoutExamples = (structure: 'single' | 'multi', choices: Record<string, string[]> = {}): FileTree => {
    const base = defaultSelection(catalog, { ...project, includeExamples: false });
    const selection: Selection = {
      ...base,
      structure,
      choices: { ...base.choices, web: [], api: [], reports: [], ci: [], ...choices },
    };
    return generate(resolve(catalog, selection), templates, META);
  };
  const EXAMPLE_CODE = /DemoSut|demoSut|demo-sut|demo\.sut|demo SUT|demo application/;

  it.each([
    ['single, JUnit 6', 'single', {}, ''],
    ['single, TestNG', 'single', { runner: ['testng'] }, ''],
    ['multi, JUnit 6', 'multi', {}, 'framework-core/'],
  ] as [string, 'single' | 'multi', Record<string, string[]>, string][])(
    '%s: omits the demo SUT and keeps the framework layer',
    (_name, structure, choices, dir) => {
      const tree = withoutExamples(structure, choices);
      const all = [...tree.keys()];
      expect(all.filter((p) => /DemoSut|demo-sut/.test(p))).toEqual([]);
      for (const path of [
        'pom.xml', 'README.md', 'framework-builder.json', 'mvnw',
        `${dir}src/main/resources/config/dev.properties`,
        `${dir}${SRC_MAIN}/core/config/Config.java`,
        `${dir}${SRC_MAIN}/core/config/ConfigLoader.java`,
        `${dir}${SRC_TEST}/tests/BaseTest.java`,
        `${dir}${SRC_TEST}/tests/FrameworkSmokeTest.java`,
        `${dir}${SRC_TEST}/tests/config/ConfigPrecedenceTest.java`,
        `${dir}src/test/resources/logback-test.xml`,
      ]) {
        expect(tree.has(path), path).toBe(true);
      }
      // Kept code does not reference the omitted classes, and the README does not point to them.
      for (const [path, { content }] of tree) expect(content, path).not.toMatch(EXAMPLE_CODE);
      for (const [path, { content }] of tree) {
        if (!path.endsWith('.java')) continue;
        const pkg = /^package ([\w.]+);/m.exec(content as string)?.[1];
        expect(pkg, path).toBe(path.replace(/^.*src\/(main|test)\/java\//, '').replace(/\/[^/]+$/, '').replace(/\//g, '.'));
      }
    },
  );

  it('keeps the smoke check of the configuration and the logging context in BaseTest', () => {
    const tree = withoutExamples('single');
    const smoke = text(tree, `${SRC_TEST}/tests/FrameworkSmokeTest.java`);
    expect(smoke).toContain('@Tag("smoke")');
    expect(smoke).toContain('void readsSelectedEnvironmentFile()');
    expect(smoke).not.toContain('HttpClient');
    const baseTest = text(tree, `${SRC_TEST}/tests/BaseTest.java`);
    expect(baseTest).toContain('@ExtendWith(TestNameMdcExtension.class)');
    expect(baseTest).not.toContain('BeforeAll');
    const testngBase = text(withoutExamples('single', { runner: ['testng'] }), `${SRC_TEST}/tests/BaseTest.java`);
    expect(testngBase).toContain('TestLog.start(');
    expect(testngBase).not.toContain('BeforeClass');
  });
});
