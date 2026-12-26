import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { splitDockerTestsJob } from './fixtures/docker-gate.ts';

// Plan 7f2: the nonfunctional step of the TypeScript catalog (axe, screenshot comparison, k6, Gatling JS, Artillery,
// Lighthouse, ZAP, the dependency audit, Toxiproxy).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };
const ALL = ['axe-playwright', 'playwright-visual', 'k6', 'gatling-js', 'artillery', 'lighthouse', 'zap', 'dependency-audit', 'toxiproxy'];

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const select = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): Selection => ({
  ...defaults,
  ...extra,
  choices: { ...defaults.choices, ...choices },
});
const gen = (selection: Selection): FileTree => generate(resolve(catalog, selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const scripts = (tree: FileTree, path = 'package.json'): Record<string, string> =>
  (JSON.parse(text(tree, path)) as { scripts: Record<string, string> }).scripts;
const paths = (tree: FileTree): string[] => [...tree.keys()];
const nfPaths = (tree: FileTree): string[] => paths(tree).filter((p) => /nonfunctional|a11y|visual|accessibility/.test(p)).sort();

describe('TypeScript nonfunctional step (plan 7f2)', () => {
  it('adds one script per tool, the tagged runs and the files of each tool', () => {
    const tree = gen(select({ nonfunctional: ALL }));
    expect(scripts(tree)).toMatchObject({
      test: 'playwright test --grep-invert "@a11y|@docker|@visual"',
      'test:smoke': 'playwright test --grep @smoke --grep-invert "@a11y|@docker|@visual"',
      'test:a11y': 'playwright test --grep @a11y --workers=1',
      'test:visual': 'playwright test --grep @visual --workers=1',
      'test:docker': 'playwright test --grep @docker --workers=1',
      'perf:k6': 'node tests/nonfunctional/k6/run.ts',
      'perf:gatling': 'node tests/nonfunctional/gatling/run.ts',
      'perf:artillery': 'node tests/nonfunctional/artillery/run.ts',
      lighthouse: 'node tests/nonfunctional/lighthouse/run.ts',
      'security:zap': 'node tests/nonfunctional/zap/run.ts',
      audit: 'npm audit --audit-level=high',
    });
    expect(nfPaths(tree)).toEqual([
      'src/pages/a11y/AccessibilityChecker.ts',
      'tests/nonfunctional/artillery.spec.ts',
      'tests/nonfunctional/artillery/browser.yml',
      'tests/nonfunctional/artillery/demo-sut.yml',
      'tests/nonfunctional/artillery/flows.ts',
      'tests/nonfunctional/artillery/run.ts',
      'tests/nonfunctional/gatling.spec.ts',
      'tests/nonfunctional/gatling/demoSut.gatling.ts',
      'tests/nonfunctional/gatling/run.ts',
      'tests/nonfunctional/k6.spec.ts',
      'tests/nonfunctional/k6/demoSut.k6.ts',
      'tests/nonfunctional/k6/k6Command.ts',
      'tests/nonfunctional/k6/run.ts',
      'tests/nonfunctional/lighthouse.spec.ts',
      'tests/nonfunctional/lighthouse/lighthouseConfig.ts',
      'tests/nonfunctional/lighthouse/run.ts',
      'tests/nonfunctional/support/tools.ts',
      'tests/nonfunctional/toxiproxy.spec.ts',
      'tests/nonfunctional/zap.spec.ts',
      'tests/nonfunctional/zap/run.ts',
      'tests/nonfunctional/zap/zap.ts',
      'tests/web/accessibility.spec.ts',
      'tests/web/visual.spec.ts',
    ]);
    // The Docker images and the OSV-Scanner release are pinned to the version of their option.
    expect(text(tree, 'tests/nonfunctional/k6/k6Command.ts')).toContain("'grafana/k6:2.4.0'");
    expect(text(tree, 'tests/nonfunctional/zap/zap.ts')).toContain("'zaproxy/zap-stable:2.17.1'");
    expect(text(tree, 'tests/nonfunctional/toxiproxy.spec.ts')).toContain("const TOXIPROXY_VERSION = '2.13.0';");
    expect(text(tree, 'tests/nonfunctional/toxiproxy.spec.ts')).toContain('`ghcr.io/shopify/toxiproxy:${TOXIPROXY_VERSION}`');
    // The service behind the proxy is Toxiproxy's own API: no host port forwarding (R-T511).
    expect(text(tree, 'tests/nonfunctional/toxiproxy.spec.ts')).not.toContain('TestContainers.exposeHostPorts(');
    for (const ignore of ['.gitignore', '.prettierignore', 'eslint.config.mjs']) {
      if (!tree.has(ignore)) continue;
      expect(text(tree, ignore), ignore).toContain('nonfunctional-reports/');
      expect(text(tree, ignore), ignore).toContain('tests/nonfunctional/artillery/dist/');
    }
  });

  it('runs the audit of the chosen package manager, and runs every tool without npx', () => {
    const audits: Record<string, string> = {
      npm: 'npm audit --audit-level=high',
      pnpm: 'pnpm audit --audit-level high',
      yarn: 'yarn npm audit --all --recursive --severity high',
    };
    for (const [pm, audit] of Object.entries(audits)) {
      const tree = gen(select({ nonfunctional: ALL, buildtool: pm === 'npm' ? [] : [pm] }));
      expect(scripts(tree).audit, pm).toBe(audit);
      const readme = text(tree, 'README.md');
      expect(readme, pm).toContain(audit);
      // Review L-9: re-recorded through the script, like the GitHub Actions recording (npm needs `--`).
      const record = `${pm} run test:visual${pm === 'npm' ? ' --' : ''} --update-snapshots=all`;
      expect(readme, pm).toContain(`After an intended change, \`${record}\` rewrites them.`);
      expect(text(tree, 'tests/web/visual.spec.ts'), pm).toContain(`re-record them all with \`${record}\`.`);
      for (const command of Object.values(scripts(tree))) expect(command, pm).not.toMatch(/\bnpx\b/);
      // npx is npm's pm.exec; with pnpm and Yarn no generated file of the step may name it.
      if (pm === 'npm') continue;
      for (const path of nfPaths(tree)) expect(text(tree, path), `${pm} ${path}`).not.toMatch(/\bnpx\b/);
      for (const file of ['README.md', '.github/workflows/tests.yml']) expect(text(tree, file), `${pm} ${file}`).not.toMatch(/\bnpx\b/);
    }
  });

  it('writes the launchers but no spec without the examples', () => {
    const tree = gen(select({ nonfunctional: ALL }, { project: { ...defaults.project, includeExamples: false } }));
    const files = nfPaths(tree);
    expect(files.filter((p) => p.endsWith('.spec.ts'))).toEqual([]);
    expect(files).toContain('tests/nonfunctional/k6/run.ts');
    expect(files).toContain('src/pages/a11y/AccessibilityChecker.ts');
    expect(text(tree, 'tests/nonfunctional/support/tools.ts')).not.toContain('demo-sut');
    expect(scripts(tree)['test:a11y']).toBe('playwright test --grep @a11y --workers=1 --pass-with-no-tests');
  });

  it('changes nothing without a nonfunctional option', () => {
    const tree = gen(select({ nonfunctional: [], ci: ['github-actions'] }));
    expect(nfPaths(tree)).toEqual([]);
    expect(text(tree, '.gitignore')).not.toContain('nonfunctional');
    expect(text(tree, 'README.md')).not.toContain('Non-functional');
    expect(text(tree, '.github/workflows/tests.yml')).not.toContain('nonfunctional');
  });

  it('puts the tools in the nonfunctional test module and the axe checker in the UI module in multi', () => {
    const tree = gen(select({ nonfunctional: ALL }, { structure: 'multi' }));
    const files = nfPaths(tree);
    expect(files).toContain('tests/nonfunctional-tests/k6/run.ts');
    expect(files).toContain('tests/nonfunctional-tests/package.json');
    expect(files).toContain('framework/framework-ui/src/pages/a11y/AccessibilityChecker.ts');
    expect(files).toContain('tests/ui-tests/visual.spec.ts');
    expect(scripts(tree)['perf:k6']).toBe('node tests/nonfunctional-tests/k6/run.ts');
    expect(text(tree, 'tests/nonfunctional-tests/support/tools.ts')).toContain("join(import.meta.dirname, '..', '..', '..')");
    expect(text(tree, '.gitignore')).toContain('tests/nonfunctional-tests/artillery/dist/');
  });

  describe('CI', () => {
    const CI: Record<string, { file: string; vcs: string; docker: boolean; yaml: boolean }> = {
      'github-actions': { file: '.github/workflows/tests.yml', vcs: 'github', docker: true, yaml: true },
      'azure-pipelines': { file: 'azure-pipelines.yml', vcs: 'azure-repos', docker: true, yaml: true },
      jenkins: { file: 'Jenkinsfile', vcs: 'github', docker: true, yaml: false },
      teamcity: { file: '.teamcity/settings.kts', vcs: 'github', docker: true, yaml: false },
      'gitlab-ci': { file: '.gitlab-ci.yml', vcs: 'gitlab', docker: false, yaml: true },
      circleci: { file: '.circleci/config.yml', vcs: 'github', docker: false, yaml: true },
      'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', vcs: 'bitbucket', docker: false, yaml: true },
    };

    it('runs every check but the Docker-tagged tests in a job of its own, with OSV-Scanner', () => {
      for (const [ci, { file, vcs, docker, yaml }] of Object.entries(CI)) {
        const content = text(gen(select({ nonfunctional: ALL, vcs: [vcs], ci: [ci] })), file);
        if (yaml) expect(() => parse(content), ci).not.toThrow();
        for (const run of ['test:a11y', 'test:visual', 'perf:gatling', 'perf:artillery', 'lighthouse', 'audit']) {
          expect(content, `${ci}: ${run}`).toContain(`npm run ${run}`);
        }
        for (const run of ['perf:k6', 'security:zap']) {
          expect(content.includes(`npm run ${run}`), `${ci}: ${run}`).toBe(docker);
        }
        // Only the job of the docker tests runs test:docker (behind RUN_DOCKER_TESTS; none on Bitbucket), never the non-functional job.
        const dockerTests = splitDockerTestsJob(ci, content);
        expect(dockerTests.rest, ci).not.toContain('npm run test:docker');
        expect(dockerTests.job.includes('npm run test:docker'), ci).toBe(ci !== 'bitbucket-pipelines');
        expect(content, ci).toContain('nonfunctional-reports');
        expect(content, ci).toMatch(/osv-scanner(-action)?:v2\.7\.1|osv-scanner-action@v2\.7\.1/);
        expect(content, ci).toContain('--lockfile=package-lock.json');
        expect(content, ci).toContain('PW_CHANNEL');
      }
    });

    it('keeps Playwright\'s Chromium for test:visual, scans only a committed lock file, and lets Jenkins reach the checks', () => {
      for (const [ci, { file, vcs }] of Object.entries(CI)) {
        const content = text(gen(select({ nonfunctional: ALL, vcs: [vcs], ci: [ci] })), file);
        if (ci !== 'github-actions') expect(content, ci).toContain('env -u PW_CHANNEL npm run test:visual');
        if (!CI[ci]!.docker) expect(content, ci).toContain('if [ -f package-lock.json ]; then /osv-scanner scan source');
      }
      const jenkins = text(gen(select({ nonfunctional: ['k6'], ci: ['jenkins'] })), 'Jenkinsfile');
      expect(jenkins).toMatch(/catchError\(buildResult: 'FAILURE', stageResult: 'FAILURE'\) \{\n\s+sh 'if \[ "\$SUITE" = full \]/);
      expect(text(gen(select({ nonfunctional: [], ci: ['jenkins'] })), 'Jenkinsfile')).not.toContain('catchError');
      // With only Docker tools, a CI without a Docker daemon in its job has no non-functional job at all.
      const gitlab = text(gen(select({ nonfunctional: ['k6', 'zap'], vcs: ['gitlab'], ci: ['gitlab-ci'] })), '.gitlab-ci.yml');
      expect(gitlab).not.toContain('nonfunctional');
    });

    it('runs the screenshot comparison in the Playwright image on GitHub Actions', () => {
      const content = text(gen(select({ nonfunctional: ['playwright-visual'], ci: ['github-actions'] })), CI['github-actions']!.file);
      const workflow = parse(content) as { jobs: Record<string, { container?: { image: string } }> };
      expect(Object.keys(workflow.jobs)).toEqual(['tests', 'visual']);
      expect(workflow.jobs['visual']!.container!.image).toBe('mcr.microsoft.com/playwright:v1.66.0-noble');
    });

    type Step = { id?: string; name?: string; if?: string; uses?: string; run?: string; with?: Record<string, string>; env?: Record<string, string> };
    const jobSteps = (content: string, job: string): Step[] =>
      (parse(content) as { jobs: Record<string, { steps: Step[] }> }).jobs[job]!.steps;

    it('installs the Gatling bundle on GitHub Actions from a cached or downloaded zip whose SHA-256 is checked on every run (R-T450, R-T456)', () => {
      const version = catalog.options.find((o) => o.id === 'gatling-js')!.versions[0]!.version;
      const content = text(gen(select({ nonfunctional: ALL, ci: ['github-actions'] })), CI['github-actions']!.file);
      const steps = jobSteps(content, 'nonfunctional');
      const index = (predicate: (s: Step) => boolean): number => steps.findIndex(predicate);
      const zip = `~/.cache/gatling/gatling-js-bundle-${version}-Linux-x64.zip`;
      const restore = steps[index((s) => s.id === 'gatling-cache')]!;
      const download = steps[index((s) => s.name === `Download the Gatling bundle (${version})`)]!;
      const install = steps[index((s) => s.id === 'gatling-bundle')]!;
      const save = steps[index((s) => s.uses === 'actions/cache/save@v6')]!;
      const perf = steps[index((s) => s.run === 'npm run perf:gatling')]!;
      // The zip is cached, not the installed tree, and its key changes with the SHA-256 (review M-1, L-4).
      expect(restore).toMatchObject({ uses: 'actions/cache/restore@v6', with: { path: zip, key: `gatling-js-bundle-${version}-Linux-x64-cdb22ecddadb` } });
      expect(save.with).toEqual({ path: zip, key: '${{ steps.gatling-cache.outputs.cache-primary-key }}' });
      expect(download.if).toBe("steps.gatling-cache.outputs.cache-hit != 'true'");
      expect(download.run).toBe(`curl -sSfL --retry 3 --create-dirs -o ${zip} https://github.com/gatling/gatling-js/releases/download/v${version}/gatling-js-bundle-${version}-Linux-x64.zip`);
      // The check and the install run on a hit too: a cached zip is trusted no more than a downloaded one.
      expect(install.if).toBeUndefined();
      expect(install.run).toContain(`zip="$HOME/.cache/gatling/gatling-js-bundle-${version}-Linux-x64.zip"`);
      expect(install.run).toMatch(/if ! echo "[0-9a-f]{64} {2}\$zip" \| sha256sum -c -; then\n/);
      expect(install.run).toContain('gh cache delete $CACHE_KEY');
      expect(install.run).toMatch(/\n {2}exit 1\nfi\nnpx gatling install "\$zip"\n$/);
      expect(save.if).toBe("steps.gatling-cache.outputs.cache-hit != 'true' && steps.gatling-bundle.outcome == 'success'");
      // Without the checked bundle the Gatling CLI would download one itself, unchecked: the run is skipped instead.
      expect(perf.if).toBe("!cancelled() && steps.gatling-bundle.outcome == 'success'");
      expect(index((s) => s.id === 'gatling-cache')).toBeLessThan(index((s) => s.run === 'npm run test:a11y'));
      expect(index((s) => s.run === 'npm run perf:k6')).toBeGreaterThan(0);
      expect(steps[index((s) => s.run === 'npm run perf:k6')]!.if).toBe('!cancelled()');
      // QA QT-1 (R-T455): a bumped @gatling.io/cli (Dependabot) would find the old bundle in the cache and download its own
      // one unchecked, so the job fails first; the check comes after the install and before the cache. Review L-8: so does
      // a GATLING_HOME that sends the CLI to another folder.
      const check = steps[index((s) => s.name?.startsWith('Check that the Gatling bundle') === true)]!;
      expect(check.if).toBeUndefined();
      expect(check.run).toContain(`cli="$(node -p "require('@gatling.io/cli/package.json').version")"`);
      expect(check.run).toContain(`if [ "$cli" != '${version}' ]; then`);
      expect(check.run).toMatch(/::error title=Gatling bundle::@gatling.*\n\s+exit 1\n/);
      expect(check.run).toContain('if [ -n "${GATLING_HOME:-}" ] && [ "$GATLING_HOME" != "$HOME/.gatling" ]; then');
      expect(check.run).toMatch(/::error title=Gatling bundle::GATLING_HOME.*\n\s+exit 1\n/);
      expect(steps.indexOf(check)).toBeGreaterThan(index((s) => s.name === 'Install the dependencies'));
      expect(steps.indexOf(check)).toBeLessThan(index((s) => s.id === 'gatling-cache'));
      // One version everywhere, the one of @gatling.io/cli in package.json (single and multi); a bump of gatling-js
      // fails here until its SHA-256 is added to BUNDLE_SHA256 and the template.
      const BUNDLE_SHA256: Record<string, string> = { '3.16.102': 'cdb22ecddadb60489296a74f980d9fb67e277720a909e26d4bfb6cf1e4f7e236' };
      for (const structure of ['single', 'multi'] as const) {
        const tree = gen(select({ nonfunctional: ALL, ci: ['github-actions'] }, { structure }));
        const workflow = text(tree, CI['github-actions']!.file);
        const cli = (JSON.parse(text(tree, 'package.json')) as { devDependencies: Record<string, string> }).devDependencies['@gatling.io/cli'];
        expect(cli, structure).toBe(version);
        const pinned = [...workflow.matchAll(/gatling-js-bundle[-/](\d+\.\d+\.\d+)|Gatling bundle \((\d+\.\d+\.\d+)|!= '(\d+\.\d+\.\d+)'/g)];
        expect(pinned.length, structure).toBe(15);
        expect([...new Set(pinned.map((m) => m[1] ?? m[2] ?? m[3]))], structure).toEqual([cli]);
        const sha = BUNDLE_SHA256[cli!];
        expect(workflow.match(/[0-9a-f]{64}/g), structure).toEqual([sha]);
        expect(workflow.match(/Linux-x64-([0-9a-f]+)$/m)?.[1], structure).toBe(sha?.slice(0, 12));
      }
      const without = text(gen(select({ nonfunctional: ALL.filter((id) => id !== 'gatling-js'), ci: ['github-actions'] })), CI['github-actions']!.file);
      expect(without).not.toMatch(/gatling|actions\/cache/);
    });

    it('checks the Gatling bundle version on pull requests too, at the end of job tests (R-T458)', () => {
      const version = catalog.options.find((o) => o.id === 'gatling-js')!.versions[0]!.version;
      const content = text(gen(select({ nonfunctional: ALL, ci: ['github-actions'] })), CI['github-actions']!.file);
      const steps = jobSteps(content, 'tests');
      const guard = steps.find((s) => s.name === `Check that the Gatling bundle (${version}) of job nonfunctional matches the installed Gatling CLI`)!;
      // Review M-3: the nightly check alone would let a Dependabot bump of @gatling.io/cli merge green. Review R2-1: last,
      // after a failed step too, so the suite still runs and reports on such a pull request.
      expect(guard.if).toBe("!cancelled() && github.event_name == 'pull_request'");
      expect(steps.indexOf(guard)).toBe(steps.length - 1);
      expect(steps.indexOf(guard)).toBeGreaterThan(steps.findIndex((s) => s.name === 'Upload the reports'));
      const nightly = jobSteps(content, 'nonfunctional').find((s) => s.name === `Check that the Gatling bundle (${version}) matches the installed Gatling CLI`)!;
      const versionCheck = (run: string): string => run.split('\nfi\n')[0]!.replace(/::error.*/, '');
      expect(versionCheck(guard.run!)).toBe(versionCheck(nightly.run!));
      expect(guard.run).toMatch(/::error title=Gatling bundle::@gatling\.io\/cli is \$cli, but job nonfunctional installs the Gatling bundle .*\n\s+exit 1\nfi\n$/);
      const without = jobSteps(text(gen(select({ nonfunctional: ['k6'], ci: ['github-actions'] })), CI['github-actions']!.file), 'tests');
      expect(without.some((s) => s.name?.includes('Gatling'))).toBe(false);
    });

    it('compares screenshots on GitHub Actions only once baselines are committed, and records them on a manual run (R-T452)', () => {
      const content = text(gen(select({ nonfunctional: ['playwright-visual'], ci: ['github-actions'] })), CI['github-actions']!.file);
      const workflow = parse(content) as {
        on: { workflow_dispatch: { inputs: Record<string, { type: string; default: unknown }> } };
        jobs: { visual: { env: Record<string, string> } };
      };
      expect(workflow.on.workflow_dispatch.inputs['record-visual-baselines']).toMatchObject({ type: 'boolean', default: false });
      expect(workflow.jobs.visual.env['RECORD_BASELINES']).toBe('${{ inputs.record-visual-baselines == true }}');
      const steps = jobSteps(content, 'visual');
      const baselines = steps.find((s) => s.id === 'baselines')!;
      expect(baselines.run).toContain("-type f -path '*-snapshots/*'");
      // Review M-2: no baselines warns in the annotations and in the run summary, and fails once the repository says
      // that baselines must exist; the comment names the Playwright settings that move them.
      expect(baselines.env).toEqual({ VISUAL_REQUIRE_BASELINES: '${{ vars.VISUAL_REQUIRE_BASELINES }}' });
      expect(baselines.run).not.toContain('::notice');
      expect(baselines.run).toContain('echo "::warning title=No visual baselines yet::$message $record"');
      expect(baselines.run).toContain("printf '### No visual baselines yet\\n\\n%s %s %s\\n' \"$message\" \"$record\" \"$hint\" >> \"$GITHUB_STEP_SUMMARY\"");
      expect(baselines.run).toMatch(
        /if \[ "\$require" = true \]; then\n.*\n {6}echo "::error title=Visual baselines missing::\$message"\n {6}printf .*>> "\$GITHUB_STEP_SUMMARY"\n {6}exit 1\n {4}fi\n/,
      );
      // Review R2-2: the variable is read without regard to case and blanks, and an unknown value warns.
      expect(baselines.run).toContain(
        `case "$(printf '%s' "$VISUAL_REQUIRE_BASELINES" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')" in\n` +
          '  true | 1 | yes) require=true ;;\n' +
          "  '' | false | 0 | no) ;;\n" +
          '  *) echo "::warning title=VISUAL_REQUIRE_BASELINES::',
      );
      expect(content).toMatch(/# snapshotPathTemplate or snapshotDir in playwright\.config\.ts, change the -path pattern[^\n]*\n[^\n]*\n {6}- name: Look for committed baselines\n/);
      const active = "steps.baselines.outputs.found == 'true' || env.RECORD_BASELINES == 'true'";
      // Nothing is installed or run without baselines, so a project without them passes with the warning.
      for (const step of steps.slice(steps.indexOf(baselines) + 1)) expect(step.if, step.name ?? step.uses).toMatch(/baselines|RECORD_BASELINES/);
      expect(steps.find((s) => s.name === 'Install the dependencies')!.if).toBe(active);
      expect(steps.find((s) => s.run === 'npm run test:visual')!.if).toBe("steps.baselines.outputs.found == 'true' && env.RECORD_BASELINES != 'true'");
      // Never recorded on the schedule: that would accept any change as the new baseline. QA QT-6: through the script, so
      // the recording runs exactly the tests and options of test:visual (npm needs `--` before the extra argument).
      expect(steps.find((s) => s.name === 'Record the visual baselines')).toMatchObject({
        if: "env.RECORD_BASELINES == 'true'",
        run: 'npm run test:visual -- --update-snapshots=all',
      });
      for (const buildtool of ['pnpm', 'yarn']) {
        const other = jobSteps(text(gen(select({ nonfunctional: ['playwright-visual'], ci: ['github-actions'], buildtool: [buildtool] })), CI['github-actions']!.file), 'visual');
        expect(other.find((s) => s.name === 'Record the visual baselines')!.run, buildtool).toBe(`${buildtool} run test:visual --update-snapshots=all`);
      }
      expect(steps.find((s) => s.name === 'Upload the recorded baselines')!.with).toMatchObject({ name: 'visual-baselines', 'if-no-files-found': 'error' });
      expect(content).toContain('# - manually with "Record the visual baselines"');
      const readme = text(gen(select({ nonfunctional: ['playwright-visual'], ci: ['github-actions'] })), 'README.md');
      expect(readme).toContain('"Record the visual baselines"');
      expect(readme).toContain('run summary, that there is nothing to compare');
      expect(readme).toContain('Then set the repository variable `VISUAL_REQUIRE_BASELINES` to `true`');
      expect(readme).toContain('The variable also takes `1` or `yes`, in any case;');
      expect(readme).toContain('`snapshotPathTemplate` or `snapshotDir` in `playwright.config.ts`');
      // QA QT-4: the README names the artifact of each CI that has its own name for it.
      expect(readme).toContain('images (`test-results/`) as an artifact\n  (`visual-reports` on GitHub Actions).');
      const azure = text(gen(select({ nonfunctional: ['playwright-visual'], vcs: ['azure-repos'], ci: ['azure-pipelines'] })), 'README.md');
      expect(azure).toContain('as an artifact\n  (in `nonfunctional-reports` on Azure Pipelines).');
      const gitlabReadme = text(gen(select({ nonfunctional: ['playwright-visual'], vcs: ['gitlab'], ci: ['gitlab-ci'] })), 'README.md');
      expect(gitlabReadme).toContain('images (`test-results/`) as an artifact.\n');
      // Without the screenshot comparison, or on another CI, neither the input nor the text.
      const without = text(gen(select({ nonfunctional: ['axe-playwright'], ci: ['github-actions'] })), CI['github-actions']!.file);
      expect(without).not.toMatch(/record-visual-baselines|RECORD_BASELINES|Record the visual baselines/);
      expect(text(gen(select({ nonfunctional: ['playwright-visual'], vcs: ['gitlab'], ci: ['gitlab-ci'] })), 'README.md')).not.toContain('Record the visual baselines');
    });

    it('adds only OSV-Scanner and the audit with the dependency audit alone', () => {
      for (const [ci, { file, vcs, yaml }] of Object.entries(CI)) {
        const content = text(gen(select({ nonfunctional: ['dependency-audit'], vcs: [vcs], ci: [ci] })), file);
        if (yaml) expect(() => parse(content), ci).not.toThrow();
        expect(content, ci).toContain('--lockfile=package-lock.json');
        expect(content, ci).not.toMatch(/npm run (test:a11y|test:visual|perf:|lighthouse|security:zap)/);
        expect(content, ci).not.toContain('PW_CHANNEL');
      }
    });
  });

  it('runs the specs of the Docker and config tools under Vitest and Jest; Lighthouse and Artillery need Playwright Test', () => {
    const tools = ['k6', 'gatling-js', 'zap', 'dependency-audit', 'toxiproxy'];
    const specs = ['k6', 'gatling', 'zap', 'toxiproxy'].map((tool) => `tests/nonfunctional/${tool}.spec.ts`);
    for (const runner of ['vitest', 'jest']) {
      const tree = gen(select({ runner: [runner], web: [], api: [], nonfunctional: tools }));
      for (const spec of specs) {
        expect(text(tree, spec), `${runner} ${spec}`).toContain("from '../../src/fixtures.ts'");
        expect(text(tree, spec), `${runner} ${spec}`).not.toContain('@playwright/test');
      }
      // Toxiproxy calls the proxy with fetch: the adapter of Vitest and Jest has no request fixture.
      expect(text(tree, 'tests/nonfunctional/toxiproxy.spec.ts')).not.toMatch(/\(\{ request \}\)/);
      // Under Playwright Test it keeps the request fixture (the fetch variant failed in the Linux CI there, R-T518).
      if (runner === 'jest') {
        expect(text(gen(select({ nonfunctional: ['toxiproxy'] })), 'tests/nonfunctional/toxiproxy.spec.ts')).toContain('request.get(proxyUrl');
      }
      for (const tool of ['lighthouse', 'artillery']) {
        expect(() => resolve(catalog, select({ runner: [runner], web: [], api: [], nonfunctional: [tool] })), `${runner} ${tool}`).toThrow(`SELECTED_DISABLED(${tool})`);
      }
    }
  });
});
