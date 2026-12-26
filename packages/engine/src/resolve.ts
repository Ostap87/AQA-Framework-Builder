import type { Catalog, Language, Option, OptionId, ProjectInfo, ResolvedOption, Selection } from './types.ts';
import { validateSelection } from './evaluate.ts';
import type { SelectionIssue } from './evaluate.ts';
import { buildModuleTree } from './modules.ts';
import type { ModuleNode } from './modules.ts';
import { activeVariant, pickVariant } from './versions.ts';
import { autoIncludeTargets } from './auto-include.ts';

export interface ResolvedProject {
  project: ProjectInfo;
  structure: 'single' | 'multi';
  /** The catalog's language (plan 7a); the generator dispatches on it. */
  language: Language;
  /**
   * The major version of the runtime the `build` option holds (plan 7a): the JDK for Java, Node.js for TypeScript.
   */
  runtimeVersion: number;
  /** The JDK major (Java projects); for another language it repeats `runtimeVersion` and has no meaning. */
  javaVersion: 17 | 21 | 25;
  /** Id of the selected runner option (the catalog decides which exist); the engine does not interpret it. */
  runner: OptionId;
  options: ResolvedOption[];
  modules: ModuleNode;
  catalogVersion: string;
  selection: Selection;
  /** The catalog the project was resolved against (step titles and the alternatives of each choice, e.g. for ADRs). */
  catalog: Catalog;
}

export class ResolveError extends Error {
  issues: SelectionIssue[];
  constructor(issues: SelectionIssue[]) {
    super(`Invalid selection: ${issues.map((i) => `${i.code}(${i.optionId ?? i.stepId})`).join(', ')}`);
    this.name = 'ResolveError';
    this.issues = issues;
  }
}

/**
 * The chosen options in catalog order, each followed by the options it adds automatically (`auto`). It does not check
 * the choices, so it also answers for a selection that `resolve` rejects.
 */
export function includedOptions(catalog: Catalog, choices: Selection['choices']): { option: Option; auto: boolean }[] {
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  const selectedIds: OptionId[] = [];
  for (const step of [...catalog.steps].sort((a, b) => a.order - b.order)) {
    const chosen = choices[step.id] ?? [];
    for (const option of catalog.options) {
      if (option.step === step.id && chosen.includes(option.id)) selectedIds.push(option.id);
    }
  }

  const explicit = new Set(selectedIds);
  const ordered: { option: Option; auto: boolean }[] = [];
  const seen = new Set<OptionId>();
  const add = (id: OptionId, auto: boolean): void => {
    if (seen.has(id)) return;
    const option = byId.get(id);
    if (!option) throw new Error(`Unknown option "${id}"`);
    seen.add(id);
    ordered.push({ option, auto });
    // Explicitly selected targets are added at their own catalog position, with auto:false.
    for (const target of autoIncludeTargets(option, seen, explicit)) if (!explicit.has(target)) add(target, true);
  };
  for (const id of selectedIds) add(id, false);
  // Conditional entries may be satisfied by options added after their owner: repeat until stable.
  for (let changed = true; changed; ) {
    changed = false;
    for (const { option } of [...ordered]) {
      for (const target of autoIncludeTargets(option, seen, explicit)) {
        if (!seen.has(target)) {
          add(target, true);
          changed = true;
        }
      }
    }
  }
  return ordered;
}

export function resolve(
  catalog: Catalog,
  selection: Selection,
  versionPrefs: Record<OptionId, 'current' | 'previous' | 'newer'> = {},
): ResolvedProject {
  const issues = validateSelection(catalog, selection);
  if (issues.length > 0) throw new ResolveError(issues);

  const ordered = includedOptions(catalog, selection.choices);
  const allIds = new Set(ordered.map((o) => o.option.id));
  const options: ResolvedOption[] = ordered.map(({ option, auto }) => ({
    option,
    auto,
    variant: activeVariant(pickVariant(option, allIds, versionPrefs[option.id]), allIds),
  }));

  const build = options.find((o) => o.option.step === 'build');
  const runnerOpt = options.find((o) => o.option.step === 'runner');
  if (!build) throw new Error('Resolved project has no build option');
  if (!runnerOpt) throw new Error('Resolved project has no runner option');
  // Every language keeps a `build` step whose option holds the runtime (R-T3): JDK, Node.js, ...
  const runtimeVersion = Number.parseInt(build.variant.version, 10);
  const javaVersion = runtimeVersion as 17 | 21 | 25;
  const runner = runnerOpt.option.id;

  const modules = buildModuleTree(selection.project.artifactId, options, selection.structure, selection.moduleRenames);
  return {
    project: selection.project,
    structure: selection.structure,
    language: catalog.language,
    runtimeVersion,
    javaVersion,
    runner,
    options,
    modules,
    catalogVersion: catalog.catalogVersion,
    selection,
    catalog,
  };
}
