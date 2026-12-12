import { resolve } from '@fb/engine';
import type { Catalog, ModuleNode, ResolvedProject, Selection, SelectionIssue } from '@fb/engine';
import { cloneDefaultProject, supportedStructures } from './state.ts';

/** A reason Build is blocked although `validateSelection` reported no issue. */
export type ResolveProblem =
  /** The engine rejects the module renames (invalid or unknown names). */
  | { kind: 'modules' }
  /** Anything else `resolve` throws; `message` is the engine's English text. */
  | { kind: 'generate'; message: string };

export interface Resolution {
  /** The project Build would generate; `null` while there are issues or a problem. */
  resolved: ResolvedProject | null;
  /**
   * The multi-module tree with default module names (the rename keys), for the module editor. It
   * depends only on the chosen options, so project-field issues do not hide it; `null` while an
   * option-level issue makes the tree unknown.
   */
  defaultModules: ModuleNode | null;
  /** Set when there are no issues but the project still cannot be resolved. */
  problem: ResolveProblem | null;
}

type Attempt = { ok: true; value: ResolvedProject } | { ok: false; message: string };

function attempt(catalog: Catalog, selection: Selection): Attempt {
  try {
    return { ok: true, value: resolve(catalog, selection) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/** Resolves the selection without ever throwing; see `Resolution`. */
export function resolution(catalog: Catalog, selection: Selection, issues: SelectionIssue[]): Resolution {
  const { moduleRenames: _renames, ...withoutRenames } = selection;
  const optionsValid = issues.every((issue) => issue.code === 'PROJECT_INVALID');
  // A known-valid project stands in for the user's, which may be mid-edit.
  // Only a language with multi-module projects has a module tree to edit (plan 7a: TypeScript is single-module).
  const multi = supportedStructures(catalog).includes('multi');
  const tree =
    optionsValid && multi ? attempt(catalog, { ...withoutRenames, structure: 'multi', project: cloneDefaultProject() }) : null;
  const defaultModules = tree?.ok === true ? tree.value.modules : null;
  if (issues.length > 0) return { resolved: null, defaultModules, problem: null };

  const full = attempt(catalog, selection);
  if (full.ok) return { resolved: full.value, defaultModules, problem: null };
  const plain = attempt(catalog, withoutRenames);
  const problem: ResolveProblem = plain.ok ? { kind: 'modules' } : { kind: 'generate', message: full.message };
  return { resolved: null, defaultModules, problem };
}
