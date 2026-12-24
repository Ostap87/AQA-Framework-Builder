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

async function summaryStep(language: string, combo: string): Promise<Step> {
  const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', language));
  const parsed = parseSelectionDocument(readFileSync(join(ROOT, 'harness', 'combos', `${combo}.json`), 'utf8'));
  if (!parsed.ok) throw new Error(`${combo}: ${parsed.error.en}`);
  const tree = generate(resolve(catalog, parsed.selection), fsTemplateSource(join(ROOT, 'templates', language)), META);
  const content = tree.get('.github/workflows/tests.yml')?.content;
  if (typeof content !== 'string') throw new Error(`${combo}: no tests.yml`);
  const jobs = Object.values(parse(content).jobs as Record<string, { steps?: Step[] }>);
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
      expect(result.summary).toContain('| 1 | 2 | 1 |');
      expect(result.summary).toContain('- <code>a.B.shows `tick` and &lt;b&gt;bold&lt;/b&gt; &amp; &lt;!-- x --&gt;</code>\n');
      const shortened = `a.B.t${' x'.repeat(96)}...`;
      expect(shortened).toHaveLength(200);
      expect(result.summary).toContain(`- <code>${shortened}</code>\n`);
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
      expect(deduped.summary).toContain('- <code>test_flaky.test_always_fails</code>\n');
      // Without it every rerun is one more passed test case.
      const plain = summarise(files, { JUNIT_REPORTS: 'test-results/junit*.xml' });
      expect(plain.summary).toContain('| Passed | Failed | Skipped |\n| ---: | ---: | ---: |\n| 5 | 1 | 0 |\n');
    });
  });
});
