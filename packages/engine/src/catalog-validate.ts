import Ajv2020Module from 'ajv/dist/2020.js';
import type { Catalog, Criterion, Option, OptionId, StepId } from './types.ts';
import { autoIncludeRefs } from './auto-include.ts';
import { validateChangelog } from './changelog.ts';

// ajv ships CommonJS; under NodeNext the class is the module's `default` property.
const Ajv2020 = Ajv2020Module.default;

export interface CatalogIssue {
  optionId?: string;
  stepId?: string;
  message: string;
}

export interface CatalogSchemas {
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

  // 1. JSON Schema shape checks.
  for (const step of catalog.steps) {
    if (!checkStep(step as unknown)) {
      for (const e of checkStep.errors ?? []) {
        issues.push({ stepId: step?.id, message: `step ${e.instancePath || '/'} ${e.message ?? 'invalid'}` });
      }
    }
  }
  for (const option of catalog.options) {
    if (!checkOption(option as unknown)) {
      for (const e of checkOption.errors ?? []) {
        issues.push({
          optionId: option?.id,
          message: `option ${e.instancePath || '/'} ${e.message ?? 'invalid'}`,
        });
      }
    }
  }

  if (schemas.starter !== undefined) {
    const checkStarter = ajv.compile(schemas.starter);
    for (const starter of catalog.starters ?? []) {
      if (!checkStarter(starter as unknown)) {
        for (const e of checkStarter.errors ?? []) {
          issues.push({ message: `starter ${starter?.id ?? '?'} ${e.instancePath || '/'} ${e.message ?? 'invalid'}` });
        }
      }
    }
  }
  if (schemas.preset !== undefined) {
    const checkPreset = ajv.compile(schemas.preset);
    for (const preset of catalog.presets ?? []) {
      if (!checkPreset(preset as unknown)) {
        for (const e of checkPreset.errors ?? []) {
          issues.push({ message: `preset ${preset?.id ?? '?'} ${e.instancePath || '/'} ${e.message ?? 'invalid'}` });
        }
      }
    }
  }
  const checkData = (name: string, schema: object | undefined, data: unknown) => {
    if (schema === undefined || data === undefined) return;
    const check = ajv.compile(schema);
    if (!check(data)) {
      for (const e of check.errors ?? []) issues.push({ message: `${name} ${e.instancePath || '/'} ${e.message ?? 'invalid'}` });
    }
  };
  checkData('metrics', schemas.metrics, catalog.metrics);
  checkData('build-time', schemas.buildTime, catalog.buildTime);
  checkData('changelog', schemas.changelog, catalog.changelog);

  // 2. Cross-reference and consistency rules.
  const stepIds = new Set<StepId>(catalog.steps.map((s) => s.id));
  const optionIds = new Set<OptionId>();
  for (const option of catalog.options) {
    if (optionIds.has(option.id)) {
      issues.push({ optionId: option.id, message: `Duplicate option id '${option.id}'` });
    }
    optionIds.add(option.id);
  }
  const seenSteps = new Set<StepId>();
  for (const step of catalog.steps) {
    if (seenSteps.has(step.id)) {
      issues.push({ stepId: step.id, message: `Duplicate step id '${step.id}'` });
    }
    seenSteps.add(step.id);
  }

  const unknownOption = (option: Option, where: string, id: OptionId) => {
    if (!optionIds.has(id)) {
      issues.push({ optionId: option.id, message: `${where} references unknown option '${id}'` });
    }
  };

  for (const option of catalog.options) {
    if (!stepIds.has(option.step)) {
      issues.push({ optionId: option.id, message: `step '${option.step}' is not defined in steps` });
    }
    if (option.group !== undefined) {
      const declared = catalog.steps.find((s) => s.id === option.step)?.groups ?? [];
      if (!declared.some((g) => g.id === option.group)) {
        issues.push({
          optionId: option.id,
          message: `option ${option.id}: group ${option.group} is not declared by step ${option.step}`,
        });
      }
    }
    for (const c of option.constraints ?? []) {
      for (const id of c.options ?? []) unknownOption(option, 'constraints[].options', id);
      for (const id of c.alternatives ?? []) unknownOption(option, 'constraints[].alternatives', id);
      if (c.fixStep !== undefined && !stepIds.has(c.fixStep)) {
        issues.push({
          optionId: option.id,
          message: `constraints[].fixStep references unknown step '${c.fixStep}'`,
        });
      }
    }
    for (const id of autoIncludeRefs(option)) unknownOption(option, 'autoInclude', id);
    for (const v of option.versions ?? []) {
      for (const id of v.requiresAnyOf ?? []) unknownOption(option, 'versions[].requiresAnyOf', id);
      for (const a of v.artifacts ?? []) {
        for (const x of a.exclusions ?? []) {
          for (const id of x.ifSelected ?? []) unknownOption(option, 'versions[].artifacts[].exclusions[].ifSelected', id);
        }
      }
    }
    if (!(option.versions ?? []).some((v) => v.label === 'current')) {
      issues.push({ optionId: option.id, message: `no version labelled 'current'` });
    }
    if (!Array.isArray(option.sourceUrls) || option.sourceUrls.length === 0) {
      issues.push({ optionId: option.id, message: 'sourceUrls must contain at least one URL' });
    }
    if (typeof option.verifiedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(option.verifiedAt)) {
      issues.push({ optionId: option.id, message: 'verifiedAt must be formatted YYYY-MM-DD' });
    }
  }

  // 3. One version and scope per coordinate. The generated POM throws when two selected options request the same
  // coordinate in different versions, so a drift between two catalog files must fail here and not at a user's generation.
  // A pin (managedOnly) is compared in every variant, other artifacts in the current variant only (the variants of one
  // option are alternatives and may differ). Artifacts of one option are never compared with each other, except pins.
  interface Request {
    optionId: string;
    version: string | undefined;
    scope: string;
    pin: boolean;
  }
  const requests = new Map<string, Request[]>();
  for (const option of catalog.options) {
    for (const variant of option.versions ?? []) {
      for (const a of variant.artifacts ?? []) {
        const pin = a.managedOnly === true;
        if (a.bomManaged === true || (!pin && variant.label !== 'current')) continue;
        const key = `${a.groupId}:${a.artifactId}:${a.type ?? 'jar'}`;
        const list = requests.get(key) ?? [];
        list.push({ optionId: option.id, version: a.version, scope: a.scope ?? 'compile', pin });
        requests.set(key, list);
      }
    }
  }
  for (const [key, list] of requests) {
    const first = list[0];
    if (first === undefined) continue;
    for (const other of list.slice(1)) {
      // Two requests of the same option are only compared when both are pins (the pin of every variant must agree).
      if (other.optionId === first.optionId && !(first.pin && other.pin)) continue;
      if (first.version !== undefined && other.version !== undefined && first.version !== other.version) {
        issues.push({
          optionId: other.optionId,
          message: `${key} is requested in version ${first.version} by '${first.optionId}' and ${other.version} by '${other.optionId}'; every option must use one version`,
        });
      } else if (first.scope !== other.scope) {
        issues.push({
          optionId: other.optionId,
          message: `${key} is requested with scope ${first.scope} by '${first.optionId}' and ${other.scope} by '${other.optionId}'; every option must use one scope`,
        });
      }
    }
  }

  for (const step of catalog.steps) {
    const inStep = catalog.options.filter((o) => o.step === step.id);
    const defaults = inStep.filter((o) => o.default === true);
    if (step.select === 'single' && defaults.length > 1) {
      issues.push({
        stepId: step.id,
        message: `single-select step has ${defaults.length} default options (${defaults.map((o) => o.id).join(', ')})`,
      });
    }
    if (step.required && !inStep.some((o) => o.status !== 'hidden' && o.default === true)) {
      issues.push({
        stepId: step.id,
        message: 'required step has no default among non-hidden options',
      });
    }
  }

  // 4. Starters: unique ids, every choice an option of its step.
  const starterIds = new Set<string>();
  for (const starter of catalog.starters ?? []) {
    if (starterIds.has(starter.id)) issues.push({ message: `Duplicate starter id '${starter.id}'` });
    starterIds.add(starter.id);
    for (const [stepId, ids] of Object.entries(starter.choices ?? {})) {
      if (!stepIds.has(stepId)) {
        issues.push({ stepId, message: `starter ${starter.id}: unknown step '${stepId}'` });
        continue;
      }
      for (const id of ids) {
        const option = catalog.options.find((o) => o.id === id);
        if (option === undefined) issues.push({ message: `starter ${starter.id}: unknown option '${id}'` });
        else if (option.step !== stepId) {
          issues.push({ optionId: id, message: `starter ${starter.id}: option '${id}' belongs to step '${option.step}', not '${stepId}'` });
        }
      }
    }
  }

  // 4b. Domain presets (plan 3l): unique ids, every recommendation a catalog option, recommended once.
  const presetIds = new Set<string>();
  for (const preset of catalog.presets ?? []) {
    if (presetIds.has(preset.id)) issues.push({ message: `Duplicate preset id '${preset.id}'` });
    presetIds.add(preset.id);
    const recommended = new Set<OptionId>();
    for (const { option: id } of preset.recommends ?? []) {
      if (!optionIds.has(id)) issues.push({ message: `preset ${preset.id}: unknown option '${id}'` });
      else if (recommended.has(id)) issues.push({ optionId: id, message: `preset ${preset.id}: option '${id}' is recommended twice` });
      recommended.add(id);
    }
  }

  // 5. Comparison criteria (plan 3f2, A3 tier 3): every value fills a criterion its step declares, with the declared type.
  for (const option of catalog.options) {
    if (option.criteria === undefined) continue;
    const declared = catalog.steps.find((s) => s.id === option.step)?.criteria ?? [];
    for (const [id, entry] of Object.entries(option.criteria)) {
      const criterion = declared.find((c) => c.id === id);
      if (criterion === undefined) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} is not declared by step ${option.step}` });
        continue;
      }
      if (!criterionValueMatches(criterion.kind, entry?.value)) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} must be a ${criterion.kind} value` });
      }
      if (typeof entry?.source !== 'string' || !entry.source.startsWith('https://')) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} needs an https source` });
      }
      if (typeof entry?.verifiedAt !== 'string' || !DATE.test(entry.verifiedAt)) {
        issues.push({ optionId: option.id, message: `option ${option.id}: criterion ${id} verifiedAt must be formatted YYYY-MM-DD` });
      }
    }
  }
  for (const step of catalog.steps) {
    const ids = (step.criteria ?? []).map((c) => c.id);
    for (const id of ids.filter((id, i) => ids.indexOf(id) !== i)) {
      issues.push({ stepId: step.id, message: `step ${step.id}: duplicate criterion id '${id}'` });
    }
  }

  // 6. GitHub metrics (plan 3f2, A3 tier 2): when the catalog has metrics, they cover exactly the options' repositories.
  if (catalog.metrics !== undefined) {
    const repos = new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])));
    const collected = new Set(Object.keys(catalog.metrics.repositories ?? {}));
    for (const repo of [...repos].sort()) {
      if (!collected.has(repo)) issues.push({ message: `metrics: no entry for githubRepo '${repo}' (run fb metrics --write)` });
    }
    for (const repo of [...collected].sort()) {
      if (!repos.has(repo)) issues.push({ message: `metrics: '${repo}' is not the githubRepo of any option` });
    }
  }

  // 7. Changelog (plan 5b, C4): when the catalog has one, it records every release up to catalogVersion.
  for (const message of validateChangelog(catalog)) issues.push({ message: `changelog: ${message}` });

  return issues;
}
