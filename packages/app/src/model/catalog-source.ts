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

/** A request that has run for this long without an answer may hang: asking again sends another one. */
export const ASK_AGAIN_MS = 5_000;

/**
 * Catalogs in files of the site. `fetch` and not `import()`: a browser may remember a failed `import()` and never ask
 * again, so "Try again" would not work.
 */
export function fetchSource(
  entries: readonly (LanguageInfo & { url: string })[],
  // The browser holds a request back while another one for the same address fills its cache, so a repeated one goes past it.
  get: (url: string, repeated: boolean) => Promise<Response> = (url, repeated) => fetch(url, repeated ? { cache: 'reload' } : {}),
  now: () => number = () => performance.now(),
): CatalogSource {
  const requests = new Map<Language, { catalog: Promise<Catalog>; since: number; loaded: boolean }>();
  const asked = new Set<Language>();
  const request = (language: Language) => {
    const repeated = asked.has(language);
    asked.add(language);
    return loadPart(async () => {
      const entry = entries.find((e) => e.language === language);
      if (entry === undefined) throw new Error(`No catalog for "${language}".`);
      const response = await get(entry.url, repeated);
      if (!response.ok) throw new Error(`${entry.url}: ${response.status}`);
      const catalog = (await response.json()) as Catalog;
      if (catalog.language !== language) throw new Error(`${entry.url} is not the catalog of "${language}".`);
      return catalog;
    });
  };
  return {
    languages: entries.map(({ url: _url, ...info }) => info),
    load: (language) => {
      const running = requests.get(language);
      if (running !== undefined && (running.loaded || now() - running.since < ASK_AGAIN_MS)) return running.catalog;
      const newest = request(language);
      // The earlier request may still answer first, for example on a slow connection; only the new one tells of a failure.
      const catalog =
        running === undefined
          ? newest
          : new Promise<Catalog>((resolve, reject) => {
              running.catalog.then(resolve, () => {});
              newest.then(resolve, reject);
            });
      const entry = { catalog, since: now(), loaded: false };
      requests.set(language, entry);
      catalog.then(
        () => (entry.loaded = true),
        () => requests.get(language) === entry && requests.delete(language),
      );
      return catalog;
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
