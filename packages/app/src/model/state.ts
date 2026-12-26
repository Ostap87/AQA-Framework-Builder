import { applyPreset, defaultSelection, deriveArtifactId, derivePackage, validateSelection } from '@fb/engine';
import type { Catalog, I18n, Lang, OptionId, PresetApplication, ProjectInfo, Selection, Step, StepId } from '@fb/engine';
import { withCatalogLanguage } from './languages.ts';
import { withReplaced } from './replace.ts';

/**
 * `stepIndex` covers every catalog step (0..steps.length-1) plus a final `'project'` step at
 * index `steps.length`.
 */
export interface AppState {
  selection: Selection;
  lang: Lang;
  stepIndex: number;
  touched: { artifactId: boolean; basePackage: boolean };
  /**
   * Options the domain preset added that the user has not toggled since (plan 3l, R-P4): choosing another domain or
   * Generic withdraws them first. Empty for Generic and after a share link, an import or a restore.
   */
  presetAdded: OptionId[];
  /**
   * Options the user has toggled (R-C189): a default option outside this list is still the implicit catalog default,
   * which a conflict marked `autoDeselectDefault` deselects instead of blocking. Absent: none.
   */
  userToggled?: OptionId[];
  /**
   * The steps the user has opened (catalog step ids and `project`), for the step statuses (plan y4a). Saved with the
   * state in this browser; not part of the selection, so links, exports and ZIPs never carry it.
   */
  visited: StepId[];
}

/** The id of the final step, which is not a catalog step. */
export const PROJECT_STEP: StepId = 'project';

/**
 * `visited` (possibly from storage or another catalog) as a valid list for `catalog`: known steps only, each once, in
 * the wizard's order, always with the step at `stepIndex`.
 */
export function visitedSteps(catalog: Catalog, visited: readonly unknown[], stepIndex: number): StepId[] {
  const opened = new Set(visited);
  return [...catalog.steps.map((s) => s.id), PROJECT_STEP].filter((id, index) => index === stepIndex || opened.has(id));
}

export const DEFAULT_PROJECT: ProjectInfo = {
  name: 'My Test Framework',
  artifactId: 'my-test-framework',
  groupId: 'com.example',
  basePackage: derivePackage('com.example', 'my-test-framework'),
  version: '0.1.0-SNAPSHOT',
  description: 'Test automation framework',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

export const DEFAULT_LANG: Lang = 'uk';

/** A fresh copy, so callers can never mutate `DEFAULT_PROJECT` through a selection. */
export function cloneDefaultProject(): ProjectInfo {
  return { ...DEFAULT_PROJECT, environments: [...DEFAULT_PROJECT.environments] };
}

/** Both a web UI tool and an API tool are chosen: the case where a multi-module layout is recommended. */
export function hasWebAndApi(selection: Pick<Selection, 'choices'>): boolean {
  return (selection.choices['web'] ?? []).length > 0 && (selection.choices['api'] ?? []).length > 0;
}

/** The step whose choice adds a tutorial to the project; the first screen offers it next to the starters (plan y4a). */
export const TUTORIAL_STEP: StepId = 'learning';

/** The tutorial step the first screen can offer: an optional single choice that is not itself the first step. */
export function tutorialStep(catalog: Catalog): Step | undefined {
  const index = catalog.steps.findIndex((s) => s.id === TUTORIAL_STEP);
  const step = catalog.steps[index];
  return index > 0 && step !== undefined && step.select === 'single' && !step.required ? step : undefined;
}

/** The project structures `catalog` supports (plan 7a `catalog.json` `structures`; absent: both). */
export function supportedStructures(catalog: Catalog): readonly Selection['structure'][] {
  return catalog.structures !== undefined && catalog.structures.length > 0 ? catalog.structures : ['single', 'multi'];
}

/**
 * The defaults of `catalog`: every default option, `language` set for a non-Java catalog, and the structure: the first
 * of the catalog's `structures` when it lists them (plan 7b2: TypeScript starts single-module, multi is a choice), else
 * multi-module when both a web and an API tool are chosen.
 */
export function initialState(catalog: Catalog): AppState {
  const base = defaultSelection(catalog, cloneDefaultProject());
  const structure =
    catalog.structures !== undefined && catalog.structures.length > 0
      ? catalog.structures[0]!
      : hasWebAndApi(base)
        ? 'multi'
        : 'single';
  return {
    selection: withCatalogLanguage(catalog, { ...base, structure }),
    lang: DEFAULT_LANG,
    stepIndex: 0,
    touched: { artifactId: false, basePackage: false },
    presetAdded: [],
    visited: visitedSteps(catalog, [], 0),
  };
}

/** JSON with object keys sorted, so two values compare equal regardless of key order. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/**
 * Whether `selection` differs from `catalog`'s defaults in what a language switch would leave behind: structure,
 * choices, module renames and domain preset. Project fields and the tutorial do not count (a switch keeps them).
 */
export function differsFromDefaults(catalog: Catalog, selection: Selection): boolean {
  const pick = (s: Selection) => ({
    structure: s.structure,
    choices: Object.fromEntries(Object.entries(s.choices).filter(([step, ids]) => step !== TUTORIAL_STEP && ids.length > 0)),
    moduleRenames: s.moduleRenames ?? {},
    preset: s.preset ?? null,
  });
  return canonicalJson(pick(selection)) !== canonicalJson(pick(initialState(catalog).selection));
}

/**
 * `fresh`, the defaults of `target`, with the tutorial chosen in another language when `target` has it too (plan w1,
 * R-U207): the tutorial's language is about the reader, not about the programming language.
 */
function withTutorialOf(target: Catalog, fresh: Selection, from: Selection): Selection {
  const known = (id: OptionId) => target.options.some((o) => o.id === id && o.step === TUTORIAL_STEP && o.status !== 'hidden');
  const tutorial = (from.choices[TUTORIAL_STEP] ?? []).filter(known);
  if (tutorial.length === 0 || tutorialStep(target) === undefined) return fresh;
  const next = { ...fresh, choices: { ...fresh.choices, [TUTORIAL_STEP]: tutorial } };
  return validateSelection(target, next).length <= validateSelection(target, fresh).length ? next : fresh;
}

/**
 * The state after switching the wizard to `target`'s language (plan 7a R-T12): the state last used for that language
 * (`saved`, already sanitized against `target`) when there is one, else `target`'s defaults with the current project
 * fields and tutorial. Either way the selection holds only `target` option ids, the UI language stays, the wizard opens on the first
 * step and the visited steps are the ones of `target` (plan y4a).
 */
export function switchLanguage(target: Catalog, state: AppState, saved: AppState | null): AppState {
  if (saved !== null) return { ...saved, lang: state.lang, stepIndex: 0, visited: visitedSteps(target, saved.visited, 0) };
  const fresh = initialState(target);
  const project: ProjectInfo = { ...state.selection.project, environments: [...state.selection.project.environments] };
  const selection = withTutorialOf(target, { ...fresh.selection, project }, state.selection);
  return { ...fresh, lang: state.lang, touched: { ...state.touched }, selection };
}

/** `{ field, value }` pairs that keep each value typed to its field. */
export type ProjectFieldChange = {
  [K in keyof ProjectInfo]: { field: K; value: ProjectInfo[K] };
}[keyof ProjectInfo];

export type Action =
  | { type: 'toggleOption'; stepId: string; optionId: string }
  /** Puts `add` in place of `remove` in one step: a conflict between options of the same step (plan w1, R-U206). */
  | { type: 'replaceOptions'; stepId: StepId; remove: readonly OptionId[]; add: OptionId }
  | { type: 'goToStep'; index: number }
  | ({ type: 'setProjectField' } & ProjectFieldChange)
  | { type: 'setStructure'; structure: Selection['structure'] }
  | { type: 'renameModule'; from: string; to: string }
  | { type: 'setLang'; lang: Lang }
  /**
   * presetAdded: what a domain preset added to selection (a starter re-applying the domain); default none.
   * visited: the steps already opened in the selection's language, used by the App when the language changes.
   * explicit: every selected option counts as the user's choice (an import, a share link).
   */
  | { type: 'replaceSelection'; selection: Selection; presetAdded?: OptionId[]; visited?: readonly StepId[]; explicit?: boolean }
  /** Replaces the whole state (opening a share link in an open tab, restoring the state a link replaced). */
  | { type: 'replaceState'; state: AppState };

function withProject(state: AppState, project: ProjectInfo, touched = state.touched): AppState {
  return { ...state, touched, selection: { ...state.selection, project } };
}

function setProjectField(state: AppState, change: ProjectFieldChange): AppState {
  const next = { ...state.selection.project, [change.field]: change.value } as ProjectInfo;
  const touched = { ...state.touched };
  if (change.field === 'artifactId') touched.artifactId = true;
  if (change.field === 'basePackage') touched.basePackage = true;
  if (change.field === 'name' && !touched.artifactId) next.artifactId = deriveArtifactId(next.name);
  // The package follows the group and artifact ids until the user edits it by hand.
  if (!touched.basePackage && change.field !== 'basePackage') {
    next.basePackage = derivePackage(next.groupId, next.artifactId);
  }
  return withProject(state, next, touched);
}

/**
 * The default options that toggling makes yield (R-C189): selected, still the untouched catalog default, and in a
 * `conflictsWith` marked `autoDeselectDefault` with an option that the toggle has just selected. With each, the
 * constraint whose reason the notice shows.
 */
export function yieldingDefaults(
  catalog: Catalog,
  before: Selection,
  after: Selection,
  userToggled: readonly OptionId[],
): { optionId: OptionId; reason: I18n }[] {
  const was = new Set(Object.values(before.choices).flat());
  const now = new Set(Object.values(after.choices).flat());
  const yielding: { optionId: OptionId; reason: I18n }[] = [];
  for (const option of catalog.options) {
    if (option.default !== true || !now.has(option.id) || userToggled.includes(option.id)) continue;
    const constraint = (option.constraints ?? []).find(
      (c) =>
        c.type === 'conflictsWith' &&
        c.autoDeselectDefault === true &&
        c.options.some((id) => now.has(id) && !was.has(id)),
    );
    if (constraint !== undefined) yielding.push({ optionId: option.id, reason: constraint.reason });
  }
  return yielding;
}

/** The state after the user toggles `optionId`, and the defaults that yielded to it (see `yieldingDefaults`). */
export function toggleOutcome(
  catalog: Catalog,
  state: AppState,
  stepId: string,
  optionId: string,
): { state: AppState; deselected: { optionId: OptionId; reason: I18n }[] } {
  const toggled = toggleOption(catalog, state, stepId, optionId);
  if (toggled === state) return { state, deselected: [] };
  const userToggled = [...(state.userToggled ?? []).filter((id) => id !== optionId), optionId];
  const deselected = yieldingDefaults(catalog, state.selection, toggled.selection, userToggled);
  const gone = new Set(deselected.map((d) => d.optionId));
  const choices: Selection['choices'] = {};
  for (const [id, ids] of Object.entries(toggled.selection.choices)) {
    const kept = ids.filter((o) => !gone.has(o));
    if (kept.length > 0) choices[id] = kept;
  }
  const selection = gone.size === 0 ? toggled.selection : { ...toggled.selection, choices };
  const presetAdded = toggled.presetAdded.filter((id) => !gone.has(id));
  return { state: { ...toggled, selection, presetAdded, userToggled }, deselected };
}

function toggleOption(catalog: Catalog, state: AppState, stepId: string, optionId: string): AppState {
  const step = catalog.steps.find((s) => s.id === stepId);
  if (step === undefined) return state;
  const current = state.selection.choices[stepId] ?? [];
  let next: string[];
  if (step.select === 'single') {
    next = current[0] === optionId ? (step.required ? current : []) : [optionId];
  } else {
    next = current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId];
  }
  const choices = { ...state.selection.choices };
  if (next.length === 0) delete choices[stepId];
  else choices[stepId] = next;
  // A toggled option is the user's from now on: switching domains no longer withdraws it.
  const presetAdded = state.presetAdded.filter((id) => id !== optionId);
  return { ...state, presetAdded, selection: { ...state.selection, choices } };
}

/**
 * Sets the domain preset (plan 3l, R-P4): withdraws what the previous domain added and the user has not touched, then
 * applies `presetId` (`null`: Generic). The result's `added` / `skipped` / `withdrawn` feed the notice.
 */
export function choosePreset(
  catalog: Catalog,
  state: AppState,
  presetId: string | null,
): PresetApplication & { state: AppState } {
  const result = applyPreset(catalog, state.selection, presetId, state.presetAdded);
  return { ...result, state: { ...state, selection: result.selection, presetAdded: result.added } };
}

function renameModule(state: AppState, from: string, to: string): AppState {
  const renames = { ...state.selection.moduleRenames };
  if (to === '' || to === from) delete renames[from];
  else renames[from] = to;
  const { moduleRenames: _old, ...rest } = state.selection;
  const selection: Selection = Object.keys(renames).length > 0 ? { ...rest, moduleRenames: renames } : rest;
  return { ...state, selection };
}

/** The reducer needs the catalog to know each step's `select` mode and `required` flag. */
export function createReducer(catalog: Catalog): (state: AppState, action: Action) => AppState {
  return (state, action) => {
    switch (action.type) {
      case 'toggleOption':
        return toggleOutcome(catalog, state, action.stepId, action.optionId).state;
      case 'replaceOptions': {
        const { stepId, remove, add } = action;
        // Like a toggle: the options are the user's from now on.
        const presetAdded = state.presetAdded.filter((id) => id !== add && !remove.includes(id));
        const userToggled = [...new Set([...(state.userToggled ?? []), ...remove, add])];
        return { ...state, presetAdded, userToggled, selection: withReplaced(state.selection, stepId, remove, add) };
      }
      case 'goToStep': {
        const index = Number.isFinite(action.index) ? Math.trunc(action.index) : 0;
        const stepIndex = Math.min(Math.max(index, 0), catalog.steps.length);
        return { ...state, stepIndex, visited: visitedSteps(catalog, state.visited, stepIndex) };
      }
      case 'setProjectField':
        return setProjectField(state, action);
      case 'setStructure':
        // A structure the language does not support (plan 7a) is never set.
        if (!supportedStructures(catalog).includes(action.structure)) return state;
        return { ...state, selection: { ...state.selection, structure: action.structure } };
      case 'renameModule':
        return renameModule(state, action.from, action.to);
      case 'setLang':
        return { ...state, lang: action.lang };
      case 'replaceState':
        return action.state;
      case 'replaceSelection': {
        const p = action.selection.project;
        // A starter's selection starts with nothing toggled by the user. An imported or shared one (`explicit`) does not
        // say which options were defaults, so every selected option counts as the user's choice (R-C201).
        const { userToggled: _toggled, ...rest } = state;
        const chosen = action.explicit === true ? [...new Set(Object.values(action.selection.choices).flat())] : [];
        return {
          ...rest,
          ...(chosen.length > 0 ? { userToggled: chosen } : {}),
          selection: action.selection,
          presetAdded: action.presetAdded ?? [],
          touched: {
            artifactId: p.artifactId !== deriveArtifactId(p.name),
            basePackage: p.basePackage !== derivePackage(p.groupId, p.artifactId),
          },
        };
      }
    }
  };
}
