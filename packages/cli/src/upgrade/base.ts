import { compareCatalogVersions } from '@fb/engine';
import { equivalentContent, STAMP_PATH } from '@fb/generator';
import type { FileContent, FileTree } from '@fb/generator';
import { generateAtCommit, git } from './git-source.ts';

/** At most this many old commits are regenerated when looking for the original generation. */
export const MAX_GIT_CANDIDATES = 6;

/** Which generation is BASE, so an interrupted upgrade can rebuild the same one (plan z2b). */
export type BaseIdentity = { kind: 'none'; reason?: string } | { kind: 'current' } | { kind: 'commit'; commit: string };

export interface BaseCandidate {
  /** For the report, e.g. "the current generator" or "git commit 0bd43e5 (Plan 6a…)". */
  label: string;
  identity: BaseIdentity;
  generate: () => Promise<FileTree>;
}

export interface BaseResult {
  tree: FileTree | null;
  source: string | null;
  identity: BaseIdentity;
  /** Why there is no BASE (two-way mode). */
  reason?: string;
  /** Candidates tried and why each one was not taken, for the report. */
  notes: string[];
}

/**
 * Picks the original generation among `candidates`: a candidate counts only when its framework-builder.json equals the
 * one on disk; the one with the most files equal to disk wins (the first on a tie); one with every file equal ends
 * the search.
 */
export async function chooseBase(
  candidates: Iterable<BaseCandidate> | AsyncIterable<BaseCandidate>,
  ours: (path: string) => Promise<FileContent | undefined>,
): Promise<BaseResult> {
  const stamp = await ours(STAMP_PATH);
  if (stamp === undefined) return noBase(`${STAMP_PATH} is missing`);
  const notes: string[] = [];
  let best: { tree: FileTree; candidate: BaseCandidate; score: number } | undefined;
  let tried = 0;
  for await (const candidate of candidates) {
    tried++;
    let tree: FileTree;
    try {
      tree = await candidate.generate();
    } catch (error) {
      notes.push(`${candidate.label}: could not generate (${firstLine(error)})`);
      continue;
    }
    const regenerated = tree.get(STAMP_PATH);
    if (regenerated === undefined || !equivalentContent(regenerated.content, stamp)) {
      notes.push(`${candidate.label}: its ${STAMP_PATH} differs from yours, not the original generation`);
      continue;
    }
    let score = 0;
    for (const [path, file] of tree) {
      if (path === STAMP_PATH) continue;
      const disk = await ours(path);
      if (disk !== undefined && equivalentContent(file.content, disk)) score++;
    }
    if (best === undefined || score > best.score) best = { tree, candidate, score };
    if (score === tree.size - 1) break;
  }
  if (best === undefined) {
    return noBase(tried ? 'no candidate reproduced your framework-builder.json' : 'no candidate found', notes);
  }
  return { tree: best.tree, source: best.candidate.label, identity: best.candidate.identity, notes };
}

export function noBase(reason: string | undefined, notes: string[] = []): BaseResult {
  const why = reason === undefined ? {} : { reason };
  return { tree: null, source: null, identity: { kind: 'none', ...why }, ...why, notes };
}

function firstLine(error: unknown): string {
  const text = String((error as { stderr?: string }).stderr || (error as Error).message || error).trim();
  const lines = text.split(/\r?\n/).filter(Boolean);
  return lines.find((l) => /error/i.test(l)) ?? lines[0] ?? 'unknown error';
}

/** Whether `repoRoot` is the top of a git work tree. */
export async function isGitRoot(repoRoot: string): Promise<boolean> {
  try {
    const top = await git(repoRoot, ['rev-parse', '--show-toplevel']);
    const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
    return norm(top) === norm(repoRoot);
  } catch {
    return false;
  }
}

async function catalogVersionAt(repoRoot: string, commit: string, language: string): Promise<string | undefined> {
  try {
    const json = JSON.parse(await git(repoRoot, ['show', `${commit}:catalog/${language}/catalog.json`])) as {
      catalogVersion?: unknown;
    };
    return typeof json.catalogVersion === 'string' ? json.catalogVersion : undefined;
  } catch {
    return undefined;
  }
}

/**
 * First-parent commits of HEAD whose `catalog/<language>/catalog.json` has `catalogVersion`, newest first, one per
 * distinct state of the generator, catalog and templates, at most `limit`.
 */
export async function commitsWithCatalogVersion(
  repoRoot: string,
  language: string,
  catalogVersion: string,
  limit = MAX_GIT_CANDIDATES,
  exclude: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  const history = (await git(repoRoot, ['rev-list', '--first-parent', 'HEAD'])).split('\n').filter(Boolean);
  const changes = (await git(repoRoot, ['log', '--first-parent', '--format=%H', '--', `catalog/${language}/catalog.json`]))
    .split('\n')
    .filter(Boolean);
  const position = new Map(history.map((c, i) => [c, i]));
  const changeAt = changes.filter((c) => position.has(c)).map((c) => ({ commit: c, index: position.get(c)! }));
  const versions = new Map<string, string | undefined>();
  const out: string[] = [];
  const seen = new Set<string>();
  let j = 0;
  for (let i = 0; i < history.length && out.length < limit; i++) {
    while (j < changeAt.length && changeAt[j]!.index < i) j++;
    const governing = changeAt[j];
    if (governing === undefined) break;
    if (!versions.has(governing.commit)) versions.set(governing.commit, await catalogVersionAt(repoRoot, governing.commit, language));
    const version = versions.get(governing.commit);
    if (version === undefined) break;
    if (version !== catalogVersion) {
      if (compareCatalogVersions(version, catalogVersion) < 0) break;
      continue;
    }
    const commit = history[i]!;
    let key: string;
    try {
      key = await generationKey(repoRoot, commit, language);
    } catch {
      continue;
    }
    if (seen.has(key) || exclude.has(key)) {
      seen.add(key);
      continue;
    }
    seen.add(key);
    out.push(commit);
  }
  return out;
}

/** Whether the search could have found `commit` for `catalogVersion`: in HEAD's first-parent history, with that version. */
export async function isSearchable(repoRoot: string, language: string, commit: string, catalogVersion: string | undefined): Promise<boolean> {
  if (catalogVersion === undefined || !(await isGitRoot(repoRoot))) return false;
  const history = (await git(repoRoot, ['rev-list', '--first-parent', 'HEAD'])).split('\n');
  return history.includes(commit) && (await catalogVersionAt(repoRoot, commit, language)) === catalogVersion;
}

/** The git paths whose content decides what `fb generate` produces (the CLI only reads and writes files). */
export function generationInputs(language: string): string[] {
  return ['packages/engine/src', 'packages/generator/src', `catalog/${language}`, `templates/${language}`];
}

/** fb upgrade's own code and the generator's re-export index: they do not change what is generated. */
const NOT_GENERATION = ['packages/generator/src/upgrade/', 'packages/generator/src/index.ts'];
const isGenerationFile = (path: string) => !NOT_GENERATION.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

/** Identifies the generator, catalog and templates of `commit`: commits with the same key generate the same files. */
export async function generationKey(repoRoot: string, commit: string, language: string): Promise<string> {
  const listing = await git(repoRoot, ['ls-tree', '-r', '--full-tree', commit, '--', ...generationInputs(language)]);
  const lines = listing.split('\n').filter((line) => line && isGenerationFile(line.slice(line.indexOf('\t') + 1)));
  if (!lines.length) throw new Error(`git commit ${commit} has no generator.`);
  return lines.join('\n');
}

/** The key of the generator running in this process when it is HEAD's without local changes, else undefined. */
export async function workingTreeGenerationKey(repoRoot: string, language: string): Promise<string | undefined> {
  try {
    const status = await git(repoRoot, ['status', '--porcelain', '--untracked-files=all', '--', ...generationInputs(language)]);
    const dirty = status
      .split('\n')
      .map((line) => line.trim().replace(/^\S+\s+/, '').replace(/^.* -> /, '').replace(/^"|"$/g, ''))
      .filter((path) => path && isGenerationFile(path));
    return dirty.length ? undefined : await generationKey(repoRoot, 'HEAD', language);
  } catch {
    return undefined;
  }
}

/** "git commit 0bd43e5 (Plan 6a: …)". */
export async function describeCommit(repoRoot: string, commit: string): Promise<string> {
  try {
    return `git commit ${await git(repoRoot, ['log', '-1', '--format=%h (%s)', commit])}`;
  } catch {
    return `git commit ${commit.slice(0, 7)}`;
  }
}

export interface GitCandidateOptions {
  repoRoot: string;
  language: string;
  stampSelection: unknown;
}

export function gitCandidate(options: GitCandidateOptions, commit: string, label: string): BaseCandidate {
  return { label, identity: { kind: 'commit', commit }, generate: () => generateAtCommit(options.repoRoot, commit, options.language, options.stampSelection) };
}
