import { describe, expect, it, vi } from 'vitest';
import type { Catalog } from '@fb/engine';
import { bundledCatalogs } from '../bundled-catalogs.ts';
import { languageInfo } from '../../src/model/languages.ts';
import { fetchSource, loadedSource, startCatalogs } from '../../src/model/catalog-source.ts';
import type { CatalogSource } from '../../src/model/catalog-source.ts';
import { LoadError } from '../../src/model/load-part.ts';
import { loadUndo, STORAGE_KEY, UNDO_KEY } from '../../src/model/persist.ts';
import { shareLanguage, toShareHash } from '../../src/model/share.ts';
import { initialState } from '../../src/model/state.ts';
import { documentLanguage, exportJson } from '../../src/model/transfer.ts';

const by = (language: string): Catalog => bundledCatalogs.find((c) => c.language === language)!;
const java = by('java');
const ts = by('typescript');
const py = by('python');
const LANGUAGES = bundledCatalogs.map(languageInfo);

function storage(entries: Record<string, unknown> = {}) {
  const map = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

/** A source that records what was asked for. */
function recording(): CatalogSource & { asked: string[] } {
  const asked: string[] = [];
  return { asked, languages: LANGUAGES, load: async (language) => (asked.push(language), by(language)) };
}

describe('the list of languages (plan w1)', () => {
  it('is computed from each catalog: name, order, options that can be chosen, steps', () => {
    for (const catalog of bundledCatalogs) {
      expect(languageInfo(catalog)).toEqual({
        language: catalog.language,
        title: catalog.title,
        order: catalog.order,
        options: catalog.options.filter((o) => o.status !== 'hidden').length,
        steps: catalog.steps.length,
      });
    }
  });

  it('a source over loaded catalogs gives each of them, and an error for any other', async () => {
    const source = loadedSource([java, ts]);
    expect(source.languages.map((l) => l.language)).toEqual(['java', 'typescript']);
    expect(await source.load('typescript')).toBe(ts);
    await expect(source.load('python')).rejects.toBeInstanceOf(LoadError);
  });
});

describe('catalogs over the network (plan w1)', () => {
  const entries = [{ ...languageInfo(java), url: '/java.json' }, { ...languageInfo(ts), url: '/ts.json' }];
  const answer = (catalog: Catalog) => new Response(JSON.stringify(catalog));

  it('asks for the file of the wanted language only, and once', async () => {
    const get = vi.fn(async () => answer(ts));
    const source = fetchSource(entries, get);
    expect(get).not.toHaveBeenCalled();
    const [first, second] = await Promise.all([source.load('typescript'), source.load('typescript')]);
    expect(first).toEqual(ts);
    expect(second).toBe(first);
    expect(await source.load('typescript')).toBe(first);
    expect(get.mock.calls).toEqual([['/ts.json']]);
  });

  it.each([
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a file removed by a site update', async () => new Response('<html>', { status: 404 })],
    ['something that is no JSON', async () => new Response('<html>')],
    ['the catalog of another language', async () => answer(java)],
  ])('%s is a LoadError; the next request tries again', async (_name, broken) => {
    const get = vi.fn<(url: string) => Promise<Response>>().mockImplementationOnce(broken).mockImplementation(async () => answer(ts));
    const source = fetchSource(entries, get);
    await expect(source.load('typescript')).rejects.toBeInstanceOf(LoadError);
    expect(await source.load('typescript')).toEqual(ts);
  });
});

describe('what the start needs (plan w1)', () => {
  const start = async (source: CatalogSource, hash: string, store = storage()) =>
    (await startCatalogs(source, () => hash, store)).map((c) => c.language);

  it('a first visit: the first language only', async () => {
    const source = recording();
    expect(await start(source, '')).toEqual(['java']);
    expect(source.asked).toEqual(['java']);
  });

  it('saved progress: its language only', async () => {
    const source = recording();
    expect(await start(source, '', storage({ [STORAGE_KEY]: initialState(py) }))).toEqual(['python']);
    expect(source.asked).toEqual(['python']);
  });

  it('a link: its language, and the one of the saved work it replaces, in the order of the picker', async () => {
    const source = recording();
    const hash = toShareHash(initialState(py).selection);
    expect(await start(source, hash)).toEqual(['python']);
    expect(await start(source, hash, storage({ [STORAGE_KEY]: initialState(ts) }))).toEqual(['typescript', 'python']);
    expect(source.asked).toEqual(['python', 'python', 'typescript']);
  });

  it.each([
    ['a broken link', '#cfg=zzz', {}],
    ['a saved language the app does not have', '', { [STORAGE_KEY]: { selection: { language: 'cobol' } } }],
    ['a saved state that is no state', '', { [STORAGE_KEY]: 7 }],
  ])('%s: the first language', async (_name, hash, stored) => {
    expect(await start(recording(), hash, storage(stored))).toEqual(['java']);
  });

  it('a link pasted while the catalog loads is taken into account', async () => {
    let hash = '';
    const source = recording();
    const load = source.load;
    source.load = async (language) => {
      hash = toShareHash(initialState(ts).selection);
      return load(language);
    };
    expect((await startCatalogs(source, () => hash, storage())).map((c) => c.language)).toEqual(['java', 'typescript']);
  });
});

describe('the language of a file or a link, read before its catalog is there (plan w1)', () => {
  it('java, another language, and none for what cannot be read', () => {
    expect(documentLanguage(exportJson(initialState(java).selection, '1'))).toBe('java');
    expect(documentLanguage(exportJson(initialState(ts).selection, '1'))).toBe('typescript');
    expect(documentLanguage('{')).toBeNull();
    expect(shareLanguage(toShareHash(initialState(java).selection, true))).toBe('java');
    expect(shareLanguage(toShareHash(initialState(py).selection))).toBe('python');
    for (const hash of ['', '#cfg=', '#cfg=zzz', '#other']) expect(shareLanguage(hash)).toBeNull();
  });
});

describe('replaced selections of a language that is not loaded (plan w1)', () => {
  const known = LANGUAGES.map((l) => l.language);
  const record = { id: 'a', state: initialState(ts), languages: { python: initialState(py), cobol: null }, applied: null };

  it('stay on the stack, without the entries of languages the app does not have', () => {
    const { records } = loadUndo([java], storage({ [UNDO_KEY]: [record] }), known);
    expect(records).toEqual([{ ...record, languages: { python: record.languages.python } }]);
    // Without that knowledge they are not of this app, as before.
    expect(loadUndo([java], storage({ [UNDO_KEY]: [record] })).records).toEqual([]);
  });

  it.each([
    ['no selection', { ...record, state: {} }],
    ['an entry of another language', { ...record, languages: { python: initialState(ts) } }],
    ['an unknown language', { ...record, state: { selection: { language: 'cobol' } } }],
    ['a wrong mark', { ...record, applied: 5 }],
  ])('malformed ones are left out: %s', (_name, bad) => {
    expect(loadUndo([java], storage({ [UNDO_KEY]: [bad] }), known).records).toEqual([]);
  });
});
