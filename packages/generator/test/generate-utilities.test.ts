import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const ROOT = join(import.meta.dirname, '../../..');
const TEMPLATES = join(ROOT, 'templates/java');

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
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog/java'));
});

describe('a selection made before the utilities step grew (3d era)', () => {
  it('generates the same files and pom dependencies as at catalog 2026.12.6', () => {
    const combo = JSON.parse(readFileSync(join(ROOT, 'harness/combos/retry-pioneer-playwright-junit5-single.json'), 'utf8')) as {
      project: ProjectInfo;
      structure: Selection['structure'];
      choices: Selection['choices'];
    };
    const selection: Selection = { project: combo.project, structure: combo.structure, choices: combo.choices };
    const tree = generate(resolve(catalog, selection), fsSource(TEMPLATES), { generatorVersion: '0.1.0' });
    const paths = [...tree.keys()].sort();
    const pom = tree.get('pom.xml')?.content;
    if (typeof pom !== 'string') throw new Error('pom.xml missing');
    const dependencies = [...pom.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].map((m) =>
      [...m[1]!.matchAll(/<(groupId|artifactId|version|scope|type)>([^<]*)</g)].map((x) => `${x[1]}=${x[2]}`).join(' '),
    );
    expect({ paths, dependencies }).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------- Task 2: annotation processors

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

/** A project with exactly these utilities (the default Lombok is only there when asked for). */
function treeWith(
  utilities: string[],
  extra: { structure?: 'single' | 'multi'; choices?: Record<string, string[]>; project?: Partial<ProjectInfo> } = {},
): FileTree {
  const info = { ...project, ...extra.project };
  const base = defaultSelection(catalog, info);
  const selection: Selection = {
    project: info,
    structure: extra.structure ?? 'single',
    choices: { ...base.choices, ...extra.choices, utilities },
  };
  return generate(resolve(catalog, selection), fsSource(TEMPLATES), META);
}

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

/** The `<path>` entries of the root `annotationProcessorPaths`, as `artifactId version`. */
const processorPaths = (pom: string): string[] | undefined => {
  const block = /<annotationProcessorPaths>([\s\S]*?)<\/annotationProcessorPaths>/.exec(pom)?.[1];
  if (block === undefined) return undefined;
  return [...block.matchAll(/<artifactId>([^<]*)<\/artifactId>\s*<version>([^<]*)<\/version>/g)].map((m) => `${m[1]} ${m[2]}`);
};

/** The artifactIds of the direct `<dependencies>` of a pom (the section after `dependencyManagement`). */
const directArtifacts = (pom: string): string[] => {
  const after = pom.slice(pom.indexOf('</dependencyManagement>') + 1);
  const block = /<dependencies>([\s\S]*?)<\/dependencies>/.exec(after)?.[1] ?? '';
  return [...block.matchAll(/<artifactId>([^<]*)<\/artifactId>/g)].map((m) => m[1]!);
};

const managedArtifacts = (pom: string): string[] => {
  const block = /<dependencyManagement>([\s\S]*?)<\/dependencyManagement>/.exec(pom)?.[1] ?? '';
  return [...block.matchAll(/<artifactId>([^<]*)<\/artifactId>/g)].map((m) => m[1]!);
};

describe('annotation processors: pom', () => {
  it('lists lombok, the MapStruct binding 0.2.0 and the MapStruct processor in that order', () => {
    const pom = text(treeWith(['mapstruct', 'lombok']), 'pom.xml');
    expect(processorPaths(pom)).toEqual([
      'lombok ${lombok.version}',
      'lombok-mapstruct-binding 0.2.0',
      'mapstruct-processor ${mapstruct.version}',
    ]);
    expect(pom).toContain('<lombok.version>1.18.48</lombok.version>');
    expect(pom).toContain('<mapstruct.version>1.6.3</mapstruct.version>');
  });

  it('puts Manifold last: lombok, binding, mapstruct-processor, manifold-ext', () => {
    const pom = text(treeWith(['manifold', 'mapstruct', 'lombok']), 'pom.xml');
    expect(processorPaths(pom)).toEqual([
      'lombok ${lombok.version}',
      'lombok-mapstruct-binding 0.2.0',
      'mapstruct-processor ${mapstruct.version}',
      'manifold-ext ${manifold.version}',
    ]);
    expect(pom).toContain('<manifold.version>2026.1.16</manifold.version>');
  });

  it('MapStruct alone has no binding', () => {
    expect(processorPaths(text(treeWith(['mapstruct']), 'pom.xml'))).toEqual(['mapstruct-processor ${mapstruct.version}']);
  });

  it('Lombok alone lists only Lombok', () => {
    expect(processorPaths(text(treeWith(['lombok']), 'pom.xml'))).toEqual(['lombok ${lombok.version}']);
  });

  it('has no annotationProcessorPaths, fork or compiler plugin argument without a processor', () => {
    const pom = text(treeWith(['junit-pioneer'], { choices: { runner: ['junit5'] } }), 'pom.xml');
    expect(pom).not.toContain('annotationProcessorPaths');
    expect(pom).not.toContain('<fork>');
    expect(pom).not.toContain('compilerArgs');
    expect(text(treeWith([]), 'pom.xml')).not.toContain('annotationProcessorPaths');
  });

  it('Manifold adds the javac plugin argument and fork, and the other processors do not', () => {
    const pom = text(treeWith(['manifold']), 'pom.xml');
    expect(pom).toContain('<fork>true</fork>');
    expect(pom).toMatch(/<compilerArgs>\s*<arg>-Xplugin:Manifold<\/arg>\s*<\/compilerArgs>/);
    const other = text(treeWith(['lombok', 'mapstruct']), 'pom.xml');
    expect(other).not.toContain('<fork>');
    expect(other).not.toContain('Xplugin');
  });

  it('declares the libraries as dependencies and keeps a processor-only artifact out of <dependencies>', () => {
    const pom = text(treeWith(['lombok', 'mapstruct', 'manifold']), 'pom.xml');
    const direct = directArtifacts(pom);
    expect(direct).toEqual(expect.arrayContaining(['lombok', 'mapstruct', 'manifold-ext-rt']));
    for (const processor of ['mapstruct-processor', 'manifold-ext', 'lombok-mapstruct-binding']) {
      expect(direct, processor).not.toContain(processor);
    }
    expect(managedArtifacts(pom)).toEqual(expect.arrayContaining(['lombok', 'mapstruct', 'mapstruct-processor']));
    expect(managedArtifacts(pom)).not.toContain('lombok-mapstruct-binding');
  });

  it('lombok with extentreports: one managed Lombok 1.18.48 entry at compile scope that is also a direct dependency', () => {
    const pom = text(treeWith(['lombok'], { choices: { reports: ['allure', 'extentreports'] } }), 'pom.xml');
    expect(managedArtifacts(pom).filter((a) => a === 'lombok')).toHaveLength(1);
    expect(directArtifacts(pom).filter((a) => a === 'lombok')).toHaveLength(1);
    expect(pom).toContain('<lombok.version>1.18.48</lombok.version>');
    const entry = /<dependency>\s*<groupId>org\.projectlombok<\/groupId>\s*<artifactId>lombok<\/artifactId>([\s\S]*?)<\/dependency>/.exec(
      pom.slice(pom.indexOf('<dependencyManagement>'), pom.indexOf('</dependencyManagement>')),
    )?.[1];
    expect(entry).toContain('<version>${lombok.version}</version>');
    expect(entry).not.toContain('<scope>');
    expect(processorPaths(pom)).toEqual(['lombok ${lombok.version}']);
  });

  it('extentreports alone keeps Lombok as a pin that is not a dependency and not a processor', () => {
    const pom = text(treeWith([], { choices: { reports: ['allure', 'extentreports'] } }), 'pom.xml');
    expect(managedArtifacts(pom)).toContain('lombok');
    expect(directArtifacts(pom)).not.toContain('lombok');
    expect(pom).not.toContain('annotationProcessorPaths');
  });

  it('a multi-module project has the processors in the root pom only and Lombok in framework-core', () => {
    const tree = treeWith(['lombok', 'mapstruct'], { structure: 'multi' });
    expect(processorPaths(text(tree, 'pom.xml'))).toHaveLength(3);
    const modulePoms = [...tree.keys()].filter((p) => p.endsWith('/pom.xml'));
    for (const path of modulePoms) expect(text(tree, path), path).not.toContain('annotationProcessorPaths');
    expect(directArtifacts(text(tree, 'framework/framework-core/pom.xml'))).toEqual(expect.arrayContaining(['lombok', 'mapstruct']));
  });

  it('Lombok, Commons Lang3 and Awaitility are selected by default, MapStruct and Manifold are not', () => {
    const defaults = defaultSelection(catalog, project).choices.utilities ?? [];
    expect(defaults).toEqual(expect.arrayContaining(['lombok', 'commons-lang3', 'awaitility']));
    expect(defaults).not.toContain('mapstruct');
    expect(defaults).not.toContain('manifold');
  });

  it('MapStruct warns on Java 25 only, with the reason from the research', () => {
    const option = catalog.options.find((o) => o.id === 'mapstruct');
    const warn = option?.constraints?.find((c) => c.type === 'warnWith');
    expect(warn?.options).toEqual(['java-25']);
    expect(warn?.reason.en).toBe('MapStruct 1.6.3 does not document Java 25 support; 1.7.0 is still in beta');
  });
});

describe('annotation processors: examples and README', () => {
  const TESTS = 'src/test/java/com/example/demo/tests/utilities';

  it.each([
    ['junit6', 'lombok', 'LombokExampleTest', '@Tag("smoke")'],
    ['junit6', 'mapstruct', 'MapStructExampleTest', 'Mappers.getMapper'],
    ['junit6', 'manifold', 'ManifoldExampleTest', '@Jailbreak'],
    ['testng', 'lombok', 'LombokExampleTest', 'groups = "smoke"'],
    ['testng', 'mapstruct', 'MapStructExampleTest', 'Mappers.getMapper'],
    ['testng', 'manifold', 'ManifoldExampleTest', '@Jailbreak'],
  ])('%s with %s generates %s', (runner, id, name, marker) => {
    const tree = treeWith([id], { choices: { runner: [runner] } });
    expect(text(tree, `${TESTS}/${name}.java`)).toContain(marker);
    // Only the example of the selected utility is generated.
    expect([...tree.keys()].filter((p) => p.includes('/tests/utilities/'))).toEqual([`${TESTS}/${name}.java`]);
  });

  it('generates no example without includeExamples, and none for a BDD project', () => {
    const none = treeWith(['lombok', 'mapstruct', 'manifold'], { project: { includeExamples: false } });
    expect([...none.keys()].filter((p) => p.includes('/tests/utilities/'))).toEqual([]);
    const bdd = treeWith(['lombok', 'mapstruct', 'manifold'], { choices: { approach: ['cucumber'] } });
    expect([...bdd.keys()].filter((p) => p.includes('/tests/utilities/'))).toEqual([]);
  });

  it('the README has a Utilities section with a Lombok heading only with Lombok', () => {
    const withLombok = text(treeWith(['lombok']), 'README.md');
    expect(withLombok).toContain('## Utilities');
    expect(withLombok).toContain('### Lombok');
    expect(withLombok).not.toContain('### MapStruct');
    const without = text(treeWith(['junit-pioneer'], { choices: { runner: ['junit5'] } }), 'README.md');
    expect(without).not.toContain('### Lombok');
    expect(without).not.toContain('## Utilities');
  });

  it('the README has one snippet per processor utility', () => {
    const readme = text(treeWith(['lombok', 'mapstruct', 'manifold']), 'README.md');
    for (const heading of ['### Lombok', '### MapStruct', '### Manifold']) expect(readme).toContain(heading);
    expect(readme).toContain('lombok-mapstruct-binding');
  });

  it('the ExtentReports paragraph says Lombok is a direct dependency only when Lombok is selected', () => {
    const choices = { reports: ['allure', 'extentreports'] };
    expect(text(treeWith(['lombok'], { choices }), 'README.md')).toContain('Lombok is also a direct dependency');
    const without = text(treeWith([], { choices }), 'README.md');
    expect(without).toContain('no direct Lombok dependency exists');
    expect(without).not.toContain('Lombok is also a direct dependency');
  });
});

// ---------------------------------------------------------------- Task 3: helpers and documents

/** The `<dependency>` block of a direct dependency (the part after dependencyManagement) of a pom. */
const entryOf = (pom: string, artifactId: string): string | undefined =>
  new RegExp(`<dependency>\\s*<groupId>[^<]*</groupId>\\s*<artifactId>${artifactId}</artifactId>([\\s\\S]*?)</dependency>`).exec(
    pom.slice(Math.max(0, pom.indexOf('</dependencyManagement>'))),
  )?.[1];

const HELPERS = ['commons-lang3', 'commons-io', 'commons-text', 'guava', 'awaitility', 'pdfbox', 'jsoup'];

describe('helpers and documents: pom', () => {
  it('commons-text keeps one commons-lang3 entry, version 3.22.0', () => {
    const pom = text(treeWith(['commons-text', 'commons-lang3']), 'pom.xml');
    expect(managedArtifacts(pom).filter((a) => a === 'commons-lang3')).toHaveLength(1);
    expect(directArtifacts(pom).filter((a) => a === 'commons-lang3')).toHaveLength(1);
    expect(pom).toMatch(/<commons-lang3?\.version>3\.22\.0<\/commons-lang3?\.version>/);
    expect(pom).not.toContain('3.20.0');
  });

  it('commons-text alone pins commons-lang3 in dependencyManagement without a direct dependency', () => {
    const pom = text(treeWith(['commons-text']), 'pom.xml');
    expect(managedArtifacts(pom)).toContain('commons-lang3');
    expect(directArtifacts(pom)).not.toContain('commons-lang3');
    expect(directArtifacts(pom)).toContain('commons-text');
  });

  it('awaitility is a test-scope dependency; the other helpers are compile scope', () => {
    const pom = text(treeWith(HELPERS), 'pom.xml');
    expect(entryOf(pom, 'awaitility')).toContain('<scope>test</scope>');
    for (const artifactId of ['commons-lang3', 'commons-io', 'commons-text', 'guava', 'pdfbox', 'jsoup']) {
      const entry = entryOf(pom, artifactId);
      expect(entry, artifactId).toBeDefined();
      expect(entry, artifactId).not.toContain('<scope>test</scope>');
    }
  });

  it('pdfbox pins commons-logging 1.4.0, the same as spring-di and spring-jdbc (written once)', () => {
    const pom = text(treeWith(['pdfbox'], { choices: { config: ['spring-di'], db: ['spring-jdbc'] } }), 'pom.xml');
    expect(managedArtifacts(pom).filter((a) => a === 'commons-logging')).toHaveLength(1);
    expect(pom).toContain('<commons-logging.version>1.4.0</commons-logging.version>');
    expect(pom).not.toContain('1.3.5');
  });

  it('guava pins error_prone_annotations 2.53.0', () => {
    expect(text(treeWith(['guava']), 'pom.xml')).toContain('<error_prone_annotations.version>2.53.0</error_prone_annotations.version>');
  });

  it('in a multi-module project the six compile helpers are in framework-core and Awaitility is test scope in a tests module', () => {
    const tree = treeWith(HELPERS, { structure: 'multi' });
    const core = directArtifacts(text(tree, 'framework/framework-core/pom.xml'));
    expect(core).toEqual(expect.arrayContaining(['commons-lang3', 'commons-io', 'commons-text', 'guava', 'pdfbox', 'jsoup']));
    expect(core).not.toContain('awaitility');
    const holders = [...tree.keys()].filter((p) => p.endsWith('/pom.xml') && directArtifacts(text(tree, p)).includes('awaitility'));
    expect(holders.length).toBeGreaterThan(0);
    for (const path of holders) expect(entryOf(text(tree, path), 'awaitility'), path).toContain('<scope>test</scope>');
  });
});

describe('helpers and documents: README', () => {
  it('has one snippet per selected helper and none for the others', () => {
    const readme = text(treeWith(HELPERS), 'README.md');
    expect(readme).toContain('StringUtils.abbreviate');
    expect(readme).toContain('FileUtils.readFileToString');
    expect(readme).toContain('new StringSubstitutor');
    expect(readme).toContain('ImmutableList');
    expect(readme).toContain('await().atMost(Duration.ofSeconds(5))');
    expect(readme).toContain('Loader.loadPDF');
    expect(readme).toContain('PDFTextStripper');
    expect(readme).toContain('Jsoup.parse(');
    const only = text(treeWith(['guava']), 'README.md');
    expect(only).toContain('### Guava');
    for (const heading of ['Apache Commons Lang3', 'Apache Commons IO', 'Awaitility', 'Apache PDFBox', 'jsoup']) {
      expect(only, heading).not.toContain(`### ${heading}`);
    }
  });

  it('a helper alone writes the Utilities section', () => {
    expect(text(treeWith(['jsoup']), 'README.md')).toContain('## Utilities');
    expect(text(treeWith([]), 'README.md')).not.toContain('## Utilities');
  });
});
