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

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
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
const withGitleaks = (ci: string, extra: Record<string, string[]> = {}) =>
  treeOf({ vcs: [VCS_FOR[ci]!], ci: [ci], quality: ['spotless', 'gitleaks'], ...extra });

/** Every text file of the template tree, with its path relative to templates/java. */
function templateFiles(): [string, string][] {
  return (readdirSync(TEMPLATES, { recursive: true }) as string[])
    .filter((name) => statSync(join(TEMPLATES, name)).isFile())
    .map((name) => [name.split(sep).join('/'), readFileSync(join(TEMPLATES, name), 'utf8')]);
}

describe('Secret scanning (plan 5a, B4)', () => {
  it('is an optional Code quality option in its own group, not selected by default', () => {
    const option = catalog.options.find((o) => o.id === 'gitleaks');
    expect(option).toMatchObject({ step: 'quality', group: 'secrets', module: 'root', license: { spdx: 'MIT' } });
    expect(catalog.steps.find((s) => s.id === 'quality')?.groups?.map((g) => g.id)).toContain('secrets');
    expect(defaultSelection(catalog, project).choices['quality']).not.toContain('gitleaks');
    for (const vcs of ['github', 'gitlab', 'bitbucket', 'azure-repos']) {
      expect(evaluate(catalog, selectionOf({ vcs: [vcs], ci: [] }))['gitleaks']?.state).not.toBe('disabled');
    }
  });

  it('writes the gitleaks configuration and an executable pre-commit hook', () => {
    const tree = treeOf({ ci: [], quality: ['gitleaks'] }, 'multi');
    expect(tree.get('.githooks/pre-commit')?.mode).toBe(0o755);
    const hook = text(tree, '.githooks/pre-commit');
    expect(hook.startsWith('#!/bin/sh\n')).toBe(true);
    expect(hook).toContain('gitleaks git --pre-commit --staged --redact --verbose --no-banner');
    // Without gitleaks the hook warns and lets the commit through.
    expect(hook).toMatch(/command -v gitleaks[\s\S]*exit 0/);
    const config = text(tree, '.gitleaks.toml');
    expect(config).toMatch(/\[extend\]\n(#.*\n)*useDefault = true\n/);
    expect(config).toContain('[[allowlists]]');
    const allowed = /paths = \[\n([\s\S]*?)\n\]/.exec(config)?.[1]?.split('\n').map((line) => line.trim());
    expect(allowed).toEqual(["'''(^|[/\\\\])target[/\\\\]''',", "'''(^|[/\\\\])\\.allure[/\\\\]''',"]);
    expect(tree.get('.gitleaks.toml')?.mode).toBeUndefined();
  });

  it('init-git switches the hook on only with the option and keeps its executable bit', () => {
    const on = treeOf({ ci: [], quality: ['gitleaks'] });
    const sh = text(on, 'init-git.sh');
    expect(sh).toContain('git config core.hooksPath .githooks');
    expect(sh).toContain('git update-index --chmod=+x mvnw init-git.sh .githooks/pre-commit');
    // The hooks path is set before the initial commit, so the hook already scans it.
    expect(sh.indexOf('core.hooksPath .githooks')).toBeLessThan(sh.indexOf('git commit'));
    const ps1 = text(on, 'init-git.ps1');
    expect(ps1).toContain('Invoke-Git config core.hooksPath .githooks');
    expect(ps1).toContain('Invoke-Git update-index --chmod=+x mvnw init-git.sh .githooks/pre-commit');
    expect(on.get('init-git.sh')?.mode).toBe(0o755);

    const off = treeOf({ ci: [], quality: [] });
    for (const file of ['init-git.sh', 'init-git.ps1', 'README.md']) {
      expect(text(off, file)).not.toMatch(/hooksPath|gitleaks|githooks/);
    }
    expect(text(off, 'init-git.sh')).toContain('git update-index --chmod=+x mvnw init-git.sh\n');
    expect(off.has('.gitleaks.toml')).toBe(false);
    expect([...off.keys()].some((p) => p.startsWith('.githooks/'))).toBe(false);
  });

  it.each(Object.keys(CI_FILES))('%s gets a secret scan of the whole history only with the option', (ci) => {
    const scan = text(withGitleaks(ci), CI_FILES[ci]!);
    expect(scan).toContain('gitleaks_8.30.1_linux_x64.tar.gz');
    expect(scan).toContain('sha256sum -c -');
    expect(scan).toMatch(/gitleaks"? git --redact --verbose --no-banner \./);
    const plain = text(treeOf({ vcs: [VCS_FOR[ci]!], ci: [ci], quality: ['spotless'] }), CI_FILES[ci]!);
    expect(plain).not.toMatch(/gitleaks|[Ss]ecret scan/);
  });

  it('the CI jobs fetch the full history, skip the nightly run and fit each CI file format', () => {
    const github = yamlOf(withGitleaks('github-actions'), CI_FILES['github-actions']!);
    expect(github['jobs']['secrets']['if']).toBe("github.event_name != 'schedule'");
    expect(github['jobs']['secrets']['steps'][0]).toEqual({ uses: 'actions/checkout@v7', with: { 'fetch-depth': 0, 'persist-credentials': false } });

    const gitlab = yamlOf(withGitleaks('gitlab-ci'), CI_FILES['gitlab-ci']!);
    expect(gitlab['secrets']).toMatchObject({ stage: 'test', variables: { GIT_DEPTH: '0' }, rules: [{ if: '$CI_PIPELINE_SOURCE != "schedule"' }] });
    expect(gitlab['secrets']['script'][0]).toContain('safe.directory');

    const azure = yamlOf(withGitleaks('azure-pipelines'), CI_FILES['azure-pipelines']!);
    const job = azure['jobs'].find((j: Yaml) => j['job'] === 'secrets');
    expect(job['condition']).toBe("ne(variables['Build.Reason'], 'Schedule')");
    expect(job['steps'][0]).toEqual({ checkout: 'self', fetchDepth: 0 });

    for (const matrix of [false, true]) {
      const extra: Record<string, string[]> = matrix ? { web: ['selenium'], browsers: ['chrome', 'firefox'] } : {};
      const bitbucket = yamlOf(withGitleaks('bitbucket-pipelines', extra), CI_FILES['bitbucket-pipelines']!);
      const parallel = bitbucket['pipelines']['pull-requests']['**'][0]['parallel'];
      const secrets = parallel.find((s: Yaml) => s['step']['name'] === 'Secret scan')['step'];
      expect(secrets['clone']).toEqual({ depth: 'full' });
      expect(secrets['script'][0]).toContain('safe.directory');
      const jenkins = text(withGitleaks('jenkins', extra), 'Jenkinsfile');
      expect(jenkins.indexOf("stage('Secret scan')")).toBeLessThan(jenkins.indexOf("stage('Tests')"));
      expect(jenkins).toContain("not { triggeredBy 'TimerTrigger' }");
      // N-6: the timeout is inside the steps, so the wait for an agent of the matrix variant does not count.
      expect(jenkins).toMatch(/steps \{\n {8}timeout\(time: 10, unit: 'MINUTES'\) \{\n {10}sh '''/);
    }

    const circle = yamlOf(withGitleaks('circleci'), CI_FILES['circleci']!);
    expect(circle['jobs']['secrets']['steps'][1]['run']['command']).toContain('timeout 600 "$dir/gitleaks" git');
    expect(circle['jobs']['secrets']['steps'][0]).toBe('checkout');
    expect(circle['workflows']['tests']['jobs']).toContain('secrets');
    expect(circle['workflows']['nightly-regression']['jobs']).not.toContain('secrets');

    const kts = text(withGitleaks('teamcity'), '.teamcity/settings.kts');
    expect(kts).toContain('buildType(SecretScan)');
    expect(kts).toContain('checkoutMode = CheckoutMode.ON_AGENT');
    // Kotlin raw strings expand $name and ${...}: every shell dollar sign is written as ${'$'}.
    expect(kts.replaceAll("${'$'}", '')).not.toMatch(/\$(?!\()/);
  });

  it('every template pins the catalog version of gitleaks and one checksum', () => {
    const option = catalog.options.find((o) => o.id === 'gitleaks')!;
    const version = option.versions[0]!.version;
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
      for (const [, sum] of content.matchAll(/([0-9a-f]{64}) {2}\S*gitleaks/g)) sums.add(sum!);
    }
    expect(files).toBe(Object.keys(CI_FILES).length);
    expect(urls.size).toBe(1);
    expect([...sums]).toEqual(['551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb']);
    for (const [path, content] of templateFiles()) {
      for (const [, pinned] of content.matchAll(/gitleaks[ @:]v?(\d+\.\d+\.\d+)/g)) expect(pinned, path).toBe(version);
    }
  });

  it('the README explains the hook, the CI job and what to do with a leaked secret', () => {
    const readme = text(withGitleaks('github-actions'), 'README.md');
    expect(readme).toContain('## Secret scanning');
    expect(readme).toContain('.githooks/pre-commit');
    expect(readme).toContain('git commit --no-verify');
    expect(readme).toContain('gitleaks:allow');
    expect(readme).toMatch(/rotate/i);
    expect(readme).toContain('`secrets`');
  });
});

// Patterns of real credentials (the formats gitleaks and the code hosts detect); a generated project must contain none.
const SECRET_PATTERNS: [string, RegExp][] = [
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{22,}\b/],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Stripe key', /\b[sr]k_live_[0-9A-Za-z]{16,}\b/],
  ['private key', /-----BEGIN (RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY( BLOCK)?-----/],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  // The literal placeholder `password` (as in `amqp://user:password@host`) is documentation, not a credential.
  ['password in a URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:(?!password@)[^\s@/'"$%{}<>]{8,}@/i],
];

describe('Generated projects contain no credentials (plan 5a)', () => {
  const broad: [string, Record<string, string[]>, 'single' | 'multi'][] = [
    ['default', {}, 'single'],
    ['web, API, reports and quality', { web: ['selenium', 'playwright'], reports: ['allure'], quality: ['spotless', 'sonar', 'gitleaks'], ci: ['github-actions', 'jenkins'] }, 'multi'],
  ];

  it.each(broad)('%s', (_name, choices, structure) => {
    const tree = treeOf(choices, structure);
    for (const [path, entry] of tree) {
      if (typeof entry.content !== 'string') continue;
      for (const [label, pattern] of SECRET_PATTERNS) expect(pattern.exec(entry.content)?.[0], `${label} in ${path}`).toBeUndefined();
    }
  });

  it('every template file is free of credentials too', () => {
    for (const [path, content] of templateFiles()) {
      for (const [label, pattern] of SECRET_PATTERNS) expect(pattern.exec(content)?.[0], `${label} in ${path}`).toBeUndefined();
    }
  });
});
