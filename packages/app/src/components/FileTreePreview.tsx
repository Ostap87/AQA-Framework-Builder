import { useDeferredValue, useEffect, useState } from 'react';
import type { Catalog, Selection } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import { LoadError, loadPart } from '../model/load-part.ts';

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

type Preview = { kind: 'tree'; root: DirNode; count: number } | { kind: 'failed' } | { kind: 'failedLoad' };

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

export interface FileTreePreviewProps {
  catalog: Catalog;
  selection: Selection;
  /** The selection has issues, so there is nothing to preview. */
  unavailable: boolean;
}

/**
 * Paths of the project that Build would download. The generator and templates are loaded on first
 * use (`import()`), and the tree follows a deferred copy of the selection, so typing in the fields
 * stays responsive while the preview catches up. Generation errors become a message, never a crash.
 */
export function FileTreePreview({ catalog, selection, unavailable }: FileTreePreviewProps) {
  const t = useT();
  const deferred = useDeferredValue(selection);
  const [preview, setPreview] = useState<{ for: Selection; result: Preview } | null>(null);

  useEffect(() => {
    if (unavailable) return;
    let current = true;
    loadPart(() => import('../model/preview.ts'))
      .then(({ previewPaths }) => {
        const paths = previewPaths(catalog, deferred);
        return { kind: 'tree', root: toDirTree(paths), count: paths.length } as const;
      })
      .catch((error: unknown): Preview => ({ kind: error instanceof LoadError ? 'failedLoad' : 'failed' }))
      .then((result) => {
        if (current) setPreview({ for: deferred, result });
      });
    return () => {
      current = false;
    };
  }, [catalog, deferred, unavailable]);

  const preparing = !unavailable && preview === null;
  let body = null;
  if (unavailable) body = <p className="field-hint">{t('preview.unavailable')}</p>;
  else if (preview?.result.kind === 'failed') body = <p className="field-hint">{t('preview.failed')}</p>;
  else if (preview?.result.kind === 'failedLoad') body = <p className="field-hint">{t('preview.failedLoad')}</p>;
  else if (preview?.result.kind === 'tree') {
    body = (
      <div className="file-tree" aria-busy={preview.for !== selection || undefined}>
        <p className="field-hint">{t('preview.count', { count: preview.result.count })}</p>
        <Dir node={preview.result.root} />
      </div>
    );
  }
  return (
    <>
      <p role="status" className="field-hint">
        {preparing ? t('preview.preparing') : ''}
      </p>
      {body}
    </>
  );
}
