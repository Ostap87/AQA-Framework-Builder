import Ajv2020Module from 'ajv/dist/2020.js';
import type { Catalog, Option, OptionId, StepId } from './types.ts';
import { autoIncludeRefs } from './auto-include.ts';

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

  return issues;
}
