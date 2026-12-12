import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyTexts, defaultSelection, resolve } from '@fb/engine';
import type { Catalog, I18n, Option, ProjectInfo, Selection, Step } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

// Plan 6c: the catalog texts (`textsWith`) a Gradle project shows in its README, ADRs and TUTORIAL.md.

const ROOT = join(import.meta.dirname, '../../..');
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

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog/java'));
  templates = fsTemplateSource(join(ROOT, 'templates/java'));
});

function selectionOf(buildtool: string, choices: Record<string, string[]>): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, choices: { ...base.choices, buildtool: buildtool === 'maven' ? [] : [buildtool], ...choices } };
}
const treeOf = (buildtool: string, choices: Record<string, string[]>): FileTree =>
  generate(resolve(catalog, selectionOf(buildtool, choices)), templates, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : Buffer.from(file.content).toString('utf8');
};
const adr = (tree: FileTree, step: string): string => {
  const path = [...tree.keys()].find((p) => new RegExp(`^docs/adr/\\d{4}-${step}\\.md$`).test(p));
  if (!path) throw new Error(`no ADR for ${step}`);
  return text(tree, path);
};
const option = (id: string): Option => catalog.options.find((o) => o.id === id)!;
const pluginVersion = (id: string, plugin: string): string =>
  option(id).versions[0]!.gradlePlugins!.find((p) => p.id === plugin)!.version!;

const CHOICES = { quality: ['sonar', 'spotless'], utilities: ['surefire-rerun'], learning: ['tutorial-en'] };

describe('Gradle texts in the generated documentation (plan 6c)', () => {
  it('shows the Gradle setup with the Gradle plugin version in the README stack table', () => {
    const readme = text(treeOf('gradle', CHOICES), 'README.md');
    const sonar = readme.split('\n').find((line) => line.startsWith('| SonarQube'))!;
    expect(sonar).toContain('SonarScanner for Gradle');
    expect(sonar).not.toContain('Maven');
    expect(sonar.endsWith(`| ${pluginVersion('sonar', 'org.sonarqube')} |`)).toBe(true);
    const retry = readme.split('\n').find((line) => line.includes('test-retry'))!;
    expect(retry).toBeDefined();
    expect(retry).not.toMatch(/Surefire/);
    expect(retry.endsWith(`| ${pluginVersion('surefire-rerun', 'org.gradle.test-retry')} |`)).toBe(true);
  });

  it('keeps the Maven texts and versions in a Maven project', () => {
    const tree = treeOf('maven', CHOICES);
    const readme = text(tree, 'README.md');
    const sonar = readme.split('\n').find((line) => line.startsWith('| SonarQube'))!;
    expect(sonar).toContain('SonarScanner for Maven');
    expect(sonar.endsWith(`| ${option('sonar').versions[0]!.version} |`)).toBe(true);
    expect(readme).toContain('| Surefire re-run of failed tests |');
    expect(adr(tree, 'quality')).toContain('SonarScanner for Maven');
  });

  it('shows the Gradle texts in the ADRs, for the chosen and for the considered options', () => {
    const quality = adr(treeOf('gradle', CHOICES), 'quality');
    expect(quality).toContain(`version ${pluginVersion('sonar', 'org.sonarqube')}`);
    expect(quality).toContain('SonarScanner for Gradle');
    expect(quality).not.toMatch(/SonarScanner for Maven|maven-plugin|pom\.xml|\bPOM\b/);
    const utilities = adr(treeOf('gradle', CHOICES), 'utilities');
    expect(utilities).not.toMatch(/rerunFailingTestsCount|Surefire/);
  });

  it('shows the Gradle texts in TUTORIAL.md and in the known caveats', () => {
    const tree = treeOf('gradle', { ...CHOICES, approach: ['cucumber'] });
    const tutorial = text(tree, 'TUTORIAL.md');
    expect(tutorial).toContain('SonarScanner for Gradle');
    expect(tutorial).not.toContain('SonarScanner for Maven');
    const caveats = text(tree, 'README.md').split('## Known caveats')[1] ?? '';
    expect(caveats).toContain('test-retry');
    expect(caveats).not.toContain('Surefire');
  });
});

// Maven-only wording that has a Gradle alternative. Each entry: what it matches, and why a Gradle text must not say it.
const MAVEN_ONLY: [RegExp, string][] = [
  [/\bmvnw\b|\bmvn\b/, 'Maven command'],
  [/pom\.xml|\bPOM\b|\bPOMs\b/, 'POM'],
  [/Surefire|surefire/, 'Surefire'],
  [/-maven-plugin|maven-[a-z-]+-plugin|Maven plugin|Maven-плагін/, 'Maven plugin'],
  [/Maven profile|профіл[а-яіїє]* Maven/, 'Maven profile'],
  [/\bMaven\b(?! Central)/, 'Maven'],
];

/**
 * Upstream facts that stay true in a Gradle project: a library's published POM, its artifact on Maven Central, or a
 * project name (`axe-core-maven-html`). Keyed by `<option or step id>.<field>`; every entry names the exact phrase.
 */
const ALLOWED: Record<string, RegExp> = {
  'jsch.licenseNote': /POM/,
  'reflections.licenseNote': /POM/,
  'serial-jserialcomm.licenseNote': /POM/,
  'cucumber.licenseNote': /POMs?/,
  'serenity.licenseNote': /POMs?/,
  'axe-selenium.summary': /axe-core-maven-html/,
  'axe-selenium.details': /axe-core-maven-html/,
  'axe-selenium.licenseNote': /axe-core-maven-html/,
  'axe-selenium.docsUrl': /axe-core-maven-html/,
  'axe-playwright.summary': /axe-core-maven-html/,
  'axe-playwright.details': /axe-core-maven-html/,
  'axe-playwright.licenseNote': /axe-core-maven-html/,
  'axe-playwright.docsUrl': /axe-core-maven-html/,
  'axe-selenide.summary': /axe-core-maven-html/,
  'axe-selenide.details': /axe-core-maven-html/,
  'axe-selenide.licenseNote': /axe-core-maven-html/,
  'axe-selenide.docsUrl': /axe-core-maven-html/,
};

/** Every text of the catalog a project shows: [where, text]. */
function texts(shown: Catalog): [string, string][] {
  const out: [string, string][] = [];
  const i18n = (where: string, value: I18n | undefined): void => {
    if (value === undefined) return;
    out.push([where, value.en], [where, value.uk]);
  };
  for (const o of shown.options as Option[]) {
    out.push([`${o.id}.name`, o.name]);
    i18n(`${o.id}.summary`, o.summary);
    i18n(`${o.id}.details`, o.details);
    i18n(`${o.id}.licenseNote`, o.license.note);
    i18n(`${o.id}.pricingNote`, o.pricing.note);
    if (o.docsUrl !== undefined) out.push([`${o.id}.docsUrl`, o.docsUrl]);
    for (const [i, c] of (o.constraints ?? []).entries()) if ('reason' in c) i18n(`${o.id}.constraint${i}`, c.reason);
  }
  for (const s of shown.steps as Step[]) {
    i18n(`${s.id}.title`, s.title);
    i18n(`${s.id}.learn`, s.learn);
    for (const g of s.groups ?? []) i18n(`${s.id}.group.${g.id}`, g.title);
  }
  return out;
}

describe('Gradle texts guard (plan 6c)', () => {
  it('no option or step text a Gradle project shows names a Maven-only tool, file or command', () => {
    const shown = applyTexts(catalog, new Set(['gradle']));
    const buildtool = new Set(catalog.options.filter((o) => o.step === 'buildtool').map((o) => o.id));
    const problems: string[] = [];
    for (const [where, value] of texts(shown)) {
      const owner = where.split('.')[0]!;
      if (owner === 'buildtool' || buildtool.has(owner)) continue;
      const allowed = ALLOWED[where];
      const scrubbed = allowed ? value.replace(new RegExp(allowed.source, 'g'), '') : value;
      for (const [pattern, what] of MAVEN_ONLY) {
        if (pattern.test(scrubbed)) problems.push(`${where}: ${what}: ${scrubbed.replace(/\s+/g, ' ').slice(0, 160)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('keeps every Maven text when Maven is the build tool', () => {
    const choices = Object.values(selectionOf('maven', CHOICES).choices).flat();
    expect(applyTexts(catalog, new Set(choices))).toBe(catalog);
  });
});
