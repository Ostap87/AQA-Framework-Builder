import { multiModuleNames } from './modules.ts';
import { validateProject } from './project.ts';
import type { Catalog, I18n, Option, OptionId, ProjectInfo, Selection, StepId } from './types.ts';

export type OptionState =
  | { state: 'enabled' }
  | { state: 'disabled'; reasons: { reason: I18n; fixStep: StepId; alternatives: OptionId[] }[] }
  | { state: 'hidden' };

export interface SelectionIssue {
  code: 'REQUIRED_STEP_EMPTY' | 'SINGLE_SELECT_MULTIPLE' | 'SELECTED_DISABLED' | 'SELECTED_HIDDEN' | 'UNKNOWN_OPTION' | 'PROJECT_INVALID';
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
  const queue: OptionId[] = Object.values(selection.choices)
    .flat()
    .filter((id) => byId.has(id));
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (result.has(id)) continue;
    result.add(id);
    queue.push(...(byId.get(id)?.autoInclude ?? []));
  }
  return result;
}

function evaluateOption(option: Option, selected: Set<OptionId>): OptionState {
  if (option.status === 'hidden') return { state: 'hidden' };
  const reasons: { reason: I18n; fixStep: StepId; alternatives: OptionId[] }[] = [];
  for (const c of option.constraints ?? []) {
    const violated =
      c.type === 'requiresAnyOf' ? !c.options.some((id) => selected.has(id)) : c.options.some((id) => selected.has(id));
    if (violated) reasons.push({ reason: c.reason, fixStep: c.fixStep, alternatives: c.alternatives ?? [] });
  }
  return reasons.length > 0 ? { state: 'disabled', reasons } : { state: 'enabled' };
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
  for (const e of validateProject(selection.project)) {
    issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: e.field, reasons: [e.message] });
  }
  const clash = artifactIdModuleClash(byId, selection);
  if (clash !== null) issues.push({ code: 'PROJECT_INVALID', stepId: 'project', field: 'artifactId', reasons: [clash] });
  return issues;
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

/** Selection containing every `default: true`, non-hidden option under its step. */
export function defaultSelection(catalog: Catalog, project: ProjectInfo): Selection {
  const choices: Record<StepId, OptionId[]> = {};
  for (const o of catalog.options) {
    if (o.default === true && o.status !== 'hidden') (choices[o.step] ??= []).push(o.id);
  }
  return { project, structure: 'single', choices };
}
