import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, resolve, validateCatalog, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo } from '@fb/engine';
import { generate } from '@fb/generator';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { fsTemplateSource } from '../src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';

const REPO = join(import.meta.dirname, '..', '..', '..');
const TS_DIR = join(REPO, 'catalog', 'typescript');
const JAVA_DIR = join(REPO, 'catalog', 'java');
const COMBOS = join(REPO, 'harness', 'combos');
const PROJECT = readCombo(join(COMBOS, 'ts-defaults-node24-single.json')).selection.project as ProjectInfo;

/**
 * The steps of ruling R-T11, the package manager and browsers of plan 7b, the protocols of plan 7c2, the databases of
 * plan 7d, the hardware of plan 7f1b, the nonfunctional step of plan 7f2 and the infrastructure step of plan 7h, in
 * wizard order.
 */
const TS_STEPS = [
  'build', 'buildtool', 'runner', 'web', 'browsers', 'api', 'protocols', 'db', 'hardware', 'assertions', 'data', 'config',
  'logging', 'reports', 'utilities', 'tms', 'nonfunctional', 'patterns', 'quality', 'vcs', 'ci', 'infrastructure', 'learning',
];
/** Options whose feature is part of Playwright Test or of a non-npm service, and the package managers: no npm packages of their own. */
const WITHOUT_PACKAGES = new Set([
  'playwright-web', 'playwright-request', 'fetch', 'playwright-websocket',
  'github', 'gitlab', 'bitbucket', 'azure-repos',
  'github-actions', 'gitlab-ci', 'jenkins', 'azure-pipelines', 'circleci', 'teamcity', 'bitbucket-pipelines',
  'tutorial-en', 'tutorial-uk',
  // Run through Corepack from the packageManager field of package.json (plan 7b), not installed as a package.
  'pnpm', 'yarn',
  // The Playwright-style test API of Vitest and Jest projects (plan 7g): templates only.
  'test-adapter',
  // Playwright downloads its browsers (or runs the installed Edge); the option only adds a project (plan 7b).
  'chrome', 'edge', 'firefox', 'webkit',
  // node:sqlite is part of Node.js (plan 7d).
  'sqlite',
  // JSON.parse and node:fs read JSON test data (plan 7e1).
  'data-json',
  // allurectl in the CI streams allure-results/ to Allure TestOps; nothing is installed in the project (plan 7e3).
  'allure-testops',
  // Playwright's JUnit reporter writes the report; the CI step sends it with curl or trcli (plan 7e4).
  'xray', 'zephyr-scale', 'testrail',
  // Markdown files and plain TypeScript generated into the project (plan 7f1a).
  'adr', 'agents-md', 'object-mother', 'page-fixtures',
  // SCPI over a raw TCP socket with node:net (plan 7f1b).
  'scpi-socket',
  // Config files for GitHub Dependabot and the Renovate app; the Gitleaks binary runs in the pre-commit hook and the
  // CI job, not from npm (plan 7f1d1).
  'dependabot', 'renovate', 'gitleaks',
  // Rule sets of the typescript-eslint package that the eslint option installs (plan 7f1d2).
  'eslint-strict',
  // Playwright Test's toHaveScreenshot, the ZAP Docker image and the package manager's own audit (plan 7f2).
  'playwright-visual', 'zap', 'dependency-audit',
  // Plan 7h: container files, a globally installed saucectl, a CDP endpoint, and the fetch-based OIDC client.
  'docker', 'podman', 'sauce-labs-web', 'testmu-ai-web',
  'auth-client', 'auth0', 'okta', 'entra-id', 'generic-oidc',
]);
/** Options pinned to an exact pre-release on purpose (R-T108: Drizzle 1.0 release candidate). */
const PRERELEASE_PINS = new Set(['drizzle']);

let ts: Catalog;
let java: Catalog;
beforeAll(async () => {
  ts = await loadCatalogFromDir(TS_DIR);
  java = await loadCatalogFromDir(JAVA_DIR);
});

describe('TypeScript catalog (plan 7a Task 2)', () => {
  it('pins the Playwright of axe, of the screenshot image and of every Playwright option to the Playwright Test version (plan 7f2)', () => {
    const option = (id: string) => ts.options.find((o) => o.id === id)!;
    const runner = option('playwright-test').versions[0]!.packages!.find((p) => p.name === '@playwright/test')!.version;
    expect(option('axe-playwright').versions[0]!.packages!.find((p) => p.name === 'playwright-core')!.version).toBe(runner);
    // The Docker image of the CI screenshot comparison (mcr.microsoft.com/playwright:v<version>-noble).
    expect(option('playwright-visual').versions[0]!.version).toBe(runner);
    // The displayed version of the options that are part of Playwright Test (the server image and run-server too).
    for (const id of ['playwright-test', 'playwright-web', 'playwright-request', 'playwright-server']) {
      expect(option(id).versions[0]!.version, id).toBe(runner);
    }
  });

  it('has the same JSON Schemas as the Java catalog, byte for byte', () => {
    const names = (dir: string) => readdirSync(join(dir, 'schema')).sort();
    expect(names(TS_DIR)).toEqual(names(JAVA_DIR));
    for (const name of names(JAVA_DIR)) {
      expect(readFileSync(join(TS_DIR, 'schema', name)).equals(readFileSync(join(JAVA_DIR, 'schema', name))), name).toBe(true);
    }
  });

  it('is a TypeScript catalog, single or multi-module, listed after Java', async () => {
    expect(ts.language).toBe('typescript');
    expect(ts.title).toEqual({ en: 'TypeScript', uk: 'TypeScript' });
    expect(ts.structures).toEqual(['single', 'multi']);
    const java = await loadCatalogFromDir(JAVA_DIR);
    expect(java.order).toBeLessThan(ts.order!);
  });

  it('validates against its schemas with no issue', async () => {
    expect(validateCatalog(ts, await loadSchemas(TS_DIR))).toEqual([]);
  });

  it('has the steps of R-T11 in order, with the Java select and required rules for the same ids', async () => {
    expect(ts.steps.map((s) => s.id)).toEqual(TS_STEPS);
    expect(ts.steps.map((s) => s.order)).toEqual(TS_STEPS.map((_, i) => i + 1));
    const java = await loadCatalogFromDir(JAVA_DIR);
    for (const step of ts.steps) {
      const twin = java.steps.find((s) => s.id === step.id)!;
      expect({ select: step.select, required: step.required }, step.id).toEqual({ select: twin.select, required: twin.required });
      expect(step.learn?.en, step.id).not.toMatch(/Maven|JDK|pom\.xml/);
    }
  });

  it('gives every option en/uk texts, artifacts: [] and exact npm package versions', () => {
    expect(ts.options.length).toBeGreaterThan(0);
    for (const option of ts.options) {
      for (const text of [option.summary, option.details]) {
        expect(text.en.trim(), option.id).not.toBe('');
        expect(text.uk.trim(), option.id).not.toBe('');
        expect(text.uk, option.id).toMatch(/[Ѐ-ӿ]/);
        expect(text.uk, option.id).not.toContain('???');
      }
      expect(option.verifiedAt! >= '2026-12-12', option.id).toBe(true);
      for (const variant of option.versions) {
        expect(variant.artifacts, option.id).toEqual([]);
        const packages = variant.packages ?? [];
        if (WITHOUT_PACKAGES.has(option.id)) {
          expect(packages, option.id).toEqual([]);
          continue;
        }
        expect(packages.length, option.id).toBeGreaterThan(0);
        for (const p of packages) {
          const exact = PRERELEASE_PINS.has(option.id) ? /^\d+\.\d+\.\d+-[0-9A-Za-z.]+$/ : /^\d+\.\d+\.\d+$/;
          expect(p.version, `${option.id} ${p.name}`).toMatch(exact);
          expect(option.sourceUrls, `${option.id} ${p.name}`).toContain(`https://www.npmjs.com/package/${p.name}`);
        }
      }
    }
  });

  it('resolves ts-defaults-node24-single as TypeScript on Node.js 24', () => {
    const { selection } = readCombo(join(COMBOS, 'ts-defaults-node24-single.json'));
    const effective = applyRequiredDefaults(ts, selection);
    expect(validateSelection(ts, effective)).toEqual([]);
    const resolved = resolve(ts, effective);
    expect(resolved.language).toBe('typescript');
    expect(resolved.runtimeVersion).toBe(24);
  });

  it('has the starters of plan 7i1a and the web starters of the starters parity in order, each equal to its harness combo and valid', () => {
    const starters = ts.starters ?? [];
    expect(starters.map((s) => s.id)).toEqual(['web-api', 'api-only', 'minimal', 'api-db', 'hardware-qat', 'protocols', 'web-nonfunctional', 'web-infrastructure']);
    expect(starters.map((s) => s.order)).toEqual(starters.map((_, i) => i));
    for (const starter of starters) {
      expect(starter.harnessCombo, starter.id).toBe(`ts-starter-${starter.id}-${starter.structure}`);
      expect(starter.title, starter.id).toEqual(java.starters!.find((s) => s.id === starter.id)!.title);
      const combo = JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
      expect(combo.language, starter.id).toBe('typescript');
      expect({ structure: starter.structure, choices: starter.choices }, starter.id).toEqual({ structure: combo.structure, choices: combo.choices });
      // Every step is listed, so applying a starter never falls back to the step defaults.
      expect(Object.keys(starter.choices).sort(), starter.id).toEqual([...TS_STEPS].sort());
      expect(validateSelection(ts, { language: 'typescript', project: combo.project, structure: starter.structure, choices: starter.choices }), starter.id).toEqual([]);
      expect(`${starter.title.uk} ${starter.summary.uk}`, starter.id).toMatch(/[Ѐ-ӿ]/);
      expect(`${starter.title.uk} ${starter.summary.uk}`, starter.id).not.toMatch(/\?\?/);
    }
  });

  it('starters choose active options, auto-include none deprecated and name the licence of every restrictive option they ship', () => {
    for (const starter of ts.starters ?? []) {
      const combo = JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
      // Over the resolved selection: an auto-included option ships with the project too.
      const resolved = resolve(ts, { language: 'typescript', project: combo.project, structure: starter.structure, choices: starter.choices });
      for (const { option, auto } of resolved.options) {
        // Auto-included helpers may be hidden; none may be deprecated.
        if (auto) expect(option.status, `${starter.id} ${option.id}`).not.toBe('deprecated');
        else expect(option.status, `${starter.id} ${option.id}`).toBe('active');
        if (option.license.restrictive !== true) continue;
        expect(starter.summary.en, `${starter.id} ${option.id}`).toContain(option.license.spdx);
        expect(starter.summary.uk, `${starter.id} ${option.id}`).toContain(option.license.spdx);
      }
    }
  });

  it('starters name only scripts their project has and warn of every licence the catalog has not verified (review F8)', () => {
    // A whole script name, more than one colon included (QA QT-2), without the punctuation after it.
    const SCRIPT_NAME = /(?<![\w@./-])(?:test|perf|security):[a-z0-9:-]*[a-z0-9]/g;
    expect('test:visual:ci, perf:gatling: and (security:zap).'.match(SCRIPT_NAME)).toEqual(['test:visual:ci', 'perf:gatling', 'security:zap']);
    const templates = fsTemplateSource(join(REPO, 'templates', 'typescript'));
    const named = new Set<string>();
    for (const starter of ts.starters ?? []) {
      const combo = JSON.parse(readFileSync(join(COMBOS, `${starter.harnessCombo}.json`), 'utf8'));
      const resolved = resolve(ts, { language: 'typescript', project: combo.project, structure: starter.structure, choices: starter.choices });
      const tree = generate(resolved, templates, { generatorVersion: '0.1.0' });
      // Every package.json: the root one and, in a multi-package project, those of the packages.
      const scripts = [...tree]
        .filter(([path]) => path === 'package.json' || path.endsWith('/package.json'))
        .flatMap(([, file]) => {
          const content = typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
          return Object.keys((JSON.parse(content) as { scripts?: Record<string, string> }).scripts ?? {});
        });
      expect(scripts.length, starter.id).toBeGreaterThan(0);
      for (const summary of [starter.summary.en, starter.summary.uk]) {
        for (const [script] of summary.matchAll(SCRIPT_NAME)) {
          named.add(script);
          expect(scripts, `${starter.id} names ${script}`).toContain(script);
        }
      }
      for (const { option } of resolved.options) {
        if (!option.details?.en.includes('NOT VERIFIED')) continue;
        expect(starter.summary.en, `${starter.id} ${option.id}`).toContain('NOT VERIFIED');
        expect(starter.summary.uk, `${starter.id} ${option.id}`).toContain('НЕ ПЕРЕВІРЕНО');
      }
    }
    // The pattern still finds the runs the web starters name.
    expect([...named].sort()).toEqual(expect.arrayContaining(['perf:gatling', 'test:a11y', 'test:docker', 'test:visual']));
  });

  it('has the fourteen domain presets of plan 7i1b in the Java order, each equal to its harness combo and valid', () => {
    const presets = ts.presets ?? [];
    expect(presets.map((p) => p.id)).toEqual(java.presets!.map((p) => p.id));
    for (const preset of presets) {
      expect(preset.harnessCombo, preset.id).toBe(`ts-preset-${preset.id}-single`);
      const combo = JSON.parse(readFileSync(join(COMBOS, `${preset.harnessCombo}.json`), 'utf8'));
      expect([combo.language, combo.structure, combo.preset], preset.id).toEqual(['typescript', 'single', preset.id]);
      const base = defaultSelection(ts, combo.project);
      const start = applyRequiredDefaults(ts, { ...base, language: 'typescript', structure: 'single', choices: { ...base.choices } });
      expect(applyPreset(ts, start, preset.id).selection.choices, preset.id).toEqual(combo.choices);
      expect(validateSelection(ts, { language: 'typescript', project: combo.project, structure: 'single', choices: combo.choices, preset: preset.id }), preset.id).toEqual([]);
      const uk = [preset.title.uk, preset.summary.uk, ...preset.notes.map((n) => n.uk), ...preset.recommends.map((r) => r.reason.uk)].join(' ');
      expect(uk, preset.id).toMatch(/[Ѐ-ӿ]/);
      expect(uk, preset.id).not.toMatch(/\?\?/);
      // Java-only tools are named only where no Node.js equivalent exists (EU DSS, the HL7 FHIR Validator).
      const en = [preset.summary.en, ...preset.notes.map((n) => n.en), ...preset.recommends.map((r) => r.reason.en)].join(' ');
      expect(en.replace(/\([^)]*\bJava\b[^)]*\)/g, ''), preset.id).not.toMatch(/\b(Java|JVM|JUnit|REST Assured|Awaitility|Gatling)\b/);
    }
  });

  // R-YR1: the exact recommendations, in the Java order (Java roles mapped to TypeScript options, R-T196).
  it('recommends the accessibility, security, load and visual checks of the Java presets', () => {
    const RECOMMENDS: Record<string, string[]> = {
      medical: ['fhir-kit-client', 'faker', 'axe-playwright', 'zap', 'dependency-audit', 'xray', 'testrail', 'hashicorp-vault'],
      'health-fitness': ['playwright-request', 'faker', 'axe-playwright'],
      finance: ['jose', 'playwright-request', 'dependency-audit', 'zap', 'hashicorp-vault'],
      insurance: ['data-excel', 'data-csv', 'pdfjs-dist', 'soap', 'playwright-request', 'faker'],
      automotive: ['mqtt', 'kafka', 'playwright-request'],
      'sport-betting': ['ws', 'kafka', 'k6', 'playwright-request'],
      ecommerce: ['axe-playwright', 'k6', 'playwright-visual', 'faker', 'mailpit', 'playwright-request'],
      telecom: ['grpc-js', 'protobufjs', 'kafka', 'net-snmp', 'k6', 'playwright-request'],
      logistics: ['playwright-request', 'kafka', 'rabbitmq', 'mqtt', 'data-csv'],
      edtech: ['axe-playwright', 'k6', 'playwright-request', 'jose', 'playwright-visual'],
      government: ['axe-playwright', 'zap', 'dependency-audit', 'pdfjs-dist', 'soap', 'jose', 'faker', 'playwright-request'],
      media: ['streaming-manifests', 'k6', 'playwright-visual', 'firefox', 'webkit', 'axe-playwright', 'playwright-request'],
      gaming: ['ws', 'grpc-js', 'protobufjs', 'k6', 'kafka', 'jose', 'faker', 'playwright-request'],
      travel: ['soap', 'pact', 'mailpit', 'pdfjs-dist', 'k6', 'axe-playwright', 'faker', 'playwright-request'],
    };
    expect(Object.fromEntries(ts.presets!.map((p) => [p.id, p.recommends.map((r) => r.option)]))).toEqual(RECOMMENDS);

    // The same non-functional and secrets roles as Java, preset by preset.
    const ROLES: Record<string, string> = {
      'axe-playwright': 'axe-playwright',
      zap: 'zap',
      'dependency-check': 'dependency-audit',
      gatling: 'k6',
      'visual-comparator': 'playwright-visual',
      'hashicorp-vault': 'hashicorp-vault',
    };
    for (const preset of ts.presets!) {
      const twin = java.presets!.find((p) => p.id === preset.id)!;
      const expected = twin.recommends.flatMap((r) => ROLES[r.option] ?? []);
      const own = preset.recommends.map((r) => r.option).filter((id) => Object.values(ROLES).includes(id));
      expect(own, preset.id).toEqual(expected);
    }
  });

  it('shows Vault but does not pre-select it, and adds no second load tool next to Gatling JS or Artillery', () => {
    const start = applyRequiredDefaults(ts, defaultSelection(ts, PROJECT));
    for (const id of ['medical', 'finance']) {
      expect(applyPreset(ts, start, id).skipped, id).toContainEqual({ option: 'hashicorp-vault', why: 'restrictive' });
    }
    const loadPresets = ts.presets!.filter((p) => p.recommends.some((r) => r.option === 'k6')).map((p) => p.id);
    expect(loadPresets).toHaveLength(7);
    for (const tool of ['gatling-js', 'artillery']) {
      const own = { ...start, choices: { ...start.choices, nonfunctional: [tool] } };
      for (const id of loadPresets) {
        expect(applyPreset(ts, own, id).skipped, `${tool} + ${id}`).toContainEqual({ option: 'k6', why: 'role-filled' });
      }
    }
  });

  it('every preset keeps every starter valid, without a check that needs an unselected web engine', () => {
    for (const starter of ts.starters!) {
      const own = { ...defaultSelection(ts, PROJECT), language: ts.language, structure: starter.structure, choices: starter.choices };
      for (const preset of ts.presets!) {
        const where = `${starter.id} + ${preset.id}`;
        const { selection } = applyPreset(ts, own, preset.id);
        expect(validateSelection(ts, selection), where).toEqual([]);
        if (!(selection.choices['web'] ?? []).includes('playwright-web')) {
          expect(selection.choices['nonfunctional'] ?? [], where).not.toContain('axe-playwright');
          expect(selection.choices['nonfunctional'] ?? [], where).not.toContain('playwright-visual');
        }
      }
    }
  });

  it('pins one @types/node per Node.js major', () => {
    const typesNode = (id: string) => ts.options.find((o) => o.id === id)!.versions[0]!.packages!.find((p) => p.name === '@types/node')!.version;
    expect(typesNode('node-22')).toMatch(/^22\./);
    expect(typesNode('node-24')).toMatch(/^24\./);
    expect(typesNode('node-26')).toMatch(/^26\./);
  });
});
