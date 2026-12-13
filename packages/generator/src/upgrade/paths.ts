/** Path rules for file trees applied to a user's project. Pure: no Node.js APIs. */

/**
 * Throws unless `path` is a relative POSIX path of plain segments: no empty, `.` or `..` segment, no leading slash, no
 * backslash, no drive letter or colon, no NUL. Generated trees always satisfy this; a tree that does not is refused
 * before anything is written.
 */
export function assertSafeTreePath(path: string): void {
  const segments = path.split('/');
  const bad =
    path.length === 0 ||
    /[\\:\u0000]/.test(path) ||
    segments.some((segment) => segment === '' || segment === '.' || segment === '..');
  if (bad) throw new Error(`Unsafe path in a file tree: "${path}".`);
}
