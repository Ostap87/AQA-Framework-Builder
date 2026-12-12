import type { MavenArtifact, ModuleNode, Option, ResolvedOption, ResolvedProject } from '@fb/engine';
import { escapeXml } from './render.ts';

/** Rendered XML snippets added to a module's POM, each a complete element (`<plugin>`, `<profile>`, `<dependency>`). */
export interface PomFragments {
  plugins: string[];
  profiles: string[];
  dependencies: string[];
  /** Children of the Surefire `<configuration>` in the standard `smoke` profile; root POM only. */
  smoke?: string[];
  /** Children of the Surefire `<configuration>` in the root `pluginManagement`, which every run uses; root POM only. */
  surefire?: string[];
}

const MAVEN_PLUGINS = 'org.apache.maven.plugins';
export const PLUGIN_VERSIONS = {
  compiler: '3.16.0',
  surefire: '3.6.1',
  enforcer: '3.7.0',
  resources: '3.5.0',
  allureMaven: '3.2.0',
  /** `allure-maven` 3.x builds Allure Report 3 when `reportVersion` is unset, so the runtime is always pinned. */
  allureReport2: '2.46.2',
  allureReport3: '3.33.0',
} as const;
const MIN_MAVEN = '[3.9.0,)';
/**
 * The order of `<annotationProcessorPaths>`: Lombok first, its MapStruct binding next, then MapStruct, then Manifold. MapStruct's
 * reference guide (section "Lombok") requires lombok, lombok-mapstruct-binding and mapstruct-processor in this order; a processor
 * that is not listed goes last, in selection order.
 */
export const PROCESSOR_ORDER = ['lombok', 'lombok-mapstruct-binding', 'mapstruct-processor', 'manifold-ext'];
/** `lombok-mapstruct-binding` is not an option: Lombok together with MapStruct needs it as a processor (0.2.0 is the only stable release for Lombok 1.18.16+). */
export const LOMBOK_MAPSTRUCT_BINDING = { groupId: 'org.projectlombok', artifactId: 'lombok-mapstruct-binding', version: '0.2.0' } as const;
/** `mockito-core` is a test dependency and also the Mockito `-javaagent` (R-P7). */
export const MOCKITO_CORE = { groupId: 'org.mockito', artifactId: 'mockito-core' } as const;
/** Used only as the Surefire `-javaagent`, never declared as a project dependency. */
export const ASPECTJ_WEAVER = { groupId: 'org.aspectj', artifactId: 'aspectjweaver' } as const;

// ---------------------------------------------------------------- tiny XML writer

type XmlNode = { tag: string; attrs?: [string, string][]; text?: string; children?: XmlNode[] } | { raw: string };
type Child = XmlNode | false | undefined;

function el(tag: string, content?: string | Child[]): XmlNode {
  if (typeof content === 'string') return { tag, text: content };
  return { tag, children: (content ?? []).filter((c): c is XmlNode => Boolean(c)) };
}

/** Like `el`, but omitted entirely when it would have no children. */
function section(tag: string, content: Child[]): XmlNode | undefined {
  const node = el(tag, content);
  return 'children' in node && node.children?.length ? node : undefined;
}

const raw = (xml: string): XmlNode => ({ raw: xml });

/** Element text only needs `&`, `<` and `>` escaped; quotes stay readable (e.g. in `argLine`). */
const escapeText = (value: string): string => value.replace(/[&<>]/g, (c) => escapeXml(c));

/** Re-indents a fragment: trims blank edges, removes the common indentation, then prefixes `indent`. */
function reindent(xml: string, indent: string): string[] {
  const lines = xml.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && lines[0]!.trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
  const common = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  return lines.map((l) => (l.trim() ? indent + l.slice(common).trimEnd() : ''));
}

function serialize(node: XmlNode, depth: number): string[] {
  const indent = '  '.repeat(depth);
  if ('raw' in node) return reindent(node.raw, indent);
  const attrs = (node.attrs ?? []).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('');
  if (node.text !== undefined) return [`${indent}<${node.tag}${attrs}>${escapeText(node.text)}</${node.tag}>`];
  if (!node.children?.length) return [`${indent}<${node.tag}${attrs}/>`];
  return [
    `${indent}<${node.tag}${attrs}>`,
    ...node.children.flatMap((c) => serialize(c, depth + 1)),
    `${indent}</${node.tag}>`,
  ];
}

// ---------------------------------------------------------------- versions

export function propertyName(option: Option, artifact: MavenArtifact): string {
  // A per-artifact version gets its own property; otherwise one property per option (junit6 -> junit.version).
  return artifact.version ? `${artifact.artifactId}.version` : `${option.id.replace(/-?\d+$/, '')}.version`;
}

/** Version property name → version, one per distinct library version (the root POM `<properties>`). */
export function versionProperties(resolved: ResolvedProject): Record<string, string> {
  const props: Record<string, string> = {};
  // allArtifacts keeps one entry per coordinate, so a library two options both bring (selenium-bom) gets one property.
  for (const { resolved: { option, variant }, artifact } of allArtifacts(resolved)) {
    if (artifact.bomManaged) continue;
    const name = propertyName(option, artifact);
    const version = artifact.version ?? variant.version;
    const existing = props[name];
    if (existing !== undefined && existing !== version) {
      throw new Error(`Version property "${name}" would hold both ${existing} and ${version}.`);
    }
    props[name] = version;
  }
  return props;
}

// ---------------------------------------------------------------- dependencies

export interface Placed {
  resolved: ResolvedOption;
  artifact: MavenArtifact;
  /** Every option that requests this coordinate; the artifact is declared in each owner's module. */
  owners: string[];
}

export function allArtifacts(resolved: ResolvedProject): Placed[] {
  interface Seen {
    optionId: string;
    version: string | undefined;
    scope: string;
    placed: Placed;
  }
  const seen = new Map<string, Seen>();
  const out: Placed[] = [];
  for (const r of resolved.options) {
    for (const artifact of r.variant.artifacts) {
      const key = `${artifact.groupId}:${artifact.artifactId}:${artifact.type ?? 'jar'}`;
      // A BOM-managed artifact never gets a version in the POM, so the option's version is not a version of it:
      // only an explicit artifact version is compared.
      const version = artifact.bomManaged ? artifact.version : (artifact.version ?? r.variant.version);
      const scope = artifact.scope ?? 'compile';
      const earlier = seen.get(key);
      if (earlier !== undefined) {
        // The same library from two options (e.g. selenium-bom of Selenium and Selenide) has one entry, but only
        // when both ask for the same version and scope: a drift must not silently pick one of them. Options in
        // different modules (e.g. the Playwright jar for the UI and for the API client) each declare it in their own.
        if (earlier.version !== undefined && version !== undefined && earlier.version !== version) {
          throw new Error(`${key} is requested in versions ${earlier.version} and ${version}.`);
        }
        if (earlier.scope !== scope) {
          throw new Error(
            `${key} is requested with scope ${earlier.scope} by ${earlier.optionId} and ${scope} by ${r.option.id}.`,
          );
        }
        const placed = earlier.placed;
        placed.owners.push(r.option.id);
        // A pin is management-only unless some option also needs the library itself.
        const managedOnly = placed.artifact.managedOnly === true && artifact.managedOnly === true;
        if (earlier.version === undefined) earlier.version = version;
        if (placed.artifact.bomManaged && !artifact.bomManaged) {
          // The version-bearing request owns the version property.
          placed.resolved = r;
          placed.artifact = { ...artifact, managedOnly };
          earlier.version = version;
        } else if ((placed.artifact.managedOnly === true) !== managedOnly) {
          placed.artifact = { ...placed.artifact, managedOnly };
        }
        continue;
      }
      const placed: Placed = { resolved: r, artifact, owners: [r.option.id] };
      seen.set(key, { optionId: r.option.id, version, scope, placed });
      out.push(placed);
    }
  }
  return out;
}

export interface ProcessorPath {
  groupId: string;
  artifactId: string;
  /** A literal version or a `${property}` reference (javac gets the processor jar from the path, so the version is explicit). */
  version: string;
}

/** The annotation processors of the selection (R-P5): every artifact flagged `annotationProcessor`, once per coordinate, plus the Lombok/MapStruct binding. */
export function processorPaths(resolved: ResolvedProject): ProcessorPath[] {
  const has = (id: string): boolean => resolved.options.some((o) => o.option.id === id);
  const paths = new Map<string, ProcessorPath>();
  for (const { option, variant } of resolved.options) {
    for (const artifact of variant.artifacts) {
      if (artifact.annotationProcessor !== true) continue;
      const key = `${artifact.groupId}:${artifact.artifactId}`;
      if (paths.has(key)) continue;
      paths.set(key, { groupId: artifact.groupId, artifactId: artifact.artifactId, version: `\${${propertyName(option, artifact)}}` });
    }
  }
  if (has('lombok') && has('mapstruct')) {
    paths.set(`${LOMBOK_MAPSTRUCT_BINDING.groupId}:${LOMBOK_MAPSTRUCT_BINDING.artifactId}`, { ...LOMBOK_MAPSTRUCT_BINDING });
  }
  const rank = (p: ProcessorPath): number => {
    const i = PROCESSOR_ORDER.indexOf(p.artifactId);
    return i < 0 ? PROCESSOR_ORDER.length : i;
  };
  // Array.prototype.sort is stable, so processors with the same rank keep the selection order.
  return [...paths.values()].sort((a, b) => rank(a) - rank(b));
}

export function walk(node: ModuleNode): ModuleNode[] {
  return [node, ...node.children.flatMap(walk)];
}

export const isTestsModule = (m: ModuleNode): boolean => m.kind.startsWith('tests-');
export const isAgent = (a: MavenArtifact): boolean =>
  a.groupId === ASPECTJ_WEAVER.groupId && a.artifactId === ASPECTJ_WEAVER.artifactId;

/**
 * Artifacts declared by `module` (R6): test-scoped ones in every tests module (single: the root;
 * multi without tests modules: framework-core); others in every module owning one of the options that
 * request them, with root-kind options going to framework-core. BOM imports, version pins (`managedOnly`), build plugins
 * (`plugin`) and the AspectJ agent are never declared.
 */
export function moduleArtifacts(resolved: ResolvedProject, module: ModuleNode): Placed[] {
  if (module.packaging !== 'jar') return [];
  const root = resolved.modules;
  let takesTestScope: boolean;
  let owned: Set<string>;
  if (resolved.structure === 'single') {
    takesTestScope = true;
    owned = new Set(resolved.options.map((o) => o.option.id));
  } else {
    takesTestScope = isTestsModule(module) || (module.kind === 'core' && !walk(root).some(isTestsModule));
    owned = new Set(module.kind === 'core' ? [...module.optionIds, ...root.optionIds] : module.optionIds);
  }
  return allArtifacts(resolved).filter(({ owners, artifact }) => {
    if (artifact.scope === 'import' || artifact.managedOnly || artifact.plugin || isAgent(artifact)) return false;
    if (artifact.scope !== 'test') return owners.some((id) => owned.has(id));
    return takesTestScope && testScopeFits(resolved, module, owners);
  });
}

/**
 * In a multi-module project the test-scoped artifacts that only database options (module `db`) or only protocol options
 * (module `protocols`, plan 3i) request belong to the matching tests module (`tests-db` / `tests-protocols`, the one that
 * holds their tests), as their test templates do; the others would get dependencies they never use (Testcontainers' old
 * jackson-annotations breaks REST Assured in the API tests). The same holds for the options of the non-functional tests
 * module (module `tests-nonfunctional`, plan 3j: Gatling, ZAP, Toxiproxy), whose classpath stays in `nonfunctional-tests`.
 * Every other artifact, including the test-scoped ones of
 * `tests-<kind>` options, is placed as before Plan 3c: in every tests module. Without the matching tests module, every
 * tests module takes them.
 */
function testScopeFits(resolved: ResolvedProject, module: ModuleNode, owners: string[]): boolean {
  if (resolved.structure === 'single') return true;
  const byId = new Map(resolved.options.map((o) => [o.option.id, o.option]));
  // The same rule for the protocol options (plan 3i): their Testcontainers broker modules belong to tests-protocols.
  for (const kind of ['db', 'protocols', 'tests-nonfunctional'] as const) {
    if (!owners.every((id) => byId.get(id)?.module === kind)) continue;
    const testsKind = kind.startsWith('tests-') ? kind : `tests-${kind}`;
    const own = walk(resolved.modules).filter((m) => isTestsModule(m) && m.kind === testsKind);
    return own.length === 0 || own.includes(module);
  }
  return true;
}

function dependency(a: MavenArtifact, extra: { version?: string; exclusions?: MavenArtifact['exclusions'] } = {}): XmlNode {
  return el('dependency', [
    el('groupId', a.groupId),
    el('artifactId', a.artifactId),
    extra.version !== undefined && el('version', extra.version),
    a.type !== undefined && a.type !== 'jar' && el('type', a.type),
    a.scope !== undefined && a.scope !== 'compile' && el('scope', a.scope),
    extra.exclusions !== undefined &&
      extra.exclusions.length > 0 &&
      el(
        'exclusions',
        extra.exclusions.map((x) => el('exclusion', [el('groupId', x.groupId), el('artifactId', x.artifactId)])),
      ),
  ]);
}

/**
 * The Maven artifactId of a module: the project's own for the root, `<project artifactId>-<module name>` for
 * every other module, so that two generated projects with the same groupId (e.g. the default `com.example`)
 * do not overwrite each other's `framework-core` in the local repository. Directories and `<module>` entries
 * keep the plain module name (module names are unique, and the root is named after the project artifactId).
 */
export function moduleArtifactId(resolved: ResolvedProject, moduleName: string): string {
  const { artifactId } = resolved.project;
  return moduleName === resolved.modules.name ? artifactId : `${artifactId}-${moduleName}`;
}

function dependenciesSection(resolved: ResolvedProject, module: ModuleNode, fragments: string[]): XmlNode | undefined {
  // Reactor modules: the only <version> inside child <dependencies>, and it is the project's own version.
  const reactor = module.dependsOn.map((name) =>
    dependency(
      { groupId: '${project.groupId}', artifactId: moduleArtifactId(resolved, name) },
      { version: '${project.version}' },
    ),
  );
  const libraries = moduleArtifacts(resolved, module).map(({ artifact }) => dependency(artifact));
  return section('dependencies', [...reactor, ...libraries, ...fragments.map(raw)]);
}

function dependencyManagement(resolved: ResolvedProject): XmlNode {
  const selected = new Set(resolved.options.map((o) => o.option.id));
  // A conditional exclusion (`ifSelected`) applies only when any of its options is selected.
  const exclusions = (artifact: MavenArtifact): MavenArtifact['exclusions'] =>
    artifact.exclusions?.filter((x) => x.ifSelected === undefined || x.ifSelected.some((id) => selected.has(id)));
  const placed = allArtifacts(resolved).filter((p) => !p.artifact.bomManaged && !p.artifact.plugin);
  const ordered = [...placed.filter((p) => p.artifact.scope === 'import'), ...placed.filter((p) => p.artifact.scope !== 'import')];
  return el('dependencyManagement', [
    el(
      'dependencies',
      ordered.map(({ resolved: r, artifact }) =>
        dependency(
          { ...artifact, scope: artifact.scope === 'import' ? 'import' : undefined },
          { version: `\${${propertyName(r.option, artifact)}}`, exclusions: exclusions(artifact) },
        ),
      ),
    ),
  ]);
}

// ---------------------------------------------------------------- plugins & profiles

function plugin(groupId: string, artifactId: string, content: Child[] = []): XmlNode {
  return el('plugin', [el('groupId', groupId), el('artifactId', artifactId), ...content]);
}

function pluginManagement(resolved: ResolvedProject, surefireExtras: string[]): XmlNode {
  const has = (id: string): ResolvedOption | undefined => resolved.options.find((o) => o.option.id === id);
  const aspectj = has('aspectj');
  const agent = aspectj?.variant.artifacts.find(isAgent);
  const agentVersion = aspectj && agent ? `\${${propertyName(aspectj.option, agent)}}` : undefined;

  const mockito = has('mockito');
  const mockitoCore = mockito?.variant.artifacts.find((a) => a.groupId === MOCKITO_CORE.groupId && a.artifactId === MOCKITO_CORE.artifactId);
  const mockitoVersion = mockito && mockitoCore ? `\${${propertyName(mockito.option, mockitoCore)}}` : undefined;
  // `${argLine}` is interpolated at model build, where a CLI -DargLine wins over the empty root property;
  // `@{argLine}` stays late-bound for plugins that set it during the build (e.g. JaCoCo). R13.
  const agents = [
    agentVersion !== undefined &&
      `-javaagent:"\${settings.localRepository}/org/aspectj/aspectjweaver/${agentVersion}/aspectjweaver-${agentVersion}.jar"`,
    // Mockito (JDK 21+) asks for its agent at start-up; the jar is a test dependency, so it is in the local repository.
    mockitoVersion !== undefined &&
      `-javaagent:"\${settings.localRepository}/org/mockito/mockito-core/${mockitoVersion}/mockito-core-${mockitoVersion}.jar"`,
  ].filter((a): a is string => typeof a === 'string');

  // Project-wide Surefire settings belong here, not in a root `plugins` fragment: in a single-module project
  // the runner's Surefire fragment also lands on the root, and two `<plugin>`s with one key make Maven warn
  // that plugin keys "must be unique".
  const surefire = plugin(MAVEN_PLUGINS, 'maven-surefire-plugin', [
    el('version', PLUGIN_VERSIONS.surefire),
    section('configuration', [
      agents.length > 0 && el('argLine', ['@{argLine} ${argLine}', ...agents].join(' ')),
      has('allure') &&
        el('systemPropertyVariables', [
          // One results directory for all modules, so a single report covers the whole project.
          el('allure.results.directory', '${maven.multiModuleProjectDirectory}/target/allure-results'),
        ]),
      ...surefireExtras.map(raw),
    ]),
    agentVersion !== undefined &&
      el('dependencies', [dependency({ ...ASPECTJ_WEAVER }, { version: agentVersion })]),
  ]);

  return el('pluginManagement', [
    el('plugins', [
      plugin(MAVEN_PLUGINS, 'maven-compiler-plugin', [
        el('version', PLUGIN_VERSIONS.compiler),
        el('configuration', [
          el('release', '${maven.compiler.release}'),
          // Manifold runs as a javac plugin in a forked compiler.
          has('manifold') && el('fork', 'true'),
          has('manifold') && el('compilerArgs', [el('arg', '-Xplugin:Manifold')]),
          // Absent without a processor: javac then keeps its default discovery.
          section(
            'annotationProcessorPaths',
            processorPaths(resolved).map((p) =>
              el('path', [el('groupId', p.groupId), el('artifactId', p.artifactId), el('version', p.version)]),
            ),
          ),
        ]),
      ]),
      plugin(MAVEN_PLUGINS, 'maven-resources-plugin', [el('version', PLUGIN_VERSIONS.resources)]),
      surefire,
      plugin(MAVEN_PLUGINS, 'maven-enforcer-plugin', [el('version', PLUGIN_VERSIONS.enforcer)]),
      has('allure') &&
        plugin('io.qameta.allure', 'allure-maven', [
          el('version', PLUGIN_VERSIONS.allureMaven),
          el('configuration', [
            el('reportVersion', has('allure3') ? PLUGIN_VERSIONS.allureReport3 : PLUGIN_VERSIONS.allureReport2),
          ]),
        ]),
    ]),
  ]);
}

function enforcer(javaVersion: number): XmlNode {
  return plugin(MAVEN_PLUGINS, 'maven-enforcer-plugin', [
    el('executions', [
      el('execution', [
        el('id', 'enforce'),
        el('goals', [el('goal', 'enforce')]),
        el('configuration', [
          el('rules', [
            el('requireJavaVersion', [el('version', `[${javaVersion},)`)]),
            el('requireMavenVersion', [el('version', MIN_MAVEN)]),
            el('dependencyConvergence'),
            el('banDuplicatePomDependencyVersions'),
          ]),
        ]),
      ]),
    ]),
  ]);
}

/**
 * `smoke` runs tests tagged (JUnit) / grouped (TestNG) `smoke`; `regression` and no profile run everything.
 * The same `<groups>` filter serves both runners: since Surefire 3.6.0 TestNG runs on the JUnit Platform
 * (TestNG engine), where groups are tags, and `<suiteXmlFiles>` is rejected. `smokeExtras` (the `smoke`
 * fragments) are added to the profile's Surefire configuration, e.g. a filter the `<groups>` tag cannot express.
 */
function standardProfiles(smokeExtras: string[]): XmlNode[] {
  const smoke = el('profile', [
    el('id', 'smoke'),
    el('build', [
      el('pluginManagement', [
        el('plugins', [
          plugin(MAVEN_PLUGINS, 'maven-surefire-plugin', [
            el('configuration', [el('groups', 'smoke'), ...smokeExtras.map(raw)]),
          ]),
        ]),
      ]),
    ]),
  ]);
  return [smoke, el('profile', [el('id', 'regression')])];
}

// ---------------------------------------------------------------- POM assembly

function parentOf(root: ModuleNode, target: ModuleNode): ModuleNode | undefined {
  for (const child of root.children) {
    if (child === target) return root;
    const found = parentOf(child, target);
    if (found) return found;
  }
  return undefined;
}

/** `to` relative to `from` (both POSIX dirs relative to the project root, '' = root). */
function relativeDir(from: string, to: string): string {
  const a = from ? from.split('/') : [];
  const b = to ? to.split('/') : [];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}

function modulesSection(module: ModuleNode): XmlNode | undefined {
  return section('modules', module.children.map((c) => el('module', relativeDir(module.dir, c.dir))));
}

function document(children: Child[]): string {
  const project: XmlNode = {
    tag: 'project',
    attrs: [
      ['xmlns', 'http://maven.apache.org/POM/4.0.0'],
      ['xmlns:xsi', 'http://www.w3.org/2001/XMLSchema-instance'],
      ['xsi:schemaLocation', 'http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd'],
    ],
    children: [el('modelVersion', '4.0.0'), ...children.filter((c): c is XmlNode => Boolean(c))],
  };
  return ['<?xml version="1.0" encoding="UTF-8"?>', ...serialize(project, 0), ''].join('\n');
}

/**
 * Assembles the `pom.xml` of `module`. The root POM holds every version (properties,
 * dependencyManagement, pluginManagement), the enforcer and the standard profiles; child POMs
 * reference their direct parent and declare dependencies without library versions.
 */
export function buildPom(resolved: ResolvedProject, module: ModuleNode, fragments: PomFragments): string {
  const { project } = resolved;
  const pluginFragments = fragments.plugins.map(raw);
  const profileFragments = fragments.profiles.map(raw);
  const dependencies = dependenciesSection(resolved, module, fragments.dependencies);

  if (module === resolved.modules) {
    const properties = el('properties', [
      el('maven.compiler.release', String(resolved.javaVersion)),
      el('project.build.sourceEncoding', 'UTF-8'),
      // Empty default so Surefire's late-bound `@{argLine}` resolves when nothing else sets it (R13).
      el('argLine', ''),
      ...Object.entries(versionProperties(resolved)).map(([k, v]) => el(k, v)),
    ]);
    return document([
      el('groupId', project.groupId),
      el('artifactId', project.artifactId),
      el('version', project.version),
      el('packaging', module.packaging),
      el('name', project.name),
      el('description', project.description),
      properties,
      modulesSection(module),
      dependencyManagement(resolved),
      dependencies,
      el('build', [pluginManagement(resolved, fragments.surefire ?? []), el('plugins', [enforcer(resolved.javaVersion), ...pluginFragments])]),
      el('profiles', [...standardProfiles(fragments.smoke ?? []), ...profileFragments]),
    ]);
  }

  if (fragments.smoke?.length) throw new Error(`Smoke profile fragments belong to the root POM, not to "${module.name}".`);
  if (fragments.surefire?.length) throw new Error(`Surefire fragments belong to the root POM, not to "${module.name}".`);
  const parent = parentOf(resolved.modules, module);
  if (!parent) throw new Error(`Module "${module.name}" is not part of the resolved module tree.`);
  const relativePath = relativeDir(module.dir, parent.dir);
  return document([
    el('parent', [
      el('groupId', project.groupId),
      el('artifactId', moduleArtifactId(resolved, parent.name)),
      el('version', project.version),
      relativePath !== '..' && el('relativePath', relativePath ? `${relativePath}/pom.xml` : 'pom.xml'),
    ]),
    el('artifactId', moduleArtifactId(resolved, module.name)),
    module.packaging === 'pom' && el('packaging', 'pom'),
    modulesSection(module),
    dependencies,
    section('build', [section('plugins', pluginFragments)]),
    section('profiles', profileFragments),
  ]);
}
