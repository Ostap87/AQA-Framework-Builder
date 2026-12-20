import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Job {
  if?: string;
  permissions?: Record<string, string>;
  steps: { name?: string; if?: string; uses?: string; with?: Record<string, unknown> }[];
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

describe('pages workflow', () => {
  const pages = workflow('pages.yml');

  it('grants only contents: read at the workflow level', () => {
    expect(pages.permissions).toEqual({ contents: 'read' });
    expect(pages.jobs['build']?.permissions).toBeUndefined();
  });

  it('gives the Pages permissions to the deploy job only, and deploys only from main', () => {
    const deploy = pages.jobs['deploy'];
    expect(deploy?.permissions).toEqual({ pages: 'write', 'id-token': 'write' });
    expect(deploy?.if).toBe("github.ref == 'refs/heads/main'");
  });
});

describe('ci workflow', () => {
  it('runs the TypeScript combos of the harness with Chrome on ubuntu and Edge on windows (plan 7a R-T8)', () => {
    const harness = workflow('ci.yml').jobs['harness']!.steps.find(runsHarness) as { env?: Record<string, string> };
    expect(harness.env?.['PW_CHANNEL']).toBe("${{ matrix.os == 'windows-latest' && 'msedge' || 'chrome' }}");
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
        expect(step?.if).toBe("steps.diff.outputs.java == 'true' || steps.diff.outputs.python == 'true'");
      }
      expect(steps[uv]?.if).toBe("(steps.diff.outputs.java == 'true' || steps.diff.outputs.python == 'true') && steps.uv-version.outcome == 'success'");
      // The bot job can write and runs freshly bumped packages: it never saves a uv cache CI would restore (RN3-1).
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

  it('uploads the Playwright report and the traces of the app job on failure', () => {
    const upload = workflow('ci.yml').jobs['app']?.steps.find((s) => s.uses?.startsWith('actions/upload-artifact'));
    expect(upload?.if).toBe('failure()');
    const paths = String(upload?.with?.['path']).trim().split('\n');
    expect(paths).toEqual(['packages/app/playwright-report', 'packages/app/test-results']);
  });
});

describe('catalog pull-request workflow (plan 5c)', () => {
  const pr = workflow('catalog-pr.yml') as Workflow & { on: { pull_request: { paths: string[] } } };
  const steps = pr.jobs['validate']!.steps as { uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, string> }[];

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
