import { multiModuleNames } from './modules.ts';
import { validateProject } from './project.ts';
import { autoIncludeTargets } from './auto-include.ts';
import { selectionLanguage } from './types.ts';
import type { Catalog, I18n, Option, OptionId, ProjectInfo, Selection, StepId } from './types.ts';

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
    /** Plan 7a: the selection's structure is not in the catalog's `structures`. */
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
  stepId: StepId,
  chosen: OptionId[],
  byId: Map<OptionId, Option>,
  states: Record<OptionId, OptionState>,
): SelectionIssue[] {
  const issues: SelectionIssue[] = [];
  for (const optionId of chosen) {
    const option = byId.get(optionId);
    if (!option || option.step !== stepId) {
      issues.push({ code: 'UNKNOWN_OPTION', stepId, optionId });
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
  if (catalog.structures !== undefined && !catalog.structures.includes(selection.structure)) {
    issues.push({
      code: 'UNSUPPORTED_STRUCTURE',
      stepId: 'structure',
      reasons: [
        {
          en: `The ${catalog.language} catalog does not support the "${selection.structure}" project structure; choose ${catalog.structures.map((s) => `"${s}"`).join(' or ')}.`,
          uk: `Каталог ${catalog.language} не підтримує структуру проєкту "${selection.structure}"; оберіть ${catalog.structures.map((s) => `"${s}"`).join(' або ')}.`,
        },
      ],
    });
  }
  const stepIds = new Set(catalog.steps.map((s) => s.id));

  for (const step of [...catalog.steps].sort((a, b) => a.order - b.order)) {
    const chosen = selection.choices[step.id] ?? [];
    if (step.required && chosen.length === 0) issues.push({ code: 'REQUIRED_STEP_EMPTY', stepId: step.id });
    if (step.select === 'single' && chosen.length > 1) issues.push({ code: 'SINGLE_SELECT_MULTIPLE', stepId: step.id });
    issues.push(...optionIssues(step.id, chosen, byId, states));
  }
  // Choices listed under a step that does not exist in the catalog.
  for (const [stepId, chosen] of Object.entries(selection.choices)) {
    if (!stepIds.has(stepId)) issues.push(...optionIssues(stepId, chosen, byId, states));
  }
  for (const e of validateProject(selection.project, selectionLanguage(selection))) {
    issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: e.field, reasons: [e.message] });
  }
  const clash = artifactIdModuleClash(byId, selection);
  if (clash !== null) issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId', reasons: [clash] });
  const reserved = reservedEnvironmentClash(byId, selection);
  if (reserved !== null) issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'environments', reasons: [reserved] });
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
 * every other module name (defaults or renames); `buildModuleTree` rejects duplicates.
 */
function artifactIdModuleClash(byId: Map<OptionId, Option>, selection: Selection): I18n | null {
  if (selection.structure !== 'multi') return null;
  const options = [...effectiveSelected(byId, selection)].flatMap((id) => byId.get(id) ?? []);
  const { artifactId } = selection.project;
  if (!multiModuleNames(options, selection.moduleRenames).includes(artifactId)) return null;
  return {
    en: `Artifact ID "${artifactId}" is also the name of a module in the multi-module project. Choose another Artifact ID or rename that module.`,
    uk: `Artifact ID "${artifactId}" збігається з назвою модуля в багатомодульному проєкті. Оберіть інший Artifact ID або перейменуйте цей модуль.`,
  };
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
