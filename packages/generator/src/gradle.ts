/**
 * The Gradle (Kotlin DSL) build of a project (plan 6a): `settings.gradle.kts`, the root `build.gradle.kts`, one
 * `build.gradle.kts` per jar module (multi-module) and the version catalog `gradle/libs.versions.toml`. It is built from
 * the same model as the POMs (`pom.ts`): the artifacts and their scopes, the BOMs, the version pins, the annotation
 * processors and the `-javaagent` jars, so a library sits in the same module with the same version for both build tools.
 *
 * - Aggregator (`pom` packaging) modules are only folders: every jar module is a Gradle project (flat `:name` paths, the
 *   `projectDir` is the module folder). The root project holds what the Maven root POM holds for every module
 *   (`subprojects {}`).
 * - Scopes: `compile` → `implementation` (single) / `api` (multi, so a module's libraries reach its dependants as with
 *   Maven), `test` → `testImplementation`, `runtime` → `runtimeOnly`, `provided` → `compileOnly`, `import` →
 *   `platform(...)`. Every versioned library is also a constraint, so it keeps its catalog version when it arrives
 *   transitively (Maven's `dependencyManagement`; a constraint can only raise a version).
 * - The Maven profiles are project properties: `-Psmoke` runs the tests tagged `smoke`, `-P<tag>` (docker, mobile, a11y,
 *   visual, security, cloud) runs only that tag; every `-D` given to Gradle reaches the test JVM (`-Denv=dev`).
 * - Reports stay where the Maven build writes them: the build directory is `target`, the JUnit XML reports go to
 *   `target/surefire-reports`, Allure results to `<root>/target/allure-results`.
 */
import type { MavenArtifact, ModuleNode, ResolvedProject } from '@fb/engine';
import {
  allArtifacts,
  isAgent,
  LOMBOK_MAPSTRUCT_BINDING,
  MOCKITO_CORE,
  moduleArtifacts,
  processorPaths,
  propertyName,
  versionProperties,
  walk,
} from './pom.ts';

/** Rendered Kotlin snippets from the `gradle-build/` fragments of the template folders. */
export interface GradleFragments {
  /** Module-level code (root target: every jar module, as the Maven root POM's plugins). */
  build: string[];
  /** Lines inside the module's `dependencies {}`. */
  dependencies: string[];
  /** Lines inside the configuration of every `Test` task; root target only. */
  test: string[];
  /** Lines applied to the `Test` tasks when `-Psmoke` is given; root target only. */
  smoke: string[];
  /** Code of the root project itself, not of every module (plan 6b: an analysis or report of the whole build); root target only. */
  project: string[];
  /**
   * Lines inside `buildscript { dependencies {} }` of the root build: a library the build logic calls (plan 6b: the Avro
   * compiler), visible to every module's build script; root target only.
   */
  classpath: string[];
}

export const emptyGradleFragments = (): GradleFragments => ({ build: [], dependencies: [], test: [], smoke: [], project: [], classpath: [] });

interface Library {
  alias: string;
  group: string;
  name: string;
  /** The `[versions]` key; absent for a BOM-managed library. */
  versionRef?: string;
}

interface PluginEntry {
  id: string;
  /** Absent for a plugin built into Gradle (checkstyle, pmd). */
  version?: string;
  alias?: string;
  /** Where it is applied (`GradlePlugin.applyTo`). */
  applyTo: 'modules' | 'root' | 'tests';
}

const KOTLIN_KEYWORDS = new Set([
  'as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null',
  'object', 'package', 'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when',
  'while',
]);
/** Gradle rejects these as any segment of an alias, and the first three as the first segment of a library alias. */
const RESERVED_SEGMENTS = new Set(['extensions', 'class', 'convention']);
const RESERVED_FIRST = new Set(['bundles', 'versions', 'plugins']);

/**
 * A version catalog alias from a name: lower case, `-` separated segments of letters and digits, every segment starting
 * with a letter (a segment starting with a digit joins the previous one: `selenium-4` → `selenium4`).
 */
export function catalogAlias(name: string, firstSegment = true): string {
  const segments: string[] = [];
  for (const part of name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) {
    if (/^[0-9]/.test(part)) {
      if (segments.length) segments[segments.length - 1] += part;
      else segments.push(`v${part}`);
    } else {
      segments.push(RESERVED_SEGMENTS.has(part) ? `${part}x` : part);
    }
  }
  if (segments.length === 0) throw new Error(`"${name}" gives no version catalog alias.`);
  if (firstSegment && RESERVED_FIRST.has(segments[0]!)) segments.unshift('lib');
  return segments.join('-');
}

/** The Kotlin accessor of a catalog alias (`libs.selenium.java`); `.asProvider()` when the alias is also a group. */
export function accessor(prefix: string, alias: string, all: Iterable<string>): string {
  const path = alias.split('-').map((s) => (KOTLIN_KEYWORDS.has(s) ? `\`${s}\`` : s)).join('.');
  const isGroup = [...all].some((other) => other.startsWith(`${alias}-`));
  return `${prefix}.${path}${isGroup ? '.asProvider()' : ''}`;
}

const kotlinString = (value: string): string => `"${value.replace(/[\\"$]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')}"`;
const tomlString = (value: string): string => `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
const coordinate = (a: { groupId: string; artifactId: string }): string => `${a.groupId}:${a.artifactId}`;

/** The project path of a jar module (`:framework-core`); module names are unique. */
export const projectPath = (module: ModuleNode): string => `:${module.name}`;

/** Re-indents a fragment: trims blank edges, removes the common indentation, then prefixes `indent`. */
function reindent(text: string, indent: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && lines[0]!.trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
  if (lines.length === 0) return [];
  const common = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  return lines.map((l) => (l.trim() ? indent + l.slice(common).trimEnd() : ''));
}

const indentAll = (lines: string[], indent: string): string[] => lines.map((l) => (l ? indent + l : l));

/** One blank line between non-empty blocks. */
function blocks(...parts: (string[] | false | undefined)[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part.length === 0) continue;
    if (out.length) out.push('');
    out.push(...part);
  }
  return out;
}

// ---------------------------------------------------------------- the version catalog

interface Catalog {
  versions: Map<string, string>;
  libraries: Map<string, Library>;
  plugins: PluginEntry[];
  /** The accessor of a library; `prefix` is the name of the catalog (`libs`, or a variable holding it). */
  lib(a: { groupId: string; artifactId: string }, prefix?: string): string;
  plugin(id: string): string;
}

function buildCatalog(resolved: ResolvedProject): Catalog {
  const versions = new Map<string, string>();
  const candidates: { group: string; name: string; versionRef?: string }[] = [];
  const add = (group: string, name: string, versionKey: string | undefined, version: string | undefined): void => {
    if (candidates.some((c) => c.group === group && c.name === name)) return;
    let versionRef: string | undefined;
    if (versionKey !== undefined && version !== undefined) {
      versionRef = catalogAlias(versionKey, false);
      // Gradle needs two characters at least: the h2 option's `h.version` becomes `h2`.
      if (versionRef.length < 2) versionRef = catalogAlias(name, false);
      const existing = versions.get(versionRef);
      if (existing !== undefined && existing !== version) {
        throw new Error(`Version catalog key "${versionRef}" would hold both ${existing} and ${version}.`);
      }
      versions.set(versionRef, version);
    }
    candidates.push({ group, name, versionRef });
  };
  for (const { resolved: { option, variant }, artifact } of allArtifacts(resolved)) {
    if (artifact.plugin) continue;
    if (artifact.bomManaged) {
      add(artifact.groupId, artifact.artifactId, undefined, undefined);
    } else {
      add(artifact.groupId, artifact.artifactId, propertyName(option, artifact).replace(/\.version$/, ''), artifact.version ?? variant.version);
    }
  }
  const props = versionProperties(resolved);
  for (const p of processorPaths(resolved)) {
    const ref = /^\$\{(.+)\}$/.exec(p.version);
    const version = ref ? props[ref[1]!] : p.version;
    add(p.groupId, p.artifactId, ref ? ref[1]!.replace(/\.version$/, '') : p.artifactId, version);
  }
  if (resolved.runner !== 'testng') add('org.junit.platform', 'junit-platform-launcher', undefined, undefined);

  // Aliases from the artifactId; libraries with the same one are told apart by the fewest last groupId segments that
  // differ (`core-jackson-databind`; `fasterxml-jackson-core-jackson-databind` next to `tools-jackson-core-jackson-databind`).
  const base = candidates.map((c) => catalogAlias(c.name));
  const qualified = (c: { group: string; name: string }, k: number): string =>
    catalogAlias(`${c.group.split('.').slice(-k).join('-')}-${c.name}`);
  const libraries = new Map<string, Library>();
  candidates.forEach((c, i) => {
    const clashing = candidates.filter((_, j) => j !== i && base[j] === base[i]);
    let alias = base[i]!;
    if (clashing.length) {
      const depth = c.group.split('.').length;
      let k = 1;
      while (k < depth && clashing.some((o) => qualified(o, k) === qualified(c, k))) k++;
      alias = qualified(c, k);
    }
    if ([...libraries.values()].some((l) => l.alias === alias)) throw new Error(`Version catalog alias "${alias}" is used twice.`);
    libraries.set(`${c.group}:${c.name}`, { alias, ...c });
  });

  const plugins: PluginEntry[] = [];
  for (const { variant } of resolved.options) {
    for (const p of variant.gradlePlugins ?? []) {
      if (plugins.some((q) => q.id === p.id)) continue;
      const applyTo = p.applyTo ?? 'modules';
      plugins.push(p.version === undefined ? { id: p.id, applyTo } : { id: p.id, version: p.version, applyTo });
    }
  }
  const external = plugins.filter((p) => p.version !== undefined);
  for (const p of external) {
    const short = catalogAlias(p.id.split('.').pop()!, false);
    p.alias = external.filter((q) => catalogAlias(q.id.split('.').pop()!, false) === short).length > 1 ? catalogAlias(p.id, false) : short;
  }

  const aliases = [...libraries.values()].map((l) => l.alias);
  const pluginAliases = external.map((p) => p.alias!);
  return {
    versions,
    libraries,
    plugins,
    lib: (a, prefix = 'libs') => {
      const l = libraries.get(coordinate(a));
      if (!l) throw new Error(`${coordinate(a)} is not in the version catalog.`);
      return accessor(prefix, l.alias, aliases);
    },
    plugin: (id) => {
      const p = external.find((q) => q.id === id);
      if (!p) throw new Error(`Gradle plugin ${id} is not in the version catalog.`);
      return accessor('libs.plugins', p.alias!, pluginAliases);
    },
  };
}

function versionCatalog(catalog: Catalog): string {
  const lines: string[] = [];
  lines.push('# The versions of the libraries and plugins (the <properties> of the Maven build). A library without a version');
  lines.push('# gets it from a BOM (platform) declared in build.gradle.kts.');
  lines.push('', '[versions]');
  for (const [key, version] of catalog.versions) lines.push(`${key} = ${tomlString(version)}`);
  lines.push('', '[libraries]');
  for (const l of catalog.libraries.values()) {
    const version = l.versionRef === undefined ? '' : `, version.ref = ${tomlString(l.versionRef)}`;
    lines.push(`${l.alias} = { module = ${tomlString(`${l.group}:${l.name}`)}${version} }`);
  }
  const external = catalog.plugins.filter((p) => p.version !== undefined);
  if (external.length) {
    lines.push('', '[plugins]');
    for (const p of external) lines.push(`${p.alias} = { id = ${tomlString(p.id)}, version = ${tomlString(p.version!)} }`);
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- build scripts

interface Context {
  resolved: ResolvedProject;
  catalog: Catalog;
  /** `true` inside `subprojects {}`: configurations are named with strings (no type-safe accessors there). */
  multi: boolean;
  /** The tags that the default run and `-Psmoke` skip; `-P<tag>` runs only that tag. */
  tags: string[];
  fragments: Map<ModuleNode, GradleFragments>;
}

const conf = (ctx: Context, name: string): string => (ctx.multi ? `"${name}"` : name);
/**
 * The catalog inside `subprojects {}`: the `libs` accessor there looks the catalog up on the subproject, which does not
 * have it yet, so the root script keeps it in a variable.
 */
const SHARED_CATALOG = 'catalog';
const lib = (ctx: Context, a: { groupId: string; artifactId: string }): string =>
  ctx.catalog.lib(a, ctx.multi ? SHARED_CATALOG : 'libs');

function selectedExclusions(resolved: ResolvedProject, artifact: MavenArtifact): { groupId: string; artifactId: string }[] {
  const selected = new Set(resolved.options.map((o) => o.option.id));
  return (artifact.exclusions ?? []).filter((x) => x.ifSelected === undefined || x.ifSelected.some((id) => selected.has(id)));
}

const SCOPE_CONFIGURATION: Record<string, { single: string; multi: string }> = {
  compile: { single: 'implementation', multi: 'api' },
  test: { single: 'testImplementation', multi: 'testImplementation' },
  runtime: { single: 'runtimeOnly', multi: 'runtimeOnly' },
  provided: { single: 'compileOnly', multi: 'compileOnly' },
};

/** The `dependencies {}` lines of a jar module: its modules, then its libraries (the order of the POM). */
function moduleDependencies(ctx: Context, module: ModuleNode, fragments: string[]): string[] {
  const { resolved, catalog } = ctx;
  const lines: string[] = [];
  for (const name of module.dependsOn) lines.push(`api(project(":${name}"))`);
  for (const { artifact } of moduleArtifacts(resolved, module)) {
    const scope = SCOPE_CONFIGURATION[artifact.scope ?? 'compile'];
    if (!scope) throw new Error(`Scope "${artifact.scope}" of ${coordinate(artifact)} has no Gradle configuration.`);
    const configuration = ctx.resolved.structure === 'single' ? scope.single : scope.multi;
    const exclusions = selectedExclusions(resolved, artifact);
    if (exclusions.length === 0) {
      lines.push(`${configuration}(${catalog.lib(artifact)})`);
    } else {
      lines.push(`${configuration}(${catalog.lib(artifact)}) {`);
      for (const x of exclusions) lines.push(`    exclude(group = ${kotlinString(x.groupId)}, module = ${kotlinString(x.artifactId)})`);
      lines.push('}');
    }
  }
  lines.push(...fragments.flatMap((f) => reindent(f, '')));
  return lines.length ? ['dependencies {', ...indentAll(lines, '    '), '}'] : [];
}

/** The tag (JUnit) / group (TestNG) selection of the `Test` tasks. */
function tagSelection(ctx: Context): string[] {
  const testng = ctx.resolved.runner === 'testng';
  const [use, include, exclude] = testng
    ? ['useTestNG', 'includeGroups', 'excludeGroups']
    : ['useJUnitPlatform', 'includeTags', 'excludeTags'];
  const list = ctx.tags.map((t) => kotlinString(t)).join(', ');
  const groups = [
    '    // -Dgroups=a,b runs only those tags, as with Maven.',
    '    val groups = gradle.startParameter.systemPropertiesArgs["groups"].orEmpty().split(",").map { it.trim() }.filter { it.isNotEmpty() }',
  ];
  const smoke = `if (project.hasProperty("smoke")) ${include}("smoke")`;
  if (ctx.tags.length === 0) {
    return [`${use} {`, ...groups, `    if (groups.isNotEmpty()) ${include}(*groups.toTypedArray()) else ${smoke}`, '}'];
  }
  return [
    `${use} {`,
    ...groups,
    `    val tags = listOf(${list})`,
    '    val only = tags.filter { project.hasProperty(it) }',
    '    when {',
    `        groups.isNotEmpty() -> ${include}(*groups.toTypedArray())`,
    `        only.isNotEmpty() -> ${include}(*only.toTypedArray())`,
    '        else -> {',
    `            ${smoke}`,
    `            ${exclude}(*tags.toTypedArray())`,
    '        }',
    '    }',
    '}',
  ];
}

/** What every jar module shares (the Maven root POM's dependencyManagement, pluginManagement and plugins). */
function sharedBlock(ctx: Context): string[] {
  const { resolved, catalog } = ctx;
  const has = (id: string): boolean => resolved.options.some((o) => o.option.id === id);
  const placed = allArtifacts(resolved).filter((p) => !p.artifact.plugin);
  const boms = placed.filter((p) => p.artifact.scope === 'import');
  const pinned = placed.filter(
    (p) => p.artifact.scope !== 'import' && !p.artifact.bomManaged && !(p.artifact.annotationProcessor && p.artifact.managedOnly),
  );
  const processors = processorPaths(resolved);
  const agents: { groupId: string; artifactId: string }[] = [];
  const weaver = placed.find((p) => isAgent(p.artifact));
  if (has('aspectj') && weaver) agents.push(weaver.artifact);
  if (has('mockito')) agents.push(MOCKITO_CORE);
  const root = ctx.fragments.get(resolved.modules) ?? emptyGradleFragments();

  const compile: string[] = [
    'tasks.withType<JavaCompile>().configureEach {',
    `    options.release = ${resolved.javaVersion}`,
    '    options.encoding = "UTF-8"',
    ...(has('manifold')
      ? ['    // Manifold runs as a javac plugin in a forked compiler.', '    options.isFork = true', '    options.compilerArgs.add("-Xplugin:Manifold")']
      : []),
    '}',
  ];

  const deps: string[] = [];
  if (boms.length || pinned.length) {
    deps.push('// The versions of every module: the BOMs, and the catalog versions also for libraries that arrive transitively.');
    for (const { artifact } of boms) deps.push(`${conf(ctx, 'implementation')}(platform(${lib(ctx, artifact)}))`);
    if (pinned.length) {
      deps.push('constraints {');
      for (const { artifact } of pinned) deps.push(`    ${conf(ctx, 'implementation')}(${lib(ctx, artifact)})`);
      deps.push('}');
    }
  }
  if (processors.length) {
    deps.push(
      processors.some((p) => p.artifactId === LOMBOK_MAPSTRUCT_BINDING.artifactId)
        ? '// Annotation processors in this order: Lombok, its MapStruct binding, then MapStruct.'
        : '// Annotation processors of the main and the test code.',
    );
    for (const p of processors) deps.push(`${conf(ctx, 'annotationProcessor')}(${lib(ctx, p)})`);
    for (const p of processors) deps.push(`${conf(ctx, 'testAnnotationProcessor')}(${lib(ctx, p)})`);
  }
  if (resolved.runner !== 'testng') {
    deps.push(`${conf(ctx, 'testRuntimeOnly')}(${lib(ctx, { groupId: 'org.junit.platform', artifactId: 'junit-platform-launcher' })})`);
  }
  if (agents.length) for (const a of agents) deps.push(`${conf(ctx, 'javaAgents')}(${lib(ctx, a)})`);

  const agentConfiguration = agents.length
    ? [
        `// The -javaagent jars of the test JVM (${agents.map((a) => a.artifactId).join(', ')}), without their dependencies.`,
        'val javaAgents = configurations.create("javaAgents") {',
        '    isTransitive = false',
        '}',
      ]
    : [];

  const test: string[] = [
    'tasks.withType<Test>().configureEach {',
    ...indentAll(tagSelection(ctx), '    '),
    '    // Every -D given to Gradle reaches the tests, as with Maven (-Denv=dev, -Dbrowser.name=firefox).',
    '    systemProperties(gradle.startParameter.systemPropertiesArgs)',
    ...(has('allure')
      ? [
          '    // One results directory for all modules, so a single report covers the whole project.',
          '    systemProperty("allure.results.directory", rootProject.layout.projectDirectory.dir("target/allure-results").asFile.path)',
        ]
      : []),
    ...(agents.length
      ? ['    val agents = javaAgents', '    jvmArgumentProviders.add(CommandLineArgumentProvider { agents.files.map { "-javaagent:${it.absolutePath}" } })']
      : []),
    ...root.test.flatMap((f) => reindent(f, '    ')),
    ...(root.smoke.length
      ? ['    if (project.hasProperty("smoke")) {', ...root.smoke.flatMap((f) => reindent(f, '        ')), '    }']
      : []),
    '    // The JUnit XML reports where the Maven build writes them (CI test reports read them).',
    '    reports.junitXml.outputLocation = layout.buildDirectory.dir("surefire-reports")',
    '    // A module whose tests are all filtered out (a tag property, --tests) is not an error; tests always run again.',
    '    failOnNoDiscoveredTests = false',
    '    filter.isFailOnNoMatchingTests = false',
    '    outputs.upToDateWhen { false }',
    '    testLogging {',
    '        events("failed", "skipped")',
    '        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL',
    '    }',
    '}',
  ];

  return blocks(
    agentConfiguration,
    deps.length ? ['dependencies {', ...indentAll(deps, '    '), '}'] : [],
    compile,
    test,
    ...root.build.map((f) => reindent(f, '')),
  );
}

function javaCheck(resolved: ResolvedProject): string[] {
  const v = resolved.javaVersion;
  return [
    `// The build needs Java ${v} or newer (the Maven enforcer rule); the code is compiled for Java ${v} with the JDK that runs Gradle.`,
    `if (!JavaVersion.current().isCompatibleWith(JavaVersion.toVersion(${v}))) {`,
    `    throw GradleException("This project needs Java ${v} or newer; Gradle runs on Java \${JavaVersion.current()}.")`,
    '}',
  ];
}

/** A `plugins {}` line: a core plugin by its id, a Plugin Portal one by its catalog alias. */
function pluginLine(ctx: Context, p: PluginEntry, applyFalse = false): string {
  if (p.version === undefined) return /^[a-z]+$/.test(p.id) ? p.id : `id(${kotlinString(p.id)})`;
  return `alias(${ctx.catalog.plugin(p.id)})${applyFalse ? ' apply false' : ''}`;
}

const pluginsBlock = (lines: string[]): string[] => (lines.length ? ['plugins {', ...indentAll(lines, '    '), '}'] : []);

function settings(resolved: ResolvedProject, jarModules: ModuleNode[]): string {
  const lines = [
    `rootProject.name = ${kotlinString(resolved.project.artifactId)}`,
    '',
    'dependencyResolutionManagement {',
    '    repositories {',
    '        mavenCentral()',
    '    }',
    '}',
  ];
  if (resolved.structure !== 'single') {
    lines.push('', '// Every module with code is a project; the folders that only group modules are not.');
    for (const m of jarModules) {
      lines.push(`include(${kotlinString(projectPath(m))})`);
      lines.push(`project(${kotlinString(projectPath(m))}).projectDir = file(${kotlinString(m.dir)})`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The Gradle build of `resolved`: path → content. `fragments` are the rendered `gradle-build/` fragments per module
 * (`root` for the project root), `tags` the tags the default run skips (see `excludedGroups`), `pluginModules` the
 * modules of each plugin applied to the tests modules of its option (`applyTo: tests`).
 */
export function buildGradle(
  resolved: ResolvedProject,
  fragments: Map<ModuleNode, GradleFragments>,
  tags: string[],
  pluginModules: Map<string, ModuleNode[]> = new Map(),
): Map<string, string> {
  const { project } = resolved;
  const root = resolved.modules;
  const multi = resolved.structure !== 'single';
  const catalog = buildCatalog(resolved);
  const ctx: Context = { resolved, catalog, multi, tags, fragments };
  const jarModules = walk(root).filter((m) => m !== root && m.packaging === 'jar');
  const files = new Map<string, string>();
  files.set('settings.gradle.kts', settings(resolved, jarModules));
  files.set('gradle/libs.versions.toml', versionCatalog(catalog));
  const rootFragments = fragments.get(root) ?? emptyGradleFragments();
  const header = [
    `group = ${kotlinString(project.groupId)}`,
    `version = ${kotlinString(project.version)}`,
    `description = ${kotlinString(project.description)}`,
  ];
  const buildDir = ['// Reports and build output in target/, as with Maven.', 'layout.buildDirectory = layout.projectDirectory.dir("target")'];
  const projectCode = rootFragments.project.map((f) => reindent(f, ''));
  const buildscript = rootFragments.classpath.length
    ? [
        'buildscript {',
        '    repositories {',
        '        mavenCentral()',
        '    }',
        '    dependencies {',
        ...rootFragments.classpath.flatMap((f) => reindent(f, '        ')),
        '    }',
        '}',
      ]
    : [];

  if (!multi) {
    const script = blocks(
      buildscript,
      pluginsBlock(['java', ...catalog.plugins.map((p) => pluginLine(ctx, p))]),
      header,
      javaCheck(resolved),
      buildDir,
      sharedBlock(ctx),
      moduleDependencies(ctx, root, rootFragments.dependencies),
      ...projectCode,
    );
    files.set('build.gradle.kts', `${script.join('\n')}\n`);
    return files;
  }

  if (rootFragments.dependencies.length) throw new Error('Gradle fragments: the root project has no dependencies in a multi-module build.');
  // Every Plugin Portal plugin is on the root build classpath (one class loader for all modules); the root project
  // applies only its own ones, every module the shared ones, a tests module those of the options whose tests it gets.
  const rootPlugins = catalog.plugins
    .filter((p) => p.version !== undefined || p.applyTo === 'root')
    .map((p) => pluginLine(ctx, p, p.applyTo !== 'root'));
  const applied = ['java-library', ...catalog.plugins.filter((p) => p.applyTo === 'modules').map((p) => p.id)].map(
    (id) => `apply(plugin = ${kotlinString(id)})`,
  );
  const rootScript = blocks(
    buildscript,
    pluginsBlock(rootPlugins),
    [`description = ${kotlinString(project.description)}`],
    javaCheck(resolved),
    [
      'allprojects {',
      `    group = ${kotlinString(project.groupId)}`,
      `    version = ${kotlinString(project.version)}`,
      ...indentAll(buildDir, '    '),
      '}',
    ],
    [
      '// What every module shares (the parent POM of the Maven build). Inside subprojects {} the version catalog is read',
      '// through this variable.',
      `val ${SHARED_CATALOG} = libs`,
      'subprojects {',
      ...indentAll(applied, '    '),
      '',
      ...indentAll(sharedBlock(ctx), '    '),
      '}',
    ],
    ...projectCode,
  );
  files.set('build.gradle.kts', `${rootScript.join('\n')}\n`);

  for (const module of jarModules) {
    const own = fragments.get(module) ?? emptyGradleFragments();
    if (own.test.length || own.smoke.length || own.project.length || own.classpath.length) {
      throw new Error(`Gradle fragments: test settings and root project code belong to the root project, not to "${module.name}".`);
    }
    const ownPlugins = catalog.plugins.filter((p) => p.applyTo === 'tests' && (pluginModules.get(p.id) ?? []).includes(module));
    const script = blocks(
      pluginsBlock(['`java-library`', ...ownPlugins.map((p) => pluginLine(ctx, p))]),
      moduleDependencies({ ...ctx, multi: false }, module, own.dependencies),
      ...own.build.map((f) => reindent(f, '')),
    );
    files.set(`${module.dir}/build.gradle.kts`, `${script.join('\n')}\n`);
  }
  return files;
}
