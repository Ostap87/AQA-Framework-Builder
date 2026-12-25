import type { Catalog, Language } from '@fb/engine';
import { languageInfo } from './languages.ts';
import type { LanguageInfo } from './languages.ts';
import { LoadError, loadPart } from './load-part.ts';
import { loadState, storedLanguage } from './persist.ts';
import { shareLanguage } from './share.ts';

/** Where the catalogs come from. */
export interface CatalogSource {
  /** Every language the wizard offers, in the picker's order. */
  languages: readonly LanguageInfo[];
  /** Rejects with a `LoadError`; asking again tries again. */
  load: (language: Language) => Promise<Catalog>;
}

/** A source whose catalogs are all there already. */
export function loadedSource(catalogs: readonly Catalog[]): CatalogSource {
  return {
    languages: catalogs.map(languageInfo),
    load: async (language) => {
      const catalog = catalogs.find((c) => c.language === language);
      if (catalog === undefined) throw new LoadError(`No catalog for "${language}".`);
      return catalog;
    },
  };
}

/**
 * Catalogs in files of the site. `fetch` and not `import()`: a browser may remember a failed `import()` and never ask
 * again, so "Try again" would not work.
 */
export function fetchSource(
  entries: readonly (LanguageInfo & { url: string })[],
  get: (url: string) => Promise<Response> = (url) => fetch(url),
): CatalogSource {
  const requests = new Map<Language, Promise<Catalog>>();
  const request = (language: Language) =>
    loadPart(async () => {
      const entry = entries.find((e) => e.language === language);
      if (entry === undefined) throw new Error(`No catalog for "${language}".`);
      const response = await get(entry.url);
      if (!response.ok) throw new Error(`${entry.url}: ${response.status}`);
      const catalog = (await response.json()) as Catalog;
      if (catalog.language !== language) throw new Error(`${entry.url} is not the catalog of "${language}".`);
      return catalog;
    });
  return {
    languages: entries.map(({ url: _url, ...info }) => info),
    load: (language) => {
      let running = requests.get(language);
      if (running === undefined) {
        running = request(language);
        requests.set(language, running);
        running.catch(() => requests.delete(language));
      }
      return running;
    },
  };
}

/** `catalogs` with `more`, in the order of `languages`. */
export function mergeCatalogs(languages: readonly LanguageInfo[], catalogs: readonly Catalog[], more: readonly Catalog[]): readonly Catalog[] {
  const all = [...catalogs, ...more];
  return languages.flatMap(({ language }) => all.find((c) => c.language === language) ?? []);
}

/**
 * The catalogs the wizard needs to start: of the share link, and of the saved state (which the link replaces); without
 * either, or when the saved state cannot be read, of the first language. The address and the storage may change while a
 * catalog loads, so they are read again until everything they need is there: the wizard would take a state of a missing
 * language for none and save over it.
 */
export async function startCatalogs(
  source: CatalogSource,
  hash: () => string,
  storage?: Parameters<typeof loadState>[1],
): Promise<readonly Catalog[]> {
  const first = source.languages[0]!.language;
  let catalogs: readonly Catalog[] = [];
  for (;;) {
    const wanted = [shareLanguage(hash()), storedLanguage(storage)].filter(
      (language): language is Language => language !== null && source.languages.some((l) => l.language === language),
    );
    if (wanted.length === 0) wanted.push(first);
    let missing = [...new Set(wanted)].filter((language) => !catalogs.some((c) => c.language === language));
    if (missing.length === 0) {
      const fallsBack = shareLanguage(hash()) === null && loadState(catalogs, storage) === null;
      if (!fallsBack || catalogs.some((c) => c.language === first)) return catalogs;
      missing = [first];
    }
    catalogs = mergeCatalogs(source.languages, catalogs, await Promise.all(missing.map((language) => source.load(language))));
  }
}
