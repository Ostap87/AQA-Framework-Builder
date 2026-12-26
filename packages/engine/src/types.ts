import type { CatalogChangelog } from './changelog.ts';

export type Lang = 'en' | 'uk';
/**
 * The programming language of a catalog and of the frameworks generated from it (plan 7a): one catalog and one
 * template tree per language (`catalog/<language>/`, `templates/<language>/`).
 */
export type Language = 'java' | 'typescript' | 'python' | 'csharp';
/** Every `Language`, Java (the default) first. */
export const LANGUAGES: readonly Language[] = ['java', 'typescript', 'python', 'csharp'];
export type I18n = Record<Lang, string>;
export type StepId = string; // e.g. 'build','runner','web','api','assertions','logging','reports','ci'
export type OptionId = string; // e.g. 'java-21','junit6','playwright'
export type ModuleKind =
  | 'core' | 'ui' | 'api' | 'db' | 'mobile' | 'hardware' | 'protocols'
  | 'tests-ui' | 'tests-api' | 'tests-db' | 'tests-mobile' | 'tests-hardware' | 'tests-protocols' | 'tests-nonfunctional'
  | 'tests-e2e' | 'root';

export interface MavenArtifact {
  groupId: string;
  artifactId: string;
  version?: string;
  scope?: 'compile' | 'test' | 'runtime' | 'provided' | 'import';
  type?: 'pom' | 'jar';
  /** The version comes from a BOM imported by another option: no version property and no `dependencyManagement` entry. */
  bomManaged?: boolean;
  /**
   * A version pin only: written to the root `dependencyManagement` (with its version property) and never as a
   * `<dependency>`, so it fixes the version of a transitive library without making it a direct dependency.
   */
  managedOnly?: boolean;
  /**
   * A version pin (`managedOnly`) or a BOM import that applies only when any of these options is selected (R-J670), e.g. a
   * library that arrives with a module another option brings. The resolved variant has no such artifact otherwise.
   */
  ifSelected?: OptionId[];
  /**
   * A version pin (`managedOnly`) or a BOM import that is left out when any of these options is selected (R-J670), e.g. a
   * BOM of one version line next to an option that imports the BOM of another line.
   */
  unlessSelected?: OptionId[];
  /**
   * An annotation processor: written, with an explicit version, to `<annotationProcessorPaths>` of the root
   * `maven-compiler-plugin` (JDK 23+ javac no longer runs processors found on the classpath). It is also a
   * `<dependency>` unless `managedOnly` is set, so a library that is both an API and a processor (Lombok) has the flag
   * alone and a processor-only artifact (`mapstruct-processor`) has the flag plus `managedOnly`.
   */
  annotationProcessor?: boolean;
  /**
   * A Maven build plugin, or a tool engine a plugin runs: only its version property is written to the root
   * `<properties>` (a POM fragment of the option refers to it); never a `<dependency>` or a `dependencyManagement` entry.
   */
  plugin?: boolean;
  /**
   * Freshness-bot metadata (plan 4): why this version must not follow newer releases (e.g. a BOM aligned to what
   * another library is built on). The bot reports the reason instead of a bump; the generator ignores the field.
   */
  versionHold?: string;
  /**
   * Freshness-bot metadata (plan 4): the version line (a numeric prefix such as `2.21`) the catalog keeps, e.g. an LTS
   * line while newer non-LTS lines exist. The bot proposes releases on this line only and reports newer lines.
   */
  versionLine?: string;
  /**
   * Transitive dependencies to drop (plan 3h): written as `<exclusions>` of the artifact's `dependencyManagement` entry,
   * which Maven applies wherever the artifact is declared. With `ifSelected` (plan 3j) an exclusion applies only when
   * any of those options is selected (e.g. a tool's own logging backend, dropped when the project chose another one).
   */
  exclusions?: { groupId: string; artifactId: string; ifSelected?: OptionId[] }[];
}

/** An npm package a version variant adds to the generated `package.json` (plan 7a); exact version. */
export interface NpmPackage {
  name: string;
  version: string;
  /** A `devDependencies` entry; absent: `dependencies`. */
  dev?: boolean;
  /**
   * Peer dependencies of this package whose declared range excludes the version the project pins (plan 7c), e.g.
   * `typescript` for a tool that declares `typescript ^5`. Each must be a package of the project. npm: `overrides` in
   * `package.json` (`<package>: { <peer>: $<peer> }`); pnpm: `overrides` `<package>><peer>:peer` in
   * `pnpm-workspace.yaml`; Yarn has no equivalent and only warns.
   */
  acceptPeers?: string[];
  /**
   * Extras of a PyPI package (plan 9d), e.g. `binary` for `psycopg[binary]`. `pyproject.toml` lists the union of the
   * extras every option asks for; the distributions an extra requires count as dependencies of the project.
   */
  extras?: string[];
  /**
   * Dependencies of this package that must take the version the project pins instead of the package's own range
   * (plan 7d4), e.g. a native module whose older major does not build; each must be a package of the project. npm:
   * `overrides` in `package.json` (`<package>: { <dependency>: $<dependency> }`); pnpm: `overrides`
   * `<package>><dependency>` in `pnpm-workspace.yaml`; Yarn: `resolutions` `<package>/<dependency>` in `package.json`.
   */
  pinDependencies?: string[];
  /**
   * The project loads the package by its name, not through an import (plan 7f1d2): a reporter named in a string list, a
   * database driver a library requires. The unused-dependency check (Knip) ignores it.
   */
  loadedByName?: boolean;
}

/**
 * A fixed version of a package that arrives only through another package (R-T793), e.g. the release that closes a
 * vulnerability of a dependency the other package pins exactly.
 */
export interface TransitivePin {
  name: string;
  version: string;
  /** The package whose dependency is pinned; it may be transitive itself. */
  dependencyOf: string;
}

/** A NuGet package a version variant adds to the generated C# test project (plan 10a); exact version, no prerelease. */
export interface NuGetPackage {
  id: string;
  version: string;
}

/**
 * How the generated `test`, `test:smoke` and `test:<tag>` scripts run a test runner (plan 7g). The tag syntax is a
 * property of the runner's command line, not of a catalog option:
 * - `grep`: `--grep @smoke`, `--grep-invert @docker` (Playwright Test);
 * - `tags`: `--tagsFilter smoke`, `--tagsFilter "!docker"`, repeated flags are ANDed (Vitest's native tags);
 * - `title`: the tag is part of the test title, and one `-t` regular expression picks the tests (Jest).
 */
export interface TestRunner {
  /** Runs every test: `playwright test`, `vitest run`. */
  command: string;
  tagFilter: 'grep' | 'tags' | 'title';
  /** The argument of a one-worker run: `--workers=1`. */
  serial: string;
  /** The argument that passes a run without tests: `--pass-with-no-tests`. */
  passWithNoTests: string;
  /** The runner's configuration file at the project root (`playwright.config.ts`); `tsconfig.json` includes it. */
  configFile: string;
}

export interface VersionVariant {
  label: 'current' | 'previous' | 'newer';
  version: string;
  requiresAnyOf?: OptionId[];
  /** As `MavenArtifact.versionHold`, for the variant's version and the artifacts that inherit it. */
  versionHold?: string;
  /** As `MavenArtifact.versionLine`, for the variant's version and the artifacts that inherit it. */
  versionLine?: string;
  /**
   * Gradle plugins the variant applies when the project is built with Gradle (plan 6a); the Maven build ignores them. A
   * plugin with a version comes from the Gradle Plugin Portal (`[plugins]` of `gradle/libs.versions.toml`); a core
   * plugin (`checkstyle`, `pmd`) has none.
   */
  gradlePlugins?: GradlePlugin[];
  /** Maven artifacts (Java); `[]` for the options of other languages. */
  artifacts: MavenArtifact[];
  /** npm packages (TypeScript catalog, plan 7a); absent for Java options. */
  packages?: NpmPackage[];
  /**
   * Versions of transitive npm packages (TypeScript catalog, R-T793). npm: `overrides` in `package.json`
   * (`<dependencyOf>: { <name>: <version> }`); pnpm: `overrides` `<dependencyOf>><name>` in `pnpm-workspace.yaml`; Yarn:
   * `resolutions` `<dependencyOf>/<name>` in `package.json`. A package the catalog also adds itself keeps that version.
   */
  transitivePins?: TransitivePin[];
  /**
   * NuGet packages (C# catalog, plan 10a): `<PackageReference>` entries of the test project, with their exact versions
   * in `Directory.Packages.props` (central package management). Absent for the options of other languages.
   */
  nuget?: NuGetPackage[];
  /**
   * npm packages, direct or transitive dependencies of `packages`, whose install scripts never run (TypeScript catalog,
   * plan 7c), e.g. an install analytics `postinstall`. npm: `allowScripts` `<name>: false` in `package.json`; pnpm:
   * `allowBuilds` `<name>: false` in `pnpm-workspace.yaml` (pnpm fails an install on an unreviewed build); Yarn runs no
   * dependency build scripts here.
   */
  blockedScripts?: string[];
  /**
   * npm packages, direct or transitive dependencies of `packages`, whose install scripts must run (TypeScript catalog,
   * plan 7c3), e.g. the download of a native binary. npm: `allowScripts` `<name>: true` in `package.json`; pnpm:
   * `allowBuilds` `<name>: true` in `pnpm-workspace.yaml`; Yarn: `dependenciesMeta` `<name>: { built: true }` (Yarn runs
   * no other dependency build script). A package is either allowed or blocked.
   */
  allowedScripts?: string[];
  /**
   * Tags whose tests run only in a run of their own (TypeScript catalog, plan 7c3), e.g. `docker`: `test` and
   * `test:smoke` skip the tests tagged `@<tag>` (`--grep-invert`) and the script `test:<tag>` runs only them, as a Maven
   * profile of the Java catalog. In the Python catalog (plan 9b) a tag is a pytest marker that the addopts filter
   * `-m "not (...)"` leaves out (`pytest -m <tag>` runs it), and `docker` brings the `require_docker()` helper.
   * Never `smoke`.
   */
  taggedRuns?: string[];
  /**
   * npm scripts the variant adds to the generated `package.json` (TypeScript catalog, plan 7a), name → command, e.g.
   * `lint: eslint .`; absent for Java options. A script name is defined by one option only.
   */
  scripts?: Record<string, string>;
  /** The test runner the variant provides (TypeScript catalog, plan 7g); exactly one per TypeScript project. */
  testRunner?: TestRunner;
  /**
   * The package manager the variant selects for the generated project (TypeScript catalog, plan 7b), `<name>@<version>`
   * as in the `packageManager` field of package.json, e.g. `pnpm@12.29.0`; npm, the default, needs no option. Absent for
   * Java options.
   */
  packageManager?: string;
}

export interface GradlePlugin {
  id: string;
  version?: string;
  /**
   * Where the plugin is applied (plan 6b): `modules` (default) every jar module, as the Maven root POM's plugins;
   * `root` the root project only (one analysis or report of the whole build); `tests` only the modules that get the
   * option's test sources.
   */
  applyTo?: 'modules' | 'root' | 'tests';
  /**
   * The plugin is released with the variant's libraries and keeps the variant's `version` (plan 6b): validation
   * requires both to be equal and the freshness bot moves them together.
   */
  followsVariant?: boolean;
}

/**
 * - `requiresAnyOf`: the option is disabled unless one of `options` is selected.
 * - `conflictsWith`: the option is disabled while one of `options` is selected.
 * - `warnWith`: the combination stays allowed; while one of `options` is selected the option carries
 *   `reason` as a warning (a badge in the wizard, "Known caveats" in the generated README).
 */
export type Constraint =
  | {
      type: 'requiresAnyOf' | 'conflictsWith';
      options: OptionId[];
      reason: I18n;
      fixStep: StepId;
      alternatives?: OptionId[];
      /**
       * `conflictsWith` on a default option only (R-C189): the wizard deselects the option when one of `options` is
       * selected while the option is still the untouched catalog default, instead of blocking.
       */
      autoDeselectDefault?: boolean;
      /** Plan 6c: the reason shown instead while the key option is selected (see `Option.textsWith`). */
      textsWith?: Record<OptionId, ConstraintTexts>;
    }
  | {
      type: 'warnWith';
      options: OptionId[];
      reason: I18n;
      fixStep?: StepId;
      alternatives?: OptionId[];
      /** Plan 6c: the reason shown instead while the key option is selected (see `Option.textsWith`). */
      textsWith?: Record<OptionId, ConstraintTexts>;
    };

/**
 * Plan 6c: the texts an option shows instead of its own while the key option of `textsWith` is selected (the build
 * tool: a Gradle project describes the Gradle build). Display only: the build reads the option itself. A
 * `{gradlePlugin:<id>}` token in a text or in `version` is the version of that Gradle plugin of the variant.
 */
export interface OptionTexts {
  name?: string;
  summary?: I18n;
  details?: I18n;
  docsUrl?: string;
  licenseNote?: I18n;
  pricingNote?: I18n;
  /** The version shown for every variant: `n/a` or one `{gradlePlugin:<id>}` token. */
  version?: string;
}

export interface ConstraintTexts {
  reason: I18n;
}

export interface StepTexts {
  learn?: I18n;
  /** Group titles by group id. */
  groups?: Record<string, I18n>;
}

export interface Option {
  id: OptionId;
  step: StepId;
  name: string;
  summary: I18n;
  details: I18n;
  status: 'active' | 'deprecated' | 'hidden';
  deprecatedNote?: I18n;
  pricing: { model: 'free' | 'freemium' | 'paid'; note?: I18n };
  license: { spdx: string; restrictive?: boolean; note?: I18n };
  default?: boolean;
  /**
   * The option writes a `.env.<environment>` file for every environment next to `.env.example`, so no environment
   * may be named "example" (plan 9a, R-P31).
   */
  envFiles?: boolean;
  depth: 'full' | 'wired' | 'dependency';
  module: ModuleKind;
  /** Id of one of the step's `groups`; the wizard shows the option under that heading. */
  group?: string;
  constraints?: Constraint[];
  /**
   * Options added automatically: an id always, or `{ option, ifSelected?, unlessSelected? }` (at least one list)
   * only when `ifSelected` is absent or any of it is selected (explicitly, or auto-included itself), and none of
   * `unlessSelected` is selected explicitly by the user (auto-included options do not count, so the outcome does
   * not depend on the order of evaluation).
   */
  autoInclude?: (OptionId | { option: OptionId; ifSelected?: OptionId[]; unlessSelected?: OptionId[] })[];
  versions: VersionVariant[];
  templates?: string[]; // template folder names under templates/java/
  verifiedAt: string;
  sourceUrls: string[];
  docsUrl?: string;
  /**
   * Comparison metadata (plan 3f2, A3 tier 2): the GitHub repository (`owner/name`) of the library or tool. Its metrics
   * (stars, last push, latest release) live in the catalog's `metrics.json`, collected by `fb metrics`. Absent: not on GitHub.
   */
  githubRepo?: string;
  /** Comparison metadata (plan 3f2, A3 tier 3): values of the step's `criteria`, each with its own source. */
  criteria?: Record<string, CriterionValue>;
  /**
   * Plan 6c: texts shown instead of the option's own while the key option is selected; keys are options of one
   * single-select step (in practice the build tool). See `applyTexts`.
   */
  textsWith?: Record<OptionId, OptionTexts>;
}

/** A comparison criterion of a step (plan 3f2, A3 tier 3); its kind fixes the type of the options' values. */
export interface Criterion {
  id: string;
  label: I18n;
  kind: 'boolean' | 'number' | 'list' | 'text';
}

/** An option's value for a step criterion: `boolean`/`number`/`string[]`, or `I18n` for a `text` criterion. */
export interface CriterionValue {
  value: boolean | number | string[] | I18n;
  note?: I18n;
  /** The https page the value was read from. */
  source: string;
  verifiedAt: string;
}

/** GitHub metrics of the catalog's repositories (`metrics.json`, plan 3f2), written by `fb metrics`. */
export interface RepoMetrics {
  url: string;
  stars: number;
  archived: boolean;
  /** Date (YYYY-MM-DD) of the last push to any branch. */
  pushedAt: string;
  /** The latest GitHub release (not a pre-release or draft); `null` when the repository publishes none. */
  latestRelease: { tag: string; publishedAt: string } | null;
}

/**
 * Metrics of a package, written by `fb metrics`: npm (plan 7i2), PyPI (plan 9i) or NuGet (plan 10i). The two numbers are
 * never compared with each other: a catalog has one kind.
 */
export interface PackageMetrics {
  /** npm, PyPI: downloads of the last 7 days. */
  weeklyDownloads?: number;
  /** NuGet: downloads of all versions since the package was published (nuget.org gives no weekly number). */
  totalDownloads?: number;
  /** `owner/name` of the package's GitHub repository (a key of `repositories`); `null` when not on GitHub. */
  repository: string | null;
}

export interface CatalogMetrics {
  /** Date (YYYY-MM-DD) the metrics were collected. */
  collectedAt: string;
  source: string;
  repositories: Record<string, RepoMetrics>;
  /** Where the downloads come from: the npm downloads API (plan 7i2), pypistats.org or nuget.org; present with `packages`. */
  downloadsSource?: string;
  /** npm packages (plan 7i2): absent for a catalog without packages; a package without an entry is normal. */
  packages?: Record<string, PackageMetrics>;
}

/** Approximate smoke-run duration per complexity level (`build-time.json`, plan 3f2), measured by the harness. */
export interface BuildTimeLevel {
  combos: number;
  minSeconds: number;
  medianSeconds: number;
  maxSeconds: number;
}

export interface CatalogBuildTime {
  measuredAt: string;
  command: string;
  host: string;
  basis: I18n;
  levels: Partial<Record<'lean' | 'moderate' | 'heavy', BuildTimeLevel>>;
  /** The same per package manager (plan 7i2 npm catalogs, plan 9i Python); the wizard prefers the selected one's. */
  packageManagers?: Partial<Record<BuildTimePackageManager, Partial<Record<'lean' | 'moderate' | 'heavy', BuildTimeLevel>>>>;
  /**
   * Plan 9i: the package managers whose `packageManagers` levels are not measured directly but estimated from another
   * one's (Python: Poetry and pip from uv), and how; the wizard labels their time as an estimate.
   */
  estimates?: Partial<Record<BuildTimePackageManager, PackageManagerEstimate>>;
}

/**
 * How a package manager's levels are estimated from the `from` package manager's samples on the combos timed with both
 * (`pairs`, plan 9i): `offset` adds the median difference in whole seconds, `factor` multiplies by the median ratio.
 */
export type PackageManagerEstimate =
  | { from: BuildTimePackageManager; model: 'offset'; seconds: number; pairs: number }
  | { from: BuildTimePackageManager; model: 'factor'; factor: number; pairs: number };

/** The package managers `build-time.json` may measure: npm, pnpm, Yarn (plan 7i2) and uv, Poetry, pip (plan 9i). */
export type BuildTimePackageManager = 'npm' | 'pnpm' | 'yarn' | 'uv' | 'poetry' | 'pip';

/** When an always-included item of a step (`Step.defaults`) applies to a selection. */
export interface AppliesWhen {
  /** Option ids; one of them chosen is enough (or `min` of them). */
  anyOf: OptionId[];
  /** How many of `anyOf` must be chosen (default 1), for example 2 for a pattern that only exists with several engines. */
  min?: number;
  /** `true`: only in a project with example tests. A list: these `anyOf` options count only in a project with examples. */
  examples?: true | OptionId[];
  /** Option ids that rule the item out: with any of them chosen it is not listed. */
  noneOf?: OptionId[];
}
/** The tool a step falls back to when nothing in it is chosen (`Step.implicitDefault`, plan y4b). */
export interface ImplicitDefault {
  title: I18n;
  summary: I18n;
  /** Why to keep it, for the "Why choose it" disclosure, like `Option.details` (plan w1, R-U209). */
  details?: I18n;
  license: { spdx: string };
  docsUrl: string;
}
export interface Step {
  id: StepId;
  order: number;
  title: I18n;
  /** Plan 5d (A6): what the step is about, for a beginner (wizard learning mode, generated TUTORIAL.md). */
  learn?: I18n;
  select: 'single' | 'multi';
  required: boolean;
  /** Plan v5: a key step, listed in the wizard's simple mode; the other steps keep what is chosen there. */
  simple?: true;
  /** Plan v5: the options do the same job, so the wizard marks the one with the most downloads or stars (`metrics`). */
  popularity?: true;
  /** Optional headings that split a long step into sections, in display order. */
  groups?: { id: string; title: I18n }[];
  /**
   * The wizard warns ("too many tools in one step") when this many standalone options of the step are chosen; an option
   * that requires another option of the same step (an add-on) does not count. Absent: no warning.
   */
  overloadAt?: number;
  /**
   * What every generated project includes for this step anyway; the wizard lists it read-only (not options). An item
   * with `appliesWhen` is listed only while it applies (see `defaultApplies`), for example while a web library is chosen.
   */
  defaults?: { id: string; title: I18n; summary: I18n; appliesWhen?: AppliesWhen }[];
  /**
   * Plan y4b: what the generator uses when no option of the step is chosen. The wizard shows it as the first radio card,
   * checked while nothing is chosen. It is not an option: it has no id, a selection never holds it and the generator
   * does not read it. Only on an optional single-select step without a pre-selected option (see `validateCatalog`).
   */
  implicitDefault?: ImplicitDefault;
  /** Comparison criteria (plan 3f2, A3 tier 3) the options of the step fill in `Option.criteria`, in display order. */
  criteria?: Criterion[];
  /** Plan 6c: the learn text and group titles shown instead while the key option is selected (see `Option.textsWith`). */
  textsWith?: Record<OptionId, StepTexts>;
}

/**
 * A preset selection the wizard applies in one click (`catalog/<language>/starters/*.json`). It has no project fields: the
 * user's are kept. `harnessCombo` names the harness combo whose `structure` and `choices` it equals.
 */
export interface Starter {
  id: string;
  order: number;
  title: I18n;
  summary: I18n;
  harnessCombo: string;
  structure: 'single' | 'multi';
  choices: Record<StepId, OptionId[]>;
}

/** One option a domain preset recommends (plan 3l), with the reason shown on its 💡 badge and in the README. */
export interface PresetRecommendation {
  option: OptionId;
  reason: I18n;
  /** `false`: recommended (💡) but never pre-selected. Paid and restrictive options are never pre-selected anyway. */
  preselect?: boolean;
  /**
   * Options that already fill the recommendation's role (plan 9i, R-P515): when one of them is selected the option is
   * not pre-selected (💡 only), e.g. no Playwright request client next to Requests.
   */
  unlessSelected?: OptionId[];
}

/**
 * A domain preset (`catalog/<language>/presets/*.yaml`, plan 3l): it pre-selects the options it recommends (see
 * `applyPreset`) and adds its notes to the generated README. "Generic" is the absence of a preset.
 */
export interface Preset {
  id: string;
  order: number;
  title: I18n;
  summary: I18n;
  /** Domain notes for the README and the wizard: standards, tools that are not options, caveats. */
  notes: I18n[];
  recommends: PresetRecommendation[];
  /** The harness combo that equals the preset applied to the default selection (with the combo's JDK and structure). */
  harnessCombo: string;
  /** When the notes and recommendations were last checked against `sourceUrls` (plan 3m), `YYYY-MM-DD`. */
  verifiedAt?: string;
  /** Standards and vendor pages behind the notes (plan 3m). */
  sourceUrls?: string[];
}

export interface Catalog {
  catalogVersion: string;
  language: Language;
  /** The language's name in the wizard's language picker (`catalog.json`, plan 7a). */
  title?: I18n;
  /** Position in the language picker (`catalog.json`, plan 7a). */
  order?: number;
  /** Project structures the language supports (`catalog.json`, plan 7a); absent: `single` and `multi`. */
  structures?: ('single' | 'multi')[];
  steps: Step[];
  options: Option[];
  /** Preset selections, in `order`. Absent in catalogs without a `starters` folder. */
  starters?: Starter[];
  /** Domain presets, in `order`. Absent in catalogs without a `presets` folder. */
  presets?: Preset[];
  /** GitHub metrics of the options' `githubRepo`s (`metrics.json`). Absent when the catalog has none. */
  metrics?: CatalogMetrics;
  /** Approximate build time per complexity level (`build-time.json`). Absent when the catalog has none. */
  buildTime?: CatalogBuildTime;
  /** The catalog's release history (`changelog.yaml`, plan 5b). Absent when the catalog has none. */
  changelog?: CatalogChangelog;
}

export interface ProjectInfo {
  name: string;
  artifactId: string;
  groupId: string;
  basePackage: string;
  version: string;
  description: string;
  environments: string[];
  includeExamples: boolean;
}

export interface Selection {
  /** The catalog language (plan 7a); absent means `java`, so every selection made before plan 7a stays Java. */
  language?: Language;
  project: ProjectInfo;
  structure: 'single' | 'multi';
  choices: Record<StepId, OptionId[]>;
  moduleRenames?: Record<string, string>;
  /** The domain preset id (plan 3l); absent for Generic. It labels the domain, it does not add options by itself. */
  preset?: string;
}

/** The language of a selection: its `language`, or `java` when absent. */
export function selectionLanguage(s: Pick<Selection, 'language'>): Language {
  return s.language ?? 'java';
}

export interface ResolvedOption {
  option: Option;
  variant: VersionVariant;
  auto: boolean;
}
