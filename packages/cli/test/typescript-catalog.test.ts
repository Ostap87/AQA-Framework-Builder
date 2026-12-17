import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, resolve, validateCatalog, validateSelection } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { readCombo } from '../../../harness/combo.mjs';

const REPO = join(import.meta.dirname, '..', '..', '..');
const TS_DIR = join(REPO, 'catalog', 'typescript');
const JAVA_DIR = join(REPO, 'catalog', 'java');
const COMBOS = join(REPO, 'harness', 'combos');

/** The steps of ruling R-T11, the package manager and browsers of plan 7b, the protocols of plan 7c2 and the databases of plan 7d, in wizard order. */
const TS_STEPS = ['build', 'buildtool', 'runner', 'web', 'browsers', 'api', 'protocols', 'db', 'assertions', 'data', 'config', 'logging', 'reports', 'nonfunctional', 'quality', 'vcs', 'ci', 'infrastructure', 'learning'];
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
  // Playwright Test's toHaveScreenshot, the ZAP Docker image and the package manager's own audit (plan 7f2).
  'playwright-visual', 'zap', 'dependency-audit',
  // Plan 7h: container files, a globally installed saucectl, a CDP endpoint, and the fetch-based OIDC client.
  'docker', 'podman', 'sauce-labs-web', 'testmu-ai-web',
  'auth-client', 'auth0', 'okta', 'entra-id', 'generic-oidc',
]);
/** Options pinned to an exact pre-release on purpose (R-T108: Drizzle 1.0 release candidate). */
const PRERELEASE_PINS = new Set(['drizzle']);

let ts: Catalog;
beforeAll(async () => {
  ts = await loadCatalogFromDir(TS_DIR);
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

  it('pins one @types/node per Node.js major', () => {
    const typesNode = (id: string) => ts.options.find((o) => o.id === id)!.versions[0]!.packages!.find((p) => p.name === '@types/node')!.version;
    expect(typesNode('node-22')).toMatch(/^22\./);
    expect(typesNode('node-24')).toMatch(/^24\./);
    expect(typesNode('node-26')).toMatch(/^26\./);
  });
});
