/**
 * Turns a `ResolvedProject` plus a template tree into the files of the generated project.
 *
 * Template folders are the `templates` of every resolved option (catalog order, each folder once).
 * Inside a folder:
 * - `src/main/**` goes to the option's library module: multi-module → `framework-ui` for ui options,
 *   `framework-api` for api options, `framework-core` for all others (core-, root- and tests-kind);
 *   single-module → the project root.
 * - `src/test/**` goes to the tests modules of the option: for ui / api options the tests modules of that
 *   kind (`ui-tests` / `api-tests`, so UI and API examples are not duplicated into `e2e-tests`), for all
 *   other options every tests module (`*-tests`); multi-module without tests modules → `framework-core`;
 *   single-module → the project root.
 * - `pom/<target>/<section>.xml[.hbs]` is a POM fragment, never emitted as a file. `<section>` is
 *   `plugins` (→ `<build><plugins>`), `profiles` (→ `<profiles>`), `dependencies` (→ `<dependencies>`) or
 *   `smoke` (→ the Surefire `<configuration>` of the standard `smoke` profile; `root` target only) or
 *   `surefire` (→ the Surefire `<configuration>` in the root `pluginManagement`, used by every run; `root` target only);
 *   `<target>` is `root` (the project root POM), `library` (the option's library module, as for
 *   `src/main`) or `tests` (the option's tests modules, as for `src/test`). In single-module all targets are
 *   the root POM. Fragments are appended in option order.
 * - Everything else (README.md, mvnw*, .mvn/, dotfiles, .github/, ...) goes to the project root only.
 *
 * File names may contain the tokens `{{packagePath}}` (base package as a path), `{{env}}` (one file
 * per environment) and `{{adr}}` (one file per architecture decision record, see `adrRecords`). `*.hbs` files are rendered with a `TemplateContext` (the target module as `module`, the
 * options whose `src/test` templates go to that module as `here`)
 * and lose the suffix; a rendered file or fragment that is blank is skipped, so whole files can be made
 * conditional with `{{#if}}`. Other files are copied verbatim. Line endings are normalized: CRLF for
 * `*.cmd` / `*.bat`, LF otherwise, whatever the template checkout uses. `mvnw` and `*.sh` get mode 0755.
 * Every module's `pom.xml` comes from `buildPom`. Output paths are POSIX, relative to the project root.
 */
import { displayProject, optionWarnings } from '@fb/engine';
import type { ModuleNode, Option, ResolvedProject, Selection } from '@fb/engine';
import { adrRecords, LEARNING_STEP } from './adr.ts';
import type { AdrRecord } from './adr.ts';
import { buildGradle, emptyGradleFragments } from './gradle.ts';
import type { GradleFragments } from './gradle.ts';
import { buildPom, versionProperties } from './pom.ts';
import type { PomFragments } from './pom.ts';
import { renderTemplate } from './render.ts';
import type {
  Caveat,
  DomainNotes,
  LearnContext,
  LearnLocation,
  LearnStep,
  NonfunctionalRun,
  StackEntry,
  TemplateContext,
} from './render.ts';
import type { TemplateSource } from './template-source.ts';
import { generateTypeScript } from './typescript/generate-ts.ts';
import { generatePython } from './python/generate-py.ts';

export type FileTree = Map<string, { content: string | Uint8Array; mode?: number }>;

export interface GeneratorMeta {
  generatorVersion: string;
}

const EXECUTABLE = 0o755;
const PATH_TOKENS = new Set(['packagePath', 'env', 'adr']);
const FRAGMENT = /^pom\/(root|library|tests)\/(plugins|profiles|dependencies|smoke|surefire)\.xml(?:\.hbs)?$/;
const GRADLE_FRAGMENT = /^gradle-build\/(root|library|tests)\/(build|dependencies|test|smoke|project|classpath)\.kts(?:\.hbs)?$/;
/** Template subtrees emitted only for one build tool, without the prefix (plan 6a: the wrappers). */
const BUILD_TOOL_DIRS = { maven: '_maven/', gradle: '_gradle/' } as const;
/** A binary file kept as base64 text in the template tree (the browser bundle imports templates as text). */
const BASE64 = '.base64';

function decodeBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function walk(node: ModuleNode): ModuleNode[] {
  return [node, ...node.children.flatMap(walk)];
}

const isTestsModule = (m: ModuleNode): boolean => m.kind.startsWith('tests-');

interface Placement {
  root: ModuleNode;
  library(option: Option): ModuleNode;
  tests(option: Option): ModuleNode[];
}

// Option module kinds that have their own library module (framework-<kind>) and tests module (<kind>-tests).
const LIBRARY_KINDS = new Set<ModuleNode['kind']>(['ui', 'api', 'db', 'mobile', 'hardware', 'protocols']);

function placement(resolved: ResolvedProject): Placement {
  const root = resolved.modules;
  if (resolved.structure === 'single') return { root, library: () => root, tests: () => [root] };
  const all = walk(root);
  const core = all.find((m) => m.kind === 'core');
  if (!core) throw new Error('Multi-module project has no core module.');
  const byKind = (kind: ModuleNode['kind']): ModuleNode => all.find((m) => m.kind === kind) ?? core;
  const tests = all.filter(isTestsModule);
  const everyTests = tests.length ? tests : [core];
  return {
    root,
    library: (option) => (LIBRARY_KINDS.has(option.module) ? byKind(option.module) : core),
    tests: (option) => {
      // An option of a tests-<kind> module (for example the API extras: tests-api) is written to that module only.
      const domain = LIBRARY_KINDS.has(option.module)
        ? `tests-${option.module}`
        : option.module.startsWith('tests-')
          ? option.module
          : undefined;
      const own = tests.filter((m) => m.kind === domain);
      return own.length ? own : everyTests;
    },
  };
}

// ---------------------------------------------------------------- Tutorial (plan 5d)

const LEARN_FILES = 5;
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** What TUTORIAL.md describes: the chosen steps, their options with the files they produced, and where code lives. */
function learnContext(
  resolved: ResolvedProject,
  producedBy: Map<string, string[]>,
  where: Placement,
  primary: ModuleNode,
): LearnContext {
  const steps: LearnStep[] = [];
  for (const step of [...resolved.catalog.steps].sort((a, b) => a.order - b.order)) {
    if (step.id === LEARNING_STEP) continue;
    const options = resolved.options
      .filter(({ option }) => option.step === step.id)
      .map(({ option, variant, auto }) => {
        const files = producedBy.get(option.id) ?? [];
        return {
          id: option.id,
          name: option.name,
          version: variant.version,
          auto,
          summary: { en: collapse(option.summary.en), uk: collapse(option.summary.uk) },
          files: files.slice(0, LEARN_FILES),
          moreFiles: Math.max(0, files.length - LEARN_FILES),
        };
      });
    if (options.length === 0) continue;
    steps.push({
      id: step.id,
      title: step.title,
      learn: { en: collapse(step.learn?.en ?? ''), uk: collapse(step.learn?.uk ?? '') },
      options,
    });
  }
  const packagePath = resolved.project.basePackage.replace(/\./g, '/');
  const location = (module: ModuleNode): LearnLocation => ({
    dir: module.dir === '' ? '.' : module.dir,
    main: join(module.dir, `src/main/java/${packagePath}`),
    test: join(module.dir, `src/test/java/${packagePath}`),
    mainResources: join(module.dir, 'src/main/resources'),
    testResources: join(module.dir, 'src/test/resources'),
  });
  // Placement reads only the option's module kind.
  const ofKind = (module: Option['module']): Option => ({ module }) as Option;
  return {
    steps,
    at: {
      core: location(where.library(ofKind('core'))),
      ui: location(where.library(ofKind('ui'))),
      api: location(where.library(ofKind('api'))),
      tests: location(primary),
      uiTests: location(where.tests(ofKind('ui'))[0]!),
      apiTests: location(where.tests(ofKind('api'))[0]!),
    },
  };
}

// ---------------------------------------------------------------- README helpers

const MODULE_NOTES: Record<ModuleNode['kind'], string> = {
  root: 'parent POM: versions, plugins, profiles',
  group: 'aggregator POM',
  core: 'configuration, demo SUT, shared code',
  ui: 'UI library: browser setup, page objects',
  api: 'API library: client, services, models, stubs',
  db: 'DB library: connection pool, repositories, schema',
  mobile: 'mobile library: Appium capabilities, driver factory, screen objects',
  hardware: 'hardware library: QAT core, device clients, protocol simulators',
  'tests-ui': 'UI tests',
  'tests-api': 'API tests',
  'tests-db': 'database tests',
  'tests-mobile': 'mobile tests: device-free smoke checks and device tests (profile mobile)',
  'tests-hardware': 'hardware tests: QAT procedures against the protocol simulators',
  protocols: 'protocols library: gRPC, message formats, WebSocket and messaging clients',
  'tests-protocols': 'protocol tests against in-process servers (docker group for brokers)',
  'tests-e2e': 'tests that combine UI and API; ships with the framework smoke checks',
  'tests-nonfunctional': 'non-functional tests: Gatling simulations, security and resilience checks',
};

/** Notes that differ when the example layer (demo SUT, API stubs, example tests) is omitted. */
const NO_EXAMPLES_NOTES: Partial<Record<ModuleNode['kind'], string>> = {
  core: 'configuration, shared code',
  api: 'API library: client',
};

/** The notes of the root and of the aggregator folders in a Gradle build (plan 6a). */
const GRADLE_NOTES: Partial<Record<ModuleNode['kind'], string>> = {
  root: 'root build: settings, version catalog (gradle/), shared build logic',
  group: 'folder of modules',
};

const usesGradle = (resolved: ResolvedProject): boolean => resolved.options.some(({ option }) => option.id === 'gradle');

function structureTree(resolved: ResolvedProject): string {
  const root = resolved.modules;
  const single = resolved.structure === 'single';
  const examples = resolved.project.includeExamples;
  const gradle = usesGradle(resolved);
  const note = (kind: ModuleNode['kind']): string =>
    (gradle ? GRADLE_NOTES[kind] : undefined) ?? (examples ? undefined : NO_EXAMPLES_NOTES[kind]) ?? MODULE_NOTES[kind];
  const rootNote = single ? (gradle ? 'build.gradle.kts, Gradle Wrapper' : 'pom.xml, Maven Wrapper') : note('root');
  const rows: [string, string][] = [[`${root.name}/`, rootNote]];
  if (single) {
    const entries: [string, string][] = [
      ['src/main/java/', examples ? 'framework code: configuration, demo SUT' : 'framework code: configuration'],
      ['src/main/resources/', examples ? 'config/<env>.properties, demo SUT pages' : 'config/<env>.properties'],
      ['src/test/java/', 'tests and runner integration'],
      ['src/test/resources/', 'runner and logging configuration'],
    ];
    entries.forEach(([name, note], i) => rows.push([`${i === entries.length - 1 ? '└── ' : '├── '}${name}`, note]));
  } else {
    const visit = (node: ModuleNode, prefix: string): void => {
      node.children.forEach((child, i) => {
        const last = i === node.children.length - 1;
        rows.push([`${prefix}${last ? '└── ' : '├── '}${child.name}/`, note(child.kind)]);
        visit(child, `${prefix}${last ? '    ' : '│   '}`);
      });
    };
    visit(root, '');
  }
  const width = Math.max(...rows.map(([name]) => name.length)) + 2;
  return rows.map(([name, note]) => `${name.padEnd(width)}${note}`.trimEnd()).join('\n');
}

function stack(resolved: ResolvedProject): StackEntry[] {
  return resolved.options.map(({ option, variant }) => ({
    id: option.id,
    name: option.name,
    summary: option.summary.en.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'),
    version: variant.version,
  }));
}

/**
 * The selection with its keys in a fixed order (`language` for a non-Java language only (plan 7a), `project`, `structure`,
 * `choices`, then the optional `moduleRenames` and `preset`), so `framework-builder.json` does not depend on how the caller
 * built the object (browser and CLI ZIPs match) and a Java selection is written as before plan 7a.
 */
export function canonicalSelection(selection: Selection): Selection {
  const { language, project, structure, choices, moduleRenames, preset } = selection;
  return {
    ...(language === undefined || language === 'java' ? {} : { language }),
    project,
    structure,
    choices,
    ...(moduleRenames === undefined ? {} : { moduleRenames }),
    ...(preset === undefined ? {} : { preset }),
  };
}

/** The README "Domain notes" of the selection's domain preset (plan 3l); `null` for Generic. */
function domainNotes(resolved: ResolvedProject): DomainNotes | null {
  const id = resolved.selection.preset;
  if (id === undefined) return null;
  const preset = resolved.catalog.presets?.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown domain preset "${id}".`);
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
  const selected = new Set(resolved.options.map((o) => o.option.id));
  const names = new Map(resolved.catalog.options.map((o) => [o.id, o.name]));
  return {
    title: flat(preset.title.en),
    summary: flat(preset.summary.en),
    notes: preset.notes.map((n) => flat(n.en)),
    recommendations: preset.recommends.map((r) => ({
      name: names.get(r.option) ?? r.option,
      reason: flat(r.reason.en),
      selected: selected.has(r.option),
    })),
  };
}

/** `warnWith` warnings of the resolved options (selected plus auto-included), for the README. */
function caveats(resolved: ResolvedProject): Caveat[] {
  const selected = new Set(resolved.options.map((o) => o.option.id));
  return resolved.options.flatMap(({ option }) =>
    optionWarnings(option, selected).map((w) => ({ name: option.name, reason: w.en.replace(/\s+/g, ' ').trim() })),
  );
}

// ---------------------------------------------------------------- generation

function expandPath(path: string, sourcePath: string): (values: Record<string, string>) => string {
  for (const [token, name] of path.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!PATH_TOKENS.has(name!)) throw new Error(`Unknown path token "${token}" in template "${sourcePath}".`);
  }
  return (values) => path.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name]!);
}

function normalizeLineEndings(path: string, content: string): string {
  const lf = content.replace(/\r\n?/g, '\n');
  return /\.(cmd|bat)$/i.test(path) ? lf.replace(/\n/g, '\r\n') : lf;
}

const join = (dir: string, path: string): string => (dir ? `${dir}/${path}` : path);

// The values of the `browser` configuration key in matrix order, and the Playwright browser each one needs (install-deps).
const BROWSER_ORDER = ['chrome', 'firefox', 'edge', 'webkit'];
const PLAYWRIGHT_BROWSER: Record<string, string> = { chrome: 'chromium', firefox: 'firefox', edge: 'chromium', webkit: 'webkit' };

/**
 * Generates the project in the resolved language (plan 7a): Java with `generateJava` (below), TypeScript with
 * `generateTypeScript` (`typescript/generate-ts.ts`), Python with `generatePython` (`python/generate-py.ts`, plan 9a).
 */
export function generate(resolved: ResolvedProject, templates: TemplateSource, meta: GeneratorMeta): FileTree {
  switch (resolved.language) {
    case 'java':
      return generateJava(resolved, templates, meta);
    case 'typescript':
      return generateTypeScript(resolved, templates, meta);
    case 'python':
      return generatePython(resolved, templates, meta);
    default:
      throw new Error(`No generator for language "${String(resolved.language satisfies never)}".`);
  }
}

function generateJava(resolved: ResolvedProject, templates: TemplateSource, meta: GeneratorMeta): FileTree {
  const { project } = resolved;
  const where = placement(resolved);
  const defaultEnv = project.environments[0];
  if (defaultEnv === undefined) throw new Error('Project has no environments.');

  const has: Record<string, boolean> = Object.fromEntries(resolved.options.map((o) => [o.option.id, true]));
  // Derived flag: the Jupiter API runners (JUnit 5 and JUnit 6) share one set of templates.
  if (has['junit5'] || has['junit6']) has['jupiter'] = true;
  // Derived flag: Cucumber and Serenity BDD both run Gherkin scenarios (they replace the classic example tests).
  if (has['cucumber'] || has['serenity']) has['bdd'] = true;
  // Derived flag: a BDD project with a dependency-injection container (PicoContainer, Spring or Guice): step classes take
  // the shared ScenarioContext in their constructor. The catalog gives every BDD project exactly one container.
  if (has['bdd'] && (has['picocontainer'] || has['spring-di'] || has['guice'])) has['bddDi'] = true;
  // Derived flag: at least two web UI engines are selected, so the shared engine layer (ui.Ui) is generated.
  if ((['playwright', 'selenium', 'selenide'] as const).filter((id) => has[id]).length >= 2) has['multiWeb'] = true;

  // Derived flag: at least one HTTP API client (or Karate) is selected (the shared API layer, stubs and BDD API steps exist).
  if ((['rest-assured', 'retrofit', 'okhttp', 'java-httpclient', 'playwright-api', 'karate'] as const).some((id) => has[id])) {
    has['httpApi'] = true;
  }

  // Derived flags of the Database step: a relational access library, a migration tool, a Redis client, any database client at all.
  if ((['jdbc', 'spring-jdbc', 'jdbi', 'hibernate', 'mybatis'] as const).some((id) => has[id])) has['relationalDb'] = true;
  if ((['flyway', 'liquibase'] as const).some((id) => has[id])) has['dbMigrations'] = true;
  if ((['jedis', 'lettuce'] as const).some((id) => has[id])) has['redis'] = true;
  if (has['relationalDb'] || (['mongodb', 'jedis', 'lettuce'] as const).some((id) => has[id])) has['anyDb'] = true;

  // Mobile step (plan 3g): any mobile option; aliases of the hyphenated platform and cloud option ids; a cloud preset.
  if (resolved.options.some(({ option }) => option.step === 'mobile')) has['mobile'] = true;
  if (has['appium-android']) has['appiumAndroid'] = true;
  if (has['appium-ios']) has['appiumIos'] = true;
  if (has['sauce-labs']) has['sauceLabs'] = true;
  if (has['browserstack'] || has['sauce-labs']) has['mobileCloud'] = true;

  // Hardware / QAT step (plan 3h): any hardware option (the shared QAT core); aliases of the hyphenated protocol option ids.
  if (resolved.options.some(({ option }) => option.step === 'hardware')) has['hardware'] = true;
  if (has['modbus-j2mod']) has['qatModbus'] = true;
  if (has['mqtt-hivemq']) has['qatMqtt'] = true;
  if (has['opcua-milo']) has['qatOpcUa'] = true;
  if (has['snmp-snmp4j']) has['qatSnmp'] = true;
  if (has['serial-jserialcomm']) has['qatSerial'] = true;
  if (has['scpi-socket']) has['qatScpi'] = true;

  // Other protocols step (plan 3i): any protocols option; aliases of the hyphenated option ids; code generated at build
  // time (protoc for .proto files, avro-maven-plugin for .avsc schemas); tests that need Docker (the docker profile).
  if (resolved.options.some(({ option }) => option.step === 'protocols')) has['protocols'] = true;
  if (has['graphql-rest-assured']) has['graphqlRestAssured'] = true;
  if (has['soap-rest-assured']) has['soapRestAssured'] = true;
  if (has['grpc-java']) has['grpcJava'] = true;
  if (has['protobuf-java']) has['protobufJava'] = true;
  if (has['websocket-okhttp']) has['websocketOkhttp'] = true;
  if (has['websocket-tyrus']) has['websocketTyrus'] = true;
  if (has['playwright-websocket']) has['playwrightWebsocket'] = true;
  if (has['kafka-clients']) has['kafkaClients'] = true;
  if (has['hapi-fhir']) has['hapiFhir'] = true;
  if (has['prowide-swift']) has['prowideSwift'] = true;
  if (has['streaming-manifests']) has['streamingManifests'] = true;
  if (has['protobuf-java'] || has['avro']) has['generatedCode'] = true;
  if (has['testcontainers'] || has['kafka-clients'] || has['rabbitmq'] || has['toxiproxy']) has['dockerTests'] = true;

  // Non-functional testing step (plan 3j): any option of the step; aliases of the hyphenated option ids; an axe-core
  // option (`has.a11y`); a security check (ZAP or Dependency-Check). Toxiproxy runs in Docker (`has.dockerTests` above).
  if (resolved.options.some(({ option }) => option.step === 'nonfunctional')) has['nonfunctional'] = true;
  if (has['axe-selenium']) has['axeSelenium'] = true;
  if (has['axe-playwright']) has['axePlaywright'] = true;
  if (has['axe-selenium'] || has['axe-playwright']) has['a11y'] = true;
  if (has['visual-comparator']) has['visualComparator'] = true;
  if (has['dependency-check']) has['dependencyCheck'] = true;
  if (has['zap'] || has['dependency-check']) has['securityChecks'] = true;
  if (has['slf4j-logback']) has['slf4jLogback'] = true;

  // Infrastructure step (plan 3k): any option of the step; its groups (container tool, cloud browser farm, auth provider,
  // secret store); aliases of the hyphenated option ids. Remote Selenium = the grid or a farm (RemoteWebDriver); the shared
  // JSON reader serves AuthClient and the secret stores; `cloud` checks need a personal or paid account.
  const infra = resolved.options.filter(({ option }) => option.step === 'infrastructure');
  const inInfraGroup = (group: string): boolean => infra.some(({ option }) => option.group === group);
  if (infra.length > 0) has['infrastructure'] = true;
  if (inInfraGroup('containers')) has['containers'] = true;
  if (has['selenium-grid']) has['seleniumGrid'] = true;
  if (has['playwright-server']) has['playwrightServer'] = true;
  if (inInfraGroup('cloud-browsers')) has['browserCloud'] = true;
  if (has['browserstack-web']) has['browserstackWeb'] = true;
  if (has['sauce-labs-web']) has['sauceLabsWeb'] = true;
  if (has['testmu-ai-web']) has['testmuAiWeb'] = true;
  if (has['seleniumGrid'] || has['browserCloud']) has['remoteSelenium'] = true;
  if (inInfraGroup('auth')) has['authClient'] = true;
  if (has['entra-id']) has['entraId'] = true;
  if (has['generic-oidc']) has['genericOidc'] = true;
  if (inInfraGroup('secrets')) has['secretStore'] = true;
  if (has['hashicorp-vault']) has['hashicorpVault'] = true;
  if (has['aws-secrets-manager']) has['awsSecretsManager'] = true;
  if (has['authClient'] || has['secretStore']) has['infraJson'] = true;
  if (has['browserCloud'] || (has['authClient'] && !has['keycloak']) || has['awsSecretsManager']) has['cloudTests'] = true;
  if (has['selenium-grid'] || has['playwright-server'] || has['keycloak'] || has['hashicorp-vault']) has['dockerTests'] = true;

  // Derived flags of the Test data step: a data generator (any of them), a data source format (any `data-*` option).
  if ((['datafaker', 'instancio', 'easy-random'] as const).some((id) => has[id])) has['testData'] = true;
  if ((['data-json', 'data-yaml', 'data-csv', 'data-excel'] as const).some((id) => has[id])) has['dataSources'] = true;
  // Derived flag: a logging backend (SLF4J + Logback or Log4j 2) is selected, so the test name goes into the logging context.
  if (has['slf4j-logback'] || has['log4j2']) has['logging'] = true;

  // Derived flag: a retry mechanism (JUnit Pioneer, the TestNG retry analyzer or Surefire re-run) is selected. The catalog allows one.
  if (has['junit-pioneer'] || has['testng-retry'] || has['surefire-rerun']) has['retry'] = true;
  // Handlebars-friendly aliases of the retry option ids (`has.junitPioneer`, `has.testngRetry`, `has.surefireRerun`).
  if (has['junit-pioneer']) has['junitPioneer'] = true;
  if (has['testng-retry']) has['testngRetry'] = true;
  if (has['surefire-rerun']) has['surefireRerun'] = true;

  // Derived flag: a utility that has a README snippet is selected; the README's "Utilities" section is written only then.
  if ((['lombok', 'mapstruct', 'manifold', 'commons-lang3', 'commons-io', 'commons-text', 'guava', 'awaitility', 'pdfbox', 'jsoup', 'mockito', 'greenmail', 'angus-mail', 'hibernate-validator', 'reflections', 'classgraph', 'aws-sdk', 'azure-sdk', 'google-cloud', 'minio', 'bouncy-castle', 'nimbus-jose-jwt', 'jsch'] as const).some((id) => has[id])) has['utilities'] = true;

  // Handlebars-friendly alias of the `easy-random` option id (`has.easyRandom`).
  if (has['easy-random']) has['easyRandom'] = true;

  // Handlebars-friendly aliases of the configuration library option ids (`has.typesafeConfig`, `has.smallryeConfig`, `has.ownerConfig`).
  if (has['typesafe-config']) has['typesafeConfig'] = true;
  if (has['smallrye-config']) has['smallryeConfig'] = true;
  if (has['owner']) has['ownerConfig'] = true;
  // Derived flag: a configuration library replaces the file layer of ConfigLoader (any of the three).
  if (has['typesafe-config'] || has['smallrye-config'] || has['owner']) has['configLayer'] = true;

  // Derived flag: a test management system is integrated (the README's "Test management" section is written only then).
  if ((['qase', 'xray', 'zephyr-scale', 'testrail', 'allure-testops', 'azure-test-plans'] as const).some((id) => has[id])) {
    has['tms'] = true;
  }
  // Handlebars-friendly aliases of the hyphenated test management and pattern option ids.
  if (has['zephyr-scale']) has['zephyrScale'] = true;
  if (has['allure-testops']) has['allureTestops'] = true;
  if (has['azure-test-plans']) has['azureTestPlans'] = true;
  if (has['page-factory']) has['pageFactory'] = true;
  if (has['object-mother']) has['objectMother'] = true;
  if (has['agents-md']) has['agentsMd'] = true;
  // `has.adr` needs no alias. The ADR records are built from step membership (never from option id lists).
  // Derived flag: a code check runs in `mvnw verify` (the CI quality job, the README's "Code quality" checks).
  if ((['spotless', 'checkstyle', 'pmd', 'spotbugs'] as const).some((id) => has[id])) has['qualityChecks'] = true;
  // Handlebars-friendly aliases of the hyphenated CI and version control option ids.
  if (has['github-actions']) has['githubActions'] = true;
  if (has['gitlab-ci']) has['gitlabCi'] = true;
  if (has['azure-pipelines']) has['azurePipelines'] = true;
  if (has['bitbucket-pipelines']) has['bitbucketPipelines'] = true;
  if (has['azure-repos']) has['azureRepos'] = true;
  // Derived flags by step membership: any CI is chosen (the README's "Continuous integration" section); a web UI engine
  // is chosen, or Serenity BDD (it drives a browser itself); the Docker-based CIs then use the image with a browser.
  if (resolved.options.some(({ option }) => option.step === 'ci')) has['anyCi'] = true;
  // Learning mode (plan 5d): an option of the Learning step (a tutorial) is chosen.
  if (resolved.options.some(({ option }) => option.step === LEARNING_STEP)) has['learningMode'] = true;
  if (has['serenity'] || resolved.options.some(({ option }) => option.step === 'web')) has['webUi'] = true;
  // Browsers step (plan 3e3): the chosen browsers in a fixed order, Chrome when none is chosen; the first is the default of
  // the `browser` key, and two or more make every CI run the tests once per browser (`has.browserMatrix`).
  const chosenBrowsers = new Set(resolved.options.filter(({ option }) => option.step === 'browsers').map(({ option }) => option.id));
  const browsers = BROWSER_ORDER.filter((id) => chosenBrowsers.has(id));
  if (browsers.length === 0) browsers.push('chrome');
  if (browsers.length >= 2) has['browserMatrix'] = true;
  // Playwright runs Edge through the installed Microsoft Edge (channel msedge); the CI installs it when it is missing.
  if (has['playwright'] && has['edge']) has['playwrightEdge'] = true;
  const playwrightDeps = [...new Set(browsers.map((id) => PLAYWRIGHT_BROWSER[id] ?? 'chromium'))].join(' ');

  // Per module: the options whose src/test templates are placed there (memoized; modules are compared by identity).
  const hereCache = new Map<ModuleNode, Record<string, boolean>>();
  const here = (module: ModuleNode): Record<string, boolean> => {
    let flags = hereCache.get(module);
    if (!flags) {
      flags = Object.fromEntries(
        resolved.options.filter(({ option }) => where.tests(option).includes(module)).map(({ option }) => [option.id, true]),
      );
      hereCache.set(module, flags);
    }
    return flags;
  };

  // The tags (JUnit) / groups (TestNG) that the default run and the smoke profile skip; each has a profile that runs it.
  const excludedGroups = [
    has['dockerTests'] && 'docker',
    has['mobile'] && 'mobile',
    has['a11y'] && 'a11y',
    has['visualComparator'] && 'visual',
    has['zap'] && 'security',
    has['cloudTests'] && 'cloud',
  ]
    .filter((tag): tag is string => typeof tag === 'string')
    .join(',');
  // The runs of the CI nonfunctional job (plan 3j), one Maven call per chosen profile.
  const nonfunctionalRuns: NonfunctionalRun[] = [];
  if (has['a11y']) nonfunctionalRuns.push({ profile: 'a11y', goal: 'test', title: 'accessibility checks', nvd: false });
  if (has['visualComparator']) nonfunctionalRuns.push({ profile: 'visual', goal: 'test', title: 'visual comparison', nvd: false });
  if (has['gatling']) nonfunctionalRuns.push({ profile: 'perf', goal: 'verify', title: 'load test', nvd: false });
  if (has['securityChecks']) {
    nonfunctionalRuns.push({ profile: 'security', goal: 'verify', title: 'security checks', nvd: has['dependency-check'] === true });
  }

  // The module that gets the tests written once per project (plan 3k): the first tests module, else where tests go.
  const modules = walk(where.root);
  const primary = resolved.structure === 'single' ? where.root : (modules.find(isTestsModule) ?? modules.find((m) => m.kind === 'core') ?? where.root);

  // Plan 6c: the documentation (README, ADRs, TUTORIAL.md) shows the catalog texts of the selection (`textsWith`); the
  // build files and sources read `resolved`.
  const view = displayProject(resolved);
  const adrs = adrRecords(view);
  const base: Omit<TemplateContext, 'module' | 'env' | 'here' | 'adr' | 'primaryTests' | 'learn'> = {
    project,
    javaVersion: resolved.javaVersion,
    runner: resolved.runner,
    has,
    root: resolved.modules,
    versions: versionProperties(resolved),
    gradlePlugins: Object.fromEntries(
      resolved.options.flatMap(({ variant }) => (variant.gradlePlugins ?? []).flatMap((p) => (p.version === undefined ? [] : [[p.id, p.version]]))),
    ),
    packagePath: project.basePackage.replace(/\./g, '/'),
    defaultEnv,
    browsers,
    defaultBrowser: browsers[0]!,
    playwrightDeps,
    excludedGroups,
    nonfunctionalRuns,
    generatorVersion: meta.generatorVersion,
    catalogVersion: resolved.catalogVersion,
    selection: canonicalSelection(resolved.selection),
    domain: domainNotes(view),
    stack: stack(view),
    structureTree: structureTree(resolved),
    caveats: caveats(view),
    adrs,
  };
  const context = (module: ModuleNode, env = defaultEnv, adr: AdrRecord | null = null): TemplateContext => ({
    ...base,
    here: here(module),
    module,
    primaryTests: module === primary,
    env,
    adr,
    learn,
  });
  // Set once every other file exists, for the options of the Learning step (they render last, see below).
  let learn: LearnContext | null = null;

  const files: FileTree = new Map();
  const fragments = new Map<ModuleNode, Required<PomFragments>>();
  const fragmentsOf = (m: ModuleNode): Required<PomFragments> => {
    let f = fragments.get(m);
    if (!f) fragments.set(m, (f = { plugins: [], profiles: [], dependencies: [], smoke: [], surefire: [] }));
    return f;
  };
  // Plan 6a: the build tool. Gradle builds come from `buildGradle` with the `gradle-build/` fragments; Maven from the POMs.
  const gradle = has['gradle'] === true;
  const buildTool = gradle ? 'gradle' : 'maven';
  const gradleFragments = new Map<ModuleNode, GradleFragments>();
  const gradleFragmentsOf = (m: ModuleNode): GradleFragments => {
    let f = gradleFragments.get(m);
    if (!f) gradleFragments.set(m, (f = emptyGradleFragments()));
    return f;
  };

  // The files each option's templates produced, in generation order (for the tutorial); `current` is the option rendering.
  const producedBy = new Map<string, string[]>();
  let current = '';
  const emit = (path: string, content: string | Uint8Array, source: string): void => {
    if (files.has(path)) throw new Error(`Two templates produce "${path}" (the second is "${source}").`);
    const name = path.slice(path.lastIndexOf('/') + 1);
    // Scripts run directly (the Maven and Gradle Wrappers, shell scripts, Git hooks) keep their executable bit in the ZIP.
    const mode = name === 'mvnw' || name === 'gradlew' || name.endsWith('.sh') || path.startsWith('.githooks/') ? EXECUTABLE : undefined;
    files.set(path, mode === undefined ? { content } : { content, mode });
    const produced = producedBy.get(current);
    if (produced) produced.push(path);
    else producedBy.set(current, [path]);
  };

  const seen = new Set<string>();
  const renderOption = (option: Option, deferred: boolean): void => {
    current = option.id;
    for (const folder of option.templates ?? []) {
      if (seen.has(folder)) continue;
      seen.add(folder);
      let paths: string[];
      try {
        paths = templates.list(folder);
      } catch {
        paths = [];
      }
      if (paths.length === 0) {
        throw new Error(`Template folder "${folder}" required by option "${option.id}" does not exist or is empty.`);
      }

      if (gradle && paths.some((p) => p.startsWith(`${folder}/pom/`)) && !paths.some((p) => p.startsWith(`${folder}/gradle-build/`))) {
        throw new Error(
          `Template folder "${folder}" (option "${option.id}") has POM fragments but no gradle-build/ fragment: add its Gradle build, or make the option conflict with gradle.`,
        );
      }

      // In output-path order (a build-tool subtree sorts as if its files were at the folder's top).
      const sortKey = (p: string): string => p.replace(/\/_(?:maven|gradle)\//, '/');
      for (const source of [...paths].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0))) {
        let rel = source.slice(folder.length + 1);
        const toolDir = Object.entries(BUILD_TOOL_DIRS).find(([, dir]) => rel.startsWith(dir));
        if (toolDir) {
          if (toolDir[0] !== buildTool) continue;
          rel = rel.slice(toolDir[1].length);
        }
        if ((rel.startsWith('pom/') && gradle) || (rel.startsWith('gradle-build/') && !gradle)) continue;
        const isTemplate = rel.endsWith('.hbs');
        const render = (module: ModuleNode, env?: string, adr?: AdrRecord | null): string => {
          const raw = templates.read(source);
          return isTemplate ? renderTemplate(raw, context(module, env, adr)) : raw;
        };

        if (rel.startsWith('gradle-build/')) {
          if (deferred) {
            throw new Error(`Gradle fragment "${source}": the options of the ${LEARNING_STEP} step render after the build's content is collected and cannot add to it.`);
          }
          const match = GRADLE_FRAGMENT.exec(rel);
          if (!match) {
            throw new Error(
              `Unknown Gradle fragment "${source}": expected gradle-build/<root|library|tests>/<build|dependencies|test|smoke|project|classpath>.kts[.hbs].`,
            );
          }
          const [, target, section] = match as unknown as [string, 'root' | 'library' | 'tests', keyof GradleFragments];
          if ((section === 'test' || section === 'smoke' || section === 'project' || section === 'classpath') && target !== 'root') {
            throw new Error(`Gradle fragment "${source}": the test settings, the root project's code and the build script classpath are in the root build, use gradle-build/root/${section}.kts.`);
          }
          const modules =
            target === 'root' ? [where.root] : target === 'library' ? [where.library(option)] : where.tests(option);
          for (const module of modules) {
            const kotlin = render(module);
            if (kotlin.trim() !== '') gradleFragmentsOf(module)[section].push(kotlin);
          }
          continue;
        }

        if (rel.startsWith('pom/')) {
          if (deferred) {
            throw new Error(`POM fragment "${source}": the options of the ${LEARNING_STEP} step render after the POMs' content is collected and cannot add to them.`);
          }
          const match = FRAGMENT.exec(rel);
          if (!match) {
            throw new Error(
              `Unknown POM fragment "${source}": expected pom/<root|library|tests>/<plugins|profiles|dependencies|smoke|surefire>.xml[.hbs].`,
            );
          }
          const [, target, section] = match as unknown as [string, 'root' | 'library' | 'tests', keyof PomFragments];
          if (section === 'smoke' && target !== 'root') {
            throw new Error(`POM fragment "${source}": the smoke profile is in the root POM, use pom/root/smoke.xml.`);
          }
          if (section === 'surefire' && target !== 'root') {
            throw new Error(`POM fragment "${source}": the Surefire settings of every run are in the root POM, use pom/root/surefire.xml.`);
          }
          const modules =
            target === 'root' ? [where.root] : target === 'library' ? [where.library(option)] : where.tests(option);
          for (const module of modules) {
            const xml = render(module);
            if (xml.trim() !== '') fragmentsOf(module)[section].push(xml);
          }
          continue;
        }

        const binary = !isTemplate && rel.endsWith(BASE64);
        const outRel = isTemplate ? rel.slice(0, -'.hbs'.length) : binary ? rel.slice(0, -BASE64.length) : rel;
        const expand = expandPath(outRel, source);
        const modules = rel.startsWith('src/main/')
          ? [where.library(option)]
          : rel.startsWith('src/test/')
            ? where.tests(option)
            : [where.root];
        const envs = outRel.includes('{{env}}') ? project.environments : [defaultEnv];
        const records: (AdrRecord | null)[] = outRel.includes('{{adr}}') ? adrs : [null];
        for (const module of modules) {
          for (const env of envs) {
            for (const adr of records) {
              const content = render(module, env, adr);
              if (isTemplate && content.trim() === '') continue;
              const path = join(module.dir, expand({ packagePath: base.packagePath, env, adr: adr?.file ?? '' }));
              emit(path, binary ? decodeBase64(content) : normalizeLineEndings(path, content), source);
            }
          }
        }
      }
    }
  };
  // The options of the Learning step (the tutorial, plan 5d) describe the generated project, so they render last.
  const deferred = (option: Option): boolean => option.step === LEARNING_STEP;
  for (const { option } of resolved.options) if (!deferred(option)) renderOption(option, false);
  if (has['learningMode']) {
    learn = learnContext(view, producedBy, where, primary);
    for (const { option } of resolved.options) if (deferred(option)) renderOption(option, true);
  }

  const builds: FileTree = new Map();
  if (gradle) {
    // The modules of each plugin applied where its option's tests are (`applyTo: tests`).
    const pluginModules = new Map<string, ModuleNode[]>();
    for (const { option, variant } of resolved.options) {
      for (const p of variant.gradlePlugins ?? []) {
        if (p.applyTo !== 'tests') continue;
        pluginModules.set(p.id, [...new Set([...(pluginModules.get(p.id) ?? []), ...where.tests(option)])]);
      }
    }
    for (const [path, content] of buildGradle(resolved, gradleFragments, excludedGroups ? excludedGroups.split(',') : [], pluginModules)) {
      builds.set(path, { content });
    }
  } else {
    for (const module of walk(resolved.modules)) {
      const xml = buildPom(resolved, module, fragments.get(module) ?? { plugins: [], profiles: [], dependencies: [] });
      builds.set(join(module.dir, 'pom.xml'), { content: xml });
    }
  }
  for (const path of files.keys()) {
    if (builds.has(path)) throw new Error(`A template produces "${path}", which is generated from the module tree.`);
  }
  return new Map([...builds, ...files]);
}
