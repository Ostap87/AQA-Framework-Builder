import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { gradleArgs, gradleCommands } from '../src/commands.ts';
import { accessor, catalogAlias } from '../src/gradle.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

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

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, buildtool: ['gradle'], ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : Buffer.from(file.content).toString('utf8');
};

describe('gradleCommands', () => {
  it('translates Maven Wrapper calls to Gradle Wrapper calls', () => {
    expect(gradleCommands('./mvnw -B test -Psmoke -Denv=dev')).toBe('./gradlew test -Psmoke -Denv=dev');
    expect(gradleCommands('.\\mvnw.cmd verify -DskipTests')).toBe('.\\gradlew.bat check -x test');
    expect(gradleCommands('run `mvnw spotless:apply` first')).toBe('run `gradlew spotlessApply` first');
    expect(gradleCommands('./mvnw -B test -Denv=${{ matrix.env }} -Psmoke')).toBe('./gradlew test -Denv=${{ matrix.env }} -Psmoke');
  });

  it('runs one test class of one module', () => {
    expect(
      gradleCommands('./mvnw test -pl tests/ui-tests -am -Dtest=MyFirstTest -Dsurefire.failIfNoSpecifiedTests=false -Denv=dev'),
    ).toBe('./gradlew :ui-tests:test --tests MyFirstTest -Denv=dev');
    expect(gradleCommands('.\\mvnw.cmd test -Dtest=MyFirstTest "-Dsurefire.failIfNoSpecifiedTests=false" -Denv=dev')).toBe(
      '.\\gradlew.bat test --tests MyFirstTest -Denv=dev',
    );
  });

  it('builds the Allure report with the Allure command line', () => {
    expect(gradleCommands('./mvnw allure:serve')).toBe('allure serve target/allure-results');
    expect(gradleCommands('./mvnw allure:report')).toBe('allure generate target/allure-results -o target/allure-report --clean');
  });

  it('translates the wording around the commands', () => {
    expect(gradleCommands('The Maven Wrapper downloads Maven on the first run.')).toBe(
      'The Gradle Wrapper downloads Gradle on the first run.',
    );
    expect(gradleCommands('Java 21 LTS, built with Maven and the Maven Wrapper.')).toBe(
      'Java 21 LTS, built with Gradle and the Gradle Wrapper.',
    );
    expect(gradleCommands('Java 21 LTS зі збиранням через Maven і Maven Wrapper.')).toBe(
      'Java 21 LTS зі збиранням через Gradle і Gradle Wrapper.',
    );
    expect(gradleCommands('      cache: maven\n')).toBe('      cache: gradle\n');
    expect(gradleCommands('the Surefire reports of every module')).toBe('the JUnit XML reports of every module');
  });
});

describe('gradleArgs', () => {
  it('maps Maven arguments to Gradle arguments', () => {
    expect(gradleArgs(['-B', 'verify', '-DskipTests'])).toEqual(['check', '-x', 'test']);
    expect(gradleArgs(['-B', 'test', '-Psmoke', '-Denv=dev'])).toEqual(['test', '-Psmoke', '-Denv=dev']);
  });
});

describe('version catalog aliases', () => {
  it('makes valid aliases from artifact names', () => {
    expect(catalogAlias('selenium-java')).toBe('selenium-java');
    expect(catalogAlias('log4j-slf4j2-impl')).toBe('log4j-slf4j2-impl');
    expect(catalogAlias('jakarta.xml.bind-api')).toBe('jakarta-xml-bind-api');
    expect(catalogAlias('selenium-4')).toBe('selenium4');
    expect(catalogAlias('4x')).toBe('v4x');
    expect(catalogAlias('versions-maven')).toBe('lib-versions-maven');
    expect(catalogAlias('versions-maven', false)).toBe('versions-maven');
    expect(catalogAlias('class-graph')).toBe('classx-graph');
  });

  it('escapes Kotlin keywords and uses asProvider() for an alias that is also a group', () => {
    expect(accessor('libs', 'kotlin-in-test', ['kotlin-in-test'])).toBe('libs.kotlin.`in`.test');
    expect(accessor('libs', 'rest-assured', ['rest-assured', 'rest-assured-json'])).toBe('libs.rest.assured.asProvider()');
  });
});

describe('generate with Gradle', () => {
  it('writes the Gradle build and wrapper instead of the Maven ones', () => {
    const tree = treeOf();
    for (const path of ['pom.xml', 'mvnw', 'mvnw.cmd', '.mvn/wrapper/maven-wrapper.properties']) expect(tree.has(path), path).toBe(false);
    for (const path of ['settings.gradle.kts', 'build.gradle.kts', 'gradle/libs.versions.toml', 'gradlew.bat']) expect(tree.has(path), path).toBe(true);
    expect(tree.get('gradlew')?.mode).toBe(0o755);
    const properties = text(tree, 'gradle/wrapper/gradle-wrapper.properties');
    expect(properties).toContain('distributionUrl=https\\://services.gradle.org/distributions/gradle-9.9.4-bin.zip');
    expect(properties).toContain('distributionSha256Sum=b2e9488498a2495d12f499d55c9a16fc48b1961ef051d384e13276e333de9f9b');
    const jar = tree.get('gradle/wrapper/gradle-wrapper.jar')?.content;
    expect(jar).toBeInstanceOf(Uint8Array);
    expect(createHash('sha256').update(jar as Uint8Array).digest('hex')).toBe(
      '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8',
    );
  });

  it('keeps the suites and environments of the Maven commands in the README', () => {
    const readme = text(treeOf(), 'README.md');
    expect(readme).toContain('./gradlew test -Psmoke -Denv=dev');
    expect(readme).toContain('.\\gradlew.bat test -Psmoke -Denv=dev');
    expect(readme).not.toMatch(/mvnw|pom\.xml/);
  });

  it('selects the smoke tag on the JUnit Platform and the smoke group with TestNG', () => {
    expect(text(treeOf(), 'build.gradle.kts')).toContain('if (project.hasProperty("smoke")) includeTags("smoke")');
    const testng = text(treeOf({ runner: ['testng'] }), 'build.gradle.kts');
    expect(testng).toContain('useTestNG {');
    expect(testng).toContain('includeGroups("smoke")');
  });

  it('includes every jar module as a project in a multi-module build', () => {
    const tree = treeOf({}, 'multi');
    const settings = text(tree, 'settings.gradle.kts');
    expect(settings).toContain('include(":framework-core")');
    expect(settings).toContain('project(":framework-core").projectDir = file("framework/framework-core")');
    expect(tree.has('framework/framework-core/build.gradle.kts')).toBe(true);
    expect(tree.has('framework/framework-core/pom.xml')).toBe(false);
  });

  it('puts the versioned Gradle plugins of the chosen options in the version catalog', () => {
    const tree = treeOf({ quality: ['spotless', 'checkstyle'] });
    expect(text(tree, 'gradle/libs.versions.toml')).toContain('spotless = { id = "com.diffplug.spotless", version = "8.12.0" }');
    const build = text(tree, 'build.gradle.kts');
    expect(build).toContain('alias(libs.plugins.spotless)');
    expect(build).toMatch(/^ {4}checkstyle$/m);
    expect(text(tree, 'README.md')).toContain('8.12.0');
  });

  it('caches Gradle, not Maven, in the GitHub Actions workflow', () => {
    const tree = treeOf({ ci: ['github-actions'] });
    const workflows = [...tree.keys()].filter((path) => path.startsWith('.github/workflows/'));
    expect(workflows.length).toBeGreaterThan(0);
    for (const path of workflows) {
      const workflow = text(tree, path);
      expect(workflow, path).not.toMatch(/mvnw|cache: maven/);
    }
  });

  it('builds every option of the catalog with Gradle', () => {
    for (const option of catalog.options) {
      const conflicts = (option.constraints ?? []).filter((c) => c.type === 'conflictsWith').flatMap((c) => c.options);
      expect(conflicts, option.id).not.toContain('gradle');
    }
    const issues = validateSelection(catalog, selectionOf({ nonfunctional: ['gatling'] }));
    expect(issues.filter((issue) => issue.code === 'SELECTED_DISABLED')).toEqual([]);
  });

  it('applies a plugin to the root project, to every module or to the tests modules of its option', () => {
    const tree = treeOf(
      { protocols: ['grpc-java', 'protobuf-java'], quality: ['sonar', 'spotless'], ci: ['github-actions'] },
      'multi',
    );
    const root = text(tree, 'build.gradle.kts');
    expect(root).toMatch(/^ {4}alias\(libs\.plugins\.sonarqube\)$/m);
    expect(root).toMatch(/^ {4}alias\(libs\.plugins\.protobuf\) apply false$/m);
    expect(root).toMatch(/^ {4}alias\(libs\.plugins\.spotless\) apply false$/m);
    expect(root).toContain('apply(plugin = "com.diffplug.spotless")');
    expect(root).not.toContain('apply(plugin = "org.sonarqube")');
    expect(root).not.toContain('apply(plugin = "com.google.protobuf")');
    expect(text(tree, 'tests/protocols-tests/build.gradle.kts')).toMatch(/^ {4}alias\(libs\.plugins\.protobuf\)$/m);
    for (const path of ['tests/api-tests/build.gradle.kts', 'framework/framework-protocols/build.gradle.kts']) {
      expect(text(tree, path), path).not.toContain('libs.plugins.protobuf');
    }
  });

  it('keeps the classes generated from Protobuf and Avro out of the Spotless check, as Maven does (plan 3m)', () => {
    const exclude = 'targetExclude(fileTree(layout.buildDirectory))';
    for (const protocols of [['grpc-java', 'protobuf-java'], ['avro']]) {
      const root = text(treeOf({ protocols, quality: ['spotless'] }, 'multi'), 'build.gradle.kts');
      expect(root, protocols.join()).toContain(exclude);
      expect(root.indexOf(exclude), protocols.join()).toBeGreaterThan(root.indexOf('endWithNewline()'));
    }
    expect(text(treeOf({ quality: ['spotless'] }), 'build.gradle.kts')).not.toContain('targetExclude');
  });

  it('puts root project code after the plugins and build tools on the build script classpath', () => {
    const build = text(treeOf({ protocols: ['avro'] }), 'build.gradle.kts');
    expect(build).toMatch(/^buildscript \{\n {4}repositories \{\n {8}mavenCentral\(\)\n {4}\}\n {4}dependencies \{\n(?: {8}\/\/.*\n)* {8}classpath\("org\.apache\.avro:avro-compiler:[^"]+"\)\n {4}\}\n\}\n\nplugins \{/);
    const security = text(treeOf({ nonfunctional: ['dependency-check'] }, 'multi'), 'build.gradle.kts');
    expect(security.indexOf('dependencyCheck {')).toBeGreaterThan(security.indexOf('subprojects {'));
    expect(security).toMatch(/^ {4}alias\(libs\.plugins\.dependencycheck\)$/m);
  });

  it('translates the Sonar and Serenity goals to their Gradle tasks', () => {
    expect(gradleCommands('./mvnw -B verify sonar:sonar -DskipTests')).toBe('./gradlew check sonar -x test');
    expect(gradleCommands('./mvnw serenity:aggregate')).toBe('./gradlew aggregate');
  });
});
