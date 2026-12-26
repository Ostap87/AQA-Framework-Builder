import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { LANGUAGES, parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog, Language } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan h2 (QA F-1): what every CI system of every language promises: the gitleaks scan stops after 10 minutes, the
// Jenkins nightly run builds only main, the hosted images have a fixed version and CODEOWNERS covers the CI files.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS: Record<Language, string> = {
  java: 'ci-bitbucket-pipelines-java17-single',
  typescript: 'ts-defaults-node24-single',
  python: 'py-defaults-single',
  csharp: 'cs-defaults-single',
};

type Yaml = Record<string, any>;
interface CiCase { ci: string; vcs: string; file: string; owned: string; secretsTimeout: (text: string) => unknown; expected: unknown }

/** The values of `key` in the innermost objects of a parsed YAML file that have it and mention gitleaks. */
function holders(node: unknown, key: string): unknown[] {
  if (node === null || typeof node !== 'object') return [];
  const inner = Object.values(node).flatMap((value) => holders(value, key));
  if (inner.length > 0) return inner;
  return key in node && JSON.stringify(node).includes('gitleaks') ? [(node as Yaml)[key]] : [];
}
/** The first number `pattern` captures after the start of the gitleaks part of a Jenkinsfile or settings.kts. */
const gitleaksPart = (text: string, start: RegExp, pattern: RegExp): unknown => {
  const from = text.search(start);
  return from < 0 ? 'no gitleaks part' : (pattern.exec(text.slice(from))?.[1] ?? 'no timeout');
};

const CASES: CiCase[] = [
  { ci: 'github-actions', vcs: 'github', file: '.github/workflows/tests.yml', owned: '/.github/', expected: 10, secretsTimeout: (t) => (parse(t) as Yaml).jobs.secrets['timeout-minutes'] },
  { ci: 'gitlab-ci', vcs: 'gitlab', file: '.gitlab-ci.yml', owned: '/.gitlab-ci.yml', expected: ['10 minutes'], secretsTimeout: (t) => holders(parse(t), 'timeout') },
  { ci: 'bitbucket-pipelines', vcs: 'bitbucket', file: 'bitbucket-pipelines.yml', owned: '/bitbucket-pipelines.yml', expected: [10], secretsTimeout: (t) => [...new Set(holders(parse(t), 'max-time'))] },
  { ci: 'azure-pipelines', vcs: 'azure-repos', file: 'azure-pipelines.yml', owned: '', expected: [10], secretsTimeout: (t) => holders((parse(t) as Yaml).jobs, 'timeoutInMinutes') },
  { ci: 'circleci', vcs: 'github', file: '.circleci/config.yml', owned: '/.circleci/', expected: '600', secretsTimeout: (t) => /timeout (\d+) "\$dir\/gitleaks" git /.exec(t)?.[1] },
  { ci: 'jenkins', vcs: 'github', file: 'Jenkinsfile', owned: '/Jenkinsfile', expected: '10', secretsTimeout: (t) => gitleaksPart(t, /stage\('[^']*[Ss]ecret[^']*'\)/, /timeout\(time: (\d+), unit: 'MINUTES'\)/) },
  { ci: 'teamcity', vcs: 'github', file: '.teamcity/settings.kts', owned: '/.teamcity/', expected: '10', secretsTimeout: (t) => gitleaksPart(t, /^object SecretScan : BuildType/m, /executionTimeoutMin = (\d+)/) },
];

const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

function treeOf(language: Language, choices: Record<string, string[]>): FileTree {
  const parsed = parseSelectionDocument(readFileSync(join(ROOT, 'harness', 'combos', `${COMBOS[language]}.json`), 'utf8'));
  if (!parsed.ok) throw new Error(parsed.error.en);
  const selection = { ...parsed.selection, choices: { ...parsed.selection.choices, ...choices } };
  return generate(resolve(catalogs[language], selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
}
const text = (tree: FileTree, path: string): string => tree.get(path)?.content as string;

describe.each(LANGUAGES.map((language) => [language] as const))('%s: the promises of every CI system', (language) => {
  it.each(CASES.map((c) => [c.ci, c] as const))('%s', (ci, { vcs, file, owned, secretsTimeout, expected }) => {
    const tree = treeOf(language, { vcs: [vcs], ci: [ci], quality: ['gitleaks'] });
    const content = text(tree, file);
    expect(content).toContain('gitleaks');
    expect(secretsTimeout(content)).toEqual(expected);
    // A hosted image is named by its version: `latest` changes under the project.
    expect(content).not.toMatch(/(ubuntu|windows|macos)-latest/);
    if (ci === 'azure-pipelines') expect(content).toMatch(/vmImage: ubuntu-24\.04\n/);
    if (ci === 'github-actions') expect(content).toMatch(/runs-on: ubuntu-24\.04\n/);
    if (ci === 'jenkins') {
      expect(content.match(/^ *cron\(.*$/gm)?.map((line) => line.trim())).toEqual([
        "cron((env.BRANCH_NAME ?: 'main') == 'main' ? 'H 2 * * *' : '')",
      ]);
    }
    // Azure Repos has no CODEOWNERS.
    if (owned !== '') {
      const owners = text(tree, `.${vcs}/CODEOWNERS`);
      expect(owners.split('\n').map((line) => line.split(/ +/)[1])).toEqual(expect.arrayContaining([owned, '/.gitleaks.toml']));
    }
  });
});
