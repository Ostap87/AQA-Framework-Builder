import Ajv2020Module from 'ajv/dist/2020.js';
import type { Catalog, Criterion, Option, OptionId, StepId } from './types.ts';
import { autoIncludeRefs } from './auto-include.ts';
import { validateChangelog } from './changelog.ts';
import { deniedNuGetPackage } from './nuget.ts';
import { hasMalformedToken, tokenPlugins } from './texts.ts';

// ajv ships CommonJS; under NodeNext the class is the module's `default` property.
const Ajv2020 = Ajv2020Module.default;

/** The kind of catalog entity (and so the file) an issue is about. */
export type CatalogEntity = 'catalog' | 'step' | 'option' | 'starter' | 'preset' | 'metrics' | 'build-time' | 'changelog';

export interface CatalogIssue {
  /** A machine-readable kind for the issues callers single out (plan 7a); absent for the others. */
  code?: 'packageVersionConflict';
  optionId?: string;
  stepId?: string;
  message: string;
  /** Plan 5c: the entity the issue is about; with `entityId` it names the file (`options/<step>/<id>.yaml`, ...). */
  entity?: CatalogEntity;
  /** The id of the step, option, starter or preset (absent for single-file entities). */
  entityId?: string;
  /** JSON pointer (RFC 6901) into the entity's data; `''` is the entity itself. */
  pointer?: string;
}

export interface CatalogSchemas {
  /** Checks `catalog.json` (`catalogVersion`, `language`, plan 7a `title`/`order`/`structures`) when given (plan 5c). */
  catalog?: object;
  option: object;
  step: object;
  /** Checks `catalog.starters` when given. */
  starter?: object;
  /** Checks `catalog.presets` when given (plan 3l). */
  preset?: object;
  /** Checks `catalog.metrics` when given. */
  metrics?: object;
  /** Checks `catalog.buildTime` when given. */
  buildTime?: object;
  /** Checks `catalog.changelog` when given (plan 5b). */
  changelog?: object;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// A release or version alone is ordinary upgrade wording ("Use a later version of Java", «У наступному випуску
// Playwright змінився API»); only a promise verb, a plan or a bare "(a later release)" makes it a roadmap promise.
// `\s+` also matches line breaks, double spaces and NBSP; `\p{L}*` covers every Ukrainian word form.
const EN_RELEASE = String.raw`(?:a|an|the)\s+(?:later|future|next|upcoming)\s+(?:release|version)s?\b(?!\s+of\b)`;
const UK_RELEASE = String.raw`(?<!\p{L})(?:в|у)\s+(?:наступн|майбутн)\p{L}*\s+(?:випуск|верс|реліз)\p{L}*`;
const UK_PROMISE = String.raw`(?<!\p{L})(?:з['’]яв(?:иться|ляться)|буд(?:е|уть)\s+додан\p{L}*|додамо|додадуть)`;
const UK_LATER = String.raw`(?:(?<!\p{L})(?:пізніше|згодом|незабаром)(?!\p{L})|${UK_RELEASE})`;
const STALE_PHRASES = [
  /planned\s+for\s+(?:an?\s+|the\s+)?(?:later|future|upcoming|next)/i,
  /\bcoming\s+soon\b/i,
  /\bwill\s+be\s+(?:added|supported)\s+(?:later|soon)\b/i,
  new RegExp(String.raw`\b(?:ships?|arrives?|comes?|lands?|added|supported|offered|planned)\s+in\s+${EN_RELEASE}`, 'i'),
  /\(\s*(?:in\s+)?(?:a|an|the)\s+(?:later|future|next|upcoming)\s+release\s*\)/i,
  /запланован\p{L}*\s+на\s+(?:потім|майбутнє)/iu,
  new RegExp(String.raw`запланован\p{L}*\s+(?:(?:в|у)\s+|на\s+)(?:наступн|майбутн)\p{L}*\s+(?:випуск|верс|реліз)`, 'iu'),
  new RegExp(String.raw`${UK_PROMISE}\s+${UK_LATER}`, 'iu'),
  new RegExp(String.raw`${UK_LATER}\s+${UK_PROMISE}`, 'iu'),
  new RegExp(String.raw`\(\s*(?:(?:в|у)\s+)?(?:наступн|майбутн)\p{L}*\s+(?:випуск|реліз)\p{L}*\s*\)`, 'iu'),
];

/** A roadmap promise found in a text: the phrase with its whitespace collapsed, and its offset in the text. */
export interface StalePhrase {
  phrase: string;
  index: number;
}

/**
 * Every roadmap promise in `text` ("planned for later", "ships in a later release", «буде додано згодом»), in text
 * order (audit P1-6): catalog texts and generated files describe what exists today, and a promise goes stale the day it
 * ships. The patterns run over the whole text, so a promise split across lines is found too.
 */
export function findStalePhrases(text: string): StalePhrase[] {
  const found: StalePhrase[] = [];
  for (const phrase of STALE_PHRASES) {
    for (const match of text.matchAll(new RegExp(phrase.source, `${phrase.flags}g`))) {
      const lead = match[0].length - match[0].trimStart().length;
      found.push({ phrase: match[0].trim().replace(/\s+/g, ' '), index: match.index + lead });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.filter((f, k) => k === 0 || f.index !== found[k - 1]!.index);
}

/** The first roadmap promise in `text`, as written with its whitespace collapsed, or undefined. */
export function findStalePhrase(text: string): string | undefined {
  return findStalePhrases(text)[0]?.phrase;
}

/** A JSON pointer from path segments (RFC 6901 escaping). */
export function jsonPointer(...segments: (string | number)[]): string {
  return segments.map((s) => `/${String(s).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
}

/** The normalized name of a PyPI distribution (PEP 503): `Python_Dotenv` → `python-dotenv`. */
export function normalizePyPIName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

interface SchemaError {
  instancePath: string;
  keyword: string;
  params: Record<string, unknown>;
  message?: string;
}

/** The pointer of a schema error; an unknown property points at the property itself, not at its parent. */
function errorPointer(e: SchemaError): string {
  const extra = e.keyword === 'additionalProperties' ? e.params['additionalProperty'] : undefined;
  return typeof extra === 'string' ? `${e.instancePath}${jsonPointer(extra)}` : e.instancePath;
}

function isI18n(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return typeof v['en'] === 'string' && typeof v['uk'] === 'string' && Object.keys(v).length === 2;
}

/** Whether `value` has the type a criterion of `kind` requires. */
export function criterionValueMatches(kind: Criterion['kind'], value: unknown): boolean {
  switch (kind) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'list':
      return Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && v.length > 0);
    case 'text':
      return isI18n(value);
  }
}

export function validateCatalog(catalog: Catalog, schemas: CatalogSchemas): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const ajv = new Ajv2020({ allErrors: true });
  const checkOption = ajv.compile(schemas.option);
  const checkStep = ajv.compile(schemas.step);

  const at = (entity: CatalogEntity, entityId: string | undefined, pointer = '') =>
    entityId === undefined ? { entity, pointer } : { entity, entityId, pointer };

  // 1. JSON Schema shape checks.
  for (const step of catalog.steps) {
    if (!checkStep(step as unknown)) {
      for (const e of checkStep.errors ?? []) {
        issues.push({ stepId: step?.id, message: `step ${e.instancePath || '/'} ${e.message ?? 'invalid'}`, ...at('step', step?.id, errorPointer(e)) });
      }
    }
  }
  for (const option of catalog.options) {
    if (!checkOption(option as unknown)) {
      for (const e of checkOption.errors ?? []) {
        issues.push({
          optionId: option?.id,
          message: `option ${e.instancePath || '/'} ${e.message ?? 'invalid'}`,
          ...at('option', option?.id, errorPointer(e)),
        });
      }
    }
  }

  if (schemas.starter !== undefined) {
    const checkStarter = ajv.compile(schemas.starter);
    for (const starter of catalog.starters ?? []) {
      if (!checkStarter(starter as unknown)) {
        for (const e of checkStarter.errors ?? []) {
          issues.push({
            message: `starter ${starter?.id ?? '?'} ${e.instancePath || '/'} ${e.message ?? 'invalid'}`,
            ...at('starter', starter?.id, errorPointer(e)),
          });
        }
      }
    }
  }
  if (schemas.preset !== undefined) {
    const checkPreset = ajv.compile(schemas.preset);
    for (const preset of catalog.presets ?? []) {
      if (!checkPreset(preset as unknown)) {
        for (const e of checkPreset.errors ?? []) {
          issues.push({
            message: `preset ${preset?.id ?? '?'} ${e.instancePath || '/'} ${e.message ?? 'invalid'}`,
            ...at('preset', preset?.id, errorPointer(e)),
          });
        }
      }
    }
  }
  const checkData = (name: string, entity: CatalogEntity, schema: object | undefined, data: unknown) => {
    if (schema === undefined || data === undefined) return;
    const check = ajv.compile(schema);
    if (!check(data)) {
      for (const e of check.errors ?? []) {
        issues.push({ message: `${name} ${e.instancePath || '/'} ${e.message ?? 'invalid'}`, ...at(entity, undefined, errorPointer(e)) });
      }
    }
  };
  const meta: Record<string, unknown> = { catalogVersion: catalog.catalogVersion, language: catalog.language };
  for (const key of ['title', 'order', 'structures'] as const) if (catalog[key] !== undefined) meta[key] = catalog[key];
  checkData('catalog', 'catalog', schemas.catalog, meta);
  checkData('metrics', 'metrics', schemas.metrics, catalog.metrics);
  checkData('build-time', 'build-time', schemas.buildTime, catalog.buildTime);
  checkData('changelog', 'changelog', schemas.changelog, catalog.changelog);

  // 2. Cross-reference and consistency rules.
  // Build-time estimates (plan 9i, review I-2): an estimated package manager has levels and is estimated from another
  // package manager that has levels and is itself measured, not estimated.
  const buildTime = catalog.buildTime;
  if (buildTime?.estimates !== undefined) {
    const declared = new Set(Object.keys(buildTime.packageManagers ?? {}));
    for (const [pm, estimate] of Object.entries(buildTime.estimates)) {
      if (estimate === undefined) continue;
      const problem = !declared.has(pm)
        ? `${pm} has no packageManagers levels`
        : estimate.from === pm
          ? `${pm} is estimated from itself`
          : !declared.has(estimate.from)
            ? `${pm} is estimated from ${estimate.from}, which has no packageManagers levels`
            : estimate.from in buildTime.estimates
              ? `${pm} is estimated from ${estimate.from}, which is itself estimated, not measured`
              : undefined;
      if (problem !== undefined) {
        issues.push({ message: `build-time estimates: ${problem}`, ...at('build-time', undefined, jsonPointer('estimates', pm)) });
      }
    }
  }

  const stepIds = new Set<StepId>(catalog.steps.map((s) => s.id));
  const optionIds = new Set<OptionId>();
  for (const option of catalog.options) {
    if (optionIds.has(option.id)) {
      issues.push({ optionId: option.id, message: `Duplicate option id '${option.id}'`, ...at('option', option.id, '/id') });
    }
    optionIds.add(option.id);
  }
  const seenSteps = new Set<StepId>();
  for (const step of catalog.steps) {
    if (seenSteps.has(step.id)) {
      issues.push({ stepId: step.id, message: `Duplicate step id '${step.id}'`, ...at('step', step.id, '/id') });
    }
    seenSteps.add(step.id);
  }

  const unknownOption = (option: Option, where: string, id: OptionId, pointer: string) => {
    if (!optionIds.has(id)) {
      issues.push({ optionId: option.id, message: `${where} references unknown option '${id}'`, ...at('option', option.id, pointer) });
    }
  };

  for (const option of catalog.options) {
    const optionAt = (...path: (string | number)[]) => at('option', option.id, jsonPointer(...path));
    if (!stepIds.has(option.step)) {
      issues.push({ optionId: option.id, message: `step '${option.step}' is not defined in steps`, ...optionAt('step') });
    }
    if (option.group !== undefined) {
      const declared = catalog.steps.find((s) => s.id === option.step)?.groups ?? [];
      if (!declared.some((g) => g.id === option.group)) {
        issues.push({
          optionId: option.id,
          message: `option ${option.id}: group ${option.group} is not declared by step ${option.step}`,
          ...optionAt('group'),
        });
      }
    }
    (option.constraints ?? []).forEach((c, ci) => {
      (c.options ?? []).forEach((id, k) => unknownOption(option, 'constraints[].options', id, jsonPointer('constraints', ci, 'options', k)));
      (c.alternatives ?? []).forEach((id, k) =>
        unknownOption(option, 'constraints[].alternatives', id, jsonPointer('constraints', ci, 'alternatives', k)),
      );
      if (c.fixStep !== undefined && !stepIds.has(c.fixStep)) {
        issues.push({
          optionId: option.id,
          message: `constraints[].fixStep references unknown step '${c.fixStep}'`,
          ...optionAt('constraints', ci, 'fixStep'),
        });
      }
      if ('autoDeselectDefault' in c && c.autoDeselectDefault === true && (c.type !== 'conflictsWith' || option.default !== true)) {
        issues.push({
          optionId: option.id,
          message: 'constraints[].autoDeselectDefault is allowed only on a conflictsWith of a default option',
          ...optionAt('constraints', ci, 'autoDeselectDefault'),
        });
      }
    });
    (option.autoInclude ?? []).forEach((entry, k) => {
      for (const id of autoIncludeRefs({ ...option, autoInclude: [entry] })) unknownOption(option, 'autoInclude', id, jsonPointer('autoInclude', k));
    });
    (option.versions ?? []).forEach((v, vi) => {
      (v.requiresAnyOf ?? []).forEach((id, k) =>
        unknownOption(option, 'versions[].requiresAnyOf', id, jsonPointer('versions', vi, 'requiresAnyOf', k)),
      );
      (v.gradlePlugins ?? []).forEach((p, pi) => {
        if (p.followsVariant === true && p.version !== v.version) {
          issues.push({
            optionId: option.id,
            message: `Gradle plugin ${p.id} follows the variant version ${v.version} but has version ${p.version ?? '(none)'}`,
            ...optionAt('versions', vi, 'gradlePlugins', pi, 'version'),
          });
        }
      });
      (v.artifacts ?? []).forEach((a, ai) => {
        for (const field of ['ifSelected', 'unlessSelected'] as const) {
          if (a[field] === undefined) continue;
          a[field].forEach((id, k) => unknownOption(option, `versions[].artifacts[].${field}`, id, jsonPointer('versions', vi, 'artifacts', ai, field, k)));
          if (a.managedOnly !== true && a.scope !== 'import') {
            issues.push({
              optionId: option.id,
              message: `${a.groupId}:${a.artifactId} has ${field}; only a version pin (managedOnly) or a BOM import can depend on other options`,
              ...optionAt('versions', vi, 'artifacts', ai, field),
            });
          }
        }
        (a.exclusions ?? []).forEach((x, xi) => {
          (x.ifSelected ?? []).forEach((id, k) =>
            unknownOption(
              option,
              'versions[].artifacts[].exclusions[].ifSelected',
              id,
              jsonPointer('versions', vi, 'artifacts', ai, 'exclusions', xi, 'ifSelected', k),
            ),
          );
        });
      });
    });
    if (!(option.versions ?? []).some((v) => v.label === 'current')) {
      issues.push({ optionId: option.id, message: `no version labelled 'current'`, ...optionAt('versions') });
    }
    if (!Array.isArray(option.sourceUrls) || option.sourceUrls.length === 0) {
      issues.push({ optionId: option.id, message: 'sourceUrls must contain at least one URL', ...optionAt('sourceUrls') });
    }
    if (typeof option.verifiedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(option.verifiedAt)) {
      issues.push({ optionId: option.id, message: 'verifiedAt must be formatted YYYY-MM-DD', ...optionAt('verifiedAt') });
    }
  }

  // 2b. Text overrides (plan 6c): keys are options of one single-select step; tokens resolve in every variant.
  const optionStep = new Map(catalog.options.map((o) => [o.id, o.step]));
  const singleSteps = new Set(catalog.steps.filter((s) => s.select === 'single').map((s) => s.id));
  const checkKeys = (textsWith: object | undefined, push: (message: string, ...path: (string | number)[]) => void) => {
    if (textsWith === undefined || typeof textsWith !== 'object' || textsWith === null) return;
    const keys = Object.keys(textsWith);
    for (const key of keys) {
      if (!optionStep.has(key)) push(`textsWith references unknown option '${key}'`, key);
      else if (!singleSteps.has(optionStep.get(key)!)) push(`textsWith key '${key}' is not an option of a single-select step`, key);
    }
    if (new Set(keys.filter((k) => optionStep.has(k)).map((k) => optionStep.get(k))).size > 1) push('textsWith keys must be options of one step');
  };
  /** Every string of an override with its path below the override. */
  const strings = (value: unknown, path: (string | number)[] = []): [string, (string | number)[]][] =>
    typeof value === 'string'
      ? [[value, path]]
      : typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([k, v]) => strings(v, [...path, k]))
        : [];
  for (const option of catalog.options) {
    const optionAt = (...path: (string | number)[]) => at('option', option.id, jsonPointer(...path));
    const checkTokens = (override: unknown, ...base: (string | number)[]) => {
      for (const [text, path] of strings(override)) {
        if (hasMalformedToken(text)) {
          issues.push({ optionId: option.id, message: `textsWith: malformed token in '${text}'`, ...optionAt(...base, ...path) });
          continue;
        }
        for (const id of new Set(tokenPlugins(text))) {
          for (const v of option.versions ?? []) {
            if ((v.gradlePlugins ?? []).some((p) => p.id === id && p.version !== undefined)) continue;
            issues.push({
              optionId: option.id,
              message: `textsWith: {gradlePlugin:${id}} does not resolve in variant ${v.label}`,
              ...optionAt(...base, ...path),
            });
          }
        }
      }
    };
    checkKeys(option.textsWith, (message, ...path) => issues.push({ optionId: option.id, message, ...optionAt('textsWith', ...path) }));
    for (const [key, override] of Object.entries(option.textsWith ?? {})) {
      checkTokens(override, 'textsWith', key);
      const version = (override as { version?: unknown }).version;
      if (typeof version === 'string' && version !== 'n/a' && !/^\{gradlePlugin:[a-z][a-z0-9.-]*\}$/.test(version)) {
        issues.push({
          optionId: option.id,
          message: "textsWith version must be 'n/a' or one {gradlePlugin:<id>} token",
          ...optionAt('textsWith', key, 'version'),
        });
      }
    }
    (option.constraints ?? []).forEach((c, ci) => {
      checkKeys(c.textsWith, (message, ...path) => issues.push({ optionId: option.id, message, ...optionAt('constraints', ci, 'textsWith', ...path) }));
      for (const [key, override] of Object.entries(c.textsWith ?? {})) checkTokens(override, 'constraints', ci, 'textsWith', key);
    });
  }
  for (const step of catalog.steps) {
    const stepAt = (...path: (string | number)[]) => at('step', step.id, jsonPointer(...path));
    checkKeys(step.textsWith, (message, ...path) => issues.push({ stepId: step.id, message, ...stepAt('textsWith', ...path) }));
    for (const [key, override] of Object.entries(step.textsWith ?? {})) {
      for (const [text, path] of strings(override)) {
        if (text.includes('{gradlePlugin')) {
          issues.push({ stepId: step.id, message: 'textsWith: tokens are allowed in option texts only', ...stepAt('textsWith', key, ...path) });
        }
      }
      for (const group of Object.keys(override?.groups ?? {})) {
        if (!(step.groups ?? []).some((g) => g.id === group)) {
          issues.push({
            stepId: step.id,
            message: `textsWith group '${group}' is not declared by step ${step.id}`,
            ...stepAt('textsWith', key, 'groups', group),
          });
        }
      }
    }
  }

  // 3. One version and scope per coordinate. The generated POM throws when two selected options request the same
  // coordinate in different versions, so a drift between two catalog files must fail here and not at a user's generation.
  // A pin (managedOnly) is compared in every variant, other artifacts in the current variant only (the variants of one
  // option are alternatives and may differ). Artifacts of one option are never compared with each other, except pins.
  // Two requests that `unlessSelected` keeps apart (R-J670) never meet in a project and are not compared.
  interface Request {
    optionId: string;
    version: string | undefined;
    scope: string;
    pin: boolean;
    unlessSelected: readonly string[];
    pointer: string;
  }
  const meet = (a: Request, b: Request): boolean => !a.unlessSelected.includes(b.optionId) && !b.unlessSelected.includes(a.optionId);
  const requests = new Map<string, Request[]>();
  for (const option of catalog.options) {
    (option.versions ?? []).forEach((variant, vi) => {
      (variant.artifacts ?? []).forEach((a, ai) => {
        const pin = a.managedOnly === true;
        if (a.bomManaged === true || (!pin && variant.label !== 'current')) return;
        const key = `${a.groupId}:${a.artifactId}:${a.type ?? 'jar'}`;
        const list = requests.get(key) ?? [];
        list.push({ optionId: option.id, version: a.version, scope: a.scope ?? 'compile', pin, unlessSelected: a.unlessSelected ?? [], pointer: jsonPointer('versions', vi, 'artifacts', ai) });
        requests.set(key, list);
      });
    });
  }
  for (const [key, list] of requests) {
    for (const [i, other] of list.entries()) {
      // Two requests of the same option are only compared when both are pins (the pin of every variant must agree). The
      // first earlier request that differs is reported: with `unlessSelected` two earlier ones need not agree.
      const comparable = list.slice(0, i).filter((earlier) => meet(earlier, other) && (other.optionId !== earlier.optionId || (earlier.pin && other.pin)));
      const differs = (r: Request): boolean => r.version !== undefined && other.version !== undefined && r.version !== other.version;
      const first = comparable.find(differs) ?? comparable.find((r) => r.scope !== other.scope);
      if (first === undefined) continue;
      if (differs(first)) {
        issues.push({
          optionId: other.optionId,
          message: `${key} is requested in version ${first.version} by '${first.optionId}' and ${other.version} by '${other.optionId}'; every option must use one version`,
          ...at('option', other.optionId, `${other.pointer}/version`),
        });
      } else {
        issues.push({
          optionId: other.optionId,
          message: `${key} is requested with scope ${first.scope} by '${first.optionId}' and ${other.scope} by '${other.optionId}'; every option must use one scope`,
          ...at('option', other.optionId, other.pointer),
        });
      }
    }
  }

  // 3b. One version per package (npm in plan 7a, R-T4; PyPI in plan 9a): the generated package.json or pyproject.toml
  // has one entry per name, so two options pinning a package to different versions must fail here. Current variants only (the variants of one option are
  // alternatives); packages of one option are not compared with each other, nor are the options of one single-select
  // step (alternatives as well, e.g. @types/node 22 and 24 of the Node.js options; `singleSteps` is set in 2b).
  const alternatives = (a: Option, b: Option) => a.id === b.id || (a.step === b.step && singleSteps.has(a.step));
  const packageKind = catalog.language === 'typescript' ? 'npm package' : catalog.language === 'python' ? 'PyPI package' : 'package';
  // PyPI names are keyed by their normalized form (PEP 503), as pyproject.toml does: typing_extensions is typing-extensions.
  const packageKey = catalog.language === 'python' ? normalizePyPIName : (name: string) => name;
  const packages = new Map<string, { option: Option; version: string }[]>();
  for (const option of catalog.options) {
    (option.versions ?? []).forEach((variant, vi) => {
      if (variant.label !== 'current') return;
      (variant.packages ?? []).forEach((p, pi) => {
        const pointer = jsonPointer('versions', vi, 'packages', pi);
        const key = packageKey(p.name);
        const earlier = packages.get(key) ?? [];
        packages.set(key, [...earlier, { option, version: p.version }]);
        // Compared with the first earlier request that is not an alternative, so one drift is reported once.
        const first = earlier.find((e) => !alternatives(e.option, option));
        if (first !== undefined && first.version !== p.version) {
          issues.push({
            code: 'packageVersionConflict',
            optionId: option.id,
            message: `${packageKind} ${p.name} is requested in version ${first.version} by '${first.option.id}' and ${p.version} by '${option.id}'; every option must use one version`,
            ...at('option', option.id, `${pointer}/version`),
          });
        }
      });
    });
  }

  // 3b2. A Python project installs its `[dependency-groups] dev` group only (pip: `pip install --group dev`, plan 9b), so a
  // PyPI package without `dev: true` would land in `[project] dependencies`, which no install reads.
  // 3b3. The schema lets a PyPI release keep its two segments as published (websockets 17.4, plan 9c QH-7) or a fourth
  // (stub packages); an npm (or any other) version has exactly three, with an optional -prerelease suffix.
  if (catalog.language === 'python') {
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        (variant.packages ?? []).forEach((p, pi) => {
          if (p.dev === true) return;
          issues.push({
            optionId: option.id,
            message: `PyPI package ${p.name} has no dev: true; a Python project installs only its [dependency-groups] dev group, so every PyPI package must be dev: true`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packages', pi)),
          });
        });
      });
    }
  } else {
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        (variant.packages ?? []).forEach((p, pi) => {
          if (/^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/.test(p.version)) return;
          issues.push({
            optionId: option.id,
            message: `${packageKind} ${p.name} has the version ${p.version}; outside Python a package version has three segments (major.minor.patch)`,
            ...at('option', option.id, `${jsonPointer('versions', vi, 'packages', pi)}/version`),
          });
        });
      });
    }
  }

  // 3b4. Extras (plan 9d) are a PyPI notion (`name[extra]==version`); npm and Maven have none, and their generators
  // would drop them silently.
  if (catalog.language !== 'python') {
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        (variant.packages ?? []).forEach((p, pi) => {
          if (p.extras === undefined) return;
          issues.push({
            optionId: option.id,
            message: `${packageKind} ${p.name} has extras; only a PyPI package (a Python catalog) has extras`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packages', pi, 'extras')),
          });
        });
      });
    }
  }

  // 3b4b. envFiles (plan 9a, R-P31: .env.<environment> next to .env.example) is a Python generator flag; the other
  // generators would drop it silently.
  if (catalog.language !== 'python') {
    for (const option of catalog.options) {
      if (option.envFiles === undefined) continue;
      issues.push({
        optionId: option.id,
        message: `option ${option.id} has envFiles; only an option of a Python catalog writes .env.<environment> files`,
        ...at('option', option.id, jsonPointer('envFiles')),
      });
    }
  }

  // 3b4c. pinDependencies (plan 7d4) and loadedByName (plan 7f1d2) are TypeScript generator fields (package.json
  // overrides, knip.json); the Python generator would drop them silently.
  if (catalog.language === 'python') {
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        (variant.packages ?? []).forEach((p, pi) => {
          for (const field of ['pinDependencies', 'loadedByName'] as const) {
            if (p[field] === undefined) continue;
            issues.push({
              optionId: option.id,
              message: `${packageKind} ${p.name} has ${field}; only the TypeScript generator uses ${field}`,
              ...at('option', option.id, jsonPointer('versions', vi, 'packages', pi, field)),
            });
          }
        });
      });
    }
  }

  // 3b4d. A transitive pin (R-T793) is a TypeScript field too, and it never puts a second version next to a package the
  // catalog adds itself, nor two versions of one dependency of one package.
  {
    const own = new Map(catalog.options.flatMap((o) => (o.versions ?? []).filter((v) => v.label === 'current').flatMap((v) => (v.packages ?? []).map((p) => [p.name, p.version] as const))));
    const pinned = new Map<string, string>();
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        if (variant.transitivePins === undefined) return;
        if (catalog.language !== 'typescript') {
          issues.push({
            optionId: option.id,
            message: `option ${option.id} has transitivePins; only the TypeScript generator uses transitivePins`,
            ...at('option', option.id, jsonPointer('versions', vi, 'transitivePins')),
          });
          return;
        }
        variant.transitivePins.forEach((pin, pi) => {
          const key = `${pin.dependencyOf}>${pin.name}`;
          const expected = own.get(pin.name) ?? pinned.get(key) ?? pin.version;
          pinned.set(key, expected);
          if (pin.version === expected) return;
          issues.push({
            optionId: option.id,
            message: `npm package ${pin.name} is pinned to ${pin.version} for ${pin.dependencyOf}, but the catalog has version ${expected}; every option must use one version`,
            ...at('option', option.id, jsonPointer('versions', vi, 'transitivePins', pi, 'version')),
          });
        });
      });
    }
  }

  // 3b5. The schema's packageManager pattern is shared by every catalog: a Python option selects uv, Poetry or pip
  // (plans 9a, 9b), any other option pnpm or Yarn with a three-segment version.
  {
    const allowed = catalog.language === 'python' ? /^(uv|poetry|pip)@/ : /^(pnpm|yarn)@[0-9]+\.[0-9]+\.[0-9]+$/;
    const names = catalog.language === 'python' ? 'uv, poetry or pip' : 'pnpm or yarn with a major.minor.patch version';
    for (const option of catalog.options) {
      if (catalog.language === 'csharp') break; // 3c2 reports any package manager of a C# option
      (option.versions ?? []).forEach((variant, vi) => {
        if (variant.packageManager === undefined || allowed.test(variant.packageManager)) return;
        issues.push({
          optionId: option.id,
          message: `the package manager ${variant.packageManager} is not one a ${catalog.language} catalog selects (${names})`,
          ...at('option', option.id, jsonPointer('versions', vi, 'packageManager')),
        });
      });
    }
  }

  // 3c. An accepted peer (plan 7c) or a pinned dependency (plan 7d4) names a package of the catalog: the generator
  // overrides it with the project's version.
  const packageNames = new Set(catalog.options.flatMap((o) => (o.versions ?? []).flatMap((v) => (v.packages ?? []).map((p) => p.name))));
  for (const option of catalog.options) {
    (option.versions ?? []).forEach((variant, vi) => {
      (variant.packages ?? []).forEach((p, pi) => {
        (p.acceptPeers ?? []).forEach((peer, ri) => {
          if (packageNames.has(peer)) return;
          issues.push({
            optionId: option.id,
            message: `${packageKind} ${p.name} accepts the peer ${peer}, which no option of the catalog adds as a package`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packages', pi, 'acceptPeers', ri)),
          });
        });
        (p.pinDependencies ?? []).forEach((dependency, ri) => {
          if (packageNames.has(dependency)) return;
          issues.push({
            optionId: option.id,
            message: `npm package ${p.name} pins its dependency ${dependency}, which no option of the catalog adds as a package`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packages', pi, 'pinDependencies', ri)),
          });
        });
      });
    });
  }

  // 3c2. NuGet packages (C# catalog, plan 10a): a `nuget` list only in a C# catalog and `packages` never in one; one
  // version per package id (NuGet ids are case-insensitive, and Directory.Packages.props has one PackageVersion per id);
  // a stable release (R-C11: no prerelease); never a package of the licence deny-list (plan 10a, §2), by exact id; and
  // no package manager (envFiles is reported by 3b4b).
  {
    const csharp = catalog.language === 'csharp';
    const nugetVersions = new Map<string, { option: Option; version: string }[]>();
    for (const option of catalog.options) {
      (option.versions ?? []).forEach((variant, vi) => {
        if (!csharp && variant.nuget !== undefined) {
          issues.push({
            optionId: option.id,
            message: `option ${option.id} has NuGet packages; only an option of a C# catalog adds NuGet packages`,
            ...at('option', option.id, jsonPointer('versions', vi, 'nuget')),
          });
        }
        if (!csharp) return;
        if (variant.packages !== undefined) {
          issues.push({
            optionId: option.id,
            message: `option ${option.id} has packages; a C# option lists its NuGet packages under nuget`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packages')),
          });
        }
        if (variant.packageManager !== undefined) {
          issues.push({
            optionId: option.id,
            message: `option ${option.id} selects a package manager; a C# project always uses dotnet and NuGet`,
            ...at('option', option.id, jsonPointer('versions', vi, 'packageManager')),
          });
        }
        (variant.nuget ?? []).forEach((p, pi) => {
          const pointer = jsonPointer('versions', vi, 'nuget', pi);
          const denied = deniedNuGetPackage(p.id);
          if (denied !== undefined) {
            issues.push({
              optionId: option.id,
              message: `NuGet package ${p.id} is not allowed: ${denied}`,
              ...at('option', option.id, `${pointer}/id`),
            });
          }
          if (!/^[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?$/.test(p.version)) {
            issues.push({
              optionId: option.id,
              message: `NuGet package ${p.id} has the version ${p.version}; a C# option pins a stable release (major.minor.patch, no prerelease)`,
              ...at('option', option.id, `${pointer}/version`),
            });
          }
          if (variant.label !== 'current') return;
          const key = p.id.toLowerCase();
          const earlier = nugetVersions.get(key) ?? [];
          nugetVersions.set(key, [...earlier, { option, version: p.version }]);
          const first = earlier.find((e) => !alternatives(e.option, option));
          if (first !== undefined && first.version !== p.version) {
            issues.push({
              code: 'packageVersionConflict',
              optionId: option.id,
              message: `NuGet package ${p.id} is requested in version ${first.version} by '${first.option.id}' and ${p.version} by '${option.id}'; every option must use one version`,
              ...at('option', option.id, `${pointer}/version`),
            });
          }
        });
      });
    }
  }

  // 3d. An npm script names a project file only as {{path:<single-module path>}} (plan 7c) and a command of the package
  // manager only as {{pm:audit}} (plan 7f2); the generator replaces both.
  for (const option of catalog.options) {
    (option.versions ?? []).forEach((variant, vi) => {
      for (const [name, command] of Object.entries(variant.scripts ?? {})) {
        for (const match of command.matchAll(/\{\{.*?\}\}/g)) {
          if (/^\{\{path:[^{}]+\}\}$/.test(match[0]) || match[0] === '{{pm:audit}}') continue;
          issues.push({
            optionId: option.id,
            message: `npm script ${name} has an unknown placeholder ${match[0]}; only {{path:<file of the single-module layout>}} and {{pm:audit}} are replaced`,
            ...at('option', option.id, jsonPointer('versions', vi, 'scripts', name)),
          });
        }
      }
    });
  }

  // 3e. A package's install scripts are either allowed or blocked (plan 7c3), across all options: one project may select both.
  const allowedBy = new Map<string, string>();
  for (const option of catalog.options) {
    for (const variant of option.versions ?? []) for (const name of variant.allowedScripts ?? []) if (!allowedBy.has(name)) allowedBy.set(name, option.id);
  }
  for (const option of catalog.options) {
    (option.versions ?? []).forEach((variant, vi) => {
      (variant.blockedScripts ?? []).forEach((name, bi) => {
        const allower = allowedBy.get(name);
        if (allower === undefined) return;
        issues.push({
          optionId: option.id,
          message: `the install scripts of ${name} are blocked here and allowed by '${allower}'; a package is either allowed or blocked`,
          ...at('option', option.id, jsonPointer('versions', vi, 'blockedScripts', bi)),
        });
      });
    });
  }

  for (const step of catalog.steps) {
    const inStep = catalog.options.filter((o) => o.step === step.id);
    const defaults = inStep.filter((o) => o.default === true);
    if (step.select === 'single' && defaults.length > 1) {
      issues.push({
        stepId: step.id,
        message: `single-select step has ${defaults.length} default options (${defaults.map((o) => o.id).join(', ')})`,
        ...at('step', step.id, '/select'),
      });
    }
    if (step.required && !inStep.some((o) => o.status !== 'hidden' && o.default === true)) {
      issues.push({
        stepId: step.id,
        message: 'required step has no default among non-hidden options',
        ...at('step', step.id, '/required'),
      });
    }
    // The implicit default is what an empty step means, so the step must be able to stay empty and hold one choice, and
    // no option may be pre-selected next to it (plan y4b).
    if (step.implicitDefault !== undefined) {
      const preselected = defaults.filter((o) => o.status !== 'hidden').map((o) => o.id);
      const problems = [
        step.select !== 'single' ? 'implicitDefault needs a single-select step' : null,
        step.required ? 'implicitDefault needs an optional step: a required step always has a chosen option' : null,
        preselected.length > 0 ? `implicitDefault competes with the default option ${preselected.join(', ')}` : null,
      ];
      for (const message of problems) {
        if (message !== null) issues.push({ stepId: step.id, message, ...at('step', step.id, '/implicitDefault') });
      }
    }
    // An always-included item is listed only while its appliesWhen options are chosen, so they (and its noneOf options)
    // must exist; its min and its examples options must fit its anyOf, and noneOf must not overlap anyOf.
    (step.defaults ?? []).forEach((item, di) => {
      const anyOf = item.appliesWhen?.anyOf;
      if (!Array.isArray(anyOf)) return;
      anyOf.forEach((id, k) => {
        if (!optionIds.has(id)) {
          issues.push({
            stepId: step.id,
            message: `always-included item '${item.id}': unknown option '${id}' in appliesWhen`,
            ...at('step', step.id, jsonPointer('defaults', di, 'appliesWhen', 'anyOf', k)),
          });
        }
      });
      const { min, examples, noneOf } = item.appliesWhen ?? {};
      (Array.isArray(noneOf) ? noneOf : []).forEach((id, k) => {
        const problem = !optionIds.has(id) ? `unknown option '${id}' in appliesWhen noneOf` : anyOf.includes(id) ? `option '${id}' is in both anyOf and noneOf` : null;
        if (problem !== null) {
          issues.push({
            stepId: step.id,
            message: `always-included item '${item.id}': ${problem}`,
            ...at('step', step.id, jsonPointer('defaults', di, 'appliesWhen', 'noneOf', k)),
          });
        }
      });
      if (typeof min === 'number' && min > anyOf.length) {
        issues.push({
          stepId: step.id,
          message: `always-included item '${item.id}': appliesWhen min ${min} exceeds its ${anyOf.length} anyOf options`,
          ...at('step', step.id, jsonPointer('defaults', di, 'appliesWhen', 'min')),
        });
      }
      if (Array.isArray(examples)) {
        examples.forEach((id, k) => {
          if (!anyOf.includes(id)) {
            issues.push({
              stepId: step.id,
              message: `always-included item '${item.id}': examples option '${id}' is not in its appliesWhen anyOf`,
              ...at('step', step.id, jsonPointer('defaults', di, 'appliesWhen', 'examples', k)),
            });
          }
        });
      }
    });
  }

  // 4. Starters: unique ids, every choice an option of its step.
  const starterIds = new Set<string>();
  for (const starter of catalog.starters ?? []) {
    if (starterIds.has(starter.id)) issues.push({ message: `Duplicate starter id '${starter.id}'`, ...at('starter', starter.id, '/id') });
    starterIds.add(starter.id);
    for (const [stepId, ids] of Object.entries(starter.choices ?? {})) {
      if (!stepIds.has(stepId)) {
        issues.push({ stepId, message: `starter ${starter.id}: unknown step '${stepId}'`, ...at('starter', starter.id, jsonPointer('choices', stepId)) });
        continue;
      }
      ids.forEach((id, k) => {
        const option = catalog.options.find((o) => o.id === id);
        const where = at('starter', starter.id, jsonPointer('choices', stepId, k));
        if (option === undefined) issues.push({ message: `starter ${starter.id}: unknown option '${id}'`, ...where });
        else if (option.step !== stepId) {
          issues.push({ optionId: id, message: `starter ${starter.id}: option '${id}' belongs to step '${option.step}', not '${stepId}'`, ...where });
        }
      });
    }
  }

  // 4b. Domain presets (plan 3l): unique ids, every recommendation a catalog option, recommended once.
  const presetIds = new Set<string>();
  for (const preset of catalog.presets ?? []) {
    if (presetIds.has(preset.id)) issues.push({ message: `Duplicate preset id '${preset.id}'`, ...at('preset', preset.id, '/id') });
    presetIds.add(preset.id);
    const recommended = new Set<OptionId>();
    (preset.recommends ?? []).forEach(({ option: id, unlessSelected }, k) => {
      const where = at('preset', preset.id, jsonPointer('recommends', k, 'option'));
      if (!optionIds.has(id)) issues.push({ message: `preset ${preset.id}: unknown option '${id}'`, ...where });
      else if (recommended.has(id)) issues.push({ optionId: id, message: `preset ${preset.id}: option '${id}' is recommended twice`, ...where });
      recommended.add(id);
      // A malformed (non-array) list is the schema check's diagnostic, not a crash here.
      if (!Array.isArray(unlessSelected)) return;
      unlessSelected.forEach((other, j) => {
        if (optionIds.has(other)) return;
        const pointer = jsonPointer('recommends', k, 'unlessSelected', String(j));
        issues.push({ message: `preset ${preset.id}: unknown option '${other}' in unlessSelected`, ...at('preset', preset.id, pointer) });
      });
    });
  }

  // 5. Comparison criteria (plan 3f2, A3 tier 3): every value fills a criterion its step declares, with the declared type.
  for (const option of catalog.options) {
    if (option.criteria === undefined) continue;
    const declared = catalog.steps.find((s) => s.id === option.step)?.criteria ?? [];
    for (const [id, entry] of Object.entries(option.criteria)) {
      const criterion = declared.find((c) => c.id === id);
      const where = (...path: string[]) => at('option', option.id, jsonPointer('criteria', id, ...path));
      if (criterion === undefined) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} is not declared by step ${option.step}`, ...where() });
        continue;
      }
      if (!criterionValueMatches(criterion.kind, entry?.value)) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} must be a ${criterion.kind} value`, ...where('value') });
      }
      if (typeof entry?.source !== 'string' || !entry.source.startsWith('https://')) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} needs an https source`, ...where('source') });
      }
      if (typeof entry?.verifiedAt !== 'string' || !DATE.test(entry.verifiedAt)) {
        issues.push({
          optionId: option.id,
          message: `option ${option.id}: criterion ${id} verifiedAt must be formatted YYYY-MM-DD`,
          ...where('verifiedAt'),
        });
      }
    }
  }
  for (const step of catalog.steps) {
    const ids = (step.criteria ?? []).map((c) => c.id);
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i) {
        issues.push({ stepId: step.id, message: `step ${step.id}: duplicate criterion id '${id}'`, ...at('step', step.id, jsonPointer('criteria', i, 'id')) });
      }
    });
  }

  // 6. GitHub metrics (plan 3f2, A3 tier 2): when the catalog has metrics, they cover exactly the options' repositories,
  // plus (plan 7i2) the repositories its npm package entries name; a package without an entry is normal.
  if (catalog.metrics !== undefined) {
    const repos = new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])));
    const collected = new Set(Object.keys(catalog.metrics.repositories ?? {}));
    const packageRepos = new Map<string, string>();
    for (const [name, entry] of Object.entries(catalog.metrics.packages ?? {})) {
      if (entry?.repository !== null && entry?.repository !== undefined && !packageRepos.has(entry.repository)) packageRepos.set(entry.repository, name);
    }
    for (const repo of [...repos].sort()) {
      if (!collected.has(repo)) issues.push({ message: `metrics: no entry for githubRepo '${repo}' (run fb metrics --write)`, ...at('metrics', undefined, '/repositories') });
    }
    for (const repo of [...collected].sort()) {
      if (!repos.has(repo) && !packageRepos.has(repo)) {
        issues.push({ message: `metrics: '${repo}' is not the githubRepo of any option`, ...at('metrics', undefined, jsonPointer('repositories', repo)) });
      }
    }
    for (const [repo, name] of [...packageRepos].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (!collected.has(repo)) {
        issues.push({ message: `metrics: package '${name}' names repository '${repo}' without an entry (run fb metrics --write)`, ...at('metrics', undefined, jsonPointer('packages', name)) });
      }
    }
  }

  // 7. Changelog (plan 5b, C4): when the catalog has one, it records every release up to catalogVersion.
  for (const message of validateChangelog(catalog)) issues.push({ message: `changelog: ${message}`, ...at('changelog', undefined) });

  // 8. Roadmap promises (audit P1-6): option, step, preset and starter texts describe the catalog as it is; a promise
  // such as "planned for later" goes stale the day the feature ships. The changelog is history and is not checked.
  const checkStale = (entity: CatalogEntity, id: string | undefined, value: unknown, ids: { optionId?: string; stepId?: string }) => {
    for (const [text, path] of strings(value)) {
      const phrase = findStalePhrase(text);
      if (phrase !== undefined) issues.push({ ...ids, message: `roadmap promise in a catalog text ("${phrase}"): describe what exists today`, ...at(entity, id, jsonPointer(...path)) });
    }
  };
  for (const option of catalog.options) checkStale('option', option.id, option, { optionId: option.id });
  for (const step of catalog.steps) checkStale('step', step.id, step, { stepId: step.id });
  for (const preset of catalog.presets ?? []) checkStale('preset', preset?.id, preset, {});
  for (const starter of catalog.starters ?? []) checkStale('starter', starter?.id, starter, {});

  return issues;
}
