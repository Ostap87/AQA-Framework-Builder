import { buildModuleTree, multiModuleNames } from './modules.ts';
import type { ModuleNode } from './modules.ts';
import { validateProject } from './project.ts';
import { autoIncludeTargets } from './auto-include.ts';
import { selectionLanguage } from './types.ts';
import { explainUnknownOption } from './unknown-option.ts';
import type { Catalog, I18n, Option, OptionId, ProjectInfo, ResolvedOption, Selection, StepId } from './types.ts';

/** `warnings` are the reasons of the option's `warnWith` constraints that apply; empty when none. */
export type OptionState =
  | { state: 'enabled'; warnings: I18n[] }
  | { state: 'disabled'; reasons: { reason: I18n; fixStep: StepId; alternatives: OptionId[] }[]; warnings: I18n[] }
  | { state: 'hidden' };

export interface SelectionIssue {
  code:
    | 'REQUIRED_STEP_EMPTY'
    | 'SINGLE_SELECT_MULTIPLE'
    | 'SELECTED_DISABLED'
    | 'SELECTED_HIDDEN'
    | 'UNKNOWN_OPTION'
    | 'PROJECT_INVALID'
    | 'UNKNOWN_PRESET'
    /** Plan 7a: the selection's language (absent = java) is not the catalog's. */
    | 'LANGUAGE_MISMATCH'
    /** Plan 7a: the selection's structure is not in the catalog's `structures` (absent: `single` and `multi`). */
    | 'UNSUPPORTED_STRUCTURE';
  stepId: StepId;
  optionId?: OptionId;
  /** Set for `PROJECT_INVALID`: the offending project field. */
  field?: keyof ProjectInfo;
  reasons?: I18n[];
  fixStep?: StepId;
}

/** All selected option ids (any step, known options only) plus their transitive `autoInclude` targets. */
function effectiveSelected(byId: Map<OptionId, Option>, selection: Selection): Set<OptionId> {
  const result = new Set<OptionId>();
  const explicit = Object.values(selection.choices)
    .flat()
    .filter((id) => byId.has(id));
  for (const id of explicit) result.add(id);
  const chosen: ReadonlySet<OptionId> = new Set(explicit);
  // Conditional `autoInclude` entries can depend on auto-included options: repeat until stable.
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of [...result]) {
      const option = byId.get(id);
      if (!option) continue;
      for (const target of autoIncludeTargets(option, result, chosen)) {
        if (!result.has(target)) {
          result.add(target);
          changed = true;
        }
      }
    }
  }
  return result;
}

/** Reasons of the `warnWith` constraints of `option` whose `options` intersect `selected`. */
export function optionWarnings(option: Option, selected: ReadonlySet<OptionId>): I18n[] {
  return (option.constraints ?? []).flatMap((c) =>
    c.type === 'warnWith' && c.options.some((id) => selected.has(id)) ? [c.reason] : [],
  );
}

function evaluateOption(option: Option, selected: Set<OptionId>): OptionState {
  if (option.status === 'hidden') return { state: 'hidden' };
  const reasons: { reason: I18n; fixStep: StepId; alternatives: OptionId[] }[] = [];
  for (const c of option.constraints ?? []) {
    if (c.type === 'warnWith') continue;
    const violated =
      c.type === 'requiresAnyOf' ? !c.options.some((id) => selected.has(id)) : c.options.some((id) => selected.has(id));
    if (violated) reasons.push({ reason: c.reason, fixStep: c.fixStep, alternatives: c.alternatives ?? [] });
  }
  const warnings = optionWarnings(option, selected);
  return reasons.length > 0 ? { state: 'disabled', reasons, warnings } : { state: 'enabled', warnings };
}

export function evaluate(catalog: Catalog, selection: Selection): Record<OptionId, OptionState> {
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  const selected = effectiveSelected(byId, selection);
  const result: Record<OptionId, OptionState> = {};
  for (const option of catalog.options) result[option.id] = evaluateOption(option, selected);
  return result;
}

function optionIssues(
  catalog: Catalog,
  stepId: StepId,
  chosen: OptionId[],
  byId: Map<OptionId, Option>,
  states: Record<OptionId, OptionState>,
): SelectionIssue[] {
  const issues: SelectionIssue[] = [];
  for (const optionId of chosen) {
    const option = byId.get(optionId);
    if (!option || option.step !== stepId) {
      issues.push({ code: 'UNKNOWN_OPTION', stepId, optionId, reasons: [explainUnknownOption(catalog, optionId, stepId).reason] });
      continue;
    }
    const state = states[optionId];
    if (state?.state === 'hidden') {
      issues.push({ code: 'SELECTED_HIDDEN', stepId, optionId });
    } else if (state?.state === 'disabled') {
      issues.push({
        code: 'SELECTED_DISABLED',
        stepId,
        optionId,
        reasons: state.reasons.map((r) => r.reason),
        fixStep: state.reasons[0]?.fixStep,
      });
    }
  }
  return issues;
}

const STRUCTURES: readonly Selection['structure'][] = ['single', 'multi'];

/** Why `structure` cannot be generated. A file may hold any value here; the generator would take it for `multi`. */
function structureIssue(catalog: Catalog, structure: unknown): I18n | null {
  const supported = catalog.structures ?? STRUCTURES;
  if (supported.some((s) => s === structure)) return null;
  const quoted = supported.map((s) => `"${s}"`);
  const choose = { en: `choose ${quoted.join(' or ')}`, uk: `оберіть ${quoted.join(' або ')}` };
  if (structure === undefined) {
    return { en: `The project structure is missing; ${choose.en}.`, uk: `Структуру проєкту не вказано; ${choose.uk}.` };
  }
  if (!STRUCTURES.some((s) => s === structure)) {
    const value = typeof structure === 'object' ? '' : ` ${JSON.stringify(structure)}`;
    return { en: `Unknown project structure${value}; ${choose.en}.`, uk: `Невідома структура проєкту${value}; ${choose.uk}.` };
  }
  return {
    en: `The ${catalog.language} catalog does not support the "${structure}" project structure; ${choose.en}.`,
    uk: `Каталог ${catalog.language} не підтримує структуру проєкту "${structure}"; ${choose.uk}.`,
  };
}

export function validateSelection(catalog: Catalog, selection: Selection): SelectionIssue[] {
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  const states = evaluate(catalog, selection);
  const issues: SelectionIssue[] = [];

  // Plan 7a: a selection belongs to one language catalog; without `language` it is a Java selection.
  const language = selectionLanguage(selection);
  if (language !== catalog.language) {
    issues.push({
      code: 'LANGUAGE_MISMATCH',
      stepId: 'language',
      reasons: [
        {
          en: `The selection is for ${language}, but the catalog is for ${catalog.language}; use the ${language} catalog or start a new ${catalog.language} selection.`,
          uk: `Вибір зроблено для мови ${language}, а каталог — для мови ${catalog.language}; використайте каталог ${language} або почніть новий вибір для ${catalog.language}.`,
        },
      ],
    });
  }
  const structure = structureIssue(catalog, selection.structure);
  if (structure !== null) issues.push({ code: 'UNSUPPORTED_STRUCTURE', stepId: 'structure', reasons: [structure] });
  const stepIds = new Set(catalog.steps.map((s) => s.id));

  for (const step of [...catalog.steps].sort((a, b) => a.order - b.order)) {
    const chosen = selection.choices[step.id] ?? [];
    if (step.required && chosen.length === 0) issues.push({ code: 'REQUIRED_STEP_EMPTY', stepId: step.id });
    if (step.select === 'single' && chosen.length > 1) issues.push({ code: 'SINGLE_SELECT_MULTIPLE', stepId: step.id });
    issues.push(...optionIssues(catalog, step.id, chosen, byId, states));
  }
  // Choices listed under a step that does not exist in the catalog.
  for (const [stepId, chosen] of Object.entries(selection.choices)) {
    if (!stepIds.has(stepId)) issues.push(...optionIssues(catalog, stepId, chosen ?? [], byId, states));
  }
  for (const e of validateProject(selection.project, selectionLanguage(selection))) {
    issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: e.field, reasons: [e.message] });
  }
  const clash = artifactIdModuleClash(byId, selection);
  if (clash !== null) issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId', reasons: [clash] });
  const reserved = reservedEnvironmentClash(byId, selection);
  if (reserved !== null) issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'environments', reasons: [reserved] });
  for (const reason of pythonModuleClashes(byId, selection)) {
    issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId', reasons: [reason] });
  }
  // Plan 3l: a domain preset must exist in the catalog; no preset is Generic.
  if (selection.preset !== undefined && !(catalog.presets ?? []).some((p) => p.id === selection.preset)) {
    issues.push({
      code: 'UNKNOWN_PRESET',
      stepId: 'preset',
      reasons: [
        {
          en: `Unknown domain preset "${selection.preset}"; choose one of the catalog's domains or Generic.`,
          uk: `Невідомий доменний пресет "${selection.preset}"; оберіть один із доменів каталогу або Generic.`,
        },
      ],
    });
  }
  return issues;
}

/**
 * TypeScript always, and any language with a selected option flagged `envFiles` (Python: python-dotenv), write a
 * `.env.<environment>` file next to `.env.example`, so an environment named "example" would overwrite the template.
 */
function reservedEnvironmentClash(byId: Map<OptionId, Option>, selection: Selection): I18n | null {
  if (!selection.project.environments.includes('example')) return null;
  const envFiles = [...effectiveSelected(byId, selection)].some((id) => byId.get(id)?.envFiles === true);
  if (selectionLanguage(selection) !== 'typescript' && !envFiles) return null;
  return {
    en: 'Environment "example" is reserved: its .env.example file is the configuration template. Rename the environment.',
    uk: 'Середовище "example" зарезервоване: файл .env.example — це шаблон конфігурації. Перейменуйте середовище.',
  };
}

/**
 * In a multi-module project the root module is named after the artifact ID, so it must differ from
 * every other module name (defaults or renames); `buildModuleTree` rejects duplicates. A C# solution (plan 10b) names
 * its projects `<Name>.Framework`, `<Name>.Web.Tests` and `<Name>.Api.Tests`, never after a module.
 */
function artifactIdModuleClash(byId: Map<OptionId, Option>, selection: Selection): I18n | null {
  if (selection.structure !== 'multi' || selectionLanguage(selection) === 'csharp') return null;
  const options = [...effectiveSelected(byId, selection)].flatMap((id) => byId.get(id) ?? []);
  const { artifactId } = selection.project;
  if (!multiModuleNames(options, selection.moduleRenames).includes(artifactId)) return null;
  return {
    en: `Artifact ID "${artifactId}" is also the name of a module in the multi-module project. Choose another Artifact ID or rename that module.`,
    uk: `Artifact ID "${artifactId}" збігається з назвою модуля в багатомодульному проєкті. Оберіть інший Artifact ID або перейменуйте цей модуль.`,
  };
}

/** Folders the Python .gitignore ignores at any depth that `validateModuleName` does not reserve (plan 9b). */
const PYTHON_RESERVED_MODULE_NAMES = new Set(['reports']);

/**
 * The PyPI distributions (normalized, PEP 503) that the packages of the Python catalog are known to require, directly
 * or through another one (plan 9b): a module distribution must not take one of their names either. The generator's
 * test checks that this list covers every requirement it knows.
 */
export const PYTHON_REQUIRED_DISTRIBUTIONS: readonly string[] = [
  'allure-python-commons', 'pytest', 'attrs', 'pluggy', 'tzdata', 'markupsafe', 'jsonschema-specifications',
  'referencing', 'rpds-py', 'mypy-extensions', 'colorama', 'win32-setctime', 'ast-serialize', 'librt', 'pathspec',
  'typing-extensions', 'greenlet', 'annotated-types', 'pydantic-core', 'typing-inspection', 'iniconfig', 'packaging',
  'pygments', 'jinja2', 'pytest-metadata', 'playwright', 'python-slugify', 'text-unidecode', 'certifi',
  'charset-normalizer', 'idna', 'urllib3', 'execnet', 'annotated-doc', 'anyio', 'cffi', 'click', 'docker', 'h11',
  'harfile', 'httpcore', 'httpcore2', 'hypothesis', 'hypothesis-graphql', 'isodate', 'jsonschema-rs', 'lxml',
  'markdown-it-py', 'mdurl', 'multidict', 'orderly-set', 'pact-python-ffi', 'platformdirs', 'propcache', 'pycparser',
  'pyrate-limiter', 'pywin32', 'pyyaml', 'requests-file', 'requests-toolbelt', 'rich', 'ruamel-yaml', 'shellingham',
  'sortedcontainers', 'tenacity', 'truststore', 'typer', 'werkzeug', 'wrapt', 'yarl',
  // Behind environment markers (plan 9c, QH-3): older Pythons, Emscripten.
  'aiocontextvars', 'backports-datetime-fromisoformat', 'contextvars', 'exceptiongroup', 'httpx2-jsfetch', 'immutables',
  'tomli',
  // Plan 9d (db step), including what the extras of psycopg, pymysql and testcontainers require (cffi, pycparser,
  // docker, pywin32 and wrapt are listed above for plan 9c).
  'mako', 'sqlalchemy', 'cryptography', 'dnspython', 'requests', 'psycopg-binary', 'pydantic', 'python-dotenv',
  'pymongo', 'pymssql', 'pymysql', 'oracledb', 'redis',
  // Plan 9e (multidict, propcache, sortedcontainers and yarl are listed above for plan 9c).
  'aiohappyeyeballs', 'aiohttp', 'aiosignal', 'et-xmlfile', 'filelock', 'frozenlist', 'lazy-imports', 'more-itertools',
  'python-dateutil', 'qase-api-client', 'qase-api-v2-client', 'qase-python-commons', 'reportportal-client',
  // Plan 9f (anyio, cryptography, python-dateutil, sortedcontainers, cffi, pycparser, isodate, docker, pywin32,
  // wrapt, pyyaml, httpcore, h11, requests, python-dotenv, rich, click, werkzeug, mdurl, platformdirs, tomli, filelock
  // and markdown-it-py are listed above for plans 9c, 9d and 9e).
  'aiosqlite', 'pytz', 'pyasn1', 'argon2-cffi', 'argon2-cffi-bindings', 'azure-core', 'soupsieve', 'botocore',
  'jmespath', 's3transfer', 'botocore-stubs', 'types-s3transfer', 'google-api-core', 'google-auth',
  'google-cloud-core', 'google-crc32c', 'google-resumable-media', 'googleapis-common-protos', 'opentelemetry-api',
  'proto-plus', 'protobuf', 'pyasn1-modules', 'pycryptodome', 'bcrypt', 'invoke', 'pynacl', 'httpx', 'stevedore',
  'msgpack', 'license-expression', 'packageurl-python', 'py-serializable', 'requirements-parser', 'blinker',
  'itsdangerous', 'flask', 'zope-event', 'zope-interface', 'brotli', 'gevent', 'six', 'boolean-py', 'configargparse',
  'flask-cors', 'flask-login', 'geventhttpclient', 'psutil', 'python-engineio', 'python-socketio', 'pyzmq', 'pip',
  'cachecontrol', 'cyclonedx-python-lib', 'pip-api', 'pip-requirements-parser', 'tomli-w', 'pyparsing', 'cfgv',
  'identify', 'nodeenv', 'virtualenv', 'defusedxml', 'jproperties', 'simple-websocket', 'bidict', 'wsproto',
  'distlib', 'python-discovery',
  // Plan 9g (L1): what selenium and seleniumbase require; (L2): Stagehand and browser-use. cffi, exceptiongroup,
  // filelock, h11, markdown-it-py, mdurl, pip, psutil, pycparser, pyyaml, rich, six, sortedcontainers, soupsieve, wsproto,
  // anyio, click, cryptography, google-auth, httpcore, httpcore2, httpx, opentelemetry-api, pyasn1, pyasn1-modules,
  // pydantic, pywin32, tenacity and truststore are listed above for plans 9c to 9f.
  // Plan 9g (L1).
  'beautifulsoup4', 'behave', 'cssselect', 'fasteners', 'mouseinfo', 'mycdp', 'outcome', 'parameterized', 'parse',
  'parse-type', 'pdbp', 'pyautogui', 'pygetwindow', 'pymsgbox', 'pynose', 'pyperclip', 'pyreadline3', 'pyrect',
  'pyscreeze', 'pysocks', 'pytest-ordering', 'python-xlib', 'python3-xlib', 'pytweening', 'sbvirtualdisplay',
  'setuptools', 'sniffio', 'tabcompleter', 'trio', 'trio-websocket', 'websocket-client', 'websockets', 'wheel',
  // Plan 9g (L2).
  'anthropic', 'browser-harness', 'browserbase', 'cdp-use', 'distro', 'docstring-parser', 'fetch-use', 'genai-prices',
  'google-genai', 'griffelib', 'httpx2', 'jiter', 'logfire-api', 'mcp', 'mcp-types', 'openai', 'pillow',
  'pydantic-ai-slim', 'pydantic-graph', 'pyjwt', 'python-multipart', 'regex', 'sniffio', 'sse-starlette', 'starlette',
  'tiktoken', 'uuid7', 'uvicorn', 'websockets',
  // Plan 9h (M2): what Authlib requires (cryptography is listed above for plan 9d).
  'joserfc',
];

/** PEP 503 normalization, without a leading or trailing separator. */
const normalizeDistribution = (name: string): string =>
  name
    .replace(/[-_.]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

/**
 * A multi-module Python project is a uv workspace (plan 9b): every module and group is a folder, every module the
 * distribution `<project name>-<module name>`. A folder the .gitignore ignores, a distribution that is the project or a
 * PyPI package it installs, and two modules with one distribution are rejected here, so the module editor shows them;
 * the generator repeats the checks. The PyPI packages are those of every version of the selected options and all they
 * are known to require (a superset of what the project installs).
 */
function pythonModuleClashes(byId: Map<OptionId, Option>, selection: Selection): I18n[] {
  if (selectionLanguage(selection) !== 'python' || selection.structure !== 'multi') return [];
  const options = [...effectiveSelected(byId, selection)].flatMap((id) => byId.get(id) ?? []);
  const { artifactId } = selection.project;
  let tree: ModuleNode;
  try {
    // The tree reads only the options; invalid names are reported by `resolve` (the module editor marks them).
    const placed = options.map((option) => ({ option }) as unknown as ResolvedOption);
    tree = buildModuleTree(artifactId, placed, 'multi', selection.moduleRenames);
  } catch {
    return [];
  }
  const nodes: ModuleNode[] = [];
  const visit = (node: ModuleNode): void => {
    if (node !== tree) nodes.push(node);
    node.children.forEach(visit);
  };
  visit(tree);
  const reasons: I18n[] = [];
  for (const { name } of nodes.filter((n) => PYTHON_RESERVED_MODULE_NAMES.has(n.name))) {
    reasons.push({
      en: `Module name "${name}" is reserved for Python projects: .gitignore ignores the folder at any depth. Rename the module.`,
      uk: `Назва модуля "${name}" зарезервована для Python-проєктів: .gitignore ігнорує цю теку на будь-якій глибині. Перейменуйте модуль.`,
    });
  }
  const pypi = new Set([
    ...options.flatMap((o) => o.versions.flatMap((v) => (v.packages ?? []).map((p) => normalizeDistribution(p.name)))),
    ...PYTHON_REQUIRED_DISTRIBUTIONS,
  ]);
  // As the generator's project name: a trailing "-" dropped, "-tests" after the name of a PyPI package.
  const stripped = artifactId.replace(/-+$/, '');
  const projectName = pypi.has(normalizeDistribution(stripped)) ? `${stripped}-tests` : stripped;
  const owners = new Map<string, string>();
  for (const { name } of nodes.filter((n) => n.kind !== 'group')) {
    const distribution = normalizeDistribution(`${projectName}-${name}`);
    const other = owners.get(distribution);
    if (distribution === normalizeDistribution(projectName)) {
      reasons.push({
        en: `Module "${name}" would be the distribution "${distribution}", the name of the project. Rename the module.`,
        uk: `Модуль "${name}" отримав би дистрибутив "${distribution}" — назву проєкту. Перейменуйте модуль.`,
      });
    } else if (pypi.has(distribution)) {
      reasons.push({
        en: `Module "${name}" would be the distribution "${distribution}", the name of a PyPI package of the project. Rename the module or choose another Artifact ID.`,
        uk: `Модуль "${name}" отримав би дистрибутив "${distribution}" — назву PyPI-пакета проєкту. Перейменуйте модуль або оберіть інший Artifact ID.`,
      });
    } else if (other !== undefined) {
      reasons.push({
        en: `Modules "${other}" and "${name}" would be the same distribution "${distribution}". Rename one of them.`,
        uk: `Модулі "${other}" і "${name}" отримали б однаковий дистрибутив "${distribution}". Перейменуйте один із них.`,
      });
    }
    if (other === undefined) owners.set(distribution, name);
  }
  return reasons;
}

/**
 * Copy of `selection` where every required single-select step without a choice gets its `default: true`
 * (non-hidden) option. Applied to every loaded selection (saved state, share link, imported file, CLI), so a
 * selection written before a step existed still opens and generates. Other steps are left as they are.
 */
export function applyRequiredDefaults(catalog: Catalog, selection: Selection): Selection {
  const choices = { ...selection.choices };
  for (const step of catalog.steps) {
    if (!step.required || step.select !== 'single' || (choices[step.id] ?? []).length > 0) continue;
    const fallback = catalog.options.find((o) => o.step === step.id && o.default === true && o.status !== 'hidden');
    if (fallback !== undefined) choices[step.id] = [fallback.id];
  }
  return { ...selection, choices };
}

/** Selection containing every `default: true`, non-hidden option under its step. */
export function defaultSelection(catalog: Catalog, project: ProjectInfo): Selection {
  const choices: Record<StepId, OptionId[]> = {};
  for (const o of catalog.options) {
    if (o.default === true && o.status !== 'hidden') (choices[o.step] ??= []).push(o.id);
  }
  return { project, structure: 'single', choices };
}
