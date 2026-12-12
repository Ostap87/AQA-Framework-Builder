// Compares two generated project trees byte for byte (plan 7a: the Java byte-identity proof against main).
//
// Usage: node harness/compare-trees.mjs <dirA> <dirB>
//
// Walks both trees recursively and reports every file that exists in one tree only (removed: only in A; added: only in
// B) and every file whose bytes differ. The one tolerated difference is the catalogVersion value: the generator prints
// it in framework-builder.json ("catalogVersion": "<v>"), README.md ("catalog <v>") and the ADRs ("catalog <v>"), so in
// each tree that exact token, in those two forms only, is replaced by a placeholder before files that differ are
// compared again. The token is read from each tree's framework-builder.json (any depth; the shallowest one).
// Exit code 0 when the trees are equal up to the catalogVersion, 1 otherwise, 64 on bad usage.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Relative POSIX paths of every file under `root`, sorted. */
export function listFiles(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)).split(sep).join('/'))
    .sort();
}

/** The catalogVersion of the shallowest framework-builder.json under `root`, or undefined. */
export function catalogVersionOf(root, files = listFiles(root)) {
  const stamps = files.filter((f) => f === 'framework-builder.json' || f.endsWith('/framework-builder.json'));
  stamps.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const stamp of stamps) {
    try {
      const value = JSON.parse(readFileSync(join(root, stamp), 'utf8')).catalogVersion;
      if (typeof value === 'string' && value !== '') return value;
    } catch {
      // Not JSON: the comparison reports the file if it differs.
    }
  }
  return undefined;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` with the catalogVersion token `version` replaced in its two printed forms only. */
export function normaliseCatalogVersion(text, version) {
  if (version === undefined) return text;
  const v = escape(version);
  return text
    .replace(new RegExp(`("catalogVersion"\\s*:\\s*")${v}(")`, 'g'), '$1<catalogVersion>$2')
    .replace(new RegExp(`(\\bcatalog )${v}(?![0-9A-Za-z]|\\.[0-9])`, 'g'), '$1<catalogVersion>');
}

/** Compares the trees; returns `{ removed, added, different, catalogVersionOnly }` (relative paths). */
export function compareTrees(dirA, dirB) {
  const filesA = listFiles(dirA);
  const filesB = listFiles(dirB);
  const setA = new Set(filesA);
  const setB = new Set(filesB);
  const versionA = catalogVersionOf(dirA, filesA);
  const versionB = catalogVersionOf(dirB, filesB);
  const removed = filesA.filter((f) => !setB.has(f));
  const added = filesB.filter((f) => !setA.has(f));
  const different = [];
  const catalogVersionOnly = [];
  for (const file of filesA.filter((f) => setB.has(f))) {
    const a = readFileSync(join(dirA, file));
    const b = readFileSync(join(dirB, file));
    if (a.equals(b)) continue;
    const ta = normaliseCatalogVersion(a.toString('utf8'), versionA);
    const tb = normaliseCatalogVersion(b.toString('utf8'), versionB);
    // Both must still be valid UTF-8 round trips, so a binary file never compares equal by text.
    const textual = Buffer.from(a.toString('utf8'), 'utf8').equals(a) && Buffer.from(b.toString('utf8'), 'utf8').equals(b);
    if (textual && ta === tb) catalogVersionOnly.push(file);
    else different.push(file);
  }
  return { removed, added, different, catalogVersionOnly, versionA, versionB, files: filesA.length };
}

if (import.meta.main) {
  const [dirA, dirB, ...extra] = process.argv.slice(2);
  if (dirA === undefined || dirB === undefined || extra.length > 0) {
    process.stderr.write('Usage: node harness/compare-trees.mjs <dirA> <dirB>\n');
    process.exit(64);
  }
  for (const dir of [dirA, dirB]) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      process.stderr.write(`Not a directory: ${dir}\n`);
      process.exit(64);
    }
  }
  const r = compareTrees(dirA, dirB);
  for (const f of r.removed) process.stdout.write(`removed   ${f}\n`);
  for (const f of r.added) process.stdout.write(`added     ${f}\n`);
  for (const f of r.different) process.stdout.write(`different ${f}\n`);
  const problems = r.removed.length + r.added.length + r.different.length;
  const note = r.catalogVersionOnly.length > 0 ? `; ${r.catalogVersionOnly.length} differ only in catalogVersion (${r.versionA} → ${r.versionB})` : '';
  process.stdout.write(
    problems === 0
      ? `Identical: ${r.files} files${note}.\n`
      : `${problems} difference${problems === 1 ? '' : 's'} (${r.removed.length} removed, ${r.added.length} added, ${r.different.length} different)${note}.\n`,
  );
  process.exit(problems === 0 ? 0 : 1);
}
