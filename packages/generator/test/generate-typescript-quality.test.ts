import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { evaluate, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan 7f1d1: Dependabot, Renovate, Gitleaks and SonarQube for TypeScript projects (the Java options of plan 5a).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TS_TEMPLATES = join(ROOT, 'templates', 'typescript');
const TEMPLATES = fsTemplateSource(TS_TEMPLATES);
const META = { generatorVersion: '0.1.0' };
const GITLEAKS_SHA256 = '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb';

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const withChoices = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): Selection => ({
  ...defaults,
  structure,
  choices: { ...defaults.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): FileTree =>
  generate(resolve(catalog, withChoices(choices, structure)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
type Yaml = Record<string, any>;
const yamlOf = (tree: FileTree, path: string): Yaml => parse(text(tree, path), { merge: true }) as Yaml;

const CI_FILES: Record<string, string> = {
  'github-actions': '.github/workflows/tests.yml',
  'gitlab-ci': '.gitlab-ci.yml',
  jenkins: 'Jenkinsfile',
  'azure-pipelines': 'azure-pipelines.yml',
  circleci: '.circleci/config.yml',
  teamcity: '.teamcity/settings.kts',
  'bitbucket-pipelines': 'bitbucket-pipelines.yml',
};
const VCS_FOR: Record<string, string> = {
  'github-actions': 'github',
  'gitlab-ci': 'gitlab',
  jenkins: 'github',
  'azure-pipelines': 'azure-repos',
  circleci: 'github',
  teamcity: 'github',
  'bitbucket-pipelines': 'bitbucket',
};
const ciTree = (ci: string, quality: string[], extra: Record<string, string[]> = {}): FileTree =>
  gen({ vcs: [VCS_FOR[ci]!], ci: [ci], quality, ...extra });

/** Every text file of the TypeScript template tree, with its path relative to templates/typescript. */
function templateFiles(): [string, string][] {
  return (readdirSync(TS_TEMPLATES, { recursive: true }) as string[])
    .filter((name) => statSync(join(TS_TEMPLATES, name)).isFile())
    .map((name) => [name.split(sep).join('/'), readFileSync(join(TS_TEMPLATES, name), 'utf8')]);
}

describe('the quality step groups (plan 7f1d1)', () => {
  it('has the Java groups (code checks, dependency updates, platforms, secret scanning) and Git hooks (plan 7f1d2)', () => {
    const step = catalog.steps.find((s) => s.id === 'quality')!;
    expect(step.groups?.map((g) => g.id)).toEqual(['checks', 'hooks', 'updates', 'platforms', 'secrets']);
    const groupOf = (id: string): string | undefined => catalog.options.find((o) => o.id === id)?.group;
    expect(['eslint', 'prettier', 'dependabot', 'renovate', 'sonar', 'gitleaks'].map(groupOf)).toEqual([
      'checks',
      'checks',
      'updates',
      'updates',
      'platforms',
      'secrets',
    ]);
    expect(defaults.choices['quality']).toEqual([]);
  });

  it('Dependabot needs GitHub and Renovate is off while it is chosen; Renovate and Gitleaks work with every host', () => {
    for (const vcs of ['gitlab', 'bitbucket', 'azure-repos']) {
      expect(evaluate(catalog, withChoices({ vcs: [vcs], ci: [] }))['dependabot']?.state, vcs).toBe('disabled');
      for (const id of ['renovate', 'gitleaks', 'sonar']) {
        expect(evaluate(catalog, withChoices({ vcs: [vcs], ci: [] }))[id]?.state, `${id} ${vcs}`).not.toBe('disabled');
      }
    }
    expect(evaluate(catalog, withChoices({ vcs: ['github'], ci: [] }))['dependabot']?.state).not.toBe('disabled');
    expect(evaluate(catalog, withChoices({ vcs: ['github'], ci: [], quality: ['dependabot'] }))['renovate']?.state).toBe('disabled');
  });
});

describe('Dependabot and Renovate (plan 7f1d1)', () => {
  it('Dependabot updates the npm dependencies weekly, and the GitHub Actions only with the workflow', () => {
    for (const buildtool of [[], ['pnpm'], ['yarn']]) {
      const tree = gen({ vcs: ['github'], ci: ['github-actions'], quality: ['dependabot'], buildtool });
      const config = yamlOf(tree, '.github/dependabot.yml');
      expect(config['version']).toBe(2);
      expect(config['updates'].map((u: Yaml) => u['package-ecosystem'])).toEqual(['npm', 'github-actions']);
      expect(config['updates'][0]).toMatchObject({
        directory: '/',
        schedule: { interval: 'weekly' },
        'open-pull-requests-limit': 5,
        groups: { 'test-stack': { 'update-types': ['minor', 'patch'] } },
      });
      // The generated .prettierrc.json has singleQuote, and prettier --check also formats YAML.
      expect(text(tree, '.github/dependabot.yml')).not.toContain('"');
    }
    const noWorkflow = yamlOf(gen({ vcs: ['github'], ci: ['jenkins'], quality: ['dependabot'] }), '.github/dependabot.yml');
    expect(noWorkflow['updates'].map((u: Yaml) => u['package-ecosystem'])).toEqual(['npm']);
    expect(gen({ vcs: ['github'], ci: ['github-actions'] }).has('.github/dependabot.yml')).toBe(false);
  });

  it('Dependabot sends the Gatling packages in a pull request of their own (review M-3, R-T458)', () => {
    const file = '.github/dependabot.yml';
    const actions = gen({ vcs: ['github'], ci: ['github-actions'], quality: ['dependabot'], nonfunctional: ['gatling-js'] });
    const groups = yamlOf(actions, file)['updates'][0]['groups'] as Yaml;
    // A dependency goes to the first group it matches, so gatling comes before test-stack.
    expect(Object.keys(groups)).toEqual(['gatling', 'test-stack']);
    expect(groups['gatling']).toEqual({ patterns: ['@gatling.io/*'] });
    expect(text(actions, file)).toContain('so that pull\n# request fails until the Gatling steps of that job follow the new version.\n');
    expect(text(actions, file)).not.toContain('"');
    // Review R2-5: the group has no update-types, so Gatling majors come in it too, not on their own.
    expect(text(actions, file)).toContain('of their own, with all their updates, major ones\n# included: a dependency goes');
    expect(text(actions, 'README.md')).toContain('of their own, with all their updates, major ones\nincluded: it fails');
    const jenkins = gen({ vcs: ['github'], ci: ['jenkins'], quality: ['dependabot'], nonfunctional: ['gatling-js'] });
    expect(Object.keys(yamlOf(jenkins, file)['updates'][0]['groups'])).toEqual(['gatling', 'test-stack']);
    expect(text(jenkins, file)).not.toContain('Job nonfunctional');
    expect(text(jenkins, 'README.md')).toContain('come in a pull request of their own, with all their updates, major ones\nincluded.\n');
    const plain = gen({ vcs: ['github'], ci: ['github-actions'], quality: ['dependabot'] });
    expect(Object.keys(yamlOf(plain, file)['updates'][0]['groups'])).toEqual(['test-stack']);
    expect(text(plain, file)).not.toContain('Gatling');
  });

  it('Renovate gets the recommended preset and one weekly group of minor and patch updates', () => {
    const tree = gen({ vcs: ['gitlab'], ci: ['gitlab-ci'], quality: ['renovate'] });
    const config = JSON.parse(text(tree, 'renovate.json')) as Record<string, any>;
    expect(config['extends']).toEqual(['config:recommended']);
    expect(config['packageRules'][0]).toMatchObject({ matchUpdateTypes: ['minor', 'patch'], schedule: ['before 6am on monday'] });
    expect(gen({ vcs: ['gitlab'], ci: ['gitlab-ci'] }).has('renovate.json')).toBe(false);
  });

  it('Renovate sends the Gatling packages in a pull request of their own (review R2-6)', () => {
    const actions = gen({ vcs: ['github'], ci: ['github-actions'], quality: ['renovate'], nonfunctional: ['gatling-js'] });
    const rules = (JSON.parse(text(actions, 'renovate.json')) as Record<string, any>)['packageRules'] as Record<string, unknown>[];
    // A later rule wins, so the gatling group comes after the weekly one and replaces its group name.
    expect(rules).toHaveLength(2);
    expect(rules[1]).toMatchObject({ matchPackageNames: ['@gatling.io/*'], groupName: 'gatling' });
    expect(rules[1]).not.toHaveProperty('matchUpdateTypes');
    expect(rules[1]!['description']).toContain('Job nonfunctional of .github/workflows/tests.yml');
    expect(text(actions, 'README.md')).toContain('The Gatling packages (`@gatling.io/*`) come in pull requests of their own, apart from the weekly group: they\n');
    const gitlab = gen({ vcs: ['gitlab'], ci: ['gitlab-ci'], quality: ['renovate'], nonfunctional: ['gatling-js'] });
    const gitlabRules = (JSON.parse(text(gitlab, 'renovate.json')) as Record<string, any>)['packageRules'] as Record<string, unknown>[];
    expect(gitlabRules[1]!['description']).not.toContain('Job nonfunctional');
    expect(text(gitlab, 'README.md')).toContain('come in pull requests of their own, apart from the weekly group.\n');
    const plain = text(gen({ vcs: ['gitlab'], ci: ['gitlab-ci'], quality: ['renovate'] }), 'renovate.json');
    expect((JSON.parse(plain) as Record<string, any>)['packageRules']).toHaveLength(1);
    expect(plain).not.toContain('atling');
  });
  it('neither adds a package, a script or a CI job', () => {
    for (const quality of [['dependabot'], ['renovate']]) {
      const tree = gen({ vcs: ['github'], ci: ['github-actions'], quality });
      expect(text(tree, 'package.json')).toBe(text(gen({ vcs: ['github'], ci: ['github-actions'] }), 'package.json'));
      expect(text(tree, '.github/workflows/tests.yml')).toBe(text(gen({ vcs: ['github'], ci: ['github-actions'] }), '.github/workflows/tests.yml'));
    }
  });
});

describe('Gitleaks (plan 7f1d1)', () => {
  it('writes the configuration with the Node.js output folders and the pre-commit hook of the Java projects', () => {
    const tree = gen({ ci: [], quality: ['gitleaks'] }, 'multi');
    expect(tree.get('.githooks/pre-commit')?.mode).toBe(0o755);
    const javaHook = readFileSync(join(ROOT, 'templates', 'java', 'quality-gitleaks', '.githooks', 'pre-commit'), 'utf8');
    expect(text(tree, '.githooks/pre-commit')).toBe(javaHook.replace(/\r\n/g, '\n'));
    const config = text(tree, '.gitleaks.toml');
    expect(config).toMatch(/\[extend\]\n(#.*\n)*useDefault = true\n/);
    const allowed = /paths = \[\n([\s\S]*?)\n\]/.exec(config)?.[1]?.split('\n').map((line) => line.trim());
    expect(allowed).toEqual(
      ['node_modules', 'test-results', 'playwright-report', 'blob-report', 'allure-results', 'allure-report', 'monocart-report'].map(
        (dir) => `'''(^|[/\\\\])${dir}[/\\\\]''',`,
      ),
    );
    expect(tree.get('.gitleaks.toml')?.mode).toBeUndefined();
  });

  it('init-git switches the hook on before the first commit and keeps its executable bit', () => {
    const on = gen({ ci: [], quality: ['gitleaks'] });
    const sh = text(on, 'init-git.sh');
    expect(sh).toContain('git config core.hooksPath .githooks');
    expect(sh).toContain('chmod +x .githooks/pre-commit');
    expect(sh).toContain('git update-index --chmod=+x init-git.sh .githooks/pre-commit\n');
    expect(sh.indexOf('core.hooksPath .githooks')).toBeLessThan(sh.indexOf('git commit'));
    const ps1 = text(on, 'init-git.ps1');
    expect(ps1).toContain('Invoke-Git config core.hooksPath .githooks');
    expect(ps1).toContain('Invoke-Git update-index --chmod=+x init-git.sh .githooks/pre-commit\n');

    const off = gen({ ci: [], quality: [] });
    for (const file of ['init-git.sh', 'init-git.ps1', 'README.md']) expect(text(off, file)).not.toMatch(/hooksPath|gitleaks|githooks/);
    expect(text(off, 'init-git.sh')).toContain('git update-index --chmod=+x init-git.sh\n');
    expect(off.has('.gitleaks.toml')).toBe(false);
    expect([...off.keys()].some((p) => p.startsWith('.githooks/'))).toBe(false);
  });

  it.each(Object.keys(CI_FILES))('%s gets a secret scan of the whole history only with the option', (ci) => {
    const scan = text(ciTree(ci, ['gitleaks']), CI_FILES[ci]!);
    expect(scan).toContain('gitleaks_8.30.1_linux_x64.tar.gz');
    expect(scan).toContain(`${GITLEAKS_SHA256}  `);
    expect(scan).toMatch(/gitleaks"? git --redact --verbose --no-banner \./);
    expect(text(ciTree(ci, []), CI_FILES[ci]!)).not.toMatch(/gitleaks|[Ss]ecret scan/);
  });

  it('the CI jobs fetch the full history, skip the nightly run and fit each CI file format', () => {
    const github = yamlOf(ciTree('github-actions', ['gitleaks']), CI_FILES['github-actions']!);
    expect(github['jobs']['secrets']['if']).toBe("github.event_name != 'schedule'");
    expect(github['jobs']['secrets']['steps'][0]).toEqual({ uses: 'actions/checkout@v7', with: { 'fetch-depth': 0, 'persist-credentials': false } });

    const gitlab = yamlOf(ciTree('gitlab-ci', ['gitleaks']), CI_FILES['gitlab-ci']!);
    expect(gitlab['secrets']).toMatchObject({
      variables: { GIT_DEPTH: '0' },
      rules: [{ if: '$CI_PIPELINE_SOURCE != "schedule"' }],
      before_script: [],
      cache: [],
    });
    expect(gitlab['secrets']['script'][0]).toContain('safe.directory');

    const azure = yamlOf(ciTree('azure-pipelines', ['gitleaks']), CI_FILES['azure-pipelines']!);
    const job = azure['jobs'].find((j: Yaml) => j['job'] === 'secrets');
    expect(job['condition']).toBe("ne(variables['Build.Reason'], 'Schedule')");
    expect(job['steps'][0]).toEqual({ checkout: 'self', fetchDepth: 0 });

    const bitbucket = yamlOf(ciTree('bitbucket-pipelines', ['gitleaks']), CI_FILES['bitbucket-pipelines']!);
    const parallel = bitbucket['pipelines']['pull-requests']['**'][0]['parallel'];
    const secrets = parallel.find((s: Yaml) => s['step']['name'] === 'Secret scan')['step'];
    expect(secrets['clone']).toEqual({ depth: 'full' });
    expect(secrets['script'][0]).toContain('safe.directory');

    const jenkins = text(ciTree('jenkins', ['gitleaks']), 'Jenkinsfile');
    expect(jenkins.indexOf("stage('Secret scan')")).toBeLessThan(jenkins.indexOf("stage('Install')"));
    expect(jenkins).toContain("not { triggeredBy 'TimerTrigger' }");

    const circle = yamlOf(ciTree('circleci', ['gitleaks']), CI_FILES['circleci']!);
    expect(circle['jobs']['secrets']['steps'][0]).toBe('checkout');
    expect(circle['workflows']['tests']['jobs']).toContain('secrets');
    expect(circle['workflows']['nightly-full']['jobs']).not.toContain('secrets');

    const kts = text(ciTree('teamcity', ['gitleaks']), '.teamcity/settings.kts');
    expect(kts).toContain('buildType(SecretScan)');
    expect(kts).toContain('checkoutMode = CheckoutMode.ON_AGENT');
    expect(kts.replaceAll("${'$'}", '')).not.toMatch(/\$(?!\()/);
  });

  it('every TypeScript template pins the catalog version of gitleaks and one checksum', () => {
    const version = catalog.options.find((o) => o.id === 'gitleaks')!.versions[0]!.version;
    expect(version).toBe('8.30.1');
    const urls = new Set<string>();
    const sums = new Set<string>();
    let files = 0;
    for (const [path, content] of templateFiles()) {
      const found = [...content.matchAll(/gitleaks\/releases\/download\/v([^/]+)\/gitleaks_([^_]+)_linux_x64\.tar\.gz/g)];
      if (found.length === 0) continue;
      files++;
      for (const [url, tag, file] of found) {
        urls.add(url);
        expect(tag, path).toBe(version);
        expect(file, path).toBe(version);
      }
      for (const [, sum] of content.matchAll(/([0-9a-f]{64}) {2}\S*gitleaks\.tar\.gz/g)) sums.add(sum!);
    }
    expect(files).toBe(Object.keys(CI_FILES).length);
    expect(urls.size).toBe(1);
    expect([...sums]).toEqual([GITLEAKS_SHA256]);
    for (const [path, content] of templateFiles()) {
      for (const [, pinned] of content.matchAll(/gitleaks[ @:]v?(\d+\.\d+\.\d+)/g)) expect(pinned, path).toBe(version);
    }
  });
});

describe('SonarQube (plan 7f1d1)', () => {
  it('adds the SonarScanner for npm as a dev dependency and the sonar script', () => {
    const manifest = JSON.parse(text(gen({ quality: ['sonar'] }), 'package.json')) as Record<string, any>;
    expect(manifest['devDependencies']['@sonar/scan']).toBe('5.1.0');
    expect(manifest['scripts']['sonar']).toBe('sonar-scanner-npm');
    expect(JSON.parse(text(gen({}), 'package.json'))['devDependencies']).not.toHaveProperty('@sonar/scan');
  });

  it('sonar-project.properties splits main and test code like the ESLint Playwright rules and skips the output folders', () => {
    const props = (structure: Selection['structure']): Record<string, string> =>
      Object.fromEntries(
        text(gen({ quality: ['sonar'] }, structure), 'sonar-project.properties')
          .split('\n')
          .filter((line) => line !== '' && !line.startsWith('#'))
          .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
      );
    const single = props('single');
    expect(single).toMatchObject({ 'sonar.sources': '.', 'sonar.tests': '.', 'sonar.test.inclusions': 'tests/**/*.ts', 'sonar.sourceEncoding': 'UTF-8' });
    expect(single['sonar.exclusions']!.split(',')).toEqual([
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      'blob-report/**',
      'allure-results/**',
      'allure-report/**',
      'monocart-report/**',
      '.scannerwork/**',
      'tests/**/*.ts',
    ]);
    expect(single).not.toHaveProperty('sonar.projectKey');
    const multi = props('multi');
    expect(multi['sonar.test.inclusions']).toMatch(/^[\w/-]+\/tests\/\*\*\/\*\.ts,[\w/-]+\/\*\*\/\*\.ts/);
    expect(multi['sonar.exclusions']!.endsWith(`,${multi['sonar.test.inclusions']}`)).toBe(true);
    expect(text(gen({ quality: ['sonar'] }), '.gitignore')).toContain('\n.scannerwork/\n');
    expect(text(gen({}), '.gitignore')).not.toContain('.scannerwork');
    expect(gen({}).has('sonar-project.properties')).toBe(false);
  });

  it.each(Object.keys(CI_FILES))('%s runs the analysis with the token, never on the nightly run, and only with the option', (ci) => {
    // TeamCity's Kotlin strings spell a literal dollar sign as ${'$'}.
    const content = text(ciTree(ci, ['sonar']), CI_FILES[ci]!).replaceAll("${'$'}", '$');
    expect(content).toContain('npx sonar-scanner-npm');
    expect(content).toContain('${SONAR_PROJECT_KEY:+-Dsonar.projectKey=');
    expect(content).toMatch(/SONAR_TOKEN is not set|\$SONAR_TOKEN|SONAR_CREDENTIALS_ID/);
    expect(text(ciTree(ci, []), CI_FILES[ci]!)).not.toMatch(/[Ss]onar/);
    const pnpm = text(ciTree(ci, ['sonar'], { buildtool: ['pnpm'] }), CI_FILES[ci]!);
    expect(pnpm).toContain('pnpm exec sonar-scanner-npm');
    expect(pnpm).not.toContain('npx');
  });

  it('the Sonar jobs fetch the full history and skip the nightly run in each CI format', () => {
    const github = yamlOf(ciTree('github-actions', ['sonar']), CI_FILES['github-actions']!);
    const sonar = github['jobs']['sonar'];
    expect(sonar['if']).toBe("github.event_name != 'schedule'");
    expect(sonar['env']).toMatchObject({ HAS_SONAR_TOKEN: "${{ secrets.SONAR_TOKEN != '' }}", SONAR_HOST_URL: '${{ vars.SONAR_HOST_URL }}' });
    expect(sonar['env']).not.toHaveProperty('SONAR_TOKEN');
    expect(sonar['steps'].find((s: Yaml) => s['uses'] === 'actions/checkout@v7')['with']).toEqual({ 'fetch-depth': 0, 'persist-credentials': false });
    for (const step of sonar['steps'].slice(1)) expect(step['if']).toBe("env.HAS_SONAR_TOKEN == 'true'");
    // FU-4: the token reaches the analysis alone, not the install of the dependencies.
    const withToken = sonar['steps'].filter((s: Yaml) => JSON.stringify(s).includes('secrets.SONAR_TOKEN }}'));
    expect(withToken.map((s: Yaml) => s['name'])).toEqual(['Run the Sonar analysis']);
    expect(withToken[0]['env']).toEqual({ SONAR_TOKEN: '${{ secrets.SONAR_TOKEN }}' });

    const gitlab = yamlOf(ciTree('gitlab-ci', ['sonar']), CI_FILES['gitlab-ci']!);
    expect(gitlab['sonar']).toMatchObject({ variables: { GIT_DEPTH: '0' }, rules: [{ if: '$CI_PIPELINE_SOURCE != "schedule" && $SONAR_TOKEN' }] });

    const azure = yamlOf(ciTree('azure-pipelines', ['sonar']), CI_FILES['azure-pipelines']!);
    const job = azure['jobs'].find((j: Yaml) => j['job'] === 'sonar');
    expect(job['condition']).toBe("ne(variables['Build.Reason'], 'Schedule')");
    expect(job['steps'][0]).toEqual({ checkout: 'self', fetchDepth: 0 });

    const bitbucket = yamlOf(ciTree('bitbucket-pipelines', ['sonar']), CI_FILES['bitbucket-pipelines']!);
    const parallel = bitbucket['pipelines']['pull-requests']['**'][0]['parallel'];
    expect(parallel.find((s: Yaml) => s['step']['name'] === 'Sonar')['step']['clone']).toEqual({ depth: 'full' });
    expect(Object.keys(bitbucket['pipelines']['custom']['nightly-full'][0] ?? {})).not.toContain('parallel');

    const circle = yamlOf(ciTree('circleci', ['sonar']), CI_FILES['circleci']!);
    expect(circle['workflows']['tests']['jobs']).toContain('sonar');
    expect(circle['workflows']['nightly-full']['jobs']).not.toContain('sonar');

    const jenkins = text(ciTree('jenkins', ['sonar']), 'Jenkinsfile');
    expect(jenkins.indexOf("stage('Sonar')")).toBeGreaterThan(jenkins.indexOf("stage('Tests')"));
    expect(jenkins).toContain("withCredentials([string(credentialsId: env.SONAR_CREDENTIALS_ID, variable: 'SONAR_TOKEN')])");
    // FU-5: a pull request build, possibly from a fork, never binds the token.
    expect(jenkins.slice(jenkins.indexOf("stage('Sonar')"), jenkins.indexOf('withCredentials'))).toContain(
      "not { triggeredBy 'TimerTrigger' }\n          not { changeRequest() }\n          expression { env.SONAR_CREDENTIALS_ID }",
    );
    expect(jenkins).toContain('Credentials Binding');

    const kts = text(ciTree('teamcity', ['sonar']), '.teamcity/settings.kts');
    expect(kts).toContain('buildType(Sonar)');
    expect(kts).toContain('password("env.SONAR_TOKEN"');
    expect(kts.replaceAll("${'$'}", '')).not.toMatch(/\$(?!\()/);
  });
});

describe('README for the quality options (plan 7f1d1)', () => {
  it('explains Sonar, the secret scan and the dependency updates only for the chosen options', () => {
    const readme = text(ciTree('github-actions', ['sonar', 'gitleaks', 'dependabot']), 'README.md');
    for (const part of ['## Secret scanning', '.githooks/pre-commit', 'git commit --no-verify', 'gitleaks:allow', '## Dependency updates', 'SONAR_TOKEN', 'npm run sonar', '`sonar`', '`secrets`']) {
      expect(readme, part).toContain(part);
    }
    expect(readme).toMatch(/rotate/i);
    const plain = text(ciTree('github-actions', []), 'README.md');
    expect(plain).not.toMatch(/Secret scanning|Dependency updates|SONAR_TOKEN|Renovate|Dependabot/);
    expect(text(ciTree('gitlab-ci', ['renovate']), 'README.md')).toContain('renovate.json');
  });

  it('lists when the Sonar and secret-scan jobs run, for each chosen CI only', () => {
    const triggers = (readme: string) => readme.split('\n').filter((line) => /^- [A-Za-z/ ]+: on /.test(line));
    const bitbucket = text(ciTree('bitbucket-pipelines', ['sonar', 'gitleaks']), 'README.md');
    expect(triggers(bitbucket)).toEqual(Array(2).fill('- Bitbucket Pipelines: on pull requests only (not in the custom pipelines);'));
    const two = text(gen({ vcs: ['github'], ci: ['circleci', 'jenkins'], quality: ['sonar'] }), 'README.md');
    expect(triggers(two)).toEqual(['- CircleCI: on every push and "Trigger Pipeline";', '- Jenkins: on every build except the timer-triggered nightly one;']);
    expect(two).not.toMatch(/runs the same on pull requests/);
  });
});
