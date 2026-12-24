import Handlebars from 'handlebars';
import type { I18n, ModuleNode, OptionId, ProjectInfo, Selection } from '@fb/engine';
import type { AdrRecord } from './adr.ts';
import { gradleCommands } from './commands.ts';
import { junitSummaryScript } from './junit-summary.ts';

export interface TemplateContext {
  project: ProjectInfo;
  javaVersion: number;
  runner: string;
  /** Resolved option ids map to `true`; an absent id is falsy in `{{#if has.x}}`. */
  has: Record<OptionId, boolean>;
  /**
   * Resolved option ids whose `src/test` templates are placed in `module` (the same rule as for files, see
   * `generate`), mapped to `true`. Single-module: every option. Lets a template shared by all tests modules
   * (e.g. a runner-wide one) add the parts that belong to one domain only where that domain's code is.
   */
  here: Record<OptionId, boolean>;
  module: ModuleNode;
  /**
   * The module is the one tests module that gets the checks written once per project (plan 3k): the project root in
   * single-module, else the first tests module (`framework-core` when there is none).
   */
  primaryTests: boolean;
  root: ModuleNode;
  /** Version property name (as in the root POM `<properties>`, see `versionProperties`) â†’ version. */
  versions: Record<string, string>;
  /** Gradle plugin id → version, for the plugins with a version that the selected options apply (plan 6a). */
  gradlePlugins: Record<string, string>;
  /** `project.basePackage` with `/` separators. */
  packagePath: string;
  /** The environment a `{{env}}` file is rendered for; elsewhere the default environment. */
  env: string;
  /** The first configured environment, used when `-Denv` is not given. */
  defaultEnv: string;
  /** Values of the `browser` key the project is tested with, in matrix order (`chrome` when the Browsers step is empty). */
  browsers: string[];
  /** The first of `browsers`: the `browser` value of the config files. */
  defaultBrowser: string;
  /** The Playwright `install-deps` browser names of `browsers`, space-separated (`chromium` by default). */
  playwrightDeps: string;
  /**
   * The tags (JUnit) / groups (TestNG) that the default run and the smoke profile exclude, comma-separated in a fixed order
   * (docker, mobile, a11y, visual, security, cloud); empty when none is excluded.
   */
  excludedGroups: string;
  /** The runs of the CI `nonfunctional` job (plan 3j), one per chosen profile; empty without the Non-functional step. */
  nonfunctionalRuns: NonfunctionalRun[];
  generatorVersion: string;
  catalogVersion: string;
  /** The selection the project was generated from (recorded in `framework-builder.json`), keys in a fixed order. */
  selection: Selection;
  /** The domain preset of the selection (plan 3l, English texts) for the README "Domain notes"; `null` for Generic. */
  domain: DomainNotes | null;
  /** Resolved options in catalog order, for documentation; `summary` is safe inside a Markdown table cell. */
  stack: StackEntry[];
  /** The project layout as a text tree with a short note per entry (README). */
  structureTree: string;
  /** Warnings of the selected options (`warnWith`); empty when there are none. */
  caveats: Caveat[];
  /** The architecture decision records of the selection (see `adrRecords`), in number order. */
  adrs: AdrRecord[];
  /** The record a `{{adr}}` file is rendered for; `null` elsewhere. */
  adr: AdrRecord | null;
  /**
   * The project explained for the tutorial (plan 5d, `has.learningMode`): set only while the options of the Learning step
   * render, after every other file exists; `null` otherwise.
   */
  learn: LearnContext | null;
}

/** What TUTORIAL.md describes (plan 5d): the chosen steps with their options and files, and where each kind of code lives. */
export interface LearnContext {
  /** The steps with at least one resolved option, in catalog order, without the Learning step itself. */
  steps: LearnStep[];
  /** The modules (or the project root) of each kind of code: the same placement rules as for the template files. */
  at: Record<'core' | 'ui' | 'api' | 'tests' | 'uiTests' | 'apiTests', LearnLocation>;
}

export interface LearnStep {
  id: string;
  title: I18n;
  /** The step's beginner explanation (`learn` in the catalog), whitespace collapsed; empty when the step has none. */
  learn: I18n;
  options: LearnOption[];
}

export interface LearnOption {
  id: OptionId;
  name: string;
  version: string;
  /** Added automatically by another option, not chosen. */
  auto: boolean;
  summary: I18n;
  /** The first files the option's templates produced (project-relative, generation order); empty for dependency-only options. */
  files: string[];
  /** How many more files it produced. */
  moreFiles: number;
}

export interface LearnLocation {
  /** The module directory, `.` for the project root. */
  dir: string;
  /** `src/main/java/<package>` and `src/test/java/<package>` of the module, project-relative. */
  main: string;
  test: string;
  mainResources: string;
  testResources: string;
}

/** One Maven call of the CI `nonfunctional` job: `mvnw <goal> -P<profile>`. */
export interface NonfunctionalRun {
  profile: 'a11y' | 'visual' | 'perf' | 'security';
  goal: 'test' | 'verify';
  /** Lower-case step name, e.g. "load test". */
  title: string;
  /** The run includes OWASP Dependency-Check, which reads the NVD_API_KEY secret (skipped without it). */
  nvd: boolean;
}

/** The README "Domain notes" of a domain preset (plan 3l): English texts, whitespace collapsed. */
export interface DomainNotes {
  title: string;
  summary: string;
  notes: string[];
  /** The preset's recommendations in catalog order; `selected` is false for the ones the project does not use. */
  recommendations: { name: string; reason: string; selected: boolean }[];
}

/** A `warnWith` warning of a selected option (English), for the README "Known caveats" section. */
export interface Caveat {
  name: string;
  reason: string;
}

export interface StackEntry {
  id: OptionId;
  name: string;
  summary: string;
  version: string;
}

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Escapes a value for XML text or attribute content. */
export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => XML_ENTITIES[c] ?? c);
}

const JAVA_ESCAPES: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/** Escapes a value for use inside a Java string literal. */
export function escapeJava(value: string): string {
  return value.replace(/[\\"\n\r\t]/g, (c) => JAVA_ESCAPES[c] ?? c);
}

/**
 * A JavaScript string literal of `value` in Prettier's style: single quotes, or double quotes when the text holds more
 * single than double quotes; backslashes, the chosen quote and line breaks are escaped.
 */
export function jsString(value: string): string {
  const singles = (value.match(/'/g) ?? []).length;
  const doubles = (value.match(/"/g) ?? []).length;
  const quote = singles > doubles ? '"' : "'";
  const body = value
    .replace(/\\/g, '\\\\')
    .replace(new RegExp(quote, 'g'), `\\${quote}`)
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `${quote}${body}${quote}`;
}

// An isolated instance so the helpers never leak into the global Handlebars object.
const hbs = Handlebars.create();
hbs.registerHelper('xml', (value: unknown) => escapeXml(String(value)));
hbs.registerHelper('java', (value: unknown) => escapeJava(String(value)));
// `{{#if (or has.a has.b)}}`: true when any argument is truthy (the last argument is Handlebars' options object).
hbs.registerHelper('or', (...args: unknown[]) => args.slice(0, -1).some(Boolean));

hbs.registerHelper('and', (...args: unknown[]) => args.slice(0, -1).every(Boolean));
// `{{listOf has.a "the A" has.b "the B"}}`: the labels whose condition holds as an English list ("the A", "the A and
// the B", "the A, the B, and the C").
hbs.registerHelper('listOf', (...args: unknown[]) => {
  const pairs = args.slice(0, -1);
  const labels: string[] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2) if (pairs[i]) labels.push(String(pairs[i + 1]));
  if (labels.length < 3) return labels.join(' and ');
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
});
// `{{#if (eq env "dev")}}`: strict equality of two values (used to branch on the environment name).
hbs.registerHelper('eq', (a: unknown, b: unknown) => a === b);
// `{{ghaStepsIf steps "steps.gate.outputs.run == 'true'"}}`: GitHub Actions steps (`- uses:` / `- name:` lines that
// start a step) with `if: <condition>` added to each, so a shared setup block runs only when the condition holds.
hbs.registerHelper('ghaStepsIf', (steps: unknown, condition: unknown) =>
  String(steps).replace(/^( *)- (?:uses|name): .*$/gm, (line, indent: string) => `${line}\n${indent}  if: ${String(condition)}`),
);
// `{{junitSummaryScript 10}}`: the test summary script of the GitHub Actions workflows of every language, indented by 10.
hbs.registerHelper('junitSummaryScript', (indent: unknown) => junitSummaryScript(Number(indent)));
// `{{minorVersion "1.65.2"}}` -> `1.65`.
hbs.registerHelper('minorVersion', (value: unknown) => String(value).split('.').slice(0, 2).join('.'));
// `{{majorVersion "2.0.5"}}` -> `2`; with `lookup`: `{{#if (eq (majorVersion (lookup versions "testcontainers.version")) "2")}}`.
hbs.registerHelper('majorVersion', (value: unknown) => String(value).split('.')[0]);
// `{{json value}}` pretty-prints JSON; `{{json value 1}}` also indents continuation lines one level (2 spaces).
hbs.registerHelper('json', (value: unknown, ...rest: unknown[]) => {
  const level = typeof rest[0] === 'number' ? rest[0] : 0;
  return JSON.stringify(value, null, 2).replace(/\n/g, `\n${'  '.repeat(level)}`);
});
// `{{js value}}` (plan 7a, TypeScript): a JavaScript string literal with the quotes Prettier would choose (single quotes
// unless the text has more single than double quotes), so generated code passes `prettier --check`.
hbs.registerHelper('js', (value: unknown) => jsString(String(value)));
// `{{ghaString value}}` (plan 9e): a YAML scalar of a GitHub Actions workflow whose value is exactly `value`. The text is
// a quoted expression literal (`${{ '...' }}`, single quotes doubled), so a `${{` in it is never evaluated; JSON quotes
// make it a YAML double-quoted string.
hbs.registerHelper('ghaString', (value: unknown) => JSON.stringify(`\${{ '${String(value).replace(/'/g, "''")}' }}`));
// `{{commentText value}}` (plan z1): free text for a line comment of a generated file. A backslash becomes a slash, so
// the text cannot hold a Unicode escape: a Groovy or Java lexer reads \u000a as a line feed, also inside a comment.
hbs.registerHelper('commentText', (value: unknown) => String(value).replace(/\\/g, '/'));
// `{{#cmd}}./mvnw test -Psmoke{{/cmd}}` (plan 6a): the Maven Wrapper commands inside, translated to Gradle in a Gradle build.
hbs.registerHelper('cmd', function (this: unknown, options: Handlebars.HelperOptions) {
  const text = options.fn(this);
  const root = options.data?.root as { has?: Record<string, boolean> } | undefined;
  return root?.has?.['gradle'] ? gradleCommands(text) : text;
});

/** What the path helpers need of a TypeScript template context (plan 7b2, `typescript/layout.ts`). */
interface PathContext {
  layout: { place(path: string): string; specifier(from: string, target: string): string; upToRoot(file: string): string };
  /** The output path of the file being rendered. */
  file: string;
}

function pathContext(options: Handlebars.HelperOptions, helper: string): PathContext {
  const root = options.data?.root as Partial<PathContext> | undefined;
  if (root?.layout === undefined || root.file === undefined) {
    throw new Error(`The helper "${helper}" needs a context with a layout and the path of the rendered file.`);
  }
  return root as PathContext;
}

const helperOptions = (args: unknown[]): Handlebars.HelperOptions => args[args.length - 1] as Handlebars.HelperOptions;

// Plan 7b2 (TypeScript): templates are written for the single layout; these helpers follow the project's layout.
// `{{pathOf "src/pages/"}}` -> where that path is in the project (`framework/framework-ui/src/pages/` in multi).
hbs.registerHelper('pathOf', (path: unknown, ...rest: unknown[]) =>
  pathContext(helperOptions(rest), 'pathOf').layout.place(String(path)),
);
// `{{importOf "src/fixtures.ts"}}` -> the import specifier of that file in the rendered file (`../../src/fixtures.ts`, or
// `@<artifactId>/framework-core/fixtures.ts` from another module); `{{importOf "src/x.ts" "tests/web/a.spec.ts"}}` -> in
// the file that the second single-layout path names (code samples of the documentation).
hbs.registerHelper('importOf', (target: unknown, ...rest: unknown[]) => {
  const { layout, file } = pathContext(helperOptions(rest), 'importOf');
  const from = rest.length > 1 ? layout.place(String(rest[0])) : file;
  return layout.specifier(from, String(target));
});
// `{{upToRoot}}` -> `'..', '..'`: the arguments of `resolve(import.meta.dirname, ...)` that lead to the project root.
hbs.registerHelper('upToRoot', (...args: unknown[]) => {
  const { layout, file } = pathContext(helperOptions(args), 'upToRoot');
  return layout.upToRoot(file);
});

/** Prettier's line width in the generated TypeScript projects (`.prettierrc.json`). */
const PRINT_WIDTH = 120;
// `{{fitList "    files: [" layout.testGlobs "],"}}` (plan 7b2): a list of strings printed as Prettier prints it, on the
// line of `prefix` when it fits in 120 characters, otherwise one item per line with a trailing comma; `json=true` uses
// double quotes and no trailing comma (a JSON file).
hbs.registerHelper('fitList', (prefix: unknown, items: unknown, suffix: unknown, options: Handlebars.HelperOptions) => {
  const json = options.hash['json'] === true;
  const quoted = (items as unknown[]).map((item) => (json ? JSON.stringify(String(item)) : jsString(String(item))));
  const line = `${String(prefix)}${quoted.join(', ')}${String(suffix)}`;
  if (line.length <= PRINT_WIDTH) return line;
  const indent = /^ */.exec(String(prefix))![0];
  const rows = quoted.map((q, i) => `${indent}  ${q}${json && i === quoted.length - 1 ? '' : ','}`);
  return [String(prefix), ...rows, `${indent}${String(suffix)}`].join('\n');
});
// `{{fitImport "a, b" "src/x.ts"}}` (plan 7c2): `import { a, b } from '<importOf src/x.ts>';` as Prettier prints it: on
// one line when it fits in 120 characters or names one binding, otherwise one name per line with a trailing comma (a
// multi-module specifier grows with the artifactId); `type=true` writes `import type`.
hbs.registerHelper('fitImport', (names: unknown, target: unknown, options: Handlebars.HelperOptions) => {
  const { layout, file } = pathContext(options, 'fitImport');
  const keyword = options.hash['type'] === true ? 'import type' : 'import';
  const bindings = String(names).split(',').map((name) => name.trim());
  const from = `} from ${jsString(layout.specifier(file, String(target)))};`;
  const line = `${keyword} { ${bindings.join(', ')} ${from}`;
  if (line.length <= PRINT_WIDTH || bindings.length === 1) return line;
  return [`${keyword} {`, ...bindings.map((name) => `  ${name},`), from].join('\n');
});

/**
 * Renders a Handlebars template. Strict mode: a missing variable throws. No automatic escaping:
 * use the `xml` / `java` helpers where a value needs it.
 */
// Compiled templates by source text: a `{{env}}` or `{{adr}}` template renders many times per project.
const compiled = new Map<string, Handlebars.TemplateDelegate<unknown>>();

/** The context defaults to the Java `TemplateContext`; another language passes its own (plan 7a). */
export function renderTemplate<C extends object = TemplateContext>(source: string, ctx: C): string {
  let template = compiled.get(source);
  if (template === undefined) {
    template = hbs.compile<unknown>(source, { strict: true, noEscape: true });
    compiled.set(source, template);
  }
  return template(ctx);
}
