import type { Catalog, Language } from '@fb/engine';
import type { TemplateSource } from '@fb/generator';
import { bundledCatalogs } from './catalog-bundle.ts';

const TEMPLATE_ROOT = '../../../../templates/';

// Every language's template tree (`templates/<language>/`, plan 7a). `exhaustive` makes the glob include dotfiles and
// dot-folders (`.gitignore`, `.mvn/`, `.github/`).
const rawFiles = import.meta.glob<string>('../../../../templates/*/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
  exhaustive: true,
});

/** Template contents per language folder, keyed by the path relative to that folder. */
const filesByFolder = new Map<string, Map<string, string>>();
for (const [path, content] of Object.entries(rawFiles)) {
  const relative = path.slice(TEMPLATE_ROOT.length);
  const slash = relative.indexOf('/');
  const folder = relative.slice(0, slash);
  let files = filesByFolder.get(folder);
  if (files === undefined) filesByFolder.set(folder, (files = new Map()));
  files.set(relative.slice(slash + 1), content);
}

/**
 * Reads templates from the bundle; behaves like `fsTemplateSource` in `@fb/cli`: `list(folder)` returns
 * `<folder>/<relative path>` for every file under `folder` (sorted), and an empty list for a missing folder.
 */
export function templateSourceFromFiles(entries: ReadonlyMap<string, string>): TemplateSource {
  const paths = [...entries.keys()].sort();
  return {
    list(folder) {
      const prefix = folder === '' ? '' : `${folder}/`;
      return paths.filter((path) => path.startsWith(prefix)).map((path) => `${folder}/${path.slice(prefix.length)}`);
    },
    read(path) {
      const content = entries.get(path.replace(/^\/+/, ''));
      if (content === undefined) throw new Error(`Template "${path}" is not in the bundle.`);
      return content;
    },
  };
}

const sources = new Map<string, TemplateSource>(
  [...filesByFolder].map(([folder, files]) => [folder, templateSourceFromFiles(files)]),
);

/** The templates of `language` (`templates/<language>/`); throws when the app bundles none. */
export function bundledTemplatesFor(language: Language): TemplateSource {
  const source = sources.get(language);
  if (source === undefined) throw new Error(`No templates are bundled for the language "${language}".`);
  return source;
}

/** The Java templates bundled into the app at build time. */
export const bundledTemplates: TemplateSource = bundledTemplatesFor('java');

/** One bundled language: its catalog and its templates. */
export interface LanguageBundle {
  catalog: Catalog;
  templates: TemplateSource;
}

/** Every bundled language with its catalog and templates, in the catalog order (the language picker's order). */
export const bundledLanguages: ReadonlyMap<Language, LanguageBundle> = new Map(
  bundledCatalogs.map((catalog) => [catalog.language, { catalog, templates: bundledTemplatesFor(catalog.language) }]),
);
