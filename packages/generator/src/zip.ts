import JSZip from 'jszip';
import type { FileTree } from './generate.ts';

const DEFAULT_MODE = 0o644;
/** File-type bits for a regular file (S_IFREG); without them some extractors do not apply the permissions. */
const S_IFREG = 0o100000;
/** Fixed entry timestamp so equal trees always produce identical bytes. */
const FIXED_DATE = new Date(Date.UTC(2000, 0, 1, 0, 0, 0));

/**
 * Packs a file tree into a ZIP with every entry under `rootDir/`. Entries are sorted, carry a fixed
 * timestamp and unix permissions from `mode` (default 0644) marked as regular files, so the output is deterministic.
 */
export async function toZip(tree: FileTree, rootDir: string): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const path of [...tree.keys()].sort()) {
    if (path.startsWith('/') || path.split('/').includes('..')) {
      throw new Error(`Refusing to zip unsafe path "${path}".`);
    }
    const file = tree.get(path)!;
    zip.file(`${rootDir}/${path}`, file.content, {
      date: FIXED_DATE,
      unixPermissions: S_IFREG | (file.mode ?? DEFAULT_MODE),
      createFolders: false,
    });
  }
  return zip.generateAsync({
    type: 'uint8array',
    platform: 'UNIX',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
