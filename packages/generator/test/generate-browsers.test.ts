import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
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

function selectionOf(choices: Record<string, string[]>): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, choices: { ...base.choices, ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}): FileTree => generate(resolve(catalog, selectionOf(choices)), templates, META);
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};
const find = (tree: FileTree, suffix: string): string => {
  const path = [...tree.keys()].find((p) => p.endsWith(suffix));
  if (!path) throw new Error(`no file ending with ${suffix}`);
  return text(tree, path);
};
type Yaml = Record<string, any>;
const yamlOf = (tree: FileTree, path: string): Yaml => parse(text(tree, path), { merge: true }) as Yaml;

const CI_FILES: Record<string, string> = {
  'github-actions': '.github/workflows/tests.yml',
  jenkins: 'Jenkinsfile',
  'gitlab-ci': '.gitlab-ci.yml',
  'azure-pipelines': 'azure-pipelines.yml',
  'bitbucket-pipelines': 'bitbucket-pipelines.yml',
  teamcity: '.teamcity/settings.kts',
  circleci: '.circleci/config.yml',
};
const VCS_FOR: Record<string, string> = {
  'github-actions': 'github',
  jenkins: 'github',
  'gitlab-ci': 'gitlab',
  'azure-pipelines': 'azure-repos',
  'bitbucket-pipelines': 'bitbucket',
  teamcity: 'github',
  circleci: 'github',
};
const QUALITY = ['checkstyle', 'sonar'];
const ciTree = (ci: string, browsers: string[], web = ['playwright']): FileTree =>
  treeOf({ vcs: [VCS_FOR[ci]!], ci: [ci], quality: QUALITY, web, browsers });

describe('Browsers step (plan 3e3)', () => {
  it('offers four browsers, none chosen by default', () => {
    const options = catalog.options.filter((o) => o.step === 'browsers').map((o) => o.id).sort();
    expect(options).toEqual(['chrome', 'edge', 'firefox', 'webkit']);
    expect(defaultSelection(catalog, project).choices['browsers'] ?? []).toEqual([]);
  });

  it('needs a web engine, and WebKit needs Playwright, fixed in the Web UI step', () => {
    expect(stateOf({ web: [] }, 'firefox')).toMatchObject({ state: 'disabled', reasons: [{ fixStep: 'web' }] });
    expect(stateOf({ web: ['selenium'] }, 'firefox')?.state).not.toBe('disabled');
    const webkit = stateOf({ web: ['selenium'] }, 'webkit');
    expect(webkit?.state).toBe('disabled');
    expect(webkit?.state === 'disabled' ? webkit.reasons.map((r) => r.fixStep) : []).toEqual(['web', 'web']);
    expect(stateOf({ web: ['playwright'] }, 'webkit')?.state).not.toBe('disabled');
  });
});

describe('browser.name key and factories (plan 3e3)', () => {
  it('writes browser.name with the first chosen browser, chrome without a choice', () => {
    expect(text(treeOf({ web: ['playwright'], browsers: ['webkit', 'firefox'] }), 'src/main/resources/config/dev.properties')).toMatch(/^browser\.name=firefox$/m);
    expect(text(treeOf({ web: ['selenium'] }), 'src/main/resources/config/dev.properties')).toMatch(/^browser\.name=chrome$/m);
    expect(text(treeOf({ web: [], mobile: [], desktop: [] }), 'src/main/resources/config/dev.properties')).not.toContain('browser.name');
    const conf = text(treeOf({ web: ['selenide'], config: ['typesafe-config'], browsers: ['edge'] }), 'src/main/resources/config/dev.conf');
    expect(conf).toMatch(/^browser\.name = "edge"$/m);
  });

  it('Config.browserName() defaults to the first chosen browser', () => {
    expect(find(treeOf({ web: ['playwright'], browsers: ['edge', 'webkit'] }), '/Config.java')).toContain('ConfigLoader.get("browser.name", "edge")');
  });

  it('every engine launches the browser named by browser.name', () => {
    const playwright = find(treeOf({ web: ['playwright'] }), '/PlaywrightFactory.java');
    for (const call of ['playwright.chromium()', 'playwright.firefox()', 'playwright.webkit()', 'setChannel("msedge")']) expect(playwright).toContain(call);
    const selenium = find(treeOf({ web: ['selenium', 'webdrivermanager'] }), '/DriverFactory.java');
    for (const call of ['new ChromeDriver(', 'new FirefoxDriver(', 'new EdgeDriver(', 'WebDriverManager.firefoxdriver()', 'WebDriverManager.edgedriver()']) expect(selenium).toContain(call);
    const selenide = find(treeOf({ web: ['selenide'] }), '/SelenideFactory.java');
    expect(selenide).toContain('Configuration.browser = browser;');
    const serenityTree = treeOf({ approach: ['serenity'], web: ['selenium'], runner: ['junit6'], browsers: ['firefox'] });
    const serenity = find(serenityTree, '/serenity.conf');
    expect(serenity).toContain('webdriver {\n  driver = firefox\n}');
    expect(serenity).not.toContain('${?');
    expect(serenity).toContain('"moz:firefoxOptions"');
    expect(serenity).toContain('browserName = "MicrosoftEdge"');
    const listener = find(serenityTree, '/SerenityBrowser.java');
    expect(listener).toContain('driver = Config.browserName();');
    expect(listener).toContain('System.setProperty("environment", driver);');
    expect(find(serenityTree, '/org.junit.platform.launcher.LauncherSessionListener').trim()).toBe('com.example.demo.tests.support.SerenityBrowser');
  });
});

describe('browser matrix in CI (plan 3e3)', () => {
  it.each(Object.keys(CI_FILES))('%s: no matrix and unchanged Playwright libraries with one browser', (ci) => {
    for (const browsers of [[], ['firefox']]) {
      const file = text(ciTree(ci, browsers), CI_FILES[ci]!);
      expect(file).not.toContain('BROWSER_NAME');
      expect(file).not.toMatch(/\bmatrix\b/);
      expect(file.match(/sonar:sonar/g), ci).toHaveLength(1);
    }
    if (ci !== 'jenkins' && ci !== 'teamcity') expect(text(ciTree(ci, []), CI_FILES[ci]!)).toContain('install-deps chromium\n');
  });

  it('GitHub Actions: strategy.matrix with BROWSER_NAME and per-browser artifact names', () => {
    const tree = ciTree('github-actions', ['webkit', 'firefox', 'chrome']);
    const job = yamlOf(tree, CI_FILES['github-actions']!)['jobs']['tests'];
    expect(job['strategy']).toEqual({ 'fail-fast': false, matrix: { browser: ['chrome', 'firefox', 'webkit'] } });
    expect(job['env']['BROWSER_NAME']).toBe('${{ matrix.browser }}');
    const names = job['steps'].filter((s: Yaml) => s['uses'] === 'actions/upload-artifact@v7').map((s: Yaml) => s['with']['name']);
    expect(names).toEqual(['allure-results-${{ matrix.browser }}', 'test-logs-${{ matrix.browser }}']);
    expect(text(tree, CI_FILES['github-actions']!)).toContain('install-deps chromium firefox webkit\n');
  });

  it('GitLab CI: parallel matrix over BROWSER_NAME', () => {
    const ci = yamlOf(ciTree('gitlab-ci', ['firefox', 'edge'], ['selenium']), CI_FILES['gitlab-ci']!);
    expect(ci['tests']['parallel']).toEqual({ matrix: [{ BROWSER_NAME: ['firefox', 'edge'] }] });
    expect(ci['quality']['parallel']).toBeUndefined();
  });

  it('Azure Pipelines: strategy.matrix with BROWSER_NAME and per-browser artifacts', () => {
    const ci = yamlOf(ciTree('azure-pipelines', ['chrome', 'firefox']), CI_FILES['azure-pipelines']!);
    expect(ci['jobs'][0]['strategy']).toEqual({ matrix: { chrome: { BROWSER_NAME: 'chrome' }, firefox: { BROWSER_NAME: 'firefox' } } });
    const publish = ci['jobs'][0]['steps'].find((s: Yaml) => s['task'] === 'PublishPipelineArtifact@1');
    expect(publish['inputs']['artifact']).toBe('test-logs-$(BROWSER_NAME)');
    expect(ci['jobs'][1]['strategy']).toBeUndefined();
  });

  it('Bitbucket Pipelines: one parallel step per browser for pull requests and the nightly run', () => {
    const ci = yamlOf(ciTree('bitbucket-pipelines', ['chrome', 'edge'], ['selenide']), CI_FILES['bitbucket-pipelines']!);
    const pr = ci['pipelines']['pull-requests']['**'][0]['parallel'];
    expect(pr.map((s: Yaml) => s['step']['name'])).toEqual(['Tests (chrome)', 'Tests (edge)', 'Code checks', 'Sonar']);
    expect(pr[1]['step']['script'].at(-1)).toBe('BROWSER_NAME=edge ./mvnw -B test -Psmoke -Denv=dev');
    expect(pr[1]['step']['artifacts']).toContain('**/target/surefire-reports/**');
    const nightly = ci['pipelines']['custom']['nightly-regression'][0]['parallel'];
    expect(nightly.map((s: Yaml) => s['step']['script'].at(-1))).toEqual([
      'BROWSER_NAME=chrome ./mvnw -B test -Pregression -Denv=dev',
      'BROWSER_NAME=edge ./mvnw -B test -Pregression -Denv=dev',
    ]);
    const variables = ci['pipelines']['custom']['run-tests'][0]['variables'];
    expect(variables.at(-1)).toEqual({ name: 'BROWSER_NAME', default: 'chrome', 'allowed-values': ['chrome', 'edge'] });
  });

  it('CircleCI: a browser job parameter with matrix in both workflows', () => {
    const ci = yamlOf(ciTree('circleci', ['firefox', 'webkit']), CI_FILES.circleci!);
    expect(ci['jobs']['tests']['parameters']['browser']).toEqual({ type: 'string' });
    expect(ci['jobs']['tests']['environment']).toEqual({ BROWSER_NAME: '<< parameters.browser >>' });
    for (const workflow of ['tests', 'nightly-regression']) {
      expect(ci['workflows'][workflow]['jobs'][0]['tests']['matrix']).toEqual({ parameters: { browser: ['firefox', 'webkit'] } });
    }
  });

  it('TeamCity: the matrix build feature on Tests and Nightly regression, no stray Kotlin templates', () => {
    const kts = text(ciTree('teamcity', ['chrome', 'firefox', 'edge'], ['selenium']), CI_FILES.teamcity!);
    const feature = 'param("env.BROWSER_NAME", listOf(value("chrome"), value("firefox"), value("edge")))';
    expect(kts.split(feature).length - 1).toBe(2);
    expect(kts).not.toMatch(/\$\{(?!'\$'\})/);
  });

  it('Jenkins: a matrix stage with a BROWSER_NAME axis, its own agents and per-cell reports', () => {
    const jenkins = text(ciTree('jenkins', ['chrome', 'firefox']), CI_FILES.jenkins!);
    expect(jenkins).toContain('  agent none\n');
    expect(jenkins).toContain("name 'BROWSER_NAME'\n            values 'chrome', 'firefox'");
    // The three earlier stages and Docker: with "agent none" every stage has an agent and a clean-up of its own.
    expect(jenkins).toContain("stage('Docker') {\n      agent any\n");
    expect(jenkins.match(/agent any/g)).toHaveLength(4);
    expect(jenkins.match(/cleanWs\(\)/g)).toHaveLength(4);
    expect(jenkins.match(/sonar:sonar/g)).toHaveLength(1);
    expect(jenkins.match(/\{/g)?.length).toBe(jenkins.match(/\}/g)?.length);
    expect(jenkins).toContain("TEST_ENV = \"${params.ENV ?: 'dev'}\"");
  });

  it('Playwright with Edge installs Microsoft Edge where the image lacks it', () => {
    for (const ci of ['github-actions', 'gitlab-ci', 'azure-pipelines', 'bitbucket-pipelines', 'circleci']) {
      const file = text(ciTree(ci, ['chrome', 'edge']), CI_FILES[ci]!);
      expect(file, ci).toContain('command -v microsoft-edge-stable >/dev/null || npx --yes playwright@');
      expect(file, ci).toContain('install-deps chromium\n');
      expect(text(ciTree(ci, ['chrome', 'edge'], ['selenium']), CI_FILES[ci]!), ci).not.toContain('install msedge');
    }
  });

  it('the README explains the browser choice and the matrix', () => {
    const readme = text(ciTree('github-actions', ['chrome', 'firefox']), 'README.md');
    expect(readme).toContain('-Dbrowser.name=<name>');
    expect(readme).toContain('Every pipeline runs the tests once per browser (`chrome`, `firefox`)');
    expect(readme).not.toContain('Chrome only');
  });
});
