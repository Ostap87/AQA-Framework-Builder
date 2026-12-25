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

// Plan h2: a pull request run sends nothing to TestRail, Xray or Zephyr Scale, no secret of theirs is an argument of a
// process (the process list of the machine shows arguments), and GitLab keeps the artifacts a week.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = {
  java: 'tms-testrail-junit6-single',
  typescript: 'ts-xray-single',
  python: 'py-9e-uv-assertions-data-files-xray-single',
} as const;
type Lang = keyof typeof COMBOS;
const LANGUAGES = Object.keys(COMBOS) as Lang[];
const UPLOADS = [
  ['xray', 'Import the results into Xray'],
  ['zephyr-scale', 'Send the results to Zephyr Scale'],
  ['testrail', 'Send the results to TestRail'],
] as const;

const catalogs = {} as Record<Lang | 'csharp', Catalog>;
beforeAll(async () => {
  for (const language of [...LANGUAGES, 'csharp'] as const) {
    catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
  }
});

function treeOf(language: Lang | 'csharp', combo: string, choices: Record<string, string[]>): FileTree {
  const { expect: _expect, ...rest } = readCombo(join(ROOT, 'harness', 'combos', `${combo}.json`)).selection as Selection & { expect?: unknown };
  const selection = applyRequiredDefaults(catalogs[language], { ...rest, choices: { ...rest.choices, ...choices } } as Selection);
  return generate(resolve(catalogs[language], selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
}
const text = (tree: FileTree, path: string): string => tree.get(path)!.content as string;

interface Step { name?: string; uses?: string; if?: string; run?: string; env?: Record<string, string> }
interface Job { if?: string; steps: Step[] }
const jobsOf = (workflow: string): Job[] => Object.values((parse(workflow) as { jobs: Record<string, Job> }).jobs);

/** The condition keeps pull requests out: an explicit exclusion, or only the nightly and the manual runs. */
const noPullRequest = (condition = ''): boolean =>
  !condition.includes('||')
    ? condition.includes("github.event_name != 'pull_request'")
    : condition.includes("&& (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') &&");

/** The secrets a shell script puts on the command line of a program (`jq --arg`, `-H "…$token"`, `-Dx="$SECRET"`). */
function secretArguments(script: string): string[] {
  return script
    .replace(/\\\n\s*/g, ' ')
    .split(/\n|;|&&|\|(?!\|)/)
    .map((command) => command.trim())
    // Builtins of the shell start no process, and `[ -z … ]` is one of them, unless they hold a command substitution; an
    // assignment starts with the command inside.
    .filter((command) => !/^(printf|echo|export|\[|if \[)/.test(command) || /\$\(|`/.test(command))
    .filter((command) => /\$\{?(token|XRAY_CLIENT_ID|XRAY_CLIENT_SECRET|ZEPHYR_TOKEN|TR_CLI_KEY|TESTRAIL_API_KEY)\b|<(token|client id|client secret)>|\$\{\{ *secrets\./.test(command));
}

/** An answer without a token (an error object, null) becomes an empty text, and an empty token stops before the import. */
function expectLoginGuard(script: string): void {
  expect(script).toContain('set -euo pipefail');
  expect(script).toContain("jq -r 'strings'");
  const guard = script.search(/if \[ -z "\$token" \]; then .*exit 1; fi|\[ -n "\$token" \] \|\| \{ .*exit 1; \}/);
  expect(guard).toBeGreaterThan(script.indexOf('/api/v2/authenticate'));
  expect(guard).toBeLessThan(script.indexOf('/api/v2/import/execution/junit'));
}

const builds: [Lang, Record<string, string[]>][] = [['java', {}], ['java', { buildtool: ['gradle'] }], ['typescript', {}], ['python', {}]];
const cases = builds.flatMap(([language, build]) =>
  UPLOADS.map(([tms, step]) => [`${language}${build.buildtool ? ' (Gradle)' : ''}`, tms, language, build, step] as const),
);

describe('uploads to the test management systems (plan h2)', () => {
  it.each(cases)('%s, %s: not from a pull request, no secret on a command line', (_name, tms, language, build, stepName) => {
    const tree = treeOf(language, COMBOS[language], { ...build, vcs: ['github'], ci: ['github-actions'], tms: [tms] });
    const job = jobsOf(text(tree, '.github/workflows/tests.yml')).find(({ steps }) => steps.some(({ name }) => name === stepName))!;
    const step = job.steps.find(({ name }) => name === stepName)!;
    expect(noPullRequest(job.if) || noPullRequest(step.if), `${job.if} / ${step.if}`).toBe(true);
    // Python for trcli is set up only when the results are sent.
    const setup = job.steps.filter(({ uses, if: condition }) => uses?.startsWith('actions/setup-python') && condition?.includes('TESTRAIL'));
    if (tms === 'testrail' && language !== 'python') expect(setup.map(({ if: condition }) => condition)).toEqual([step.if]);
    expect(secretArguments(step.run!)).toEqual([]);
    // Without pipefail a failed login would go on with an empty token.
    if (step.run!.includes('|')) expect(step.run).toContain('set -euo pipefail');
    if (tms === 'xray') expectLoginGuard(step.run!);

    const readme = text(tree, 'README.md');
    const scripts = [...readme.matchAll(/^ *```bash\n([\s\S]*?)^ *```/gm)].map((block) => block[1]!);
    expect(scripts.flatMap(secretArguments)).toEqual([]);
    if (tms === 'xray') expectLoginGuard(scripts.find((script) => script.includes('/api/v2/authenticate'))!);
    expect(readme.replace(/\s+/g, ' ')).toMatch(/never for a pull request/);
  });

  it('secretArguments finds the old forms', () => {
    expect(secretArguments('token=$(jq -n --arg s "$XRAY_CLIENT_SECRET" \'{}\' \\\n  | curl --data @- https://x)')).toHaveLength(1);
    expect(secretArguments('curl -H "Authorization: Bearer $ZEPHYR_TOKEN" https://x')).toHaveLength(1);
    expect(secretArguments('./mvnw -B x:import \\\n  -Dxray.clientSecret="$XRAY_CLIENT_SECRET"')).toHaveLength(1);
    expect(secretArguments('curl -H "Authorization: Bearer ${{ secrets.ZEPHYR_TOKEN }}" https://x')).toHaveLength(1);
    expect(secretArguments('if [ -f x ]; then curl -H "Authorization: Bearer $token" https://x; fi')).toHaveLength(1);
    expect(secretArguments('[ -f x ] && curl -H "Authorization: Bearer $token" https://x')).toHaveLength(1);
    expect(secretArguments('echo "$(curl -H "Authorization: Bearer $token" https://x)"')).toHaveLength(1);
    expect(secretArguments('printf \'Authorization: Bearer %s\\n\' "$token" \\\n  | curl -H @- https://x')).toEqual([]);
  });
});

describe('GitLab artifacts (plan h2)', () => {
  it.each([
    ['java', 'tms-testrail-junit6-single'],
    ['typescript', 'ts-xray-single'],
    ['python', 'py-9e-uv-assertions-data-files-xray-single'],
    ['csharp', 'cs-defaults-single'],
  ] as const)('%s: every job keeps them 7 days', (language, combo) => {
    const nonfunctional = { java: ['gatling'], typescript: ['k6'], python: ['locust'], csharp: [] }[language];
    const tree = treeOf(language, combo, { vcs: ['gitlab'], ci: ['gitlab-ci'], tms: [], quality: [], ...(nonfunctional.length > 0 ? { nonfunctional } : {}) });
    const jobs = Object.values(parse(text(tree, '.gitlab-ci.yml')) as Record<string, { artifacts?: { expire_in?: string } }>);
    const kept = jobs.flatMap((job) => (job?.artifacts ? [job.artifacts.expire_in] : []));
    expect(kept.length).toBeGreaterThan(0);
    expect(new Set(kept)).toEqual(new Set(['7 days']));
  });
});
