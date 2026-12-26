import type { ResolvedProject } from './resolve.ts';
import type { Catalog, I18n, Option, OptionId, Step, VersionVariant } from './types.ts';
import { activeVariant } from './versions.ts';

/** `{gradlePlugin:<id>}`: the version of the variant's Gradle plugin `<id>` (plan 6c). */
export const GRADLE_PLUGIN_TOKEN = /\{gradlePlugin:([a-z][a-z0-9.-]*)\}/g;
/** Anything that starts like a token; a text whose matches are not all well-formed tokens is malformed. */
export const TOKEN_START = /\{gradlePlugin\b[^}]*\}?/g;

/** The plugin ids the tokens of `text` refer to. */
export function tokenPlugins(text: string): string[] {
  return [...text.matchAll(GRADLE_PLUGIN_TOKEN)].map((m) => m[1]!);
}

/** Whether `text` has something that looks like a token but is not one. */
export function hasMalformedToken(text: string): boolean {
  return [...text.matchAll(TOKEN_START)].some((m) => !/^\{gradlePlugin:[a-z][a-z0-9.-]*\}$/.test(m[0]));
}

/** `text` with every token replaced by the plugin version of `variant`; throws when one does not resolve. */
export function fillTokens(text: string, variant: VersionVariant, optionId: OptionId): string {
  return text.replace(GRADLE_PLUGIN_TOKEN, (token, id: string) => {
    const version = (variant.gradlePlugins ?? []).find((p) => p.id === id)?.version;
    if (version === undefined) throw new Error(`Option "${optionId}": ${token} does not resolve in variant ${variant.label}.`);
    return version;
  });
}

/** The override of the first `textsWith` key that is selected (validation keeps the keys in one single-select step). */
function selectedTexts<T>(textsWith: Record<OptionId, T> | undefined, selected: ReadonlySet<OptionId>): T | undefined {
  if (textsWith === undefined) return undefined;
  const key = Object.keys(textsWith).find((id) => selected.has(id));
  return key === undefined ? undefined : textsWith[key];
}

/** The variant a wizard shows by default: `current` without a condition, else the first (as the Compare table). */
function defaultVariant(option: Option): VersionVariant | undefined {
  return option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
}

function displayOption(option: Option, selected: ReadonlySet<OptionId>, variant: VersionVariant | undefined): Option {
  const base = variant ?? defaultVariant(option);
  const fill = (text: string, v: VersionVariant | undefined = base): string => (v === undefined ? text : fillTokens(text, v, option.id));
  const fillI18n = (value: I18n): I18n => ({ en: fill(value.en), uk: fill(value.uk) });
  let constraintsChanged = false;
  const constraints = option.constraints?.map((c) => {
    const reason = selectedTexts(c.textsWith, selected)?.reason;
    if (reason === undefined) return c;
    constraintsChanged = true;
    return { ...c, reason: fillI18n(reason) };
  });
  const texts = selectedTexts(option.textsWith, selected);
  if (texts === undefined && !constraintsChanged) return option;
  const shown: Option = { ...option };
  if (constraintsChanged) shown.constraints = constraints!;
  if (texts === undefined) return shown;
  if (texts.name !== undefined) shown.name = fill(texts.name);
  if (texts.summary !== undefined) shown.summary = fillI18n(texts.summary);
  if (texts.details !== undefined) shown.details = fillI18n(texts.details);
  if (texts.docsUrl !== undefined) shown.docsUrl = texts.docsUrl;
  if (texts.licenseNote !== undefined) shown.license = { ...option.license, note: fillI18n(texts.licenseNote) };
  if (texts.pricingNote !== undefined) shown.pricing = { ...option.pricing, note: fillI18n(texts.pricingNote) };
  const version = texts.version;
  if (version !== undefined) {
    // An artifact without a version of its own showed the variant version: it keeps that one (its coordinates).
    shown.versions = option.versions.map((v) => ({
      ...v,
      version: fill(version, v),
      artifacts: v.artifacts.map((a) => (a.version === undefined && a.bomManaged !== true ? { ...a, version: v.version } : a)),
    }));
  }
  return shown;
}

function displayStep(step: Step, selected: ReadonlySet<OptionId>): Step {
  const texts = selectedTexts(step.textsWith, selected);
  if (texts === undefined) return step;
  const shown: Step = { ...step };
  if (texts.learn !== undefined) shown.learn = texts.learn;
  const titles = texts.groups;
  if (titles !== undefined && step.groups !== undefined) shown.groups = step.groups.map((g) => (titles[g.id] === undefined ? g : { ...g, title: titles[g.id]! }));
  return shown;
}

/**
 * Plan 6c: the catalog as a selection shows it. Every option, constraint and step with a `textsWith` override whose key
 * is in `selected` gets the override's texts, tokens resolved against the variant `variantOf` returns (default: the
 * `current` variant without a condition) and each variant's `version` against that variant. Returns `catalog` itself
 * when nothing changes. Display only: resolving and building read the catalog, never this copy (its versions are
 * display versions); the app evaluates and validates this copy only for the reason texts it shows.
 */
export function applyTexts(
  catalog: Catalog,
  selected: ReadonlySet<OptionId>,
  variantOf?: (option: Option) => VersionVariant | undefined,
): Catalog {
  let changed = false;
  const options = catalog.options.map((option) => {
    const shown = displayOption(option, selected, variantOf?.(option));
    changed ||= shown !== option;
    return shown;
  });
  const steps = catalog.steps.map((step) => {
    const shown = displayStep(step, selected);
    changed ||= shown !== step;
    return shown;
  });
  return changed ? { ...catalog, options, steps } : catalog;
}

/**
 * Plan 6c: `resolved` with its catalog, options and variants as the selection shows them (see `applyTexts`), for the
 * generated documentation (README, ADRs, TUTORIAL.md). Returns `resolved` itself when nothing changes.
 */
export function displayProject(resolved: ResolvedProject): ResolvedProject {
  const chosen = new Map(resolved.options.map((o) => [o.option.id, o.variant]));
  const catalog = applyTexts(resolved.catalog, new Set(chosen.keys()), (option) => chosen.get(option.id));
  if (catalog === resolved.catalog) return resolved;
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  // A variant without its inactive artifacts (`activeVariant`) is a copy, so it is found by what identifies it.
  const same = (a: VersionVariant, b: VersionVariant): boolean =>
    a === b || (a.label === b.label && a.version === b.version && a.requiresAnyOf === b.requiresAnyOf);
  return {
    ...resolved,
    catalog,
    options: resolved.options.map(({ option, variant, auto }) => {
      const shown = byId.get(option.id) ?? option;
      const display = shown.versions[option.versions.findIndex((v) => same(v, variant))];
      return { option: shown, variant: display === undefined ? variant : activeVariant(display, new Set(chosen.keys())), auto };
    }),
  };
}
