import { isScalar, parse, parseDocument } from 'yaml';
import type { Option } from '@fb/engine';
import type { FreshnessReport } from './check.ts';
import type { CatalogFile } from './targets.ts';

/** Set the scalar at `path` to `value`. */
export interface ScalarEdit {
  path: (string | number)[];
  value: string;
}

/** Something a reviewer of a bump should look at by hand (R-P9). */
export interface ReviewNote {
  optionId: string;
  file?: string;
  line?: number;
  message: string;
}

interface Located extends ScalarEdit {
  start: number;
  end: number;
}

function locate(text: string, edits: ScalarEdit[]): Located[] {
  const doc = parseDocument(text);
  return edits.map((edit) => {
    const node = doc.getIn(edit.path, true);
    if (!isScalar(node) || node.range === undefined || node.range === null) {
      throw new Error(`No scalar at ${edit.path.join('.')}.`);
    }
    return { ...edit, start: node.range[0], end: node.range[1] };
  });
}

/**
 * Replaces the version scalars in place (R-P9): only the bytes of each scalar change, its quoting style is kept, so
 * comments, folded text and key order stay as they were. Throws when a path has no scalar or the result does not
 * read back as the requested values.
 */
export function applyEdits(text: string, edits: ScalarEdit[]): string {
  const located = locate(text, edits).sort((a, b) => b.start - a.start);
  let out = text;
  for (const edit of located) {
    const quote = out[edit.start];
    const plainOk = typeof parse(edit.value) === 'string';
    const value =
      quote === "'"
        ? `'${edit.value.replace(/'/g, "''")}'`
        : quote === '"' || !plainOk
          ? `"${edit.value.replace(/["\\]/g, '\\$&')}"`
          : edit.value;
    out = out.slice(0, edit.start) + value + out.slice(edit.end);
  }
  const doc = parseDocument(out);
  for (const edit of edits) {
    const read = doc.getIn(edit.path);
    if (String(read) !== edit.value || typeof read !== 'string') {
      throw new Error(`Editing ${edit.path.join('.')} to ${edit.value} does not read back as that string.`);
    }
  }
  return out;
}

/** `2026.12.10` → `2026.12.11`: the catalog version is a counter (R-P9). */
export function nextCatalogVersion(version: string): string {
  const m = /^(.*?)(\d+)$/.exec(version);
  if (m === null) throw new Error(`catalogVersion "${version}" does not end with a number.`);
  return `${m[1]}${Number(m[2]) + 1}`;
}

/** Rewrites the `catalogVersion` value of `catalog.json` text, keeping the rest of the file. */
export function setCatalogVersion(catalogJson: string, version: string): string {
  const pattern = /("catalogVersion"\s*:\s*")[^"]*(")/;
  if (!pattern.test(catalogJson)) throw new Error('catalog.json has no "catalogVersion" string.');
  return catalogJson.replace(pattern, `$1${version}$2`);
}

/** The edits `--apply` makes per option file: every target of every `bump` group, plus `verifiedAt` (R-P10). */
export function plannedEdits(report: FreshnessReport): Map<string, ScalarEdit[]> {
  const byFile = new Map<string, ScalarEdit[]>();
  for (const group of report.groups) {
    if (group.status !== 'bump' || group.proposed === undefined) continue;
    for (const target of group.targets) {
      byFile.set(target.file, [...(byFile.get(target.file) ?? []), { path: target.path, value: `${target.prefix ?? ''}${group.proposed}` }]);
    }
  }
  for (const edits of byFile.values()) edits.push({ path: ['verifiedAt'], value: report.today });
  return byFile;
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * Mentions of a bumped version that `--apply` does not rewrite (prose, comments, `sourceUrls`), and variants
 * without artifacts that show the old version (R-P9).
 */
export function reviewNotes(files: CatalogFile[], report: FreshnessReport): ReviewNote[] {
  const notes: ReviewNote[] = [];
  const planned = plannedEdits(report);
  const bumps = report.groups.filter((g) => g.status === 'bump' && g.proposed !== undefined);
  for (const file of files) {
    const edits = planned.get(file.path);
    if (edits === undefined) continue;
    const located = locate(file.text, edits);
    const olds = new Set(bumps.filter((g) => g.targets.some((t) => t.file === file.path)).map((g) => g.version));
    for (const old of olds) {
      const escaped = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const m of file.text.matchAll(new RegExp(`(?<![\\w.-])${escaped}(?![\\w]|\\.\\d)`, 'g'))) {
        const offset = m.index;
        if (located.some((e) => offset >= e.start && offset < e.end)) continue;
        const line = lineAt(file.text, offset);
        const content = file.text.split('\n')[line - 1]!.trim();
        notes.push({ optionId: file.option.id, file: file.path, line, message: `still mentions ${old}: ${content}` });
      }
    }
  }
  for (const u of report.unchecked) {
    const group = bumps.find((g) => g.version === u.version);
    if (group === undefined) continue;
    notes.push({
      optionId: u.optionId,
      message: `variant ${u.variantLabel} shows ${u.version} without ${group.registry === undefined ? 'artifacts' : 'packages'}; ${group.coordinates[0]} moves to ${group.proposed}`,
    });
  }
  const key = (n: ReviewNote): string => `${n.file ?? ''}\u0000${n.optionId}\u0000${String(n.line ?? 0).padStart(6, '0')}\u0000${n.message}`;
  return notes.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** A text file of the language's templates, its path relative to the repository (`templates/typescript/...`). */
export interface TemplateFile {
  path: string;
  text: string;
}

/**
 * The word a template line must also hold to count as a mention of an npm package's version (plan 7i2, R-T606): the
 * scope of a scoped name (`@playwright/test` → `playwright`, as in the Playwright Docker image tag), else the name.
 */
export function packageKeyword(name: string): string {
  const scoped = /^@([^/]+)\//.exec(name);
  return (scoped === null ? name : scoped[1]!).toLowerCase();
}

/**
 * Template lines that mention the old version of a bumped npm, PyPI or NuGet package (plans 7i2, R-T606, 9i and 10i): a version
 * written outside the catalog (a Docker image tag, a CI cache key) that `--apply` does not rewrite. Only package groups
 * (npm, PyPI, NuGet) are matched.
 */
export function templateNotes(templates: TemplateFile[], report: FreshnessReport): ReviewNote[] {
  const notes: ReviewNote[] = [];
  for (const group of report.groups) {
    if (group.registry === undefined || group.status !== 'bump' || group.proposed === undefined) continue;
    const escaped = group.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // A `v` may precede the version, as in a Docker image tag (`playwright:v1.65.2-noble`).
    const version = new RegExp(`(?<![\\w.-])v?${escaped}(?![\\w]|\\.\\d)`);
    const keywords = group.coordinates.map(packageKeyword);
    const optionId = [...new Set(group.targets.map((t) => t.optionId))].sort().join(', ');
    for (const file of templates) {
      file.text.split('\n').forEach((content, i) => {
        if (!version.test(content) || !keywords.some((k) => content.toLowerCase().includes(k))) return;
        notes.push({ optionId, file: file.path, line: i + 1, message: `still mentions ${group.version} (now ${group.proposed}): ${content.trim()}` });
      });
    }
  }
  return notes;
}

export interface AppliedFile {
  path: string;
  text: string;
  option: Option;
}

/** The option files `--apply` rewrites, with their new text and parsed value. */
export function applyReport(files: CatalogFile[], report: FreshnessReport): AppliedFile[] {
  const planned = plannedEdits(report);
  const changed: AppliedFile[] = [];
  for (const file of files) {
    const edits = planned.get(file.path);
    if (edits === undefined) continue;
    const text = applyEdits(file.text, edits);
    changed.push({ path: file.path, text, option: parseDocument(text).toJS() as Option });
  }
  return changed;
}
