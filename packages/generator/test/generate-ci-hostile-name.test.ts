import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { applyRequiredDefaults, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { renderTemplate } from '../src/render.ts';

// Plan z1, finding 1: a free-text project field (the name, the description) never reaches a script line of a generated
// CI file. C# joined with the CI backlog (its templates came from plans 10b and 10h).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const LANGUAGES = ['java', 'typescript', 'python', 'csharp'] as const;
type Lang = (typeof LANGUAGES)[number];
const META = { generatorVersion: '0.1.0' };

// Shell substitutions, both quotes, a backtick, a variable, a GitHub expression and a Unicode escape (a line feed for a
// Groovy or Java lexer). The markers ZQNAME and ZQDESC find the text in the output.
const NAME = 'ZQNAME $(id) "q" `b` $HOME ${{ github.token }} \'s\' \\u000a end';
const DESCRIPTION = 'ZQDESC $(whoami) "d" `c` \\u000a end';

const CI_FILE = /^(\.github\/workflows\/.+\.ya?ml|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml|\.circleci\/config\.yml|\.teamcity\/settings\.kts|bitbucket-pipelines\.yml)$/;
/** Whether the line is a line comment of its file: `//` in Groovy and Kotlin (Jenkinsfile, settings.kts), `#` in YAML. */
const isComment = (path: string, line: string): boolean =>
  (/(^|\/)Jenkinsfile(\.hbs)?$|\.kts(\.hbs)?$/.test(path) ? /^\s*\/\// : /^\s*#/).test(line);

const catalogs = {} as Record<Lang, Catalog>;
const combos = {} as Record<Lang, { name: string; selection: Selection }[]>;
beforeAll(async () => {
  for (const language of LANGUAGES) {
    catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
    combos[language] = [];
  }
  const dir = join(ROOT, 'harness', 'combos');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const selection = readCombo(join(dir, file)).selection as Selection;
    const language = (selection.language ?? 'java') as string;
    if ((LANGUAGES as readonly string[]).includes(language)) {
      combos[language as Lang].push({ name: file.replace(/\.json$/, ''), selection });
    }
  }
});

const hostile = (selection: Selection): Selection => ({
  ...selection,
  project: { ...selection.project, name: NAME, description: DESCRIPTION },
});
const gen = (language: Lang, selection: Selection): FileTree =>
  generate(
    resolve(catalogs[language], applyRequiredDefaults(catalogs[language], selection)),
    fsTemplateSource(join(ROOT, 'templates', language)),
    META,
  );
const ciFiles = (tree: FileTree): [string, string][] =>
  [...tree.entries()]
    .filter(([path]) => CI_FILE.test(path))
    .map(([path, file]) => [path, typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content)]);

/** What is wrong with the hostile project fields in one generated CI file (empty when nothing is). */
function problems(path: string, content: string): string[] {
  const found: string[] = [];
  const lines = content.split('\n');
  lines.forEach((line, index) => {
    if (!/ZQNAME|ZQDESC/.test(line)) return;
    const where = `${path}:${index + 1}: ${line.trim()}`;
    if (isComment(path, line)) {
      // A Groovy (Jenkinsfile) lexer reads \u000a as a line feed, also inside a comment: no backslash may remain.
      if (line.includes('\\')) found.push(`backslash in a comment: ${where}`);
    } else if (line.trim() !== `PROJECT_NAME: ${JSON.stringify(`\${{ '${NAME.replace(/'/g, "''")}' }}`)}`) {
      // The only other place: the whole value of PROJECT_NAME, a GitHub expression literal in a JSON-quoted scalar.
      found.push(`project text outside a comment: ${where}`);
    }
  });
  return found;
}

describe('CI templates and free-text project fields (plan z1, finding 1)', () => {
  it('no CI template uses the name or the description outside a comment or ghaString', () => {
    const offenders: string[] = [];
    for (const language of LANGUAGES) {
      const base = join(ROOT, 'templates', language);
      for (const folder of readdirSync(base).filter((name) => name.startsWith('ci-'))) {
        for (const name of readdirSync(join(base, folder), { recursive: true }) as string[]) {
          const file = join(base, folder, name);
          if (!statSync(file).isFile()) continue;
          readFileSync(file, 'utf8')
            .split('\n')
            .forEach((line, index) => {
              if (!/project\.(name|description)/.test(line)) return;
              const safe = isComment(name, line)
                ? /\{\{commentText project\.(name|description)\}\}/.test(line) && !/\{\{project\./.test(line)
                : /^\s+PROJECT_NAME: \{\{ghaString project\.name\}\}$/.test(line);
              if (!safe) offenders.push(`${language}/${folder}/${name}:${index + 1}: ${line.trim()}`);
            });
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('commentText keeps a name on its comment line: no backslash is left for a Unicode escape', () => {
    expect(renderTemplate('// for {{commentText name}}.', { name: 'A\\u000aB \\ C' })).toBe('// for A/u000aB / C.');
    expect(renderTemplate('{{commentText name}}', { name: 'Demo Tests' })).toBe('Demo Tests');
  });

  it.each(LANGUAGES)('%s: every harness combo with a hostile name and description keeps them out of the CI scripts', (language) => {
    const seen = new Set<string>();
    const found: string[] = [];
    for (const { name, selection } of combos[language]) {
      const ci = selection.choices.ci ?? [];
      if (ci.length === 0) continue;
      ci.forEach((id) => seen.add(id));
      for (const [path, content] of ciFiles(gen(language, hostile(selection)))) {
        found.push(...problems(path, content).map((problem) => `${name}: ${problem}`));
      }
    }
    expect(found).toEqual([]);
    // Every CI option of the catalog is rendered at least once.
    const all = catalogs[language].options.filter((option) => option.step === 'ci').map((option) => option.id);
    expect([...seen].sort()).toEqual(all.sort());
  }, 180_000);

  it.each(['java', 'typescript'] as const)(
    '%s, GitHub Actions: TestRail gets the name and the key from the environment, the Xray token is masked',
    (language) => {
      const github = combos[language].filter(({ selection }) => (selection.choices.ci ?? []).includes('github-actions'));
      const base = github[0]!.selection;
      const builds = language === 'java' ? [[], ['gradle']] : [[]];
      type Step = { name?: string; env?: Record<string, string>; run?: string };
      const stepsOf = (tms: string, buildtool: string[]): Step[] => {
        const choices = { ...base.choices, tms: [tms], ...(buildtool.length > 0 ? { buildtool } : {}) };
        const [, workflow] = ciFiles(gen(language, hostile({ ...base, choices }))).find(
          ([path]) => path === '.github/workflows/tests.yml',
        )!;
        return Object.values((parse(workflow) as { jobs: Record<string, { steps: Step[] }> }).jobs).flatMap((job) => job.steps);
      };
      for (const buildtool of builds) {
        const testrail = stepsOf('testrail', buildtool).find((step) => step.name === 'Send the results to TestRail')!;
        expect(testrail.env).toEqual({
          TR_CLI_HOST: '${{ vars.TESTRAIL_URL }}',
          TR_CLI_USERNAME: '${{ vars.TESTRAIL_USER }}',
          TR_CLI_PROJECT: '${{ vars.TESTRAIL_PROJECT }}',
          TR_CLI_KEY: '${{ secrets.TESTRAIL_API_KEY }}',
          PROJECT_NAME: `\${{ '${NAME.replace(/'/g, "''")}' }}`,
        });
        expect(testrail.run).toContain('--title "$PROJECT_NAME $SUITE');
        expect(testrail.run).toContain('run $GITHUB_RUN_NUMBER"');
        // No key on the command line and no GitHub expression pasted into the script.
        expect(testrail.run).not.toMatch(/ -k |--key| -h | -u |\$\{\{/);
        const run = stepsOf('xray', buildtool).find((step) => step.name === 'Import the results into Xray')!.run!;
        // The Maven build of Java imports with the Xray Maven plugin and never holds a token in the script.
        if (language === 'java' && buildtool.length === 0) {
          expect(run).not.toContain('token');
        } else {
          expect(run).toContain('echo "::add-mask::$token"');
          expect(run.indexOf('echo "::add-mask::$token"')).toBeLessThan(run.indexOf('Bearer $token'));
        }
      }
    },
  );
});
