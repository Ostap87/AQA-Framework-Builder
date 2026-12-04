import { useDeferredValue, useMemo } from 'react';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION } from '@fb/generator';
import { bundledTemplates } from '../data/template-bundle.ts';
import { useT } from '../i18n/useT.ts';

export interface DirNode {
  name: string;
  dirs: DirNode[];
  files: string[];
}

/** Nests POSIX paths into folders; folders and files are sorted by name. */
export function toDirTree(paths: Iterable<string>): DirNode {
  const root: DirNode = { name: '', dirs: [], files: [] };
  for (const path of paths) {
    const parts = path.split('/');
    const file = parts.pop()!;
    let node = root;
    for (const part of parts) {
      let next = node.dirs.find((d) => d.name === part);
      if (next === undefined) {
        next = { name: part, dirs: [], files: [] };
        node.dirs.push(next);
      }
      node = next;
    }
    node.files.push(file);
  }
  const sort = (node: DirNode): void => {
    node.dirs.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    node.files.sort((a, b) => a.localeCompare(b, 'en'));
    node.dirs.forEach(sort);
  };
  sort(root);
  return root;
}

type Preview = { kind: 'tree'; root: DirNode; count: number } | { kind: 'unavailable' } | { kind: 'failed' };

function preview(catalog: Catalog, selection: Selection): Preview {
  if (validateSelection(catalog, selection).length > 0) return { kind: 'unavailable' };
  try {
    const tree = generate(resolve(catalog, selection), bundledTemplates, { generatorVersion: GENERATOR_VERSION });
    return { kind: 'tree', root: toDirTree(tree.keys()), count: tree.size };
  } catch {
    // e.g. module renames the engine rejects; the issue list explains it, the preview must not crash
    return { kind: 'failed' };
  }
}

function Dir({ node }: { node: DirNode }) {
  return (
    <ul>
      {node.dirs.map((dir) => (
        <li key={`d:${dir.name}`}>
          <details>
            <summary>{dir.name}/</summary>
            <Dir node={dir} />
          </details>
        </li>
      ))}
      {node.files.map((file) => (
        <li key={`f:${file}`} className="file">
          {file}
        </li>
      ))}
    </ul>
  );
}

/**
 * Paths of the project that Build would download. It is generated from a deferred copy of the
 * selection, so typing in the fields stays responsive while the preview catches up.
 */
export function FileTreePreview({ catalog, selection }: { catalog: Catalog; selection: Selection }) {
  const t = useT();
  const deferred = useDeferredValue(selection);
  const result = useMemo(() => preview(catalog, deferred), [catalog, deferred]);
  if (result.kind === 'unavailable') return <p className="field-hint">{t('preview.unavailable')}</p>;
  if (result.kind === 'failed') return <p className="field-hint">{t('preview.failed')}</p>;
  return (
    <div className="file-tree" aria-busy={deferred !== selection || undefined}>
      <p className="field-hint">{t('preview.count', { count: result.count })}</p>
      <Dir node={result.root} />
    </div>
  );
}
