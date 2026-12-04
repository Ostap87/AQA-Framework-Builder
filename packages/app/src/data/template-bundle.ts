import type { TemplateSource } from '@fb/generator';

const TEMPLATE_ROOT = '../../../../templates/java/';

// `exhaustive` makes the glob include dotfiles and dot-folders (`.gitignore`, `.mvn/`, `.github/`).
const rawFiles = import.meta.glob<string>('../../../../templates/java/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
  exhaustive: true,
});

const files = new Map(Object.entries(rawFiles).map(([path, content]) => [path.slice(TEMPLATE_ROOT.length), content]));
const allPaths = [...files.keys()].sort();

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

/** The Java templates bundled into the app at build time. */
export const bundledTemplates: TemplateSource = templateSourceFromFiles(files);
