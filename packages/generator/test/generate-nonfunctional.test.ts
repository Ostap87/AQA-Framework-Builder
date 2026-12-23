import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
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

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

type Choices = Record<string, string[]>;

function selectionOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): Selection {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  return {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: ['rest-assured'], reports: [], ci: [], ...choices },
  };
}

function treeOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): FileTree {
  return generate(resolve(catalog, selectionOf(structure, choices, includeExamples)), templates, META);
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';

const NF = ['axe-selenium', 'axe-playwright', 'visual-comparator', 'gatling', 'zap', 'dependency-check', 'toxiproxy'];
const UI_LIB = 'framework/framework-ui/src/main/java/com/example/demo';
const UI_TEST = 'tests/ui-tests/src/test/java/com/example/demo';
const NF_TEST = 'tests/nonfunctional-tests/src/test/java/com/example/demo';
const CI_FILES: Record<string, string> = {
  'github-actions': '.github/workflows/tests.yml',
  'gitlab-ci': '.gitlab-ci.yml',
  jenkins: 'Jenkinsfile',
  'azure-pipelines': 'azure-pipelines.yml',
  'bitbucket-pipelines': 'bitbucket-pipelines.yml',
  circleci: '.circleci/config.yml',
  teamcity: '.teamcity/settings.kts',
};
/** The VCS host each hosted CI needs; the rest run with the default (GitHub). */
const VCS_FOR: Record<string, string> = { 'gitlab-ci': 'gitlab', 'azure-pipelines': 'azure-repos', 'bitbucket-pipelines': 'bitbucket' };

const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;
/** The text of a test class before its declaration: the class-level annotations. */
const classHeader = (source: string): string => source.slice(0, source.search(/\bclass \w+Test\b/));

describe('Non-functional testing step (plan 3j)', () => {
  it('is an optional multi-select step after Test management with seven options, none by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(steps.indexOf('tms'), steps.indexOf('tms') + 3)).toEqual(['tms', 'nonfunctional', 'patterns']);
    expect(catalog.steps.find((s) => s.id === 'nonfunctional')).toMatchObject({ select: 'multi', required: false, order: 19 });
    expect(catalog.options.filter((o) => o.step === 'nonfunctional').map((o) => o.id).sort()).toEqual([...NF].sort());
    expect(defaultSelection(catalog, project).choices['nonfunctional'] ?? []).toEqual([]);
    expect(validateSelection(catalog, selectionOf('multi', { web: ['selenium', 'playwright'], nonfunctional: NF }))).toEqual([]);
  });

  it('axe-core needs its browser engine, the visual comparator any web engine', () => {
    const issues = (choices: Choices) => validateSelection(catalog, selectionOf('single', choices));
    expect(issues({ nonfunctional: ['axe-selenium'] })).not.toEqual([]);
    expect(issues({ web: ['playwright'], nonfunctional: ['axe-selenium'] })).not.toEqual([]);
    expect(issues({ web: ['selenide'], nonfunctional: ['axe-selenium'] })).toEqual([]);
    expect(issues({ web: ['selenium'], nonfunctional: ['axe-playwright'] })).not.toEqual([]);
    expect(issues({ nonfunctional: ['visual-comparator'] })).not.toEqual([]);
    expect(issues({ web: ['playwright'], nonfunctional: ['visual-comparator'] })).toEqual([]);
    expect(issues({ nonfunctional: ['gatling', 'zap', 'dependency-check', 'toxiproxy'] })).toEqual([]);
  });

  it('multi-module: UI helpers in framework-ui, UI checks in ui-tests, Gatling, ZAP and Toxiproxy in nonfunctional-tests', () => {
    const tree = treeOf('multi', { web: ['selenium', 'playwright'], nonfunctional: NF });
    for (const name of ['AccessibilityChecker', 'PlaywrightAccessibilityChecker', 'AccessibilityReport']) {
      expect(tree.has(`${UI_LIB}/ui/a11y/${name}.java`), name).toBe(true);
    }
    expect(tree.has(`${UI_LIB}/ui/visual/VisualComparator.java`)).toBe(true);
    expect(tree.has(`${UI_LIB}/ui/visual/VisualBaselines.java`)).toBe(true);
    for (const engine of ['selenium', 'playwright']) {
      expect(tree.has(`${UI_TEST}/tests/ui/${engine}/AccessibilityTest.java`), engine).toBe(true);
      expect(tree.has(`${UI_TEST}/tests/ui/${engine}/VisualTest.java`), engine).toBe(true);
    }
    expect(tree.has(`${NF_TEST}/tests/perf/DemoSutSimulation.java`)).toBe(true);
    expect(tree.has(`${NF_TEST}/tests/security/ZapSecurityTest.java`)).toBe(true);
    expect(tree.has(`${NF_TEST}/tests/resilience/ToxiproxyResilienceTest.java`)).toBe(true);
    expect(tree.has('tests/nonfunctional-tests/src/test/resources/logback-test.xml')).toBe(true);

    const nfPom = text(tree, 'tests/nonfunctional-tests/pom.xml');
    expect(nfPom).toContain('<artifactId>gatling-charts-highcharts</artifactId>');
    expect(nfPom).toContain('<artifactId>zap-clientapi</artifactId>');
    expect(nfPom).toContain('<artifactId>testcontainers-toxiproxy</artifactId>');
    expect(nfPom).toContain('<artifactId>gatling-maven-plugin</artifactId>');
    for (const pom of ['tests/ui-tests/pom.xml', 'tests/api-tests/pom.xml', 'framework/framework-ui/pom.xml']) {
      expect(text(tree, pom), pom).not.toMatch(/gatling|zap-clientapi|toxiproxy/);
    }
    expect(text(tree, 'framework/framework-ui/pom.xml')).toContain('<groupId>com.deque.html.axe-core</groupId>');

    const root = text(tree, 'pom.xml');
    for (const id of ['a11y', 'visual', 'perf', 'security', 'docker']) expect(count(root, `<id>${id}</id>`), id).toBe(1);
    expect(root).not.toContain('<artifactId>gatling-maven-plugin</artifactId>');
    expect(root).toContain('<artifactId>dependency-check-maven</artifactId>');
    expect(root).toContain('<excludedGroups>docker,a11y,visual,security</excludedGroups>');
  });

  it('single module: one perf profile with the Gatling plugin, Dependency-Check in the security profile', () => {
    const tree = treeOf('single', { web: ['selenide'], nonfunctional: NF.filter((id) => id !== 'axe-playwright') });
    const pom = text(tree, 'pom.xml');
    expect(count(pom, '<id>perf</id>')).toBe(1);
    expect(count(pom, '<artifactId>gatling-maven-plugin</artifactId>')).toBe(1);
    expect(pom).toContain('<nvdApiKeyEnvironmentVariable>NVD_API_KEY</nvdApiKeyEnvironmentVariable>');
    expect(pom).toContain('<failBuildOnCVSS>7</failBuildOnCVSS>');
    expect(count(pom, '<excludedGroups>docker,a11y,visual,security</excludedGroups>')).toBe(1);
    expect(tree.has(`${TEST}/tests/ui/selenide/AccessibilityTest.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/ui/selenide/VisualTest.java`)).toBe(true);
    expect(tree.has(`${MAIN}/ui/a11y/PlaywrightAccessibilityChecker.java`)).toBe(false);
    expect(tree.has(`${TEST}/tests/perf/DemoSutSimulation.java`)).toBe(true);
  });

  it('the smoke-level checks are not tagged with an excluded tag; the full scans are', () => {
    const junit = treeOf('single', { web: ['playwright'], nonfunctional: ['axe-playwright', 'visual-comparator'] });
    for (const name of ['AccessibilityTest', 'VisualTest']) {
      const source = text(junit, `${TEST}/tests/ui/playwright/${name}.java`);
      expect(classHeader(source), name).not.toContain('@Tag(');
      expect(source).toContain('@Tag("smoke")');
    }
    expect(text(junit, `${TEST}/tests/ui/playwright/AccessibilityTest.java`)).toContain('@Tag("a11y")');
    expect(text(junit, `${TEST}/tests/ui/playwright/VisualTest.java`)).toContain('@Tag("visual")');
    expect(text(junit, 'pom.xml')).toContain('<excludedGroups>a11y,visual</excludedGroups>');

    const testng = treeOf('single', { runner: ['testng'], web: ['selenium'], nonfunctional: ['axe-selenium'] });
    const a11y = text(testng, `${TEST}/tests/ui/selenium/AccessibilityTest.java`);
    expect(a11y).toContain('groups = "smoke"');
    expect(a11y).toContain('groups = "a11y"');
  });

  it('old selections keep their Surefire settings; Dependency-Check alone excludes no tag', () => {
    const docker = text(treeOf('single', { db: ['postgresql', 'jdbc', 'testcontainers'] }), 'pom.xml');
    expect(docker).toContain('<excludedGroups>docker</excludedGroups>');
    expect(docker).not.toMatch(/<id>(a11y|visual|perf|security)<\/id>/);
    const zap = text(treeOf('single', { protocols: ['kafka-clients'], nonfunctional: ['zap'] }), 'pom.xml');
    expect(zap).toContain('<excludedGroups>docker,security</excludedGroups>');
    const dc = text(treeOf('single', { nonfunctional: ['dependency-check'] }), 'pom.xml');
    expect(dc).not.toContain('<excludedGroups>');
    expect(dc).toContain('<id>security</id>');
    expect(dc).not.toMatch(/<id>(a11y|visual|perf)<\/id>/);
  });

  it('ZAP is tagged security and Toxiproxy docker; both are skipped without Docker', () => {
    const junit = treeOf('single', { nonfunctional: ['zap', 'toxiproxy'] });
    const zap = text(junit, `${TEST}/tests/security/ZapSecurityTest.java`);
    expect(zap).toContain('@Tag("security")');
    expect(zap).toContain('"zap.sh", "-daemon", "-silent",');
    expect(zap).toContain('isDockerAvailable()');
    const toxiproxy = text(junit, `${TEST}/tests/resilience/ToxiproxyResilienceTest.java`);
    expect(toxiproxy).toContain('@Tag("docker")');
    expect(toxiproxy).toContain('isDockerAvailable()');
    expect(text(junit, 'pom.xml')).toContain('<id>docker</id>');
    const testng = treeOf('single', { runner: ['testng'], nonfunctional: ['zap', 'toxiproxy'] });
    expect(text(testng, `${TEST}/tests/security/ZapSecurityTest.java`)).toContain('groups = "security"');
    expect(text(testng, `${TEST}/tests/resilience/ToxiproxyResilienceTest.java`)).toContain('groups = "docker"');
  });

  it('Gatling: a simulation with assertions; Gatling logs through the chosen backend, else through its own quiet Logback', () => {
    const gatlingEntry = (tree: FileTree) => /<artifactId>gatling-charts-highcharts<\/artifactId>[\s\S]*?<\/dependency>/.exec(text(tree, 'pom.xml'))?.[0] ?? '';
    const log4j2 = treeOf('single', { logging: ['log4j2'], nonfunctional: ['gatling'] });
    const simulation = text(log4j2, `${TEST}/tests/perf/DemoSutSimulation.java`);
    expect(simulation).toContain('extends Simulation');
    expect(simulation).toContain('constantUsersPerSec');
    expect(simulation).toContain('percentile(95');
    // With Log4j 2 Gatling's Logback is excluded (one SLF4J provider), and no Logback configuration is generated.
    expect(gatlingEntry(log4j2)).toContain('<artifactId>logback-classic</artifactId>');
    expect(log4j2.has('src/test/resources/logback-test.xml')).toBe(false);
    const logback = treeOf('single', { logging: ['slf4j-logback'], nonfunctional: ['gatling'] });
    expect(gatlingEntry(logback)).not.toContain('<exclusions>');
    expect(text(logback, 'src/test/resources/logback-test.xml')).not.toContain('io.gatling');
    const none = treeOf('single', { logging: [], nonfunctional: ['gatling'] });
    expect(gatlingEntry(none)).not.toContain('<exclusions>');
    expect(text(none, 'src/test/resources/logback-test.xml')).toContain('io.gatling');
  });

  it('with Cucumber the helpers, the simulation and the profiles are generated, the example tests are not', () => {
    const tree = treeOf('single', { approach: ['cucumber'], web: ['selenium'], nonfunctional: ['axe-selenium', 'visual-comparator', 'gatling', 'zap'] });
    expect(tree.has(`${MAIN}/ui/a11y/AccessibilityChecker.java`)).toBe(true);
    expect(tree.has(`${MAIN}/ui/visual/VisualComparator.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/perf/DemoSutSimulation.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => /AccessibilityTest|VisualTest|ZapSecurityTest|UiEvidence/.test(p))).toEqual([]);
    expect(text(tree, 'pom.xml')).toContain('<id>a11y</id>');
  });

  it('without examples the helpers and the simulation stay; the example tests go', () => {
    const tree = treeOf('single', { web: ['playwright'], nonfunctional: ['axe-playwright', 'visual-comparator', 'gatling', 'zap', 'toxiproxy'] }, false);
    expect(tree.has(`${MAIN}/ui/a11y/PlaywrightAccessibilityChecker.java`)).toBe(true);
    expect(tree.has(`${MAIN}/ui/visual/VisualBaselines.java`)).toBe(true);
    const simulation = text(tree, `${TEST}/tests/perf/DemoSutSimulation.java`);
    expect(simulation).toContain('Config.baseUrl()');
    expect(simulation).not.toContain('DemoSut.shared()');
    expect([...tree.keys()].filter((p) => /AccessibilityTest|VisualTest|ZapSecurityTest|ToxiproxyResilienceTest/.test(p))).toEqual([]);
  });

  it('every CI gets a nightly nonfunctional job that runs each chosen profile', () => {
    const choices = { web: ['playwright'], nonfunctional: ['axe-playwright', 'visual-comparator', 'gatling', 'dependency-check'] };
    for (const [ci, file] of Object.entries(CI_FILES)) {
      const vcs = { vcs: [VCS_FOR[ci] ?? 'github'], ci: [ci] };
      const config = text(treeOf('single', { ...choices, ...vcs }), file);
      for (const run of ['test -Pa11y', 'test -Pvisual', 'verify -Pperf', 'verify -Psecurity']) {
        expect(config, `${ci}: ${run}`).toContain(`-B ${run} -Denv=dev`);
      }
      expect(config, ci).toContain('NVD_API_KEY');
      if (file.endsWith('.yml')) expect(() => parse(config, { merge: true }), ci).not.toThrow();
      // Kotlin interpolates $name and ${...} in raw strings; the shell must get ${'$'}name.
      if (file.endsWith('.kts')) expect(config.replaceAll("${'$'}", ''), ci).not.toMatch(/\$[A-Za-z_{]/);
      const plain = text(treeOf('single', vcs), file);
      expect(plain, ci).not.toMatch(/-Pa11y|-Pperf|NVD_API_KEY/);
      // The nightly job list must stay valid YAML next to a browser matrix (CircleCI lists both in one workflow).
      const matrix = text(treeOf('single', { ...choices, ...vcs, browsers: ['chrome', 'firefox'] }), file);
      if (file.endsWith('.yml')) expect(() => parse(matrix, { merge: true }), `${ci} with a browser matrix`).not.toThrow();
    }
    const perfOnly = text(treeOf('single', { nonfunctional: ['gatling'], ci: ['github-actions'] }), CI_FILES['github-actions']!);
    expect(perfOnly).toContain('-B verify -Pperf -Denv=dev');
    expect(perfOnly).not.toMatch(/-Pa11y|-Pvisual|-Psecurity|NVD_API_KEY/);
    // FU-4: the NVD key reaches the Dependency-Check step alone, not the job.
    const gha = parse(text(treeOf('single', { ...choices, ci: ['github-actions'] }), CI_FILES['github-actions']!)) as {
      jobs: Record<string, { env?: object; steps: { name?: string; env?: object }[] }>;
    };
    const nonfunctional = gha.jobs['nonfunctional']!;
    expect(nonfunctional.env).toBeUndefined();
    expect(nonfunctional.steps.filter((s) => s.env).map((s) => [s.name, s.env])).toEqual([
      ['Run the security checks', { NVD_API_KEY: '${{ secrets.NVD_API_KEY }}' }],
    ]);
    // Fifteen projects: more than the default 5 s while the other test files run in parallel.
  }, 60_000);

  it('README describes the chosen checks and their profiles', () => {
    const readme = text(treeOf('single', { nonfunctional: ['gatling', 'dependency-check'] }), 'README.md');
    expect(readme).toContain('## Non-functional testing');
    expect(readme).toContain('mvnw verify -Pperf');
    expect(readme).toContain('NVD_API_KEY');
    expect(readme).not.toContain('-Pa11y');
    expect(text(treeOf('single', {}), 'README.md')).not.toContain('## Non-functional testing');
  });
});