import { applyRequiredDefaults } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { withCatalogLanguage } from './languages.ts';
import { cloneDefaultProject, supportedStructures } from './state.ts';

export interface Sanitized {
  selection: Selection;
  /**
   * What was dropped or replaced: `step/option` for choices, `project/<field>`, `structure`, `moduleRenames/<name>`,
   * `preset/<id>` for an unknown domain preset (`preset` when it is not a string).
   */
  dropped: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Keys that would reach or replace a prototype if used as plain-object property names. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function sanitizeProject(raw: unknown, dropped: string[]): ProjectInfo {
  const project = cloneDefaultProject();
  const src = isRecord(raw) ? raw : {};
  const fields = Object.keys(project) as (keyof ProjectInfo)[];
  for (const field of fields) {
    const value = src[field];
    if (field === 'environments') {
      if (isStringArray(value)) project.environments = [...value];
      else dropped.push('project/environments');
    } else if (field === 'includeExamples') {
      if (typeof value === 'boolean') project.includeExamples = value;
      else dropped.push('project/includeExamples');
    } else if (typeof value === 'string') {
      project[field] = value;
    } else {
      dropped.push(`project/${field}`);
    }
  }
  return project;
}

/**
 * Makes `input` (typed `Selection`, but possibly from an old file, a URL or a hand edit) safe to
 * use against `catalog`: unknown steps/options are dropped (so ids of another language's catalog never stay), malformed fields are replaced by
 * defaults, and everything that was changed is listed in `dropped`. Never throws.
 */
export function sanitize(catalog: Catalog, input: Selection): Sanitized {
  const raw: unknown = input;
  const src = isRecord(raw) ? raw : {};
  const dropped: string[] = [];

  const project = sanitizeProject(src['project'], dropped);

  const structures = supportedStructures(catalog);
  let structure: Selection['structure'] = structures.includes('single') ? 'single' : structures[0]!;
  // A structure the language does not support (plan 7a, e.g. `multi` for TypeScript) is replaced like a malformed one.
  if ((src['structure'] === 'single' || src['structure'] === 'multi') && structures.includes(src['structure'])) structure = src['structure'];
  else if (src['structure'] !== undefined) dropped.push('structure');

  const choices: Record<string, string[]> = {};
  if (isRecord(src['choices'])) {
    for (const [stepId, ids] of Object.entries(src['choices'])) {
      const step = catalog.steps.find((s) => s.id === stepId);
      if (!Array.isArray(ids)) {
        dropped.push(`${stepId}/(not a list)`);
        continue;
      }
      const kept: string[] = [];
      for (const id of ids) {
        const known =
          step !== undefined &&
          typeof id === 'string' &&
          catalog.options.some((o) => o.id === id && o.step === stepId);
        const duplicate = typeof id === 'string' && kept.includes(id);
        const extraForSingle = step?.select === 'single' && kept.length >= 1;
        if (known && !duplicate && !extraForSingle) kept.push(id as string);
        else dropped.push(`${stepId}/${String(id)}`);
      }
      if (kept.length > 0) choices[stepId] = kept;
    }
  } else if (src['choices'] !== undefined) {
    dropped.push('choices');
  }

  // A required step with no choice (older file, step added later) falls back to its default; not a "dropped" entry.
  // The selection is the catalog's language from now on (`language` only for a non-Java catalog, plan 7a): the caller
  // picked `catalog` by the input's language, and every id of another catalog was dropped above.
  const selection: Selection = withCatalogLanguage(catalog, applyRequiredDefaults(catalog, { project, structure, choices }));
  if (isRecord(src['moduleRenames'])) {
    const renames: Record<string, string> = {};
    for (const [from, to] of Object.entries(src['moduleRenames'])) {
      if (!UNSAFE_KEYS.has(from) && typeof to === 'string' && to !== '') renames[from] = to;
      else dropped.push(`moduleRenames/${from}`);
    }
    if (Object.keys(renames).length > 0) selection.moduleRenames = renames;
  } else if (src['moduleRenames'] !== undefined) {
    dropped.push('moduleRenames');
  }
  // The domain is a label (plan 3l): a known id is kept as is, an unknown one falls back to Generic.
  const preset = src['preset'];
  if (typeof preset === 'string' && (catalog.presets ?? []).some((p) => p.id === preset)) selection.preset = preset;
  else if (typeof preset === 'string') dropped.push(`preset/${preset}`);
  else if (preset !== undefined) dropped.push('preset');
  return { selection, dropped };
}
