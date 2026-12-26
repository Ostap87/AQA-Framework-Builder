import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, defaultSelection, resolve } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { generate } from '@fb/generator';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { fsTemplateSource } from '../src/fs-templates.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');

const project = {
  name: 'Demo', artifactId: 'demo', groupId: 'com.example', basePackage: 'com.example.demo', version: '0.1.0', description: 'd',
  environments: ['dev'], includeExamples: true,
};

function build(catalog: Catalog, language: 'java' | 'typescript', choices: Record<string, string[]>): (path: string) => string {
  const base = defaultSelection(catalog, project);
  const selection = applyRequiredDefaults(catalog, { ...base, language, structure: 'single', choices: { ...base.choices, ...choices } });
  const files = generate(resolve(catalog, selection), fsTemplateSource(join(REPO, 'templates', language)), { generatorVersion: '0.1.0' });
  return (path) => String(files.get(path)?.content ?? '');
}

const NONE = { reports: [], assertions: [], logging: [], testdata: [], config: [], quality: [], web: [], db: [], api: [] };
const FREEMARKER = 'org.freemarker:freemarker:2.3.35';
const BOUNCY_CASTLE = ['bcprov', 'bcpkix', 'bcutil'].map((a) => `org.bouncycastle:${a}-jdk18on:1.87`);
const NETTY = 'io.netty:netty-bom:4.1.142.Final';
const JSOUP = 'org.jsoup:jsoup:1.24.1';

/** R-J670: a transitive library with a known critical or high vulnerability gets the fixed version, only where it really arrives. */
describe('pins of vulnerable transitive libraries, Java', () => {
  let catalog: Catalog;
  beforeAll(async () => {
    catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'java'));
  });

  /** `group:artifact:version` of every entry of the root dependencyManagement. */
  const managed = (pom: string): string[] => {
    const block = /<dependencyManagement>([\s\S]*?)<\/dependencyManagement>/.exec(pom)?.[1] ?? '';
    return [...block.matchAll(/<groupId>([^<]+)<\/groupId>\s*<artifactId>([^<]+)<\/artifactId>\s*<version>([^<]+)<\/version>/g)].map(([, g, a, v]) => {
      const property = /^\$\{(.+)\}$/.exec(v!)?.[1];
      const version = property === undefined ? v : new RegExp(`<${property.replaceAll('.', '\\.')}>([^<]+)<`).exec(pom)?.[1];
      return `${g}:${a}:${version}`;
    });
  };
  const maven = (choices: Record<string, string[]>): string[] => managed(build(catalog, 'java', { ...NONE, ...choices })('pom.xml'));

  const cases: [string, Record<string, string[]>, string[]][] = [
    ['Allure 2 with REST Assured', { runner: ['junit5'], api: ['rest-assured'], reports: ['allure'] }, [FREEMARKER]],
    ['ChainTest, JUnit 5', { runner: ['junit5'], reports: ['chaintest'] }, [FREEMARKER, NETTY, 'net.minidev:json-smart:2.6.1']],
    ['ChainTest, TestNG', { runner: ['testng'], reports: ['chaintest'] }, [FREEMARKER, NETTY, 'net.minidev:json-smart:2.6.1']],
    ['ExtentReports', { runner: ['junit5'], reports: ['extentreports'] }, [FREEMARKER]],
    ['Selenium-Jupiter', { runner: ['junit6'], web: ['selenium', 'selenium-jupiter'] }, [FREEMARKER]],
    ['Pact', { runner: ['junit5'], api: ['pact'] }, [...BOUNCY_CASTLE, NETTY, 'com.google.guava:guava:33.8.0-jre']],
    ['Serenity BDD', { runner: ['junit6'], approach: ['serenity'], web: ['selenium'] }, [JSOUP]],
    ['Kafka', { runner: ['junit6'], protocols: ['kafka-clients'] }, ['org.xerial.snappy:snappy-java:1.1.10.13', 'at.yawk.lz4:lz4-java:1.11.4']],
  ];

  it.each(cases)('%s: Maven', (_, choices, pins) => {
    expect(maven(choices)).toEqual(expect.arrayContaining(pins));
  });

  it.each(cases)('%s: Gradle gets the same versions', (_, choices, pins) => {
    const file = build(catalog, 'java', { ...NONE, buildtool: ['gradle'], ...choices });
    const toml = file('gradle/libs.versions.toml');
    const script = file('build.gradle.kts');
    for (const pin of pins) {
      const [group, artifact, version] = pin.split(':');
      const line = toml.split('\n').find((l) => l.includes(`"${group}:${artifact}"`)) ?? '';
      const reference = /version\.ref = "([^"]+)"/.exec(line)?.[1];
      expect(toml, pin).toContain(`${reference} = "${version}"`);
      expect(script, pin).toContain(`libs.${line.split(' = ')[0]!.replaceAll('-', '.')}`);
    }
  });

  it('Allure without the library that brings FreeMarker has no pin', () => {
    const without: Record<string, string[]>[] = [
      { runner: ['junit5'], reports: ['allure'] },
      { runner: ['junit6'], reports: ['allure'], api: ['rest-assured'] },
      { runner: ['testng'], reports: ['allure'], api: ['rest-assured'] },
    ];
    for (const choices of without) {
      expect(maven(choices).filter((m) => m.includes('freemarker'))).toEqual([]);
    }
  });

  it.each([
    ['utilities', 'azure-sdk'],
    ['hardware', 'mqtt-hivemq'],
    ['hardware', 'opcua-milo'],
    ['db', 'lettuce'],
    ['nonfunctional', 'gatling'],
  ])('a project on the Netty 4.2 line (%s: %s) keeps that one BOM next to Pact and ChainTest', (step, id) => {
    const netty = maven({ runner: ['junit5'], api: ['pact'], reports: ['chaintest'], [step]: [id] }).filter((m) => m.startsWith('io.netty:'));
    expect(netty).toEqual(['io.netty:netty-bom:4.2.19.Final']);
  });

  it('Lettuce and Gatling import no Netty BOM on their own', () => {
    expect(maven({ runner: ['junit5'], db: ['lettuce'], nonfunctional: ['gatling'] }).filter((m) => m.startsWith('io.netty:'))).toEqual([]);
  });
});

/** R-T793: Prisma pins effect and mysql2 to vulnerable versions; the project overrides them. */
describe('pins of vulnerable transitive packages, TypeScript', () => {
  let catalog: Catalog;
  beforeAll(async () => {
    catalog = await loadCatalogFromDir(join(REPO, 'catalog', 'typescript'));
  });
  const prisma = (db: string[], buildtool?: string) =>
    build(catalog, 'typescript', { db: ['prisma', ...db], ...(buildtool === undefined ? {} : { buildtool: [buildtool] }) });

  it.each([['postgresql'], ['mysql']])('npm: overrides, driver %s', (driver) => {
    const { overrides } = JSON.parse(prisma([driver])('package.json')) as { overrides: unknown };
    expect(overrides).toEqual({ '@prisma/config': { effect: '3.22.6' }, prisma: { mysql2: '3.26.6' } });
  });

  it('pnpm: overrides in pnpm-workspace.yaml', () => {
    const yaml = prisma(['postgresql'], 'pnpm')('pnpm-workspace.yaml');
    expect(yaml).toContain("overrides:\n  '@prisma/config>effect': 3.22.6\n  'prisma>mysql2': 3.26.6\n");
  });

  it('Yarn: resolutions', () => {
    const { resolutions } = JSON.parse(prisma(['postgresql'], 'yarn')('package.json')) as { resolutions: unknown };
    expect(resolutions).toEqual({ '@prisma/config/effect': '3.22.6', 'prisma/mysql2': '3.26.6' });
  });

  it('a project without Prisma has no override', () => {
    expect(JSON.parse(build(catalog, 'typescript', { db: ['postgresql'] })('package.json'))).not.toHaveProperty('overrides');
  });
});
