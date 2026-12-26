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

// Plan v5 (R-J660): the Docker checks of the CI systems other than GitHub Actions: `docker compose config`, `docker build`
// and, behind RUN_DOCKER_TESTS, the docker-tagged tests; never for a pull request.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = { java: 'tms-testrail-junit6-single', typescript: 'ts-xray-single', python: 'py-pip-nonfunctional-bitbucket-multi' } as const;
type Lang = keyof typeof COMBOS;
const LANGUAGES = Object.keys(COMBOS) as Lang[];
const FILES: Record<string, string> = {
  'gitlab-ci': '.gitlab-ci.yml',
  'azure-pipelines': 'azure-pipelines.yml',
  circleci: '.circleci/config.yml',
  jenkins: 'Jenkinsfile',
  teamcity: '.teamcity/settings.kts',
  'bitbucket-pipelines': 'bitbucket-pipelines.yml',
};
const VCS: Record<string, string> = { 'gitlab-ci': 'gitlab', 'bitbucket-pipelines': 'bitbucket' };
const COMPOSE: Record<Lang, string> = { java: 'docker-compose.yml', typescript: 'compose.yaml', python: 'compose.yaml' };
/** The command of the docker-tagged tests. */
const TESTS: Record<Lang, string> = { java: './mvnw -B test -Pdocker', typescript: 'npm run test:docker', python: 'pytest -m docker' };
const BOTH = ['docker', 'hashicorp-vault'];
const IMAGE = ['docker'];
const TAGGED = ['hashicorp-vault'];

type Yaml = Record<string, any>;
const catalogs = {} as Record<Lang, Catalog>;
beforeAll(async () => {
  for (const language of LANGUAGES) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

function treeOf(language: Lang, ci: string, infrastructure: string[], extra: { choices?: Record<string, string[]>; includeExamples?: boolean } = {}): FileTree {
  const { expect: _expect, ...rest } = readCombo(join(ROOT, 'harness', 'combos', `${COMBOS[language]}.json`)).selection as Selection & { expect?: unknown };
  const choices = { ...rest.choices, tms: [], nonfunctional: [], vcs: [VCS[ci] ?? 'github'], ci: [ci], infrastructure, ...extra.choices };
  const project = { ...rest.project, includeExamples: extra.includeExamples ?? true };
  const selection = applyRequiredDefaults(catalogs[language], { ...rest, project, choices } as Selection);
  return generate(resolve(catalogs[language], selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`no file ${path}`);
  return String(file.content);
}

const configOf = (language: Lang, ci: string, infrastructure: string[], extra = {}): string => text(treeOf(language, ci, infrastructure, extra), FILES[ci]!);
const yamlOf = (language: Lang, ci: string, infrastructure: string[]): Yaml => parse(configOf(language, ci, infrastructure), { merge: true }) as Yaml;
const image = (source: string): string[] => source.match(/docker build -t \S+:ci \./g) ?? [];

describe.each(LANGUAGES)('Docker checks in the CI of a %s project', (language) => {
  it.each(Object.keys(FILES))('%s: only with Docker features, each part only with its own option', (ci) => {
    const none = configOf(language, ci, []);
    expect(none).not.toMatch(/docker compose|docker build|RUN_DOCKER_TESTS/);

    const imageOnly = configOf(language, ci, IMAGE);
    expect(imageOnly).toContain('docker compose config -q');
    expect(image(imageOnly)).toHaveLength(1);
    expect(imageOnly).not.toContain('RUN_DOCKER_TESTS');
    expect(imageOnly).not.toContain(TESTS[language]);
    expect(imageOnly).not.toMatch(/docker push/);

    const testsOnly = configOf(language, ci, TAGGED);
    expect(testsOnly).not.toMatch(/docker compose|docker build/);
    if (ci === 'bitbucket-pipelines') expect(testsOnly).toBe(none);
    else expect(testsOnly.split(TESTS[language])).toHaveLength(2);
  });

  it('gitlab-ci: scheduled and manual pipelines, Docker-in-Docker, the tests behind the variable', () => {
    const config = yamlOf(language, 'gitlab-ci', BOTH);
    const { docker, 'docker-tests': tests } = config as { docker: Yaml; 'docker-tests': Yaml };
    const when = '$CI_PIPELINE_SOURCE == "schedule" || $CI_PIPELINE_SOURCE == "web"';
    expect(docker['rules']).toEqual([{ if: when }]);
    expect(docker['script']).toEqual(['docker compose config -q', expect.stringMatching(/^docker build -t \S+:ci \.$/)]);
    // The client and the engine have the same pinned version.
    expect(docker['services'][0]).toBe(docker['image'].replace(/-cli$/, '-dind'));
    expect(tests['rules']).toEqual([{ if: `(${when}) && $RUN_DOCKER_TESTS =~ /^\\s*(true|1|yes)\\s*$/i` }]);
    expect(tests['services'][0]).toEqual({ name: docker['services'][0], alias: 'docker', command: ['--tls=false'] });
    expect(tests['variables']).toMatchObject({ DOCKER_HOST: 'tcp://docker:2375' });
    const script = (tests['script'] as string[]).join('\n');
    expect(script.indexOf('/_ping')).toBeGreaterThan(-1);
    expect(script.indexOf('/_ping')).toBeLessThan(script.indexOf(TESTS[language]));
    expect(tests['artifacts']['expire_in']).toBe('7 days');
  });

  it('azure-pipelines: not for pull requests, the tests behind the variable, and they fail without Docker', () => {
    const jobs = yamlOf(language, 'azure-pipelines', BOTH)['jobs'] as Yaml[];
    const job = (name: string): Yaml => jobs.find((j) => j['job'] === name)!;
    expect(job('docker')['condition']).toBe("ne(variables['Build.Reason'], 'PullRequest')");
    expect(job('docker_tests')['condition']).toBe("and(ne(variables['Build.Reason'], 'PullRequest'), in(variables['RUN_DOCKER_TESTS'], 'true', '1', 'yes'))");
    const step = (job('docker_tests')['steps'] as Yaml[]).find((s) => String(s['bash']).includes(TESTS[language]))!;
    if (language === 'java') expect(step['bash']).toContain('docker info');
    if (language === 'python') expect(step['env']).toMatchObject({ REQUIRE_DOCKER: '1' });
  });

  it('circleci: on a virtual machine, in the nightly workflow only, the gate before every other step', () => {
    const config = yamlOf(language, 'circleci', BOTH);
    for (const name of ['docker', 'docker-tests']) expect(config['jobs'][name]['machine'], name).toEqual({ image: 'ubuntu-2404:current' });
    const users = Object.entries(config['workflows'] as Yaml).filter(([, w]) => JSON.stringify((w as Yaml)['jobs'] ?? []).includes('"docker'));
    expect(users).toHaveLength(1);
    expect(JSON.stringify(users[0]![1]['when'])).toContain('nightly');
    const steps = config['jobs']['docker-tests']['steps'] as Yaml[];
    expect(steps[0]).toBe('checkout');
    expect(steps[1]!['run']['command']).toContain('circleci-agent step halt');
    expect(steps.findIndex((s) => String(s['run']?.command).includes(TESTS[language]))).toBeGreaterThan(1);
  });

  it('jenkins: the nightly build and manual builds, the tests behind the variable', () => {
    const source = configOf(language, 'jenkins', BOTH);
    const stage = (name: string): string => source.slice(source.indexOf(`stage('${name}') {`)).split(/\n {4}\}\n/)[0]!;
    for (const name of ['Docker', 'Docker tests']) {
      expect(stage(name), name).toContain("triggeredBy 'TimerTrigger'");
      expect(stage(name), name).toContain("triggeredBy cause: 'UserIdCause'");
      // "Build with Parameters" of a pull request also has the UserIdCause.
      expect(stage(name), name).toMatch(/when \{\s+allOf \{\s+not \{ changeRequest\(\) \}/);
    }
    // A failed test must not skip the later Docker stages.
    expect(stage('Tests')).toContain("catchError(buildResult: 'FAILURE', stageResult: 'FAILURE')");
    if (language === 'java') {
      const docker = stage('Docker tests');
      expect(docker.indexOf('junit testResults:')).toBeGreaterThan(-1);
      expect(docker.indexOf('junit testResults:')).toBeLessThan(docker.indexOf('-delete'));
      expect(docker.indexOf('-delete')).toBeLessThan(docker.indexOf(TESTS[language]));
      // The run log is opened anew by every run.
      expect(docker).toContain('-path "*/target/logs"');
      expect(docker.indexOf('"main-run/$dir"')).toBeLessThan(docker.indexOf(TESTS[language]));
    }
    if (language === 'typescript') {
      // test:docker writes the same report files: the results of the main run move away first and are still published.
      const docker = stage('Docker tests');
      expect(docker.indexOf('mv "$d" main-run/')).toBeGreaterThan(-1);
      expect(docker.indexOf('mv "$d" main-run/')).toBeLessThan(docker.indexOf(TESTS[language]));
      expect(source).toContain("junit testResults: 'test-results/junit.xml, main-run/test-results/junit.xml'");
      expect(source).toMatch(/archiveArtifacts artifacts: '[^']*main-run\/\*\*/);
    }
    expect(stage('Docker')).toContain('docker compose config -q');
    expect(stage('Docker')).not.toContain('RUN_DOCKER_TESTS');
    expect(stage('Docker tests')).toContain("expression { (env.RUN_DOCKER_TESTS ?: '').trim().toLowerCase() in ['true', '1', 'yes'] }");
    expect(stage('Docker tests')).toContain(TESTS[language]);
  });

  it('teamcity: a nightly build of its own that no commit starts, the tests behind the parameter', () => {
    const source = configOf(language, 'teamcity', BOTH);
    expect(source).toContain('buildType(Docker)');
    const build = source.slice(source.indexOf('object Docker : BuildType({')).split(/\n\}\)\n/)[0]!;
    expect(build).toContain('schedulingPolicy = daily');
    expect(build.slice(build.indexOf('triggers {'))).not.toContain('vcs {');
    expect(build).toContain('text("env.RUN_DOCKER_TESTS", ""');
    // Two % in one script would be a parameter reference.
    expect(build.slice(build.indexOf('RUN_DOCKER_TESTS" |')).split('"""')[0]).not.toContain('%');
    expect(build.indexOf('exit 0')).toBeGreaterThan(-1);
    expect(build.indexOf('exit 0')).toBeLessThan(build.indexOf(TESTS[language]));
  });

  it('bitbucket-pipelines: a custom pipeline with the checks only', () => {
    const config = yamlOf(language, 'bitbucket-pipelines', BOTH);
    const step = config['pipelines']['custom']['docker'][0]['step'] as Yaml;
    expect(config['definitions']['services']['docker']).toEqual({ memory: 2048 });
    expect(step['script']).toEqual(['docker compose config -q', expect.stringMatching(/^docker build -t \S+:ci \.$/)]);
    expect(JSON.stringify(config['pipelines']['pull-requests'] ?? {})).not.toContain('docker compose');
  });

  it('has no docker tests without the examples', () => {
    for (const ci of Object.keys(FILES)) {
      const source = configOf(language, ci, BOTH, { includeExamples: false });
      expect(source, ci).toContain('docker compose config -q');
      expect(source, ci).not.toContain('RUN_DOCKER_TESTS');
    }
  });

  it.each(Object.keys(FILES).filter((ci) => ci !== 'bitbucket-pipelines'))('%s: the docker tests send nothing to Qase', (ci) => {
    const source = configOf(language, ci, BOTH, { choices: { tms: ['qase'] } });
    if (ci === 'circleci') {
      // The container of the tests gets only the variables named here.
      const names = [...source.slice(source.indexOf('\n  docker-tests:')).split('infinity')[0]!.matchAll(/ -e (\w+)=/g)].map((m) => m[1]);
      expect(names).toContain('CI');
      expect(names.filter((name) => name!.startsWith('QASE'))).toEqual([]);
      return;
    }
    const at = source.indexOf(TESTS[language]);
    expect(source.lastIndexOf('export QASE_MODE=off', at)).toBeGreaterThan(at - 200);
    expect(configOf(language, ci, BOTH)).not.toContain('QASE_MODE');
  });

  it.each(['gitlab-ci', 'azure-pipelines', 'circleci', 'jenkins'])('%s: the header of the file names the Docker jobs', (ci) => {
    const header = (infrastructure: string[]): string => configOf(language, ci, infrastructure).split(/\n(?!#|\/\/)/)[0]!;
    expect(header([])).not.toMatch(/docker compose|RUN_DOCKER_TESTS/);
    expect(header(IMAGE)).toContain('docker compose config and docker build');
    expect(header(TAGGED)).toContain('when RUN_DOCKER_TESTS is true');
  });

  it('has no blank-line pairs in the README and no trailing spaces in the CI files', () => {
    for (const ci of Object.keys(FILES)) {
      for (const infrastructure of [IMAGE, TAGGED, BOTH]) {
        const tree = treeOf(language, ci, infrastructure);
        expect(text(tree, 'README.md'), `${ci} ${infrastructure}`).not.toMatch(/\n\n\n/);
        expect(text(tree, FILES[ci]!), `${ci} ${infrastructure}`).not.toMatch(/[ \t]\n/);
      }
    }
  });

  it.each(Object.keys(FILES))('%s: the README says what runs and which variable turns the tests on', (ci) => {
    const readme = (infrastructure: string[]): string => text(treeOf(language, ci, infrastructure), 'README.md');
    expect(readme([])).not.toContain('RUN_DOCKER_TESTS');
    expect(readme([])).not.toContain('The Docker checks in');
    const both = readme(BOTH);
    expect(both).toContain(`run nightly${ci === 'circleci' ? '' : ' and on manual runs'}, never for a pull request.`);
    expect(both).toContain(`\`docker compose config -q\` checks \`${COMPOSE[language]}\``);
    if (ci === 'bitbucket-pipelines') {
      expect(both).not.toContain('RUN_DOCKER_TESTS');
      expect(both).toContain('configuration does not run the');
    } else {
      expect(both).toContain('only when the variable `RUN_DOCKER_TESTS` is `true` (or `1`, `yes`, in any case).');
    }
    expect(readme(IMAGE)).not.toContain('RUN_DOCKER_TESTS');
  });
});
