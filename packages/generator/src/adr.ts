import { autoIncludeRefs } from '@fb/engine';
import type { Option, ResolvedOption, ResolvedProject } from '@fb/engine';

/** One option of an ADR (chosen or considered); texts are English, whitespace-collapsed, safe for Markdown lists. */
export interface AdrOption {
  name: string;
  summary: string;
  /** The "Why chosen" part of the option's details, without the label. */
  why: string;
  /** The "When not" part of the option's details, without the label; empty when the details have none. */
  whenNot: string;
  chosen: boolean;
  deprecated: boolean;
  docsUrl: string;
}

export interface AdrChoice extends AdrOption {
  /** The resolved version; empty for an option that adds no library. */
  version: string;
  /** Names of the options the generator added with this one (auto-included), joined with ", "; empty when none. */
  added: string;
}

/** An Architecture Decision Record (MADR 4.0.0) for one wizard step with an explicit choice. */
export interface AdrRecord {
  /** Four-digit sequence number, `0001`… in step order. */
  number: string;
  /** File name without `.md`: `<number>-<step id>`. */
  file: string;
  stepTitle: string;
  title: string;
  /** The latest `verifiedAt` of the chosen options: deterministic, never the clock. */
  date: string;
  /** The chosen option names, each in double quotes, joined with ", ". */
  outcome: string;
  /** More than one option is chosen. */
  several: boolean;
  chosen: AdrChoice[];
  /** Every visible option of the step (of the chosen options' groups when the step has groups), in catalog order. */
  considered: AdrOption[];
  /**
   * The patterns every project of the selection uses anyway (the patterns step's `defaults` that apply to the chosen
   * options, English); empty for the other steps.
   */
  builtIn: { title: string; summary: string }[];
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Splits catalog details into their "Why chosen" and "When not" parts (labels removed). */
export function splitDetails(details: string): { why: string; whenNot: string } {
  const text = collapse(details);
  const at = text.indexOf('When not:');
  const why = (at < 0 ? text : text.slice(0, at)).replace(/^Why chosen:\s*/, '').trim();
  const whenNot = at < 0 ? '' : text.slice(at + 'When not:'.length).trim();
  return { why, whenNot };
}

function adrOption(option: Option, chosen: boolean): AdrOption {
  return {
    name: option.name,
    summary: collapse(option.summary.en),
    ...splitDetails(option.details.en),
    chosen,
    deprecated: option.status === 'deprecated',
    docsUrl: option.docsUrl ?? '',
  };
}

/**
 * The step whose options (the tutorials, plan 5d) render after all others (see `learnContext` in generate.ts). A
 * tutorial documents the project instead of shaping it, so this step gets no ADR.
 */
export const LEARNING_STEP = 'learning';

/** The step whose record also lists the built-in patterns (its `defaults`), so the record shows Built-in + Optional. */
export const PATTERNS_STEP = 'patterns';

/**
 * The ADRs of a resolved project: one per step (catalog order) with at least one explicitly chosen option, except the
 * learning step.
 */
export function adrRecords(resolved: ResolvedProject): AdrRecord[] {
  const records: AdrRecord[] = [];
  const auto = resolved.options.filter((o) => o.auto);
  const selected = new Set(resolved.options.map((o) => o.option.id));
  const steps = [...resolved.catalog.steps].sort((a, b) => a.order - b.order);
  for (const step of steps) {
    if (step.id === LEARNING_STEP) continue;
    const chosen: ResolvedOption[] = resolved.options.filter((o) => !o.auto && o.option.step === step.id);
    if (chosen.length === 0) continue;
    const chosenIds = new Set(chosen.map((o) => o.option.id));
    const groups = new Set(chosen.map((o) => o.option.group));
    const grouped = (step.groups ?? []).length > 0;
    const considered = resolved.catalog.options.filter(
      (o) => o.step === step.id && o.status !== 'hidden' && (!grouped || groups.has(o.group)),
    );
    const number = String(records.length + 1).padStart(4, '0');
    const names = chosen.map((o) => o.option.name);
    records.push({
      number,
      file: `${number}-${step.id}`,
      stepTitle: step.title.en,
      title: `${step.title.en}: ${names.join(', ')}`,
      date: chosen.map((o) => o.option.verifiedAt).sort()[chosen.length - 1]!,
      outcome: names.map((n) => `"${n}"`).join(', '),
      several: names.length > 1,
      chosen: chosen.map(({ option, variant }) => {
        const refs = new Set(autoIncludeRefs(option));
        return {
          ...adrOption(option, true),
          // `n/a` is the catalog's placeholder of an option that adds no library.
          version: variant.version === 'n/a' ? '' : variant.version,
          added: auto
            .filter((a) => refs.has(a.option.id))
            .map((a) => a.option.name)
            .join(', '),
        };
      }),
      considered: considered.map((o) => adrOption(o, chosenIds.has(o.id))),
      builtIn:
        step.id === PATTERNS_STEP
          ? (step.defaults ?? [])
              .filter((d) => d.appliesWhen === undefined || d.appliesWhen.anyOf.some((id) => selected.has(id)))
              .map((d) => ({ title: d.title.en, summary: collapse(d.summary.en) }))
          : [],
    });
  }
  return records;
}
