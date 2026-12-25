import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, defaultSelection, evaluate, parseSelectionDocument, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { versionProperties } from '../src/pom.ts';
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
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};
const paths = (tree: FileTree, prefix: string) => [...tree.keys()].filter((p) => p.startsWith(prefix)).sort();

const VCS_FILES: Record<string, string[]> = {
  github: ['.github/CODEOWNERS', '.github/pull_request_template.md'],
  gitlab: ['.gitlab/CODEOWNERS', '.gitlab/merge_request_templates/Default.md'],
  bitbucket: ['.bitbucket/CODEOWNERS'],
  'azure-repos': ['.azuredevops/pull_request_template.md'],
};
const ALL_QUALITY = ['spotless', 'checkstyle', 'pmd', 'spotbugs'];

describe('Version control step', () => {
  it('is a required single-select step before CI with GitHub by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(-5)).toEqual(['vcs', 'ci', 'quality', 'infrastructure', 'learning']);
    expect(catalog.steps.find((s) => s.id === 'vcs')).toMatchObject({ select: 'single', required: true });
    expect(catalog.steps.find((s) => s.id === 'ci')?.select).toBe('multi');
    expect(defaultSelection(catalog, project).choices['vcs']).toEqual(['github']);
  });

  it('fills GitHub into a selection saved before the step existed', () => {
    const { vcs: _vcs, ...old } = selectionOf({ ci: ['github-actions'] }).choices;
    const filled = applyRequiredDefaults(catalog, { ...selectionOf({}), choices: old });
    expect(filled.choices['vcs']).toEqual(['github']);
    expect(validateSelection(catalog, filled)).toEqual([]);
    const { quality: _quality, ...noQuality } = filled.choices;
    const tree = generate(resolve(catalog, applyRequiredDefaults(catalog, { ...filled, choices: noQuality })), templates, META);
    expect(text(tree, 'pom.xml')).not.toContain('spotless');
  });

  it.each(Object.entries(VCS_FILES))('%s writes only its own host files', (host, files) => {
    const tree = treeOf({ vcs: [host], ci: host === 'github' ? ['github-actions'] : ['jenkins'] });
    const hostFiles = [...tree.keys()].filter((p) => /^\.(github|gitlab|bitbucket|azuredevops)\/(?!workflows\/)/.test(p)).sort();
    expect(hostFiles).toEqual(files);
  });

  it('CODEOWNERS lists the root CI files of the chosen CI next to the host folder', () => {
    const gitlab = text(treeOf({ vcs: ['gitlab'], ci: ['gitlab-ci', 'jenkins'] }), '.gitlab/CODEOWNERS');
    expect(gitlab).toContain('# /.gitlab/                  @your-group/qa-leads');
    expect(gitlab).toContain('# /.gitlab-ci.yml            @your-group/qa-leads');
    expect(gitlab).toContain('# /Jenkinsfile               @your-group/qa-leads');
    expect(gitlab).not.toContain('/.teamcity/');
    const bitbucket = text(treeOf({ vcs: ['bitbucket'], ci: ['bitbucket-pipelines'] }), '.bitbucket/CODEOWNERS');
    expect(bitbucket).toContain('# /.bitbucket/               @your-workspace/qa-leads');
    expect(bitbucket).toContain('# /bitbucket-pipelines.yml   @your-workspace/qa-leads');
    const github = text(treeOf({ vcs: ['github'], ci: ['github-actions'] }), '.github/CODEOWNERS');
    expect(github.match(/\/\.github\//g)).toHaveLength(1);
  });

  it.each([
    ['ts-vitest-eslint-strict-gitlab-single', 'vitest.config.ts'],
    ['ts-pnpm-jest-biome-gitleaks-multi', 'jest.config.ts'],
  ])('%s: CODEOWNERS names the config file of the chosen runner (review F-6)', async (combo, config) => {
    const root = join(import.meta.dirname, '../../..');
    const parsed = parseSelectionDocument(readFileSync(join(root, 'harness', 'combos', `${combo}.json`), 'utf8'));
    if (!parsed.ok) throw new Error(`${combo}: ${parsed.error.en}`);
    const tsCatalog = await loadCatalogFromDir(join(root, 'catalog', 'typescript'));
    for (const [vcs, ci, file] of [
      ['github', 'github-actions', '.github/CODEOWNERS'],
      ['gitlab', 'gitlab-ci', '.gitlab/CODEOWNERS'],
      ['bitbucket', 'bitbucket-pipelines', '.bitbucket/CODEOWNERS'],
    ] as const) {
      const selection = { ...parsed.selection, choices: { ...parsed.selection.choices, vcs: [vcs], ci: [ci] } };
      const tree = generate(resolve(tsCatalog, selection), fsTemplateSource(join(root, 'templates', 'typescript')), META);
      expect([...tree.keys()], vcs).toContain(config);
      expect(text(tree, file).match(/\S+\.config\.ts/g), vcs).toEqual([config]);
    }
  });

  // C-9, N-7, N-8 and the Azure Repos note in every language.
  it.each([
    ['java', 'ci-bitbucket-pipelines-java17-single'],
    ['typescript', 'ts-defaults-node24-single'],
    ['python', 'py-defaults-single'],
    ['csharp', 'cs-defaults-single'],
  ])('%s: CODEOWNERS owns the CI files and .gitleaks.toml; Azure Repos points at the reviewer policy', async (language, combo) => {
    const root = join(import.meta.dirname, '../../..');
    const langCatalog = await loadCatalogFromDir(join(root, 'catalog', language));
    const parsed = parseSelectionDocument(readFileSync(join(root, 'harness', 'combos', `${combo}.json`), 'utf8'));
    if (!parsed.ok) throw new Error(`${combo}: ${parsed.error.en}`);
    const langTree = (choices: Record<string, string[]>) => {
      const selection = { ...parsed.selection, choices: { ...parsed.selection.choices, ...choices } };
      return generate(resolve(langCatalog, selection), fsTemplateSource(join(root, 'templates', language)), META);
    };
    const quality = (parsed.selection.choices['quality'] ?? []).filter((id) => id !== 'gitleaks' && id !== 'dependabot');

    const github = text(langTree({ vcs: ['github'], ci: ['github-actions'], quality: [...quality, 'gitleaks'] }), '.github/CODEOWNERS');
    expect(github).toContain('a private repository needs GitHub Pro, Team or Enterprise');
    expect(github).toContain('# /.gitleaks.toml            @your-org/qa-leads');
    if (language === 'typescript') expect(github).toMatch(/^# playwright\.config\.ts +@your-org\/qa-leads$/m);
    const gitlab = text(langTree({ vcs: ['gitlab'], ci: ['gitlab-ci'], quality: [...quality, 'gitleaks'] }), '.gitlab/CODEOWNERS');
    expect(gitlab).toContain('# /.gitlab-ci.yml            @your-group/qa-leads');
    expect(gitlab).toContain('# /.gitleaks.toml            @your-group/qa-leads');
    const bitbucket = text(langTree({ vcs: ['bitbucket'], ci: ['bitbucket-pipelines'], quality }), '.bitbucket/CODEOWNERS');
    expect(bitbucket).toContain('# /bitbucket-pipelines.yml   @your-workspace/qa-leads');
    expect(bitbucket).not.toContain('.gitleaks.toml');

    const azure = text(langTree({ vcs: ['azure-repos'], ci: ['azure-pipelines', 'jenkins'], quality }), 'README.md');
    expect(azure).toContain('Automatically\nincluded reviewers)');
    expect(azure).toContain('(`/azure-pipelines.yml` and `/Jenkinsfile`)');
    expect(text(langTree({ vcs: ['github'], ci: ['github-actions'], quality }), 'README.md')).not.toContain('included reviewers');
  });

  it('GitHub Actions and Dependabot need GitHub; the fix points at the Version control step', () => {
    for (const id of ['github-actions', 'dependabot']) {
      const state = stateOf({ vcs: ['gitlab'], ci: [], quality: [] }, id);
      if (state?.state !== 'disabled') throw new Error(`${id}: expected disabled, got ${state?.state}`);
      expect(state.reasons.some((r) => r.fixStep === 'vcs')).toBe(true);
    }
    expect(stateOf({ vcs: ['gitlab'], ci: [] }, 'jenkins')?.state).not.toBe('disabled');
  });

  it('the pull request template lists the code checks only with a quality tool', () => {
    expect(text(treeOf({ quality: ['spotless'] }), '.github/pull_request_template.md')).toContain('./mvnw verify -DskipTests');
    expect(text(treeOf({ quality: [] }), '.github/pull_request_template.md')).not.toContain('verify');
  });

  it('the README explains the chosen host', () => {
    expect(text(treeOf({ vcs: ['gitlab'], ci: ['jenkins'] }), 'README.md')).toMatch(/## Version control\n\nThe repository is meant for GitLab\./);
    const azure = text(treeOf({ vcs: ['azure-repos'], ci: [] }), 'README.md');
    expect(azure).toContain('The repository is meant for Azure Repos.');
    expect(azure).not.toContain('meant for GitHub');
  });
});

describe('Jenkins', () => {
  it('writes a declarative Jenkinsfile with the suite, the environments and the nightly regression run', () => {
    const jenkinsfile = text(treeOf({ ci: ['jenkins'], reports: ['allure'], quality: ['spotless'] }), 'Jenkinsfile');
    expect(jenkinsfile).toContain("choice(name: 'ENV', choices: ['dev', 'stage']");
    expect(jenkinsfile).toContain("cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')");
    expect(jenkinsfile).toContain("getBuildCauses('hudson.triggers.TimerTrigger$TimerTriggerCause')");
    expect(jenkinsfile).toContain('./mvnw -B test -P"$SUITE" -Denv="$TEST_ENV"');
    expect(jenkinsfile).toContain("stage('Quality')");
    expect(jenkinsfile).toContain("allure includeProperties: false, jdk: '', results: [[path: 'target/allure-results']]");
    expect(jenkinsfile).toContain('JDK 21');
  });

  it('leaves out the quality stage and Allure when they are not chosen', () => {
    const jenkinsfile = text(treeOf({ ci: ['jenkins'], reports: [], quality: [] }), 'Jenkinsfile');
    expect(jenkinsfile).not.toContain('Quality');
    expect(jenkinsfile).not.toContain('allure');
  });

  it('can run next to GitHub Actions; the README describes both', () => {
    const tree = treeOf({ ci: ['github-actions', 'jenkins'] });
    expect(tree.has('Jenkinsfile')).toBe(true);
    expect(tree.has('.github/workflows/tests.yml')).toBe(true);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('GitHub Actions runs the tests');
    expect(readme).toContain('Jenkins runs the declarative pipeline');
  });
});

describe('Code quality step', () => {
  it('is an optional multi-select step with Spotless as the only default', () => {
    expect(catalog.steps.find((s) => s.id === 'quality')).toMatchObject({ select: 'multi', required: false });
    expect(defaultSelection(catalog, project).choices['quality']).toEqual(['spotless']);
  });

  it('puts every tool into the root build plugins, with only its version in the properties', () => {
    const tree = treeOf({ quality: ALL_QUALITY }, 'multi');
    const root = text(tree, 'pom.xml');
    for (const artifact of ['spotless-maven-plugin', 'maven-checkstyle-plugin', 'maven-pmd-plugin', 'spotbugs-maven-plugin']) {
      expect(root).toContain(`<artifactId>${artifact}</artifactId>`);
    }
    for (const property of ['spotless-maven-plugin.version', 'checkstyle.version', 'maven-checkstyle-plugin.version', 'pmd.version', 'maven-pmd-plugin.version', 'spotbugs-maven-plugin.version']) {
      expect(root).toContain(`<${property}>`);
    }
    // A build plugin or its engine is never a dependency or a managed dependency of any module.
    for (const [path, entry] of tree) {
      if (!path.endsWith('pom.xml') || typeof entry.content !== 'string') continue;
      const deps = entry.content.replace(/<plugin>[\s\S]*?<\/plugin>/g, '');
      expect(deps).not.toMatch(/<artifactId>(pmd-core|pmd-java|checkstyle|spotless-maven-plugin|spotbugs-maven-plugin)<\/artifactId>/);
    }
    expect(paths(tree, 'config/')).toEqual(['config/checkstyle/checkstyle.xml', 'config/pmd/ruleset.xml', 'config/spotbugs/exclude.xml']);
  });

  it('picks Checkstyle 14 on Java 21 and 25 and Checkstyle 12 on Java 17', () => {
    const version = (java: string) =>
      versionProperties(resolve(catalog, selectionOf({ build: [java], quality: ['checkstyle'] })))['checkstyle.version'];
    expect(version('java-21')).toMatch(/^14\./);
    expect(version('java-25')).toMatch(/^14\./);
    expect(version('java-17')).toMatch(/^12\./);
  });

  it('Renovate and Dependabot exclude each other; Dependabot also covers the GitHub Actions workflow', () => {
    const state = stateOf({ quality: ['dependabot', 'renovate'] }, 'renovate');
    expect(state?.state).toBe('disabled');
    const withActions = text(treeOf({ ci: ['github-actions'], quality: ['dependabot'] }), '.github/dependabot.yml');
    expect(withActions).toContain('package-ecosystem: maven');
    expect(withActions).toContain('package-ecosystem: github-actions');
    const withoutActions = text(treeOf({ ci: ['jenkins'], quality: ['dependabot'] }), '.github/dependabot.yml');
    expect(withoutActions).not.toContain('github-actions');
    const renovate = treeOf({ vcs: ['gitlab'], ci: [], quality: ['renovate'] });
    expect(JSON.parse(text(renovate, 'renovate.json'))).toMatchObject({ extends: ['config:recommended'] });
  });

  it('adds the quality job to GitHub Actions, the Code quality section and the AGENTS.md command only with a check', () => {
    const checked = treeOf({ ci: ['github-actions'], quality: ['checkstyle'], patterns: ['agents-md'] });
    expect(text(checked, '.github/workflows/tests.yml')).toContain('./mvnw -B verify -DskipTests');
    expect(text(checked, 'README.md')).toContain('## Code quality');
    expect(text(checked, 'AGENTS.md')).toContain('`./mvnw verify -DskipTests`');
    const unchecked = treeOf({ ci: ['github-actions'], quality: ['dependabot'], patterns: ['agents-md'] });
    expect(text(unchecked, '.github/workflows/tests.yml')).not.toContain('quality:');
    expect(text(unchecked, 'README.md')).not.toContain('## Code quality');
    expect(text(unchecked, 'README.md')).toContain('## Dependency updates');
    expect(text(unchecked, 'AGENTS.md')).not.toContain('verify');
  });
});
