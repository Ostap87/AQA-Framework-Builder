import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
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
const resolved = (choices: Record<string, string[]>) => resolve(catalog, selectionOf(choices));
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const TMS_IDS = ['qase', 'xray', 'zephyr-scale', 'testrail', 'allure-testops', 'azure-test-plans'];
const TESTS = 'src/test/java/com/example/demo/tests';
const WORKFLOW = '.github/workflows/tests.yml';
const JUNIT_PROPS = 'src/test/resources/junit-platform.properties';
const CI = { ci: ['github-actions'] };

describe('Test management step', () => {
  it('is an optional single-select step after Utilities, with nothing chosen by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.indexOf('tms')).toBe(steps.indexOf('utilities') + 1);
    expect(steps.at(-1)).toBe('learning');
    const tms = catalog.steps.find((s) => s.id === 'tms');
    expect(tms?.select).toBe('single');
    expect(tms?.required).toBe(false);
    expect(defaultSelection(catalog, project).choices['tms'] ?? []).toEqual([]);
    expect(catalog.options.filter((o) => o.step === 'tms').map((o) => o.id).sort()).toEqual([...TMS_IDS].sort());
    const tree = treeOf(CI);
    expect(text(tree, 'README.md')).not.toContain('## Test management');
    expect(text(tree, WORKFLOW)).not.toMatch(/QASE|XRAY|ZEPHYR|TESTRAIL|ALLURE_TOKEN|allurectl/);
  });

  it('every option has the texts, licence, pricing and sources the catalog requires', () => {
    for (const id of TMS_IDS) {
      const option = catalog.options.find((o) => o.id === id);
      expect(option?.sourceUrls?.length, id).toBeGreaterThan(0);
      expect(option?.pricing.model, id).toBe(id === 'qase' ? 'freemium' : 'paid');
      for (const field of ['summary', 'details'] as const) {
        expect(option?.[field].en.length, `${id} ${field}`).toBeGreaterThan(20);
        expect(option?.[field].uk.length, `${id} ${field}`).toBeGreaterThan(20);
      }
    }
  });
});

describe('Qase', () => {
  it('picks qase-junit5-reporter 4.1.67 on JUnit 5 and 6, qase-testng-reporter on TestNG, test scope', () => {
    for (const [runner, artifact] of [
      ['junit6', 'qase-junit5-reporter'],
      ['junit5', 'qase-junit5-reporter'],
      ['testng', 'qase-testng-reporter'],
    ] as const) {
      const qase = resolved({ runner: [runner], tms: ['qase'] }).options.find((o) => o.option.id === 'qase');
      expect(qase?.variant.version, runner).toBe('4.1.67');
      expect(qase?.variant.artifacts[0], runner).toMatchObject({ groupId: 'io.qase', artifactId: artifact, scope: 'test' });
    }
  });

  it('pins its convergence conflicts in dependencyManagement and enables JUnit extension autodetection', () => {
    const tree = treeOf({ runner: ['junit6'], tms: ['qase'] });
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>qase-junit5-reporter</artifactId>');
    expect(pom).toMatch(/<groupId>org\.json<\/groupId>\s*<artifactId>json<\/artifactId>/);
    expect(pom).toContain('<artifactId>lombok</artifactId>');
    expect(text(tree, JUNIT_PROPS)).toContain('junit.jupiter.extensions.autodetection.enabled=true');
    expect(text(treeOf({ runner: ['junit6'] }), JUNIT_PROPS)).not.toContain('autodetection');
    const test = text(tree, `${TESTS}/reporting/QaseLinkedTest.java`);
    expect(test).toContain('@QaseId(1)');
    expect(test).toContain('org.junit.jupiter.api.Test');
    expect(text(treeOf({ runner: ['testng'], tms: ['qase'] }), `${TESTS}/reporting/QaseLinkedTest.java`)).toContain('org.testng.annotations.Test');
  });

  it('Cucumber and Serenity disable it with Allure TestOps as the alternative', () => {
    for (const approach of ['cucumber', 'serenity']) {
      const state = stateOf({ approach: [approach], tms: ['qase'] }, 'qase');
      if (state?.state !== 'disabled') throw new Error(`${approach}: expected disabled, got ${state?.state}`);
      const reason = state.reasons.find((r) => r.fixStep === 'approach');
      expect(reason?.alternatives, approach).toEqual(['allure-testops']);
      expect(reason?.reason.uk.length, approach).toBeGreaterThan(20);
    }
  });

  it('the workflow keeps Qase off without the secret', () => {
    const workflow = text(treeOf({ tms: ['qase'], ...CI }), WORKFLOW);
    expect(workflow).toContain("QASE_MODE: ${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.QASE_TESTOPS_API_TOKEN != '' && 'testops' || 'off' }}");
    expect(() => parseYaml(workflow)).not.toThrow();
  });
});

describe('Xray', () => {
  it('picks xray-junit-extensions 1.1.0 on JUnit 6 and 0.12.0 on JUnit 5', () => {
    for (const [runner, version] of [
      ['junit6', '1.1.0'],
      ['junit5', '0.12.0'],
    ] as const) {
      const xray = resolved({ runner: [runner], tms: ['xray'] }).options.find((o) => o.option.id === 'xray');
      expect(xray?.variant.version, runner).toBe(version);
      expect(xray?.variant.artifacts[0], runner).toMatchObject({ groupId: 'app.getxray', artifactId: 'xray-junit-extensions', scope: 'test' });
    }
  });

  it('TestNG disables it with the runner step as the fix', () => {
    const state = stateOf({ runner: ['testng'] }, 'xray');
    if (state?.state !== 'disabled') throw new Error(`expected disabled, got ${state?.state}`);
    const reason = state.reasons.find((r) => r.fixStep === 'runner');
    expect(reason?.alternatives).toEqual(['zephyr-scale', 'testrail']);
  });

  it('registers the enhanced report listener and imports the reports in CI through the REST API', () => {
    const tree = treeOf({ runner: ['junit6'], tms: ['xray'], ...CI });
    expect(text(tree, 'src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener').trim()).toBe(
      'app.getxray.xray.junit.customjunitxml.EnhancedLegacyXmlReportGeneratingListener',
    );
    expect(text(tree, 'src/test/resources/xray-junit-extensions.properties')).toContain('report_directory=target/xray-reports');
    expect(text(tree, `${TESTS}/reporting/XrayLinkedTest.java`)).toContain('@XrayTest(key = "DEMO-1")');
    expect(text(tree, 'pom.xml')).not.toContain('xray-maven-plugin');
    const workflow = text(tree, WORKFLOW);
    expect(workflow).not.toContain('xray-maven-plugin');
    expect(workflow).toContain('https://xray.cloud.getxray.app/api/v2/import/execution/junit?projectKey=$XRAY_PROJECT_KEY');
    expect(workflow).toContain("if: always() && github.event_name != 'pull_request' && env.HAS_XRAY == 'true'");
    expect(workflow).toContain("HAS_XRAY: ${{ secrets.XRAY_CLIENT_ID != '' && secrets.XRAY_CLIENT_SECRET != '' }}");
    expect(() => parseYaml(workflow)).not.toThrow();
  });
});

describe('Upload-only test management systems', () => {
  it('add no artifacts and no templates, only README commands and guarded workflow steps', () => {
    const plain = treeOf(CI);
    for (const [id, guard, marker] of [
      ['zephyr-scale', "if: always() && github.event_name != 'pull_request' && env.HAS_ZEPHYR_TOKEN == 'true'", 'api.zephyrscale.smartbear.com/v2/automations/executions/junit'],
      ['testrail', "if: always() && github.event_name != 'pull_request' && env.HAS_TESTRAIL_API_KEY == 'true'", 'pip install trcli==1.16.0'],
      ['allure-testops', "if: env.HAS_ALLURE_TOKEN == 'true'", 'allurectl/releases/download/2.24.3/allurectl_linux_amd64'],
    ] as const) {
      const r = resolved({ tms: [id] }).options.find((o) => o.option.id === id);
      expect(r?.variant.artifacts, id).toEqual([]);
      const tree = treeOf({ tms: [id], ...CI });
      expect(text(tree, 'pom.xml'), id).toBe(text(plain, 'pom.xml'));
      expect(text(tree, 'README.md'), id).toContain('## Test management');
      const workflow = text(tree, WORKFLOW);
      expect(workflow, id).toContain(guard);
      expect(workflow, id).toContain(marker);
      const parsed = parseYaml(workflow) as { jobs: Record<string, { steps: { run?: string }[] }> };
      const runs = Object.values(parsed.jobs).flatMap((job) => job.steps.map((s) => s.run ?? ''));
      expect(runs.filter((run) => run.includes('./mvnw -B test')), id).toHaveLength(1);
    }
  });

  it('Allure TestOps requires Allure Report, and runs the tests under allurectl watch only with the token', () => {
    const state = stateOf({ reports: [] }, 'allure-testops');
    if (state?.state !== 'disabled') throw new Error(`expected disabled, got ${state?.state}`);
    expect(state.reasons.some((r) => r.fixStep === 'reports')).toBe(true);
    const workflow = text(treeOf({ tms: ['allure-testops'], ...CI }), WORKFLOW);
    expect(workflow).toContain("run: ${{ env.HAS_ALLURE_TOKEN == 'true' && 'allurectl watch -- ' || '' }}./mvnw -B test");
    // The binary is checked against the pinned SHA-256 before it is made executable (FU-3).
    expect(workflow).toMatch(
      /allurectl_linux_amd64\n(?: {10}#.*\n)+ {10}echo "1e357ea587a0c51327eae6a15ba64be5a26eaaebbbae805a9158bf806ff86461 {2}\$RUNNER_TEMP\/allurectl\/allurectl" \| sha256sum -c -\n {10}chmod \+x /,
    );
    expect(workflow).toContain('          set -euo pipefail\n          mkdir -p "$RUNNER_TEMP/allurectl"');
  });

  it('each secret reaches only the steps that use it, not the job (FU-4)', () => {
    for (const [id, steps] of [
      ['qase', { QASE_TESTOPS_API_TOKEN: 'Run the ${{ env.SUITE }} suite' }],
      ['allure-testops', { ALLURE_TOKEN: 'Run the ${{ env.SUITE }} suite' }],
      ['xray', { XRAY_CLIENT_ID: 'Import the results into Xray', XRAY_CLIENT_SECRET: 'Import the results into Xray' }],
      ['zephyr-scale', { ZEPHYR_TOKEN: 'Send the results to Zephyr Scale' }],
      ['testrail', { TESTRAIL_API_KEY: 'Send the results to TestRail' }],
    ] as const) {
      type Job = { env?: Record<string, string>; steps: { name?: string; env?: Record<string, string> }[] };
      const job = (parseYaml(text(treeOf({ runner: ['junit6'], tms: [id], ...CI }), WORKFLOW)) as { jobs: Record<string, Job> }).jobs['tests']!;
      for (const value of Object.values(job.env ?? {})) expect(value, id).not.toMatch(/secrets\.\w+ }}/);
      const holders = Object.fromEntries(
        job.steps.flatMap((s) => Object.values(s.env ?? {}).flatMap((v) => [...v.matchAll(/secrets\.(\w+)/g)].map((m) => [m[1]!, s.name]))),
      );
      expect(holders, id).toEqual(steps);
    }
  });

  it('a multi-module project gets the same workflow steps', () => {
    const workflow = text(treeOf({ tms: ['zephyr-scale'], ...CI }, 'multi'), WORKFLOW);
    expect(workflow).toContain("find . -path '*/target/surefire-reports/TEST-*.xml'");
    expect(() => parseYaml(workflow)).not.toThrow();
  });
});
