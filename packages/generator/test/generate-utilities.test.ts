import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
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

// ---------------------------------------------------------------- Task 4: test tools and mail

/** The root Surefire `argLine` of a generated project. */
const argLineOf = (pom: string): string | undefined => /<argLine>(@[^<]*)<\/argLine>/.exec(pom)?.[1];

const stateOf = (choices: Record<string, string[]>, id: string) => {
  const base = defaultSelection(catalog, project);
  return evaluate(catalog, { project, structure: 'single', choices: { ...base.choices, ...choices } })[id];
};

describe('test tools and mail: pom', () => {
  it('argLine with allure + mockito has the AspectJ agent first, then the Mockito agent, in one argLine', () => {
    const pom = text(treeWith(['mockito'], { choices: { reports: ['allure'] } }), 'pom.xml');
    const argLine = argLineOf(pom);
    expect(argLine).toBeDefined();
    expect(argLine).toMatch(/^@\{argLine\} \$\{argLine\} -javaagent:.*aspectjweaver.* -javaagent:.*mockito-core/);
    expect(argLine).toContain('org/mockito/mockito-core/${mockito.version}/mockito-core-${mockito.version}.jar');
    expect(pom.match(/<argLine>@/g)).toHaveLength(1);
    expect(pom).not.toContain('maven-dependency-plugin');
  });

  it('mockito alone still writes the argLine, with the Mockito agent only', () => {
    const argLine = argLineOf(text(treeWith(['mockito'], { choices: { reports: [] } }), 'pom.xml'));
    expect(argLine).toMatch(/^@\{argLine\} \$\{argLine\} -javaagent:.*mockito-core/);
    expect(argLine).not.toContain('aspectjweaver');
  });

  it('without mockito and allure there is no agent', () => {
    expect(argLineOf(text(treeWith([], { choices: { reports: [] } }), 'pom.xml'))).toBeUndefined();
  });

  it('mockito with TestNG does not include mockito-junit-jupiter; with JUnit 5 and JUnit 6 it does', () => {
    const testng = text(treeWith(['mockito'], { choices: { runner: ['testng'] } }), 'pom.xml');
    expect(testng).toContain('<artifactId>mockito-core</artifactId>');
    expect(testng).not.toContain('mockito-junit-jupiter');
    for (const runner of ['junit5', 'junit6']) {
      const pom = text(treeWith(['mockito'], { choices: { runner: [runner] } }), 'pom.xml');
      expect(entryOf(pom, 'mockito-junit-jupiter'), runner).toContain('<scope>test</scope>');
      expect(entryOf(pom, 'mockito-core'), runner).toContain('<scope>test</scope>');
    }
  });

  it('greenmail is a test-scope core artifact without the JUnit 5 extension', () => {
    const pom = text(treeWith(['greenmail']), 'pom.xml');
    expect(entryOf(pom, 'greenmail')).toContain('<scope>test</scope>');
    expect(pom).not.toContain('greenmail-junit5');
  });

  it('angus-mail and hibernate-validator are compile dependencies, with jakarta.mail-api and expressly', () => {
    const mail = text(treeWith(['angus-mail']), 'pom.xml');
    for (const artifactId of ['angus-mail', 'jakarta.mail-api']) {
      const entry = entryOf(mail, artifactId);
      expect(entry, artifactId).toBeDefined();
      expect(entry, artifactId).not.toContain('<scope>test</scope>');
    }
    const validator = text(treeWith(['hibernate-validator']), 'pom.xml');
    expect(entryOf(validator, 'hibernate-validator')).toBeDefined();
    expect(entryOf(validator, 'expressly')).toBeDefined();
    expect(entryOf(validator, 'expressly')).not.toContain('<scope>test</scope>');
  });

  it('the previous Hibernate line (6.6) pins jakarta.activation-api at 2.1.4, managed only', () => {
    // The engine has no input that selects a `previous` variant (the CLI never does), so assert on the catalog data.
    const previous = catalog.options.find((o) => o.id === 'hibernate')?.versions.find((v) => v.label === 'previous');
    expect(previous?.version).toBe('6.6.59.Final');
    const pins = previous?.artifacts.filter((a) => a.groupId === 'jakarta.activation' && a.artifactId === 'jakarta.activation-api');
    expect(pins).toHaveLength(1);
    expect(pins?.[0]?.version).toBe('2.1.4');
    expect(pins?.[0]?.managedOnly).toBe(true);
  });
});

describe('test tools and mail: option states', () => {
  it('angus-mail and greenmail exclude each other, with a reason and a way out', () => {
    for (const [picked, other] of [
      ['angus-mail', 'greenmail'],
      ['greenmail', 'angus-mail'],
    ] as const) {
      const state = stateOf({ utilities: [picked] }, other);
      if (state?.state !== 'disabled') throw new Error(`${other} with ${picked}: expected disabled`);
      expect(state.reasons.some((r) => r.fixStep === 'utilities' && r.reason.en.length > 10 && r.reason.uk.length > 10)).toBe(true);
    }
  });

  it('greenmail and mockito carry a warning with JUnit 6, and none with JUnit 5', () => {
    for (const id of ['greenmail', 'mockito']) {
      const warnings = (runner: string) => {
        const state = stateOf({ runner: [runner], utilities: [id] }, id);
        return state?.state === 'hidden' ? [] : (state?.warnings ?? []);
      };
      expect(warnings('junit6'), id).toHaveLength(1);
      expect(warnings('junit5'), id).toHaveLength(0);
    }
  });

  it('mockito-junit is hidden and the new options are in group H', () => {
    expect(catalog.options.find((o) => o.id === 'mockito-junit')?.status).toBe('hidden');
    for (const id of ['mockito', 'mockito-junit', 'greenmail', 'angus-mail', 'hibernate-validator']) {
      expect(catalog.options.find((o) => o.id === id)?.group, id).toBe('H');
    }
  });
});

describe('test tools and mail: examples and README', () => {
  const EXAMPLE = 'src/test/java/com/example/demo/tests/utilities/MockitoExampleTest.java';

  it('MockitoExampleTest uses the extension on JUnit and openMocks on TestNG', () => {
    const junit = text(treeWith(['mockito'], { choices: { runner: ['junit5'] } }), EXAMPLE);
    expect(junit).toContain('@ExtendWith(MockitoExtension.class)');
    const testng = text(treeWith(['mockito'], { choices: { runner: ['testng'] } }), EXAMPLE);
    expect(testng).toContain('MockitoAnnotations.openMocks');
    expect(testng).not.toContain('MockitoExtension');
  });

  it('no example without includeExamples', () => {
    const tree = treeWith(['mockito'], { project: { includeExamples: false } });
    expect([...tree.keys()].some((p) => p.endsWith('MockitoExampleTest.java'))).toBe(false);
  });

  it('one README snippet per selected option', () => {
    const readme = text(treeWith(['mockito', 'angus-mail', 'hibernate-validator']), 'README.md');
    expect(readme).toContain('### Mockito');
    expect(readme).toContain('Transport.send(message)');
    expect(readme).toContain('Validation.buildDefaultValidatorFactory().getValidator()');
    expect(readme).not.toContain('### GreenMail');
    const greenmail = text(treeWith(['greenmail']), 'README.md');
    expect(greenmail).toContain('new GreenMail(ServerSetupTest.SMTP)');
    expect(greenmail).not.toContain('### Mockito');
    expect(greenmail).toContain('## Utilities');
  });
});


// ---------------------------------------------------------------- Task 5: classpath scanning

describe('classpath scanning', () => {
  const classgraphVersion = (build: string): string | undefined => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = {
      project,
      structure: 'single',
      choices: { ...base.choices, build: [build], utilities: ['classgraph'] },
    };
    return resolve(catalog, selection).options.find((o) => o.option.id === 'classgraph')?.variant.version;
  };

  it('ClassGraph 5.0.2 on Java 17 and 21, 6.0.2 on Java 25', () => {
    expect(classgraphVersion('java-17')).toBe('5.0.2');
    expect(classgraphVersion('java-21')).toBe('5.0.2');
    expect(classgraphVersion('java-25')).toBe('6.0.2');
  });

  it('the pom has the ClassGraph version of the Java choice', () => {
    const java21 = text(treeWith(['classgraph'], { choices: { build: ['java-21'] } }), 'pom.xml');
    expect(java21).toContain('<classgraph.version>5.0.2</classgraph.version>');
    const java25 = text(treeWith(['classgraph'], { choices: { build: ['java-25'] } }), 'pom.xml');
    expect(java25).toContain('<classgraph.version>6.0.2</classgraph.version>');
  });

  it('Reflections is deprecated with a warning that names 0.10.2 and October 2021 (en and uk)', () => {
    const option = catalog.options.find((o) => o.id === 'reflections');
    expect(option?.status).toBe('deprecated');
    expect(option?.deprecatedNote?.en.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.en).toContain('0.10.2');
    expect(option?.deprecatedNote?.en).toContain('October 2021');
    expect(option?.deprecatedNote?.uk.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.uk).toContain('0.10.2');
    expect(option?.deprecatedNote?.uk).toContain('2021');
  });

  it('one README snippet per selected option, with the project base package', () => {
    const both = text(treeWith(['reflections', 'classgraph']), 'README.md');
    expect(both).toContain('new Reflections("com.example.demo").getSubTypesOf(Runnable.class)');
    expect(both).toContain('new ClassGraph().acceptPackages("com.example.demo").enableClassInfo().scan()');
    expect(both).toContain('try (ScanResult scan');
    const only = text(treeWith(['classgraph']), 'README.md');
    expect(only).toContain('### ClassGraph');
    expect(only).not.toContain('### Reflections');
    expect(text(treeWith(['reflections']), 'README.md')).toContain('## Utilities');
  });
});


// ---------------------------------------------------------------- Task 6: cloud storage SDKs

describe('cloud storage SDKs', () => {
  const CLOUDS = ['aws-sdk', 'azure-sdk', 'google-cloud'] as const;

  it('the three clouds are pairwise disabled, with the reason and a way out', () => {
    for (const picked of CLOUDS) {
      for (const other of CLOUDS.filter((c) => c !== picked)) {
        const state = stateOf({ utilities: [picked] }, other);
        if (state?.state !== 'disabled') throw new Error(`${other} with ${picked}: expected disabled`);
        const reason = state.reasons.find((r) => r.fixStep === 'utilities');
        expect(reason?.reason.en).toBe('One cloud SDK per project; together they bring both netty 4.1 and 4.2.');
        expect(reason?.reason.uk.length).toBeGreaterThan(10);
      }
    }
  });

  it('MinIO combines with every cloud SDK', () => {
    for (const cloud of CLOUDS) expect(stateOf({ utilities: [cloud] }, 'minio')?.state).not.toBe('disabled');
  });

  it('google-cloud is allowed with selenium and webdrivermanager (the harness combo passes the enforcer)', () => {
    const state = stateOf({ web: ['selenium', 'webdrivermanager'] }, 'google-cloud');
    expect(state?.state).not.toBe('disabled');
    expect(catalog.options.find((o) => o.id === 'google-cloud')?.constraints?.some((c) => c.options.includes('webdrivermanager'))).toBeFalsy();
  });

  it('the SDK BOMs are imported in dependencyManagement and the modules carry no version', () => {
    const managed = (pom: string): string => /<dependencyManagement>([\s\S]*?)<\/dependencyManagement>/.exec(pom)?.[1] ?? '';
    const isImport = (block: string, groupId: string, artifactId: string): boolean =>
      new RegExp(`<groupId>${groupId}</groupId>[ \r\n]*<artifactId>${artifactId}</artifactId>[ \r\n]*<version>[^<]+</version>[ \r\n]*<type>pom</type>[ \r\n]*<scope>import</scope>`).test(block);
    const aws = text(treeWith(['aws-sdk']), 'pom.xml');
    expect(isImport(managed(aws), 'software.amazon.awssdk', 'bom')).toBe(true);
    expect(aws).toContain('<aws-sdk.version>2.59.16</aws-sdk.version>');
    expect(entryOf(aws, 's3')).not.toContain('<version>');
    const azure = text(treeWith(['azure-sdk']), 'pom.xml');
    expect(isImport(managed(azure), 'com.azure', 'azure-sdk-bom')).toBe(true);
    expect(isImport(managed(azure), 'io.netty', 'netty-bom')).toBe(true);
    expect(entryOf(azure, 'azure-storage-blob')).not.toContain('<version>');
    const gcp = text(treeWith(['google-cloud']), 'pom.xml');
    expect(isImport(managed(gcp), 'com.google.cloud', 'libraries-bom')).toBe(true);
    expect(gcp).toContain('<google-cloud.version>26.94.0</google-cloud.version>');
    expect(entryOf(gcp, 'google-cloud-storage')).not.toContain('<version>');
  });

  it('jackson-bom comes before libraries-bom, so the Google libraries stay on the Jackson line of the project', () => {
    const gcp = text(treeWith(['google-cloud']), 'pom.xml');
    expect(gcp.indexOf('<artifactId>jackson-bom</artifactId>')).toBeGreaterThan(-1);
    expect(gcp.indexOf('<artifactId>jackson-bom</artifactId>')).toBeLessThan(gcp.indexOf('<artifactId>libraries-bom</artifactId>'));
  });

  it('MinIO pins commons-codec, commons-io, commons-lang3 and Bouncy Castle 1.87 (management only)', () => {
    const pom = text(treeWith(['minio']), 'pom.xml');
    for (const id of ['bcprov-jdk18on', 'bcpkix-jdk18on', 'bcutil-jdk18on']) {
      expect(managedArtifacts(pom), id).toContain(id);
      expect(directArtifacts(pom), id).not.toContain(id);
    }
    expect(pom).toContain('<bcprov-jdk18on.version>1.87</bcprov-jdk18on.version>');
    expect(pom).toContain('<commons-codec.version>1.23.0</commons-codec.version>');
    expect(directArtifacts(pom)).toContain('minio');
  });

  it('one README snippet per selected SDK, with placeholders and no key', () => {
    const readme = text(treeWith(['aws-sdk', 'minio']), 'README.md');
    expect(readme).toContain('S3Client.create()');
    expect(readme).toContain('MinioClient.builder()');
    expect(readme).toContain('System.getenv("MINIO_SECRET_KEY")');
    expect(readme).not.toContain('### Azure SDK');
    expect(readme).not.toContain('### Google Cloud');
    expect(text(treeWith(['azure-sdk']), 'README.md')).toContain('System.getenv("AZURE_STORAGE_CONNECTION_STRING")');
    expect(text(treeWith(['google-cloud']), 'README.md')).toContain('StorageOptions.getDefaultInstance().getService()');
  });
});


// ---------------------------------------------------------------- Task 7: security and SSH

describe('Bouncy Castle, Nimbus JOSE + JWT and JSch', () => {
  const entryCount = (pom: string, artifactId: string): number => pom.split(`<artifactId>${artifactId}</artifactId>`).length - 1;

  it('minio + bouncy-castle resolve one bcprov version, 1.87', () => {
    const pom = text(treeWith(['minio', 'bouncy-castle']), 'pom.xml');
    // bcprov and bcpkix share one property; bcutil has its own pin (minio); every version is 1.87.
    expect([...pom.matchAll(/<(bouncy-castle|bcutil-jdk18on).version>([^<]*)</g)].map((m) => `${m[1]} ${m[2]}`)).toEqual(['bouncy-castle 1.87', 'bcutil-jdk18on 1.87']);
    expect(pom).not.toContain('1.86');
    expect(directArtifacts(pom)).toEqual(expect.arrayContaining(['bcprov-jdk18on', 'bcpkix-jdk18on', 'minio']));
    expect(managedArtifacts(pom)).toContain('bcprov-jdk18on');
    expect(entryCount(pom, 'bcprov-jdk18on')).toBe(2); // one managed, one direct
  });

  it('licences: Bouncy Castle is MIT-style, JSch is BSD-3-Clause, Nimbus is Apache-2.0', () => {
    const spdx = (id: string): string | undefined => catalog.options.find((o) => o.id === id)?.license?.spdx;
    expect(spdx('bouncy-castle')).toBe('MIT');
    expect(spdx('jsch')).toBe('BSD-3-Clause');
    expect(spdx('nimbus-jose-jwt')).toBe('Apache-2.0');
  });

  it('adds the three dependencies', () => {
    const pom = text(treeWith(['bouncy-castle', 'nimbus-jose-jwt', 'jsch']), 'pom.xml');
    expect(directArtifacts(pom)).toEqual(expect.arrayContaining(['bcprov-jdk18on', 'bcpkix-jdk18on', 'nimbus-jose-jwt', 'jsch']));
    expect(pom).toContain('<nimbus-jose-jwt.version>10.11</nimbus-jose-jwt.version>');
    expect(pom).toContain('<jsch.version>2.28.9</jsch.version>');
  });

  it('one README snippet per selected option, with secrets and hosts only from the environment', () => {
    const readme = text(treeWith(['bouncy-castle', 'nimbus-jose-jwt', 'jsch']), 'README.md');
    expect(readme).toContain('Security.addProvider(new BouncyCastleProvider());');
    expect(readme).toContain('new SignedJWT(new JWSHeader(JWSAlgorithm.HS256)');
    expect(readme).toContain('System.getenv("JWT_SECRET")');
    expect(readme).toContain('System.getenv("SSH_KEY_PATH")');
    expect(readme).toContain('System.getenv("SSH_KNOWN_HOSTS")');
    expect(readme).not.toContain('StrictHostKeyChecking", "no"');
    const only = text(treeWith(['jsch']), 'README.md');
    expect(only).toContain('## Utilities');
    expect(only).not.toContain('### Bouncy Castle');
    expect(only).not.toContain('### Nimbus');
  });
});
