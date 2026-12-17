import type { ModuleKind, Option, OptionId, ResolvedOption } from './types.ts';

export interface ModuleNode {
  name: string;
  dir: string; // relative to the project root, POSIX separators; '' for the root
  packaging: 'pom' | 'jar';
  kind: ModuleKind | 'group';
  children: ModuleNode[];
  dependsOn: string[];
  optionIds: OptionId[];
}

const MAX_NAME_LENGTH = 64;
const RESERVED_NAMES = new Set([
  'src', 'target',
  // Output folders of the generated projects (plan 7b2): ignored by git at any depth, and Playwright empties
  // test-results before every run, so a module there would lose its code.
  'test-results', 'playwright-report', 'blob-report', 'allure-results', 'allure-report', 'monocart-report', 'demo-sut',
  // The pact files of the Pact JS consumer tests (plan 7c), git-ignored.
  'pacts',
  // Root files without an extension (CI, Docker, build wrappers): a module folder of the same name is the same path on
  // the case-insensitive file systems of Windows and macOS (plan 9b review RF1).
  'jenkinsfile', 'dockerfile', 'gradlew', 'mvnw',
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Returns null when the name is a valid module name, otherwise an English message. */
export function validateModuleName(name: string): string | null {
  if (name === '') return 'Module name must not be empty.';
  if (name.length > MAX_NAME_LENGTH) return `Module name must be at most ${MAX_NAME_LENGTH} characters.`;
  if (name.includes('/') || name.includes('\\') || name.includes('..')) {
    return 'Module name must not contain path separators or "..".';
  }
  if (RESERVED_NAMES.has(name.toLowerCase())) return `"${name}" is a reserved name and cannot be used as a module name.`;
  if (!/^[a-z0-9-]+$/.test(name)) return 'Module name may contain only lowercase letters a-z, digits and hyphens.';
  return null;
}

const DEFAULT_MODULE_NAMES = [
  'framework', 'tests', 'framework-core', 'framework-ui', 'framework-api', 'framework-db', 'framework-mobile',
  'framework-hardware', 'framework-protocols', 'ui-tests', 'api-tests', 'db-tests', 'mobile-tests', 'hardware-tests',
  'protocols-tests', 'nonfunctional-tests', 'e2e-tests',
];

interface Spec {
  key: string; // default module name; renames are looked up by it
  kind: ModuleKind | 'group';
  packaging: 'pom' | 'jar';
  children: Spec[];
  dependsOn: string[]; // default keys
  optionIds: OptionId[];
}

function spec(key: string, kind: Spec['kind'], packaging: Spec['packaging'], over: Partial<Spec> = {}): Spec {
  return { key, kind, packaging, children: [], dependsOn: [], optionIds: [], ...over };
}

/** A group with fewer than two children is removed and its child (if any) promoted to the parent. */
function collapse(children: Spec[]): Spec[] {
  return children.flatMap((c) => {
    if (c.kind !== 'group') return [c];
    c.children = collapse(c.children);
    return c.children.length < 2 ? c.children : [c];
  });
}

function materialize(s: Spec, rootName: string, name: (key: string) => string, parentDir: string, isRoot: boolean): ModuleNode {
  const n = isRoot ? rootName : name(s.key);
  const dir = isRoot ? '' : parentDir === '' ? n : `${parentDir}/${n}`;
  return {
    name: n,
    dir,
    packaging: s.packaging,
    kind: s.kind,
    children: s.children.map((c) => materialize(c, rootName, name, dir, false)),
    dependsOn: s.dependsOn.map(name),
    optionIds: s.optionIds,
  };
}

/** What module placement needs to know about an option. */
export type ModuleSource = Pick<Option, 'id' | 'module'>;

/** The multi-module layout (default names as keys) for options placed by their `module` kind. */
function multiRootSpec(options: ModuleSource[]): Spec {
  const ids = (kind: ModuleKind): OptionId[] => options.filter((o) => o.module === kind).map((o) => o.id);
  const hasUi = options.some((o) => o.module === 'ui');
  const hasApi = options.some((o) => o.module === 'api');
  const hasDb = options.some((o) => o.module === 'db');
  const hasMobile = options.some((o) => o.module === 'mobile');
  const hasHardware = options.some((o) => o.module === 'hardware');
  const hasProtocols = options.some((o) => o.module === 'protocols');
  const hasNonfunctional = options.some((o) => o.module === 'tests-nonfunctional');

  const framework = spec('framework', 'group', 'pom', {
    children: [
      spec('framework-core', 'core', 'jar', { optionIds: ids('core') }),
      ...(hasUi ? [spec('framework-ui', 'ui', 'jar', { dependsOn: ['framework-core'], optionIds: ids('ui') })] : []),
      ...(hasApi ? [spec('framework-api', 'api', 'jar', { dependsOn: ['framework-core'], optionIds: ids('api') })] : []),
      ...(hasDb ? [spec('framework-db', 'db', 'jar', { dependsOn: ['framework-core'], optionIds: ids('db') })] : []),
      ...(hasMobile
        ? [spec('framework-mobile', 'mobile', 'jar', { dependsOn: ['framework-core'], optionIds: ids('mobile') })]
        : []),
      ...(hasHardware
        ? [spec('framework-hardware', 'hardware', 'jar', { dependsOn: ['framework-core'], optionIds: ids('hardware') })]
        : []),
      ...(hasProtocols
        ? [spec('framework-protocols', 'protocols', 'jar', { dependsOn: ['framework-core'], optionIds: ids('protocols') })]
        : []),
    ],
  });
  const tests = spec('tests', 'group', 'pom', {
    children: [
      ...(hasUi ? [spec('ui-tests', 'tests-ui', 'jar', { dependsOn: ['framework-ui'] })] : []),
      ...(hasApi ? [spec('api-tests', 'tests-api', 'jar', { dependsOn: ['framework-api'] })] : []),
      ...(hasDb ? [spec('db-tests', 'tests-db', 'jar', { dependsOn: ['framework-db'] })] : []),
      ...(hasMobile ? [spec('mobile-tests', 'tests-mobile', 'jar', { dependsOn: ['framework-mobile'] })] : []),
      ...(hasHardware ? [spec('hardware-tests', 'tests-hardware', 'jar', { dependsOn: ['framework-hardware'] })] : []),
      ...(hasProtocols ? [spec('protocols-tests', 'tests-protocols', 'jar', { dependsOn: ['framework-protocols'] })] : []),
      ...(hasNonfunctional
        ? [spec('nonfunctional-tests', 'tests-nonfunctional', 'jar', { dependsOn: ['framework-core'] })]
        : []),
      ...(hasUi && hasApi
        ? [spec('e2e-tests', 'tests-e2e', 'jar', { dependsOn: ['framework-ui', 'framework-api'] })]
        : []),
    ],
  });
  return spec('root', 'root', 'pom', { optionIds: ids('root'), children: collapse([framework, tests]) });
}

/**
 * Names of every non-root module of the multi-module tree for `options`, with `renames` applied as
 * given (not validated). Never throws, so validation can check for clashes before `buildModuleTree`.
 */
export function multiModuleNames(options: ModuleSource[], renames: Record<string, string> = {}): string[] {
  const names: string[] = [];
  const visit = (s: Spec): void => {
    for (const child of s.children) {
      names.push(renames[child.key] ?? child.key); // same lookup as buildModuleTree
      visit(child);
    }
  };
  visit(multiRootSpec(options));
  return names;
}

export function buildModuleTree(
  artifactId: string,
  options: ResolvedOption[],
  structure: 'single' | 'multi',
  renames: Record<string, string> = {},
): ModuleNode {
  if (structure === 'single') {
    return {
      name: artifactId, dir: '', packaging: 'jar', kind: 'root', children: [], dependsOn: [],
      optionIds: options.map((o) => o.option.id),
    };
  }

  for (const [key, value] of Object.entries(renames)) {
    if (!DEFAULT_MODULE_NAMES.includes(key)) throw new Error(`Unknown module "${key}" in module renames.`);
    const problem = validateModuleName(value);
    if (problem) throw new Error(`Invalid name "${value}" for module "${key}": ${problem}`);
  }

  const rootSpec = multiRootSpec(options.map((o) => o.option));
  const name = (key: string): string => renames[key] ?? key;
  const tree = materialize(rootSpec, artifactId, name, '', true);

  const seen = new Set<string>();
  const visit = (n: ModuleNode): void => {
    if (seen.has(n.name)) throw new Error(`Duplicate module name "${n.name}".`);
    seen.add(n.name);
    n.children.forEach(visit);
  };
  visit(tree);
  return tree;
}
