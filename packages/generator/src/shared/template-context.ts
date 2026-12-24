/**
 * Template-context pieces every non-Java generator shares (plan 10b, S-8): the generic `has` flags, the resolved option
 * entry of the README stack table, the `framework-builder.json` stamp and the context of TUTORIAL.md. They started in
 * the TypeScript generator, which re-exports them under the same names.
 */
import type { I18n, Language, OptionId, ResolvedProject, Selection } from '@fb/engine';

/** A resolved option as the templates see it (README stack table, tutorials). */
export interface TsOptionEntry {
  id: string;
  step: string;
  name: string;
  version: string;
  auto: boolean;
  /** The npm packages of the option's variant, `name@version`, space-separated; empty for built-ins. */
  packages: string;
}

/** What `framework-builder.json` records. */
export interface TsStamp {
  generatorVersion: string;
  catalogVersion: string;
  language: Language;
  /** The canonical selection (keys in a fixed order, `language` first). */
  selection: Selection;
}

/** What TUTORIAL.md describes: the steps with a resolved option, in catalog order, without the Learning step. */
export interface TsLearnContext {
  steps: TsLearnStep[];
}

export interface TsLearnStep {
  id: string;
  title: I18n;
  /** The step's beginner explanation (`learn` in the catalog), whitespace collapsed; empty when the step has none. */
  learn: I18n;
  options: TsLearnOption[];
}

export interface TsLearnOption {
  id: OptionId;
  name: string;
  version: string;
  /** Added automatically by another option, not chosen. */
  auto: boolean;
  summary: I18n;
  /** The first files the option's template folders produced (generation order); empty for options without a folder. */
  files: string[];
  /** How many more files it produced. */
  moreFiles: number;
}

const camelCase = (id: string): string => id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** The generic template flags of a resolved project: `has.<option id>`, its camelCase alias and `has.<step id>`. */
export function tsTemplateFlags(resolved: ResolvedProject): Record<string, boolean> {
  const has: Record<string, boolean> = {};
  for (const { option } of resolved.options) {
    has[option.id] = true;
    has[camelCase(option.id)] = true;
    has[option.step] = true;
  }
  return has;
}
