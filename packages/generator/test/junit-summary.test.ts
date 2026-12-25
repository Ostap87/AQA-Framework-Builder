import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { parseSelectionDocument, resolve } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import { JUNIT_SUMMARY_SCRIPT } from '../src/junit-summary.ts';

// C-6 and fix round 1 (B-3, N-1, N-3, N-4, N-5, Python reruns): the test summary step of the GitHub Actions workflows.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const META = { generatorVersion: '0.1.0' };
const PYTHON = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0);
const RERUN_FIXTURE = join(import.meta.dirname, 'fixtures', 'junit', 'pytest-rerunfailures-16.7.xml');

type Step = { name?: string; 'continue-on-error'?: boolean; env?: Record<string, string>; run?: string };

async function workflowOf(
  language: string,
  combo: string,
  choices: Record<string, string[]> = {},
  file = '.github/workflows/tests.yml',
): Promise<{ jobs: Record<string, { steps?: Step[]; uses?: string; 'timeout-minutes'?: number }> }> {
  const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', language));
  const parsed = parseSelectionDocument(readFileSync(join(ROOT, 'harness', 'combos', `${combo}.json`), 'utf8'));
  if (!parsed.ok) throw new Error(`${combo}: ${parsed.error.en}`);
  const selection = { ...parsed.selection, choices: { ...parsed.selection.choices, ...choices } };
  const tree = generate(resolve(catalog, selection), fsTemplateSource(join(ROOT, 'templates', language)), META);
  const content = tree.get(file)?.content;
  if (typeof content !== 'string') throw new Error(`${combo}: no ${file}`);
  return parse(content);
}

async function summaryStep(language: string, combo: string): Promise<Step> {
  const jobs = Object.values((await workflowOf(language, combo)).jobs);
  const steps = jobs.flatMap((job) => job.steps ?? []).filter((step) => step.name === 'Summarise the test results');
  expect(steps, combo).toHaveLength(1);
  return steps[0]!;
}

const scratch = mkdtempSync(join(tmpdir(), 'fb-junit-summary-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
let runs = 0;

/** Runs the script in a fresh folder with the given files; `null` content makes a folder. */
function summarise(files: Record<string, string | null>, env: Record<string, string>, withSummary = true) {
  const dir = join(scratch, String(++runs));
  mkdirSync(dir);
  for (const [path, content] of Object.entries(files)) {
    if (content === null) mkdirSync(join(dir, path), { recursive: true });
    else {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
  }
  writeFileSync(join(dir, 'summary.py'), JUNIT_SUMMARY_SCRIPT);
  const summaryFile = join(dir, 'step-summary.md');
  const { GITHUB_STEP_SUMMARY: _ignored, ...base } = process.env;
  const result = spawnSync(PYTHON!, ['summary.py'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...base, TITLE: 'Test results of the smoke suite', ...env, ...(withSummary ? { GITHUB_STEP_SUMMARY: summaryFile } : {}) },
  });
  // Python on Windows writes CRLF; the runners of GitHub Actions that run the step write LF.
  const lf = (text: string) => text.replace(/\r\n/g, '\n');
  return { status: result.status, stdout: lf(result.stdout), stderr: result.stderr, summary: existsSync(summaryFile) ? lf(readFileSync(summaryFile, 'utf8')) : '' };
}

const report = (cases: string) => `<?xml version="1.0" encoding="UTF-8"?><testsuite name="s">${cases}</testsuite>`;

describe('GitHub Actions job timeouts (C-4, N-12)', () => {
  it.each([
    ['java', 'gradle-nf-all-selenium-junit6-single', { tests: 30, quality: 30, nonfunctional: 60, docker: 30 }],
    ['java', 'infra-cucumber-sauce-oidc-aws-junit6-single', { sonar: 30 }],
    ['typescript', 'ts-nf-a11y-visual-single', { tests: 30, nonfunctional: 60, visual: 30 }],
    ['typescript', 'ts-quality-sonar-gitleaks-dependabot-single', { sonar: 30, secrets: 10 }],
    ['python', 'py-nonfunctional-quality-single', { tests: 30, nonfunctional: 60, sonar: 30, secrets: 10, docker: 30 }],
    ['python', 'py-9e-uv-assertions-data-files-xray-single', { 'tms-upload': 30 }],
    ['csharp', 'cs-defaults-single', { tests: 30, secrets: 10 }],
  ] as const)('%s %s: every job stops before GitHub\'s six hours', async (language, combo, expected) => {
    const { jobs } = await workflowOf(language, combo);
    for (const [name, minutes] of Object.entries(expected)) expect(jobs[name]?.['timeout-minutes'], `${combo} ${name}`).toBe(minutes);
    for (const [name, job] of Object.entries(jobs)) if (!job.uses) expect(job['timeout-minutes'], `${combo} ${name}`).toBeGreaterThan(0);
  });
});

describe('GitHub Actions Microsoft Edge install (R-6, fix round 1 decision a)', () => {
  const GHA = { vcs: ['github'], ci: ['github-actions'] };
  it.each([
    ['java', 'bdd-cucumber-junit6-playwright-multi', { ...GHA, browsers: ['firefox', 'edge'] }],
    ['typescript', 'ts-browsers-all-github-actions-single', {}],
    ['python', 'py-browsers-chrome-edge-single', GHA],
    ['csharp', 'cs-webkit-edge-single', {}],
  ])('%s %s: a runner job installs Edge only where the runner has none', async (language, combo, choices) => {
    const { jobs } = await workflowOf(language, combo, choices);
    // A container job (the TypeScript visual job in the Playwright image) keeps its install, like the container CIs.
    const runnerSteps = Object.values(jobs)
      .filter((job) => !(job as { container?: unknown }).container)
      .flatMap((job) => job.steps ?? []);
    const edgeSteps = runnerSteps.filter((step) => /msedge/.test(`${step.run ?? ''} ${Object.values(step.env ?? {}).join(' ')}`));
    expect(edgeSteps.length, combo).toBeGreaterThan(0);
    for (const step of edgeSteps) expect(step.run, `${combo} ${step.name}`).toContain('microsoft-edge-stable');
    // Java installs the other browsers' system libraries in a step of its own; C# installs one browser per matrix row.
    if (language === 'java' || language === 'csharp') return;
    // The other browsers still install with their system libraries, before Edge.
    for (const step of edgeSteps) {
      expect(step.run, `${combo} ${step.name}`).toMatch(/playwright install --with-deps (chromium|firefox|webkit)[^\n]*\n/);
      expect(step.run, `${combo} ${step.name}`).toMatch(/command -v microsoft-edge-stable >\/dev\/null \|\| .*playwright install --with-deps msedge\n$/);
    }
  });
});

// Playwright records videos with its own ffmpeg: every browser it downloads brings it, the installed Edge does not.
describe('Microsoft Edge as the only browser (review F-4, F-5)', () => {
  it.each([
    ['typescript', 'ts-browsers-all-github-actions-single'],
    ['python', 'py-browsers-chrome-edge-single'],
    ['csharp', 'cs-webkit-edge-single'],
  ])('%s: the hosted jobs download the ffmpeg of Playwright', async (language, combo) => {
    const install = async (ci: string, browsers: string[]) => {
      const vcs = ci === 'github-actions' ? 'github' : 'azure-repos';
      const file = ci === 'github-actions' ? '.github/workflows/tests.yml' : 'azure-pipelines.yml';
      return JSON.stringify(await workflowOf(language, combo, { vcs: [vcs], ci: [ci], browsers }, file));
    };
    const ffmpeg = /playwright(\.ps1)? install ffmpeg/;
    expect(await install('github-actions', ['edge'])).toMatch(ffmpeg);
    expect(await install('azure-pipelines', ['edge'])).toMatch(ffmpeg);
    // Another browser brings ffmpeg; C# installs one browser per matrix row, so its Edge row still needs it.
    expect(await install('azure-pipelines', ['firefox', 'edge'])).not.toMatch(ffmpeg);
    if (language === 'csharp') expect(await install('github-actions', ['firefox', 'edge'])).toMatch(ffmpeg);
    else expect(await install('github-actions', ['firefox', 'edge'])).not.toMatch(ffmpeg);
  });
});

describe('GitHub Actions test summary (C-6)', () => {
  it.each([
    ['java', 'defaults-multi'],
    ['typescript', 'ts-browsers-all-github-actions-single'],
    ['python', 'py-defaults-single'],
    ['python', 'py-315-xdist-reruns-timeout-single'],
    ['csharp', 'cs-defaults-single'],
  ])('%s (%s) runs the shared script and never fails the job', async (language, combo) => {
    const step = await summaryStep(language, combo);
    expect(step['continue-on-error']).toBe(true);
    expect(step.run).toBe(JUNIT_SUMMARY_SCRIPT);
    expect(step.env?.['JUNIT_REPORTS']).toBeTruthy();
    expect(step.env?.['DEDUPE_RERUNS']).toBe(combo.includes('reruns') ? 'true' : undefined);
  });

  describe.skipIf(PYTHON === undefined)('the script', () => {
    it('reports a run without a JUnit report', () => {
      const result = summarise({}, { JUNIT_REPORTS: 'test-results/junit*.xml' });
      expect(result.status).toBe(0);
      expect(result.summary).toBe(
        '### Test results of the smoke suite\n\nNo JUnit report found: the tests did not run, did not finish, or wrote no report.\n',
      );
    });

    it('warns about a malformed report, skips a folder that matches the glob and escapes the test names', () => {
      const long = `t${' x'.repeat(150)}`;
      const result = summarise(
        {
          'reports/broken%,.xml': '<testsuite><testcase',
          'reports/folder.xml': null,
          'reports/TEST-ok.xml': report(
            '<testcase classname="a.B" name="shows `tick` and &lt;b&gt;bold&lt;/b&gt; &amp; &lt;!-- x --&gt;"><failure/></testcase>' +
              `<testcase classname="a.B" name="${long}"><error/></testcase>` +
              '<testcase classname="a.B" name="skipped"><skipped/></testcase><testcase classname="a.B" name="ok"/>',
          ),
        },
        { JUNIT_REPORTS: 'reports/*.xml **/missing/*.xml' },
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^::warning::reports[\\/]broken%25,\.xml is not a JUnit XML report: /m);
      expect(result.stdout).not.toContain('folder.xml');
      expect(result.summary).toContain('| 1 | 2 | 1 |\n\nReport files that could not be read: 1. The counts are incomplete.\n\nFailed tests:\n');
      expect(result.summary).toContain('- <code>a.B.shows &#96;tick&#96; and &lt;b&gt;bold&lt;/b&gt; &amp; &lt;!-- x --&gt;</code>\n');
      const shortened = `a.B.t${' x'.repeat(96)}...`;
      expect(shortened).toHaveLength(200);
      expect(result.summary).toContain(`- <code>${shortened}</code>\n`);
    });

    it('says that no report could be read when every one is malformed, empty or another XML document (QA I-4, h2 QA F-3)', () => {
      const result = summarise(
        {
          'test-results/junit-broken.xml': '<testsuite><testcase',
          'test-results/junit-empty.xml': '',
          'test-results/junit-page.xml': '<html><body><testcase name="not a test"/></body></html>',
        },
        { JUNIT_REPORTS: 'test-results/junit*.xml' },
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/junit-broken\.xml is not a JUnit XML report: /);
      expect(result.stdout).toMatch(/junit-empty\.xml is not a JUnit XML report: /);
      expect(result.stdout).toMatch(/junit-page\.xml is not a JUnit XML report: the root is <html>\n/);
      expect(result.summary).toBe(
        '### Test results of the smoke suite\n\nNo counts: no JUnit report could be read (unreadable files: 3).\n',
      );
    });

    it('skips a report in an encoding Python does not know and counts the others (h2 QA F-4)', () => {
      const result = summarise(
        {
          'a.xml': '<?xml version="1.0" encoding="x-nope"?><testsuites/>',
          'b.xml': '<?xml version="1.0" encoding="shift_jis"?><testsuites/>',
          'c.xml': report('<testcase name="ok"/>'),
        },
        { JUNIT_REPORTS: '*.xml' },
      );
      expect(result.stdout).toMatch(/a\.xml is not a JUnit XML report: /);
      expect(result.stdout).toMatch(/b\.xml is not a JUnit XML report: /);
      expect(result.summary).toContain('| 1 | 0 | 0 |\n\nReport files that could not be read: 2. The counts are incomplete.\n');
    });

    it('keeps a test name with a newline on one Markdown line', () => {
      const result = summarise(
        { 'r.xml': report('<testcase classname="a.B" name="first&#10;- second&#13;&#10;`third`&#9;end"><failure/></testcase>') },
        { JUNIT_REPORTS: 'r.xml' },
      );
      expect(result.summary).toContain('\n- <code>a.B.first - second &#96;third&#96; end</code>\n');
    });

    it('shows the Markdown punctuation of a test name as it is (review F-1)', () => {
      const result = summarise(
        { 'r.xml': report('<testcase classname="t" name="__init__ *a* [x](http://e.test) ~~s~~ a\\_b &apos;q&apos;"><failure/></testcase>') },
        { JUNIT_REPORTS: 'r.xml' },
      );
      const line = result.summary.split('\n').find((l) => l.startsWith('- <code>'))!;
      expect(line).not.toMatch(/[\\`*_[\]~]/);
      const shown = line.replace(/<[^>]+>/g, '').replace(/&#(x?)([0-9a-f]+);/g, (_, hex: string, code: string) => String.fromCharCode(parseInt(code, hex ? 16 : 10)));
      expect(shown).toBe("- t.__init__ *a* [x](http://e.test) ~~s~~ a\\_b 'q'");
      // Every report was read: the counts are complete.
      expect(result.summary).not.toContain('incomplete');
    });

    it('turns any other error into a warning and still exits 0', () => {
      const result = summarise({ 'r.xml': report('<testcase name="ok"/>') }, { JUNIT_REPORTS: 'r.xml' }, false);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe("::warning::test summary skipped: KeyError('GITHUB_STEP_SUMMARY')\n");
    });

    it('counts a test that pytest-rerunfailures ran again once, by its last run, when DEDUPE_RERUNS is set', () => {
      const files = { 'test-results/junit.xml': readFileSync(RERUN_FIXTURE, 'utf8') };
      const deduped = summarise(files, { JUNIT_REPORTS: 'test-results/junit*.xml', DEDUPE_RERUNS: 'true' });
      expect(deduped.summary).toContain('| Passed | Failed | Skipped | Reruns |\n| ---: | ---: | ---: | ---: |\n| 2 | 1 | 0 | 3 |\n');
      expect(deduped.summary).toContain('- <code>test&#95;flaky.test&#95;always&#95;fails</code>\n');
      // Without it every rerun is one more passed test case.
      const plain = summarise(files, { JUNIT_REPORTS: 'test-results/junit*.xml' });
      expect(plain.summary).toContain('| Passed | Failed | Skipped |\n| ---: | ---: | ---: |\n| 5 | 1 | 0 |\n');
    });
  });
});
