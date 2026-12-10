import { applyPreset, defaultSelection, deriveArtifactId, derivePackage } from '@fb/engine';
import type { Catalog, Lang, OptionId, PresetApplication, ProjectInfo, Selection } from '@fb/engine';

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

export function initialState(catalog: Catalog): AppState {
  const base = defaultSelection(catalog, cloneDefaultProject());
  return {
    selection: { ...base, structure: hasWebAndApi(base) ? 'multi' : 'single' },
    lang: DEFAULT_LANG,
    stepIndex: 0,
    touched: { artifactId: false, basePackage: false },
    presetAdded: [],
  };
}

/** `{ field, value }` pairs that keep each value typed to its field. */
export type ProjectFieldChange = {
  [K in keyof ProjectInfo]: { field: K; value: ProjectInfo[K] };
}[keyof ProjectInfo];

export type Action =
  | { type: 'toggleOption'; stepId: string; optionId: string }
  | { type: 'goToStep'; index: number }
  | ({ type: 'setProjectField' } & ProjectFieldChange)
  | { type: 'setStructure'; structure: Selection['structure'] }
  | { type: 'renameModule'; from: string; to: string }
  | { type: 'setLang'; lang: Lang }
  /** presetAdded: what a domain preset added to selection (a starter re-applying the domain); default none. */
  | { type: 'replaceSelection'; selection: Selection; presetAdded?: OptionId[] }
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
        return toggleOption(catalog, state, action.stepId, action.optionId);
      case 'goToStep': {
        const index = Number.isFinite(action.index) ? Math.trunc(action.index) : 0;
        return { ...state, stepIndex: Math.min(Math.max(index, 0), catalog.steps.length) };
      }
      case 'setProjectField':
        return setProjectField(state, action);
      case 'setStructure':
        return { ...state, selection: { ...state.selection, structure: action.structure } };
      case 'renameModule':
        return renameModule(state, action.from, action.to);
      case 'setLang':
        return { ...state, lang: action.lang };
      case 'replaceState':
        return action.state;
      case 'replaceSelection': {
        const p = action.selection.project;
        return {
          ...state,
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
