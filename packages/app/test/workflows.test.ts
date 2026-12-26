import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { OSES } from '../../../harness/plan-combos.mjs';

interface Job {
  if?: string;
  permissions?: Record<string, string>;
  steps: { id?: string; name?: string; if?: string; uses?: string; run?: string; with?: Record<string, unknown> }[];
}
interface Workflow {
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
}

const workflow = (name: string): Workflow =>
  parse(readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8')) as Workflow;

// The harness step of ci.yml is `npm run harness`; catalog-freshness.yml's is a script that runs every combo or only the
// ts-* (plan 7i2) and py-* (plan 9i) ones.
const runsHarness = (step: object): boolean => (step as { run?: string }).run?.includes('npm run harness') === true;

// W5: the site used to be published by a workflow of its own, which ran no test. It is now a job of ci.yml behind the fast
// checks, and it publishes the very build the E2E run tested.
describe('publishing the wizard to GitHub Pages', () => {
  type PagesJob = Job & {
    needs?: string[];
    environment?: { name: string };
    concurrency?: { group: string; 'cancel-in-progress': boolean; queue?: string };
    outputs?: Record<string, string>;
    steps: { id?: string; name?: string; if?: string; uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string> }[];
  };
  const ci = workflow('ci.yml');
  const pages = ci.jobs['pages'] as PagesJob;
  const onMain = "github.event_name != 'pull_request' && github.ref == 'refs/heads/main'";

  it('deploys from one place only: the pages job of ci.yml', () => {
    const names = readdirSync(new URL('../../../.github/workflows/', import.meta.url)).filter((name) => /\.ya?ml$/.test(name));
    const deploying = names.flatMap((name) =>
      Object.entries(workflow(name).jobs)
        .filter(([, job]) => job.steps.some((s) => s.uses?.startsWith('actions/deploy-pages@')))
        .map(([job]) => `${name}: ${job}`),
    );
    expect(deploying).toEqual(['ci.yml: pages']);
  });

  it('waits for the typecheck, the unit tests and the E2E run, not for the harness', () => {
    // No status function in `if`: with one (always(), !cancelled()) the job would run after a failed test.
    expect(pages.needs).toEqual(['unit', 'app']);
    expect(pages.if).toBe(onMain);
    const unit = ci.jobs['unit']!.steps.map((s) => s.run);
    expect(unit).toEqual(expect.arrayContaining(['npm run typecheck', 'npm test']));
  });

  it('grants the Pages permissions to that job only', () => {
    expect(ci.permissions).toEqual({ contents: 'read' });
    expect(pages.permissions).toEqual({ contents: 'read', pages: 'write', 'id-token': 'write' });
    expect(pages.environment?.name).toBe('github-pages');
    for (const [name, job] of Object.entries(ci.jobs)) if (name !== 'pages') expect(job.permissions, name).toBeUndefined();
  });

  it('publishes the build the E2E run tested, without building it again', () => {
    const steps = ci.jobs['app']!.steps as PagesJob['steps'];
    const e2e = steps.findIndex((s) => s.run === 'npm run app:e2e');
    const upload = steps.findIndex((s) => s.uses?.startsWith('actions/upload-pages-artifact@'));
    expect(upload).toBeGreaterThan(e2e);
    expect(steps[upload]?.if).toBe(onMain);
    expect(steps[upload]?.with?.['path']).toBe('packages/app/dist');
    // "Re-run all jobs" uploads again: deploy-pages refuses two artifacts of one name, so each attempt has its own, and
    // "Re-run failed jobs" deploys the one of the attempt that ran the app job.
    expect(steps[upload]?.with?.['name']).toBe('github-pages-${{ github.run_attempt }}');
    expect((ci.jobs['app'] as PagesJob).outputs).toEqual({ 'pages-artifact': 'github-pages-${{ github.run_attempt }}' });
    const deploy = pages.steps.find((s) => s.uses?.startsWith('actions/deploy-pages@'));
    expect(deploy?.with).toEqual({ artifact_name: '${{ needs.app.outputs.pages-artifact }}' });
    // The E2E server builds that folder with the base path of the published site.
    const config = readFileSync(new URL('../playwright.config.ts', import.meta.url), 'utf8');
    expect(config).toContain("const BASE_PATH = '/AQA-Framework-Builder/';");
    expect(config).toContain('command: `npm run app:build && npm run app:preview');
    expect(config).toContain('env: { FB_BASE: BASE_PATH }');
    expect(pages.steps.some((s) => /npm|vite/.test(s.run ?? ''))).toBe(false);
  });

  it('deploys one commit at a time, and never an older commit over a newer one', () => {
    // `queue: max`: by default a job that joins the group cancels the one that waits, so a stale commit could drop the
    // newest one and then skip itself, and nobody would publish.
    expect(pages.concurrency).toEqual({ group: 'pages', 'cancel-in-progress': false, queue: 'max' });
    const tip = pages.steps.findIndex((s) => s.id === 'tip');
    const deploy = pages.steps.findIndex((s) => s.uses?.startsWith('actions/deploy-pages@'));
    expect(tip).toBeGreaterThanOrEqual(0);
    expect(deploy).toBeGreaterThan(tip);
    expect(pages.steps[deploy]?.if).toBe("steps.tip.outputs.current == 'true'");
    const gitBash = `${process.env['ProgramFiles'] ?? 'C:\\Program Files'}\\Git\\bin\\bash.exe`;
    const bash = process.platform === 'win32' ? gitBash : 'bash';
    if (process.platform === 'win32' && !existsSync(bash)) return;
    expect(pages.steps[tip]?.run).toContain('"repos/$GITHUB_REPOSITORY/commits/main"');
    // `gh` is replaced by a function that prints the tip of main, or fails as `gh` does without an answer.
    const run = (gh: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'fb-pages-'));
      try {
        const output = join(dir, 'output');
        writeFileSync(output, '');
        const { status } = spawnSync(bash, ['-e', '-c', `gh() { ${gh}; }\n${pages.steps[tip]!.run!}`], {
          env: { PATH: process.env['PATH'] ?? '', GITHUB_SHA: 'aaa', GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: output.replaceAll('\\', '/') },
          encoding: 'utf8',
        });
        return { status, current: /^current=(.*)$/m.exec(readFileSync(output, 'utf8'))?.[1] };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    expect(run('echo aaa')).toEqual({ status: 0, current: 'true' });
    expect(run('echo bbb')).toEqual({ status: 0, current: 'false' });
    expect(run('return 1').status).not.toBe(0);
    expect(run('return 1').current).toBeUndefined();
  }, 60_000);
});

describe('runner images (R-U293)', () => {
  const dir = fileURLToPath(new URL('../../../.github/workflows/', import.meta.url));
  const files = readdirSync(dir).filter((name) => /\.ya?ml$/.test(name));

  it.each(files)('%s names no floating -latest image', (name) => {
    const code = readFileSync(join(dir, name), 'utf8').replace(/^\s*#.*$/gm, '');
    expect(code).not.toMatch(/\b(ubuntu|windows|macos)-latest\b/);
  });

  it('the matrix.os conditions of ci.yml name the images of the harness matrix, or a check switches off in silence', () => {
    const named = [...readFileSync(join(dir, 'ci.yml'), 'utf8').matchAll(/matrix\.os == '([^']+)'/g)].map((m) => m[1]!);
    expect(named.length).toBeGreaterThan(0);
    for (const os of named) expect(OSES).toContain(os);
  });

  it('the upgrade workflow runs on the images of the harness', () => {
    const upgrade = workflow('upgrade.yml').jobs['upgrade'] as unknown as { strategy: { matrix: { os: string[] } } };
    expect(upgrade.strategy.matrix.os).toEqual(OSES);
  });
});

describe('ci workflow', () => {
  it('runs the TypeScript combos of the harness with Chrome on ubuntu and Edge on windows (plan 7a R-T8)', () => {
    const harness = workflow('ci.yml').jobs['harness']!.steps.find(runsHarness) as { env?: Record<string, string> };
    expect(harness.env?.['PW_CHANNEL']).toBe("${{ matrix.os == 'windows-2025' && 'msedge' || 'chrome' }}");
  });

  it('runs the harness in the shards of the plan job, each with its own name, limits and logs (plan 9i R-P642, R-P671; plan 10a; Z3-10)', () => {
    const job = workflow('ci.yml').jobs['harness'] as unknown as {
      name: string;
      'timeout-minutes': string;
      needs: string;
      if: string;
      strategy: { 'fail-fast': boolean; matrix: string };
      steps: { run?: string; if?: string; env?: Record<string, string>; uses?: string; with?: Record<string, unknown>; 'timeout-minutes'?: number }[];
    };
    // The matrix is the plan job's: six entries for a full run (harness-plan-combos.test.ts checks every size).
    expect(job.needs).toBe('plan');
    expect(job.if).toBe("needs.plan.outputs.mode == 'all' || needs.plan.outputs.mode == 'some'");
    expect(job.strategy.matrix).toBe('${{ fromJSON(needs.plan.outputs.matrix) }}');
    expect(job.strategy['fail-fast']).toBe(false);
    expect(job.name).toBe('harness (${{ matrix.os }}, ${{ matrix.shard }})');
    expect(job['timeout-minutes']).toBe(240);
    const harness = job.steps.find(runsHarness)!;
    expect(harness.env?.['HARNESS_SHARD']).toBe('${{ matrix.shard }}');
    expect(harness.env?.['HARNESS_COMBOS']).toBe('${{ needs.plan.outputs.combos }}');
    expect(harness.env?.['HARNESS_COMBO_TIMEOUT_MINUTES']).toBe('20');
    // A combo the runner cannot run FAILs instead of being skipped, and the Docker checks run where Docker is (QA W5).
    expect(harness.env?.['HARNESS_REQUIRE_ALL']).toBe('1');
    expect(harness.env?.['HARNESS_DOCKER']).toBe("${{ matrix.os == 'ubuntu-26.04' && '1' || '' }}");
    // The step stops before the job, so a hung harness FAILs and still uploads its logs.
    expect(harness['timeout-minutes']).toBe(225);
    const logs = job.steps.find((s) => String(s.with?.['name']).startsWith('harness-logs-'))!;
    expect(logs.if).toBe('failure() || cancelled()');
    expect(logs.with?.['name']).toBe('harness-logs-${{ matrix.os }}-${{ matrix.shard-id }}');
    // W5: a FLAKY combo leaves the job green, so its result and the evidence of the failed attempt are uploaded always.
    const results = job.steps.find((s) => String(s.with?.['name']).startsWith('harness-results-'))!;
    expect(results.uses).toBe(logs.uses);
    expect(results.if).toBe('always()');
    expect(results.with?.['name']).toBe('harness-results-${{ matrix.os }}-${{ matrix.shard-id }}');
    expect(String(results.with?.['path']).trim().split('\n')).toEqual([
      'harness/.out/results.json',
      'harness/.out/*.attempt-1.log',
      'harness/.out/*.threads.log',
    ]);
    for (const step of [logs, results]) expect(step.with?.['include-hidden-files']).toBe(true);
  });

  it('gives the cs-* combos the .NET 10 and 11 SDKs and restores the NuGet cache per OS and the browsers per OS and shard, saved only on the default branch (plans 10a, 8.4, and 10b)', () => {
    const job = workflow('ci.yml').jobs['harness'] as unknown as {
      steps: { id?: string; if?: string; uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, string>; 'continue-on-error'?: boolean }[];
    };
    const steps = job.steps;
    const index = (predicate: (s: (typeof steps)[number]) => boolean): number => steps.findIndex(predicate);
    const dotnet = steps.find((s) => s.uses?.startsWith('actions/setup-dotnet@'))!;
    expect(dotnet.uses).toMatch(/^actions\/setup-dotnet@[0-9a-f]{40}$/);
    expect(dotnet.with?.['dotnet-version']).toBe('10.0.x\n11.0.x\n');
    expect(dotnet['continue-on-error']).toBe(true);
    const sdk = steps[index((s) => s === dotnet) + 1]!;
    expect(sdk.run).toContain('dotnet --version');
    expect(sdk.run).toContain('GITHUB_STEP_SUMMARY');
    const nuget = steps.find((s) => s.id === 'cs-nuget-cache')!;
    expect(nuget.uses).toMatch(/^actions\/cache\/restore@/);
    expect(nuget.with?.['path']).toBe('~/.nuget/packages');
    expect(nuget.with?.['key']).toBe("cs-nuget-${{ runner.os }}-${{ hashFiles('catalog/csharp/**/*.yaml') }}");
    const browsers = steps.find((s) => s.id === 'cs-browsers-cache')!;
    expect(browsers.with?.['key']).toBe('cs-pw-${{ runner.os }}-${{ steps.cs-playwright.outputs.version }}-${{ matrix.shard-id }}');
    const harness = index(runsHarness);
    expect(index((s) => s.id === 'cs-nuget-cache')).toBeLessThan(harness);
    expect(index((s) => s.id === 'cs-browsers-cache')).toBeLessThan(harness);
    expect(steps[harness]!.env?.['HARNESS_PLAYWRIGHT_BROWSERS']).toBe(browsers.with?.['path']);
    const saves = steps.filter((s) => s.uses?.startsWith('actions/cache/save@'));
    expect(saves.map((s) => s.with?.['path'])).toEqual(['~/.nuget/packages', browsers.with?.['path']]);
    for (const save of saves) expect(index((s) => s === save)).toBeGreaterThan(harness);
    expect(saves[0]!.if).toContain("matrix.shard == '1/3'");
    for (const save of saves) {
      expect(save.if).toContain("github.event_name == 'push' && github.ref == format('refs/heads/{0}', github.event.repository.default_branch)");
    }
  });

  it.each(['ci.yml', 'catalog-freshness.yml'])('%s gives the harness the uv of the catalog and Pythons 3.12 to 3.15 for the py-* combos (plans 9a, 9b, 9i)', (name) => {
    const job = Object.values(workflow(name).jobs).find((j) => j.steps.some(runsHarness))!;
    const steps = job.steps as {
      id?: string;
      if?: string;
      uses?: string;
      with?: Record<string, unknown>;
      run?: string;
      env?: Record<string, string>;
      'continue-on-error'?: boolean;
    }[];
    const uv = steps.findIndex((s) => s.uses?.startsWith('astral-sh/setup-uv@'));
    // setup-uv publishes no major-version tag: it is pinned by commit (v10.4.2).
    expect(steps[uv]?.uses).toBe('astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951');
    // The version is read from the catalog's build options (R-P4), so a uv bump by the freshness bot runs with its own
    // uv (plan 9i, R-P601); the step's pattern finds exactly one uv@x.y.z there.
    const read = steps.findIndex((s) => s.id === 'uv-version');
    expect(read).toBeGreaterThanOrEqual(0);
    expect(read).toBeLessThan(uv);
    expect(steps[uv]?.with?.['version']).toBe('${{ steps.uv-version.outputs.version }}');
    const script = steps[read]!.run!;
    expect(script).toContain("grep -ho 'packageManager: uv@[0-9][0-9.]*' catalog/python/options/build/*.yaml");
    expect(script).toContain('echo "version=$versions" >> "$GITHUB_OUTPUT"');
    // Only an x.y.z reaches GITHUB_OUTPUT, and setup-uv is skipped without it: never the latest uv (security review RN3-4).
    expect(script).toContain("grep -Eqx '[0-9]+\\.[0-9]+\\.[0-9]+'");
    expect(script.indexOf('grep -Eqx')).toBeLessThan(script.indexOf('>> "$GITHUB_OUTPUT"'));
    expect(steps[read]?.['continue-on-error']).toBe(true);
    const buildDir = new URL('../../../catalog/python/options/build/', import.meta.url);
    const pinned = new Set(
      readdirSync(buildDir)
        .filter((f) => f.endsWith('.yaml'))
        .flatMap((f) => [...readFileSync(new URL(f, buildDir), 'utf8').matchAll(/packageManager: uv@([0-9][0-9.]*)/g)].map((m) => m[1])),
    );
    expect(pinned.size).toBe(1);
    const install = steps.findIndex((s) => s.run === 'uv python install 3.12 3.13 3.14 3.15');
    const harness = steps.findIndex(runsHarness);
    expect(uv).toBeGreaterThanOrEqual(0);
    expect(install).toBeGreaterThan(uv);
    expect(harness).toBeGreaterThan(install);
    expect(steps[harness]?.env?.['HARNESS_UV']).toBe(`\${{ steps.${steps[uv]?.id}.outputs.uv-path }}`);
    // A uv or Python download failure blocks only the Python combos, which then FAIL in the harness.
    expect(steps[uv]?.['continue-on-error']).toBe(true);
    expect(steps[install]?.['continue-on-error']).toBe(true);
    // catalog-freshness.yml runs the py-* combos with every combo, after a Java bump (plan 7i2), and after a Python
    // bump (plan 9i): uv and the Pythons are set up only then.
    if (name === 'catalog-freshness.yml') {
      for (const step of [steps[read], steps[install]]) {
        expect(step?.if).toBe("needs.freshness.outputs.java == 'true' || needs.freshness.outputs.python == 'true'");
      }
      expect(steps[uv]?.if).toBe("(needs.freshness.outputs.java == 'true' || needs.freshness.outputs.python == 'true') && steps.uv-version.outcome == 'success'");
      // The bot job runs freshly bumped packages: it never saves a uv cache CI would restore (RN3-1).
      expect(steps[uv]?.with?.['save-cache']).toBe(false);
    } else {
      expect(steps[uv]?.if).toBe("steps.uv-version.outcome == 'success'");
      expect(steps[uv]?.with?.['save-cache']).toBeUndefined();
    }
  });

  it('upgrade.yml sets up the uv of the catalog for the py-* upgrade cases and fails without it (plan 9i)', () => {
    const steps = workflow('upgrade.yml').jobs['upgrade']!.steps as {
      id?: string;
      if?: string;
      uses?: string;
      with?: Record<string, unknown>;
      run?: string;
      env?: Record<string, string>;
      'continue-on-error'?: boolean;
    }[];
    const read = steps.findIndex((s) => s.id === 'uv-version');
    const uv = steps.findIndex((s) => s.uses?.startsWith('astral-sh/setup-uv@'));
    const check = steps.findIndex((s) => s.run === 'npm run harness:upgrade');
    expect(read).toBeGreaterThanOrEqual(0);
    expect(uv).toBeGreaterThan(read);
    expect(check).toBeGreaterThan(uv);
    // The same pinned action and the same catalog-reading script as ci.yml.
    const ci = workflow('ci.yml').jobs['harness']!.steps as typeof steps;
    expect(steps[uv]?.uses).toBe(ci.find((s) => s.uses?.startsWith('astral-sh/setup-uv@'))?.uses);
    expect(steps[read]?.run).toBe(ci.find((s) => s.id === 'uv-version')?.run);
    expect(steps[uv]?.with?.['version']).toBe('${{ steps.uv-version.outputs.version }}');
    expect(steps[uv]?.if).toBe("steps.uv-version.outcome == 'success'");
    // Fail closed: the upgrade check has no Java/TypeScript-only fallback to protect.
    expect(steps.filter((s) => s['continue-on-error'] !== undefined)).toEqual([]);
    expect(steps[check]?.env?.['HARNESS_UV']).toBe('${{ steps.uv.outputs.uv-path }}');
  });

  it('bounds the PyPI steps of the freshness bot, so a stalled request cannot cost the Java and TypeScript bumps (plan 9i, RN3-2)', () => {
    const steps = workflow('catalog-freshness.yml').jobs['freshness']!.steps as { id?: string; 'timeout-minutes'?: number; 'continue-on-error'?: boolean }[];
    const minutes = Object.fromEntries(['freshness_py', 'metrics_py', 'status_py'].map((id) => [id, steps.find((s) => s.id === id)?.['timeout-minutes']]));
    expect(minutes).toEqual({ freshness_py: 20, metrics_py: 30, status_py: 15 });
    expect(steps.filter((s) => s.id?.endsWith('_py')).every((s) => s['continue-on-error'] === true)).toBe(true);
  });

  it('plans the harness from the merge commit and its parents, and offers one always-running check (Z3-10)', () => {
    const jobs = workflow('ci.yml').jobs as unknown as Record<
      string,
      { needs?: string | string[]; if?: string; outputs?: Record<string, string>; steps: { id?: string; if?: string; run?: string; uses?: string; with?: Record<string, unknown>; env?: Record<string, string> }[] }
    >;
    const plan = jobs['plan']!;
    expect(plan.needs).toBeUndefined();
    expect(plan.steps[0]?.with?.['fetch-depth']).toBe(2);
    const step = plan.steps.find((s) => s.id === 'plan')!;
    expect(step.run).toBe('node harness/plan-combos.mjs');
    expect(step.if).toBeUndefined();
    expect(plan.outputs).toEqual({
      mode: '${{ steps.plan.outputs.mode }}',
      combos: '${{ steps.plan.outputs.combos }}',
      count: '${{ steps.plan.outputs.count }}',
      matrix: '${{ steps.plan.outputs.matrix }}',
    });

    const ok = jobs['ci-ok']!;
    // Every other job of the workflow, so that none can fail or be cancelled unseen. Not `pages`: it never runs for a pull
    // request, and on main it is no check of the commit but its publication, red by itself when it fails.
    expect([...(ok.needs as string[])].sort()).toEqual(Object.keys(jobs).filter((name) => !['ci-ok', 'pages'].includes(name)).sort());
    expect(ok.if).toBe('always()');
    const check = ok.steps[0]!;
    expect(check.env).toEqual({
      PLAN: '${{ needs.plan.result }}',
      MODE: '${{ needs.plan.outputs.mode }}',
      UNIT: '${{ needs.unit.result }}',
      APP: '${{ needs.app.result }}',
      HARNESS: '${{ needs.harness.result }}',
    });
    // The script itself, run with every combination that matters. On Windows only Git Bash will do: `bash.exe` of
    // System32 is WSL, which does not pass these variables on. CI always has a bash.
    const gitBash = `${process.env['ProgramFiles'] ?? 'C:\\Program Files'}\\Git\\bin\\bash.exe`;
    const bash = process.platform === 'win32' ? gitBash : 'bash';
    if (process.platform === 'win32' && !existsSync(bash)) return;
    const verdict = (env: Record<string, string>): number | null =>
      spawnSync(bash, ['-c', check.run!], { env: { PATH: process.env['PATH'] ?? '', PLAN: 'success', UNIT: 'success', APP: 'success', ...env }, encoding: 'utf8' }).status;
    expect(verdict({ MODE: 'all', HARNESS: 'success' })).toBe(0);
    expect(verdict({ MODE: 'some', HARNESS: 'success' })).toBe(0);
    expect(verdict({ MODE: 'none', HARNESS: 'skipped' })).toBe(0);
    const red: Record<string, string>[] = [
      { MODE: 'all', HARNESS: 'skipped' },
      { MODE: 'some', HARNESS: 'skipped' },
      { MODE: 'all', HARNESS: 'failure' },
      { MODE: 'some', HARNESS: 'cancelled' },
      { MODE: 'none', HARNESS: 'success' },
      { MODE: 'none', HARNESS: 'failure' },
      { MODE: 'none', HARNESS: 'cancelled' },
      { MODE: 'all', HARNESS: 'cancelled' },
      { MODE: 'some', HARNESS: 'failure' },
      { MODE: 'all', HARNESS: 'success', PLAN: 'cancelled' },
      { MODE: '', HARNESS: 'skipped' },
      { MODE: '', HARNESS: 'success' },
      { MODE: 'none', HARNESS: 'skipped', PLAN: 'failure' },
      { MODE: 'none', HARNESS: 'skipped', PLAN: 'skipped' },
      { MODE: 'all', HARNESS: 'success', UNIT: 'failure' },
      { MODE: 'all', HARNESS: 'success', APP: 'cancelled' },
      { MODE: 'all', HARNESS: 'success', UNIT: 'skipped' },
    ];
    for (const env of red) {
      expect(verdict(env), JSON.stringify(env)).toBe(1);
    }
    // Twenty bash processes: slow on a loaded Windows machine.
  }, 120_000);

  it('checks the ZIP in the unit job, which runs for every plan (Z3-10)', () => {
    const steps = workflow('ci.yml').jobs as unknown as Record<string, { steps: { name?: string; run?: string }[] }>;
    const zip = (job: string) => steps[job]!.steps.filter((s) => s.run?.includes('--zip'));
    expect(zip('unit')).toHaveLength(1);
    expect(zip('unit')[0]!.run).toContain('test -x defaults-multi/mvnw');
    expect(zip('harness')).toHaveLength(0);
  });

  it('uploads the Playwright report and the traces of the app job on failure', () => {
    const upload = workflow('ci.yml').jobs['app']?.steps.find((s) => s.uses?.startsWith('actions/upload-artifact'));
    expect(upload?.if).toBe('failure()');
    const paths = String(upload?.with?.['path']).trim().split('\n');
    expect(paths).toEqual(['packages/app/playwright-report', 'packages/app/test-results']);
  });
});

describe('catalog freshness workflow (plan 9i, security review RN3-1)', () => {
  type Step = { id?: string; name?: string; if?: string; uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, string> };
  interface BotJob extends Omit<Job, 'steps'> {
    needs?: string | string[];
    outputs?: Record<string, string>;
    strategy?: { 'fail-fast': boolean; matrix: string };
    'timeout-minutes'?: number;
    'continue-on-error'?: boolean;
    steps: Step[];
  }
  const bot = workflow('catalog-freshness.yml') as unknown as { permissions?: Record<string, string>; jobs: Record<string, BotJob> };
  const check = bot.jobs['freshness']!;
  const harness = bot.jobs['harness']!;
  const publish = bot.jobs['publish']!;
  const issue = bot.jobs['status-issue']!;
  const index = (steps: Step[], match: (s: Step) => boolean | undefined): number => steps.findIndex((s) => match(s) === true);

  it('runs every fetch, bump and gate in a read-only job without stored credentials, and writes in jobs of their own', () => {
    expect(bot.permissions).toEqual({});
    expect(Object.keys(bot.jobs)).toEqual(['freshness', 'harness', 'publish', 'status-issue']);
    expect(check.permissions).toEqual({ contents: 'read' });
    expect(harness.permissions).toEqual({ contents: 'read' });
    for (const job of [check, harness]) {
      expect(job.steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['persist-credentials']).toBe(false);
    }
    // A red harness does not stop the pull request: it becomes a draft that names the result.
    expect(publish.needs).toEqual(['freshness', 'harness']);
    expect(publish.if).toBe("${{ !cancelled() && needs.freshness.result == 'success' && needs.freshness.outputs.changed == 'true' }}");
    expect(publish.steps.find((s) => s.id === 'body')?.env?.['HARNESS']).toBe('${{ needs.harness.result }}');
    expect(publish.permissions).toEqual({ contents: 'write', 'pull-requests': 'write' });
    expect(issue.needs).toBe('freshness');
    expect(issue.permissions).toEqual({ issues: 'write' });
  });

  it('runs the harness in shards of its own, on the sealed catalog patch (W5: one job took 233 of its 240 minutes)', () => {
    expect(harness.needs).toBe('freshness');
    expect(harness.if).toBe("needs.freshness.outputs.versions == 'true'");
    expect(harness.strategy).toEqual({ 'fail-fast': false, matrix: '${{ fromJSON(needs.freshness.outputs.harness-matrix) }}' });
    expect(harness['timeout-minutes']).toBe(240);
    expect(check.steps.some(runsHarness)).toBe(false);
    const run = harness.steps.find(runsHarness) as Step & { 'continue-on-error'?: boolean; 'timeout-minutes'?: number };
    expect(run.env?.['HARNESS_REQUIRE_ALL']).toBe('1');
    expect(run.env?.['HARNESS_DOCKER']).toBe('1');
    expect(run.env?.['HARNESS_SHARD']).toBe('${{ matrix.shard }}');
    expect(run.env?.['HARNESS_COMBOS']).toBe('${{ needs.freshness.outputs.harness-combos }}');
    // `needs.harness.result` would be "success" after a tolerated failure.
    expect(run['continue-on-error']).toBeUndefined();
    expect(harness['continue-on-error']).toBeUndefined();
    expect(run['timeout-minutes']).toBeLessThan(harness['timeout-minutes']!);
    // The combos and shards are fixed before any gate runs a bumped package.
    const shards = index(check.steps, (s) => s.id === 'shards');
    expect(check.steps[shards]?.run).toBe('node harness/freshness-shards.mjs');
    expect(shards).toBeLessThan(index(check.steps, (s) => s.name?.startsWith('Gate:')));
    expect(check.outputs?.['harness-matrix']).toBe('${{ steps.shards.outputs.matrix }}');
    expect(check.outputs?.['harness-combos']).toBe('${{ steps.shards.outputs.combos }}');
    // The bumped catalog arrives as the patch, checked against its hash before anything is installed or run.
    const apply = index(harness.steps, (s) => s.run?.includes('git apply "$patch"'));
    const script = harness.steps[apply]!.run!;
    expect(harness.steps[apply]?.env?.['PATCH_SHA256']).toBe('${{ needs.freshness.outputs.patch-sha256 }}');
    expect(script.indexOf('sha256sum')).toBeGreaterThanOrEqual(0);
    expect(script.indexOf('sha256sum')).toBeLessThan(script.indexOf('git apply "$patch"'));
    expect(apply).toBeLessThan(index(harness.steps, (s) => s.run === 'npm ci'));
  });

  const gitBash = `${process.env['ProgramFiles'] ?? 'C:\\Program Files'}\\Git\\bin\\bash.exe`;
  const bash = process.platform === 'win32' ? gitBash : 'bash';
  const noBash = process.platform === 'win32' && !existsSync(bash);

  /** Runs a step's script in `cwd` and returns what it wrote to GITHUB_OUTPUT. */
  function outputsOf(script: string, cwd: string, env: Record<string, string>): Record<string, string> {
    const output = join(cwd, 'github-output');
    writeFileSync(output, '');
    const unix = (path: string) => path.replaceAll('\\', '/');
    const { status, stderr } = spawnSync(bash, ['-e', '-c', script], {
      cwd,
      env: { ...process.env, ...env, GITHUB_OUTPUT: unix(output), RUNNER_TEMP: unix(cwd) },
      encoding: 'utf8',
    });
    expect(status, stderr).toBe(0);
    return Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)));
  }

  /** A git repository with the version file and the metrics of each language, all committed. */
  function catalogRepository(): string {
    const dir = mkdtempSync(join(tmpdir(), 'fb-bot-'));
    for (const language of ['java', 'typescript', 'python', 'csharp']) {
      mkdirSync(join(dir, 'catalog', language), { recursive: true });
      for (const name of ['x.yaml', 'metrics.json']) writeFileSync(join(dir, 'catalog', language, name), 'old\n');
    }
    // The settings of the developer's own git (signing, line endings) must not decide the test.
    const config = ['user.name=t', 'user.email=t@example.com', 'commit.gpgsign=false', 'core.autocrlf=false'].flatMap((value) => ['-c', value]);
    const git = (...args: string[]) => expect(spawnSync('git', [...config, ...args], { cwd: dir }).status).toBe(0);
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    return dir;
  }

  it('tells the jobs which languages changed; new metrics alone need no harness (QA W5)', () => {
    const flags = { java: 'false', typescript: 'false', python: 'false', csharp: 'false' };
    for (const flag of ['changed', 'versions', ...Object.keys(flags)]) {
      expect(check.outputs?.[flag], flag).toBe(`\${{ steps.diff.outputs.${flag} }}`);
    }
    const shards = check.steps.find((s) => s.id === 'shards');
    expect(shards?.if).toBe("steps.diff.outputs.versions == 'true'");
    expect(shards?.env).toEqual({
      JAVA: '${{ steps.diff.outputs.java }}',
      TYPESCRIPT: '${{ steps.diff.outputs.typescript }}',
      PYTHON: '${{ steps.diff.outputs.python }}',
      CSHARP: '${{ steps.diff.outputs.csharp }}',
    });
    if (noBash) return;
    const script = check.steps.find((s) => s.id === 'diff')!.run!;
    const dir = catalogRepository();
    try {
      expect(outputsOf(script, dir, {})).toEqual({ ...flags, changed: 'false', versions: 'false' });
      // The metrics of every language stay changed below, so each flag also proves that it ignores them.
      for (const language of Object.keys(flags)) writeFileSync(join(dir, 'catalog', language, 'metrics.json'), 'new\n');
      expect(outputsOf(script, dir, {}), 'metrics only').toEqual({ ...flags, changed: 'true', versions: 'false' });
      for (const language of Object.keys(flags)) {
        writeFileSync(join(dir, 'catalog', language, 'x.yaml'), 'new\n');
        expect(outputsOf(script, dir, {}), `${language} versions`).toEqual({ ...flags, [language]: 'true', changed: 'true', versions: 'true' });
        writeFileSync(join(dir, 'catalog', language, 'x.yaml'), 'old\n');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('makes the pull request a draft when any gate failed, the harness included (QA W5)', () => {
    const create = publish.steps.find((s) => s.uses?.startsWith('peter-evans/create-pull-request@'));
    expect(create?.with?.['draft']).toBe("${{ steps.body.outputs.failed == 'true' && 'always-true' || 'false' }}");
    const body = publish.steps.find((s) => s.id === 'body')!;
    expect(body.env?.['TYPECHECK']).toBe('${{ needs.freshness.outputs.typecheck }}');
    expect(body.env?.['UNIT']).toBe('${{ needs.freshness.outputs.unit }}');
    expect(body.env?.['IDENTITY']).toBe('${{ needs.freshness.outputs.identity }}');
    if (noBash) return;
    const dir = catalogRepository();
    try {
      const passed = { TYPECHECK: 'success', UNIT: 'success', HARNESS: 'success', IDENTITY: 'success', JAVA: 'false', TYPESCRIPT: 'true', PYTHON: 'false', CSHARP: 'false' };
      // No report file: the script then needs no jq, which a Windows computer may not have.
      const failed = (env: Record<string, string>) => outputsOf(body.run!, dir, { REPORT: 'no-report', ...passed, ...env })['failed'];
      expect(failed({})).toBe('false');
      expect(failed({ HARNESS: 'skipped', IDENTITY: 'skipped' })).toBe('false');
      for (const gate of ['TYPECHECK', 'UNIT', 'HARNESS', 'IDENTITY']) expect(failed({ [gate]: 'failure' }), gate).toBe('true');
      expect(failed({ HARNESS: 'cancelled' })).toBe('true');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('gives the harness job the tools of the combos it runs (QA W5)', () => {
    const java = "needs.freshness.outputs.java == 'true'";
    expect(harness.steps.find((s) => s.uses?.startsWith('actions/setup-java@'))?.if).toBe(java);
    const python = harness.steps.filter((s) => s.id === 'uv-version' || s.run?.startsWith('uv python install'));
    expect(python.map((s) => s.if)).toEqual(Array(2).fill(`${java} || needs.freshness.outputs.python == 'true'`));
    expect(harness.steps.find((s) => s.uses?.startsWith('actions/setup-dotnet@'))?.if).toBe(`${java} || needs.freshness.outputs.csharp == 'true'`);
    for (const major of [22, 26]) {
      const record = index(harness.steps, (s) => s.run?.includes(`HARNESS_NODE_${major}=`));
      expect(harness.steps[record - 1]?.with?.['node-version'], String(major)).toBe(major);
    }
  });

  it('applies the patch in the harness job only when its hash is right', () => {
    if (noBash) return;
    const script = harness.steps.find((s) => s.run?.includes('git apply "$patch"'))!.run!;
    const dir = mkdtempSync(join(tmpdir(), 'fb-patch-'));
    try {
      const patch = 'diff --git a/a.yaml b/a.yaml\n--- a/a.yaml\n+++ b/a.yaml\n@@ -1 +1 @@\n-old\n+new\n';
      const target = join(dir, 'a.yaml');
      writeFileSync(target, 'old\n');
      mkdirSync(join(dir, 'catalog-patch'));
      writeFileSync(join(dir, 'catalog-patch', 'catalog.patch'), patch);
      expect(spawnSync('git', ['init', '-q'], { cwd: dir }).status).toBe(0);
      const run = (sha256: string) =>
        spawnSync(bash, ['-e', '-c', script], {
          cwd: dir,
          env: { ...process.env, RUNNER_TEMP: dir.replaceAll('\\', '/'), PATCH_SHA256: sha256 },
          encoding: 'utf8',
        }).status;
      expect(run('0'.repeat(64))).toBe(1);
      expect(run('')).toBe(1);
      expect(readFileSync(target, 'utf8')).toBe('old\n');
      expect(run(createHash('sha256').update(patch).digest('hex'))).toBe(0);
      expect(readFileSync(target, 'utf8').trimEnd()).toBe('new');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('checks the C# catalog like the others: tolerated, restored after a failure, before the patch (plan 10i)', () => {
    type Tolerant = Step & { 'continue-on-error'?: boolean };
    const at = (id: string) => index(check.steps, (s) => s.id === id);
    for (const command of ['freshness', 'metrics', 'status']) {
      const step = check.steps[at(`${command}_cs`)] as Tolerant;
      expect(step.run, command).toContain(`main.ts ${command} `);
      expect(step.run, command).toContain('--catalog catalog/csharp');
      expect(step['continue-on-error'], command).toBe(true);
      expect(at(`${command}_cs`), command).toBeLessThan(at('diff'));
      expect(check.outputs?.[`${command}_cs`], command).toBe(`\${{ steps.${command}_cs.outcome }}`);
      // The registry needs no key, and the read-only job token is the only secret of the step.
      expect(Object.keys(step.env ?? {}), command).toEqual(['GITHUB_TOKEN']);
    }
    expect(check.steps[at('freshness_cs') + 1]).toMatchObject({ if: "steps.freshness_cs.outcome == 'failure'", run: 'git checkout -- catalog/csharp' });
    const create = publish.steps.find((s) => s.uses?.startsWith('peter-evans/create-pull-request@'));
    expect(String(create?.with?.['add-paths']).trim().split('\n')).toEqual(['java', 'typescript', 'python', 'csharp'].map((l) => `catalog/${l}`));
    expect(check.steps[at('patch')]?.run?.match(/catalog\/java catalog\/typescript catalog\/python catalog\/csharp/g)).toHaveLength(2);
  });

  it('merges nothing by itself', () => {
    for (const s of Object.values(bot.jobs).flatMap((job) => job.steps)) expect(s.run ?? '').not.toMatch(/gh pr (merge|review)|--auto\b|git push|enable-pull-request-automerge/);
  });

  it('proves the languages that did not change identical, C# included (plan 10i)', () => {
    const identity = check.steps.find((s) => s.id === 'identity')!;
    expect(identity.if).toBe(
      "steps.diff.outputs.java != 'true' && (steps.diff.outputs.python == 'true' || steps.diff.outputs.typescript == 'true' || steps.diff.outputs.csharp == 'true')",
    );
    expect(identity.env).toEqual({
      TYPESCRIPT: '${{ steps.diff.outputs.typescript }}',
      PYTHON: '${{ steps.diff.outputs.python }}',
      CSHARP: '${{ steps.diff.outputs.csharp }}',
    });
    for (const [prefix, flag] of [['py', 'PYTHON'], ['ts', 'TYPESCRIPT'], ['cs', 'CSHARP']]) expect(identity.run).toContain(`${prefix}-*) [ "$${flag}" = "true" ] || cp "$f" "$combos/" ;;`);
  });

  it('writes a pull request body that names C# and fits into the 65536 characters of GitHub (plan 10i)', () => {
    if (noBash) return;
    const body = publish.steps.find((s) => s.id === 'body')!;
    const dir = catalogRepository();
    try {
      mkdirSync(join(dir, 'report'));
      for (const suffix of ['', '-ts', '-py', '-cs']) writeFileSync(join(dir, 'report', `freshness${suffix}.md`), `report${suffix} ${'x'.repeat(40_000)}\n`);
      const env = { REPORT: 'report', TYPECHECK: 'success', UNIT: 'success', HARNESS: 'success', IDENTITY: 'success', JAVA: 'false', TYPESCRIPT: 'false', PYTHON: 'false', CSHARP: 'true', FRESHNESS_TS: 'success', FRESHNESS_PY: 'success', FRESHNESS_CS: 'success' };
      outputsOf(body.run!, dir, env);
      const text = readFileSync(join(dir, 'pr-body.md'), 'utf8');
      expect(text.length).toBeLessThan(65_536);
      expect(text).toContain('**success (cs-* combos only: no Java versions changed), identity of the Java, TypeScript, Python combos (not built) **success****');
      expect(text).toContain('# C# catalog\n\nreport-cs ');
      outputsOf(body.run!, dir, { ...env, PYTHON: 'true', FRESHNESS_CS: 'failure' });
      const failed = readFileSync(join(dir, 'pr-body.md'), 'utf8');
      expect(failed).toContain('(py-* and cs-* combos only');
      expect(failed).toContain('catalog/csharp was left unchanged');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('names the C# packages that need a replacement in the issue, and closes it only when C# was checked (R-C23)', () => {
    const step = issue.steps.find((s) => s.name === 'Open, update or close the status issue')!;
    expect(step.env?.['FRESHNESS_CS']).toBe('${{ needs.freshness.outputs.freshness_cs }}');
    expect(step.env?.['STATUS_CS']).toBe('${{ needs.freshness.outputs.status_cs }}');
    expect(step.run).toContain('actionable=$((actionable + licences))');
    expect(step.run).toContain('needs a replacement / потребує заміни');
    expect(step.run).toContain('elif [ -n "$number" ] && [ "$unchecked" -eq 0 ] && [ "$STATUS_TS" = "success" ] && [ "$STATUS_PY" = "success" ] && [ "$STATUS_CS" = "success" ] && [ "$FRESHNESS_CS" = "success" ]; then');
    // An issue body holds 65536 characters; the fixed texts need far less than 5000.
    const limits = [...step.run!.matchAll(/head -c (\d+)/g)].map((m) => Number(m[1]));
    expect(limits).toHaveLength(5);
    expect(limits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(60_536);
  });

  // jq is on the runners of the CI, not on every PC.
  it.skipIf(spawnSync('bash', ['-c', 'command -v jq']).status !== 0)('keeps the issue open while a package or a repository could not be read, although every command succeeded (R-C23)', () => {
    const step = issue.steps.find((s) => s.name === 'Open, update or close the status issue')!;
    const dir = mkdtempSync(join(tmpdir(), 'fb-issue-'));
    try {
      const status = (findings: object[] = []) => JSON.stringify({ actionable: 0, repositories: { findings }, packages: { findings: [] } });
      const group = (extra: object = {}) => ({ coordinates: ['Lib'], version: '1.0.0', status: 'up-to-date', errors: [], ...extra });
      const licence = [{ version: '2.0.0', licence: 'x', problem: 'Lib 2.0.0: not `allowed`' }];
      const run = (groups: object[], csharp: object[] = []) => {
        for (const f of ['status', 'status-ts', 'status-py', 'status-cs']) {
          writeFileSync(join(dir, `${f}.json`), status(f === 'status-cs' ? csharp : []));
          writeFileSync(join(dir, `${f}.md`), 'None.\n');
        }
        writeFileSync(join(dir, 'freshness-cs.json'), JSON.stringify({ groups }));
        const gh = 'gh() { if [ "$2" = list ]; then echo 7; else echo "gh $1 $2"; fi; }\n';
        const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', gh + step.run!], {
          cwd: dir,
          encoding: 'utf8',
          env: { ...process.env, REPORT: '.', RUNNER_TEMP: '.', TITLE: 't', GITHUB_REPOSITORY: 'o/r', RUN_URL: 'u', STATUS_TS: 'success', STATUS_PY: 'success', STATUS_CS: 'success', FRESHNESS_CS: 'success' },
        });
        expect(result.status, result.stderr).toBe(0);
        return { gh: result.stdout.trim(), body: readFileSync(join(dir, 'issue-body.md'), 'utf8') };
      };
      const clean = run([group()]);
      expect(clean.gh).toBe('gh issue close');
      expect(clean.body).toMatch(/R-C23\)\n\nNone\.\n$/);
      const outage = run([group({ status: 'error', errors: ['HTTP 503'] })]);
      expect(outage.gh).toBe('');
      expect(outage.body).toContain('1 package group(s) could not be checked this run');
      expect(run([group()], [{ kind: 'error', repo: 'a/b', error: 'HTTP 403' }]).gh).toBe('');
      const both = run([group({ status: 'error', errors: ['HTTP 503'], licence }), group()]);
      expect(both.gh).toBe('gh issue edit');
      expect(both.body).toContain('- `Lib 1.0.0: Lib 2.0.0: not  allowed `');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives every registry check a time limit of its own, together within the limit of the job', () => {
    const limited = check.steps.filter((s) => /main\.ts (freshness|metrics|status)/.test(s.run ?? '')) as (Step & { 'timeout-minutes'?: number })[];
    expect(limited).toHaveLength(12);
    for (const s of limited) expect(s['timeout-minutes'], s.name).toBeGreaterThan(0);
    const total = limited.reduce((sum, s) => sum + s['timeout-minutes']!, 0);
    expect(total).toBeLessThanOrEqual(check['timeout-minutes']! - 30);
  });

  it('gives the C# combos of a full run the .NET SDKs of ci.yml', () => {
    const sdk = (steps: Step[]) => steps.find((s) => s.uses?.startsWith('actions/setup-dotnet@'));
    const ci = sdk(workflow('ci.yml').jobs['harness']!.steps as Step[])!;
    expect(sdk(harness.steps)?.uses).toBe(ci.uses);
    expect(sdk(harness.steps)?.with).toEqual(ci.with);
  });

  it('runs no repository script, package manager or setup action in the jobs that can write', () => {
    for (const job of [publish, issue]) {
      const uses = job.steps.map((s) => s.uses?.replace(/@.*/, '')).filter(Boolean);
      expect(uses.every((u) => ['actions/checkout', 'actions/download-artifact', 'peter-evans/create-pull-request'].includes(u!))).toBe(true);
      for (const s of job.steps.filter((s) => s.run)) {
        expect(s.run).not.toMatch(/^\s*(?:npm|npx|node|uvx?|pip3?|python3?|mvn|gradlew?|\.\/\S+|bash\s+\S+\.sh)(?:\s|$)/m);
      }
    }
  });

  it('uploads the catalog patch with its hash before any gate runs the bumped packages, kept for a week', () => {
    const patch = index(check.steps, (s) => s.id === 'patch');
    const upload = index(check.steps, (s) => s.with?.['name'] === 'catalog-freshness-patch');
    const report = index(check.steps, (s) => s.with?.['name'] === 'catalog-freshness-report');
    const gate = index(check.steps, (s) => s.name?.startsWith('Gate:'));
    expect(check.steps[patch]?.run).toContain('git diff --cached --binary');
    expect(check.steps[patch]?.run).toContain('echo "sha256=');
    // The patch's index is read from HEAD, not copied from the checkout's: no stat data, so no racy-git miss (review I9).
    expect(check.steps[patch]?.run).toContain('GIT_INDEX_FILE="$index" git read-tree HEAD');
    expect(check.steps[patch]?.run).not.toMatch(/^\s*cp\s/m);
    // A week: the failed harness shards or the publish job can still be run again on a later day.
    expect(check.steps[upload]?.with?.['retention-days']).toBe(7);
    expect(Math.max(patch, upload, report)).toBeLessThan(gate);
    // The publish job runs whenever something changed, metrics included, and always reads the reports.
    expect(check.steps[patch]?.if).toBe("steps.diff.outputs.changed == 'true'");
    expect(check.steps[upload]?.if).toBe("steps.diff.outputs.changed == 'true'");
    expect(check.steps[report]?.if).toBe('always()');
    expect(check.outputs?.['patch-sha256']).toBe('${{ steps.patch.outputs.sha256 }}');
  });

  it('saves no cache from the bot: Gradle is restore-only, Maven, npm and uv are not cached', () => {
    const steps = [...check.steps, ...harness.steps];
    expect(steps.some((s) => /^actions\/cache(\/save)?@/.test(s.uses ?? ''))).toBe(false);
    expect(steps.find((s) => s.uses?.startsWith('actions/setup-java@'))?.with?.['cache']).toBeUndefined();
    for (const s of steps.filter((s) => s.uses?.startsWith('actions/setup-node@'))) {
      expect(s.with?.['cache']).toBeUndefined();
      expect(s.with?.['package-manager-cache']).toBe(false);
    }
  });

  it('checks the hash and the paths of the patch before applying it, and opens the pull request only after', () => {
    const apply = index(publish.steps, (s) => s.run?.includes('git apply "$patch"'));
    const script = publish.steps[apply]!.run!;
    expect(publish.steps[apply]?.env?.['PATCH_SHA256']).toBe('${{ needs.freshness.outputs.patch-sha256 }}');
    // Regular .yaml, .json and .md files only, no segment starting with a dot (security review L2).
    expect(script).toContain(
      "allowed='^catalog/(java|typescript|python|csharp)/([A-Za-z0-9][A-Za-z0-9_-]*/)*[A-Za-z0-9][A-Za-z0-9_.-]*\\.(yaml|json|md)$'",
    );
    expect(script).toContain('*/./* | */../* | */.git/*)');
    for (const needle of ['sha256sum', 'git apply --numstat -z', 'git apply --summary', 'git apply --check', 'git status --porcelain']) {
      expect(script.indexOf(needle), needle).toBeGreaterThanOrEqual(0);
    }
    expect(script.indexOf('sha256sum')).toBeLessThan(script.indexOf('git apply "$patch"'));
    expect(script.indexOf('git apply --summary')).toBeLessThan(script.indexOf('git apply "$patch"'));
    expect(index(publish.steps, (s) => s.uses?.startsWith('peter-evans/create-pull-request@'))).toBeGreaterThan(apply);
    // Outputs of the freshness job reach the write jobs' scripts through env only.
    for (const s of [...publish.steps, ...issue.steps]) expect(s.run ?? '').not.toContain('${{');
  });

  it('keeps no credentials in the publish checkout and gives create-pull-request the job token (security review L1)', () => {
    expect(publish.steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['persist-credentials']).toBe(false);
    expect(publish.steps.find((s) => s.uses?.startsWith('peter-evans/create-pull-request@'))?.with?.['token']).toBe('${{ github.token }}');
  });

  it('seals the reports before the gates and checks the seal before the pull request body and the issue use them (security review M2)', () => {
    const upload = index(check.steps, (s) => s.with?.['name'] === 'catalog-freshness-report');
    const seal = index(check.steps, (s) => s.id === 'reports');
    const gate = index(check.steps, (s) => s.name?.startsWith('Gate:'));
    expect(seal).toBe(upload + 1);
    expect(seal).toBeLessThan(gate);
    expect(check.steps[seal]?.if).toBe('always()');
    expect(check.outputs?.['reports-sha256']).toBe('${{ steps.reports.outputs.sha256 }}');
    // The seal and the checks hash the files the upload lists, in its order.
    const uploaded = String(check.steps[upload]?.with?.['path'])
      .trim()
      .split('\n')
      .map((p) => p.trim().replace('${{ runner.temp }}/', ''));
    const listed = (script: string | undefined): string[] => script?.match(/^\s*reports=\(([^)]*)\)$/m)?.[1]?.split(' ') ?? [];
    expect(listed(check.steps[seal]?.run)).toEqual(uploaded);
    const checks = [
      [publish, 'id', 'body'],
      [issue, 'name', 'Open, update or close the status issue'],
    ] as const;
    for (const [job, key, value] of checks) {
      const at = index(job.steps, (s) => s.name === 'Check the reports');
      const download = index(job.steps, (s) => s.with?.['name'] === 'catalog-freshness-report');
      expect(at).toBeGreaterThan(download);
      expect(at).toBeLessThan(index(job.steps, (s) => s[key] === value));
      expect(job.steps[at]?.env?.['REPORTS_SHA256']).toBe('${{ needs.freshness.outputs.reports-sha256 }}');
      expect(listed(job.steps[at]?.run)).toEqual(uploaded);
      expect(job.steps[at]?.run).toContain('[ "$sum" = "$REPORTS_SHA256" ]');
      expect(job.steps[at]?.run).toContain('unexpected file');
    }
    // One check, word for word, in both jobs.
    expect(issue.steps.find((s) => s.name === 'Check the reports')).toEqual(publish.steps.find((s) => s.name === 'Check the reports'));
  });
});

describe('catalog pull-request workflow (plan 5c)', () => {
  const pr = workflow('catalog-pr.yml') as Workflow & { on: { pull_request: { paths: string[] } } };
  type Step = { uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, string> };
  const steps = pr.jobs['validate']!.steps as Step[];

  it('runs on pull requests touching the catalog, the combos, the engine, the CLI or itself, read-only', () => {
    expect(Object.keys(pr.on)).toEqual(['pull_request']);
    expect(pr.on.pull_request.paths).toEqual(
      expect.arrayContaining(['catalog/**', 'harness/combos/**', 'packages/engine/**', 'packages/cli/**', '.github/workflows/catalog-pr.yml']),
    );
    expect(pr.permissions).toEqual({ contents: 'read' });
    expect(Object.keys(pr.jobs)).toEqual(['validate']);
    expect(pr.jobs['validate']!.permissions).toBeUndefined();
  });

  it('uses the same pinned actions as ci.yml, with full history for the base catalog', () => {
    const ciActions = new Set(Object.values(workflow('ci.yml').jobs).flatMap((j) => j.steps.map((s) => s.uses).filter(Boolean)));
    for (const s of steps.filter((s) => s.uses)) expect(ciActions, s.uses).toContain(s.uses);
    expect(steps.find((s) => s.uses?.startsWith('actions/checkout'))?.with).toEqual({ 'fetch-depth': 0 });
  });

  it('extracts the base branch catalogs without interpolating the ref into the script, then validates against it', () => {
    const extract = steps.find((s) => s.run?.includes('git archive'))!;
    expect(extract.env).toEqual({ BASE_REF: '${{ github.base_ref }}' });
    expect(extract.run).not.toContain('${{');
    const validate = steps.at(-1)!.run!;
    expect(validate).toContain('npm run catalog:validate -- ');
    expect(validate).toContain('--format github');
    expect(validate).toContain('--summary "$GITHUB_STEP_SUMMARY"');
    expect(steps.findIndex((s) => s.run === 'npm ci')).toBeLessThan(steps.length - 1);
  });

  it('audits the licences of the new C# packages by a restore alone, and still validates after a failed audit (plan 10i, R-C23)', () => {
    const conditional = steps as (Step & { id?: string; if?: string; 'continue-on-error'?: boolean })[];
    const find = conditional.findIndex((s) => s.id === 'nuget');
    const audit = conditional.findIndex((s) => s.run?.includes('nuget-catalog-audit.mjs') && s.run.includes('--out'));
    expect(steps.findIndex((s) => s.run?.includes('git archive'))).toBeLessThan(find);
    expect(find).toBeLessThan(audit);
    for (const s of [conditional[find]!, conditional[audit]!]) {
      expect(s.run).toContain('--base "$RUNNER_TEMP/base/catalog/csharp"');
      expect(s.env).toBeUndefined();
    }
    const wanted = "steps.nuget.outputs.packages != '0'";
    expect(conditional[audit]?.if).toBe(wanted);
    const sdk = conditional.find((s) => s.uses?.startsWith('actions/setup-dotnet@'))!;
    expect(sdk.if).toBe(wanted);
    expect(sdk.with).toEqual((workflow('ci.yml').jobs['harness']!.steps as Step[]).find((s) => s.uses?.startsWith('actions/setup-dotnet@'))!.with);
    // Fail closed: without the SDKs or with a problem the check is red.
    expect(conditional.some((s) => s['continue-on-error'])).toBe(false);
    expect(conditional.at(-1)?.if).toBe('${{ !cancelled() }}');
    expect(pr.on.pull_request.paths).toEqual(expect.arrayContaining(['harness/nuget-catalog-audit.mjs', 'harness/nuget-licence-audit.mjs']));
    expect(readFileSync(join(import.meta.dirname, '..', '..', '..', 'harness', 'nuget-catalog-audit.mjs'), 'utf8')).toContain("['restore', 'audit.slnx', '--disable-build-servers']");
  });

  it('validates every language catalog on its own, against its base folder when the target branch has one (plan 7a)', () => {
    const validate = steps.at(-1)!.run!;
    expect(validate).toContain('for json in catalog/*/catalog.json; do');
    expect(validate).toContain('--catalog "$dir"');
    expect(validate).toContain('if [ -f "$RUNNER_TEMP/base/$dir/catalog.json" ]; then');
    expect(validate).toContain('base=(--base "$RUNNER_TEMP/base/$dir")');
    // One failing catalog does not hide the verdicts of the others; the step still fails.
    expect(validate).toContain('|| status=1');
    expect(validate.trimEnd().endsWith('exit $status')).toBe(true);
  });
});

// Z3-9: a commit of a pull request ran `ci` twice (bare `push:` plus `pull_request:`), and a new commit never cancelled
// the runs of the one before it.
describe('triggers, concurrency and time limits of the pull-request workflows (Z3-9)', () => {
  type Triggers = Record<string, { branches?: string[]; tags?: string[]; paths?: string[] } | null>;
  type Limited = Workflow & {
    on: Triggers;
    concurrency?: { group: string; 'cancel-in-progress': unknown };
    jobs: Record<string, Job & { 'timeout-minutes'?: number }>;
  };
  // `on:` may be one event, a list of events or a map; GitHub runs .yml and .yaml files.
  const triggers = (on: unknown): Triggers =>
    typeof on === 'string' ? { [on]: null } : Array.isArray(on) ? Object.fromEntries(on.map((event: string) => [event, null])) : (on as Triggers);
  const names = readdirSync(new URL('../../../.github/workflows/', import.meta.url)).filter((name) => /\.ya?ml$/.test(name));
  const all = names.map((name) => {
    const w = workflow(name) as Limited;
    return [name, { ...w, on: triggers(w.on) }] as const;
  });
  const onPullRequests = all.filter(([, w]) => 'pull_request' in w.on);

  it('covers ci, upgrade and the catalog check', () => {
    expect(onPullRequests.map(([name]) => name)).toEqual(expect.arrayContaining(['catalog-pr.yml', 'ci.yml', 'upgrade.yml']));
  });

  it.each(['ci.yml', 'upgrade.yml'])('%s runs on pushes to main only, on pull requests and by hand', (name) => {
    expect((workflow(name) as Limited).on).toEqual({ push: { branches: ['main'] }, pull_request: null, workflow_dispatch: null });
  });

  it.each(all)('%s never runs on a push to a branch other than main', (_name, w) => {
    // A push trigger names main, or tags only (a release workflow); a bare `push:` runs on every branch.
    if ('push' in w.on && !(w.on['push'] !== null && 'tags' in w.on['push'] && !('branches' in w.on['push']))) {
      expect(w.on['push']?.branches).toEqual(['main']);
    }
    expect(Object.keys(w.on)).not.toContain('pull_request_target');
  });

  it.each(onPullRequests)('%s cancels the superseded run of a pull request, and never a run on main or a manual one', (_name, w) => {
    // One group per pull request; every other run (push to main, workflow_dispatch) gets a group of its own, so that
    // GitHub neither cancels it nor drops it while it waits behind another run.
    expect(w.concurrency).toEqual({
      group: "${{ github.workflow }}-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || github.run_id }}",
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    });
  });

  it.each(onPullRequests.flatMap(([name, w]) => Object.entries(w.jobs).map(([job, { 'timeout-minutes': limit }]) => [name, job, limit] as const)))(
    '%s: the job %s has a time limit',
    (_name, _job, limit) => {
      expect(limit).toBeGreaterThan(0);
      expect(limit).toBeLessThanOrEqual(240);
    },
  );

  it('uploads the harness logs of the freshness bot from the hidden harness/.out folder', () => {
    const steps = workflow('catalog-freshness.yml').jobs['harness']!.steps;
    const upload = steps.find((s) => s.uses?.startsWith('actions/upload-artifact') && String(s.with?.['path']).includes('harness/.out'));
    expect(upload?.with?.['include-hidden-files']).toBe(true);
    // One artifact per shard: two uploads under one name fail.
    expect(upload?.with?.['name']).toBe('catalog-freshness-harness-logs-${{ matrix.shard-id }}');
    expect(upload?.if).toBe('always()');
    // W5: every log (first attempts and thread dumps included) and the machine-readable results.
    expect(String(upload?.with?.['path']).trim().split('\n')).toEqual(['harness/.out/results.json', 'harness/.out/*.log']);
  });

  it('checks out the whole history wherever the unit tests run: the upgrade tests rebuild projects from old commits (W5)', () => {
    const jobs = all.flatMap(([name, w]) => Object.entries(w.jobs).map(([job, { steps }]) => ({ job: `${name}: ${job}`, steps })));
    const testing = jobs.filter(({ steps }) => steps.some((s) => s.run === 'npm test'));
    expect(testing.map(({ job }) => job)).toEqual(['catalog-freshness.yml: freshness', 'ci.yml: unit']);
    for (const { job, steps } of testing) {
      expect(steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['fetch-depth'], job).toBe(0);
    }
  });
});
