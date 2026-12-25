import { selectionLanguage } from '@fb/engine';
import type { Catalog, I18n, Language, Selection } from '@fb/engine';
import { uiMessage } from '../i18n/ui.ts';

/**
 * The catalogs the wizard offers (plan 7a): one per language, in the language picker's order. Model functions take a
 * single catalog (tests, a one-language app) or every catalog; `catalogList` turns either into a list.
 */
export type Catalogs = Catalog | readonly Catalog[];

export function catalogList(catalogs: Catalogs): readonly Catalog[] {
  return Array.isArray(catalogs) ? (catalogs as readonly Catalog[]) : [catalogs as Catalog];
}

/**
 * The catalog of a selection's language, read from untrusted input (a file, a link, storage): an absent `language` is
 * Java (every selection made before plan 7a); a language the app has no catalog for, or a value that is not a string,
 * is an error.
 */
export function catalogForSelection(
  catalogs: Catalogs,
  raw: unknown,
): { ok: true; catalog: Catalog } | { ok: false; error: I18n } {
  const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)['language'] : undefined;
  if (value !== undefined && typeof value !== 'string') return { ok: false, error: uiMessage('error.language.unsupported') };
  const language = value ?? 'java';
  const catalog = catalogList(catalogs).find((c) => c.language === language);
  return catalog === undefined ? { ok: false, error: uiMessage('error.language.unsupported') } : { ok: true, catalog };
}

/** How much a language offers: the options a user can choose (hidden ones do not count) and the steps (plan w1, R-U212). */
export function catalogSize(catalog: Catalog): { options: number; steps: number } {
  return { options: catalog.options.filter((o) => o.status !== 'hidden').length, steps: catalog.steps.length };
}

/** What the wizard knows of a language before its catalog is loaded (plan w1, R-U213). */
export interface LanguageInfo {
  language: Language;
  title?: I18n;
  order?: number;
  /** Options that can be chosen, and steps: `catalogSize`. */
  options: number;
  steps: number;
}

export function languageInfo(catalog: Catalog): LanguageInfo {
  const { language, title, order } = catalog;
  return { language, ...(title === undefined ? {} : { title }), ...(order === undefined ? {} : { order }), ...catalogSize(catalog) };
}

/** The catalog of `selection`'s language among `catalogs`; the first catalog when there is none (never for app state). */
export function catalogOf(catalogs: readonly Catalog[], selection: Pick<Selection, 'language'>): Catalog {
  const language = selectionLanguage(selection);
  return catalogs.find((c) => c.language === language) ?? catalogs[0]!;
}

/**
 * `selection` marked with `catalog`'s language: `language` is set for a non-Java catalog and absent for Java, so a
 * Java selection keeps the exact shape it had before plan 7a (share links, exports, ZIPs).
 */
export function withCatalogLanguage<S extends Selection>(catalog: Catalog, selection: S): S {
  const { language: _language, ...rest } = selection;
  return (catalog.language === 'java' ? rest : { language: catalog.language, ...rest }) as S;
}
