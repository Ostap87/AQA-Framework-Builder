/**
 * The report-only part of `fb freshness` for a Python catalog (plan 9i, N3, answers 8 and 11): the GitHub Actions the
 * Python generator writes into a project's CI (`githubSetup`: astral-sh/setup-uv pinned by commit, actions/setup-python
 * by tag) and this repository's workflows pin, checked against their latest GitHub release; and the Python minors of
 * the catalog against endoflife.date. Nothing here is applied: a new action or Python line is a ruling by hand.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { staleness } from '@fb/engine';
import { fetchWithTimeout, REQUEST_TIMEOUT_MS } from '../http-timeout.ts';
import type { GithubClient } from '../metrics/github.ts';
import { comparePep440 } from './pep440.ts';

/** The actions whose pins are watched. */
export const WATCHED_ACTIONS = ['astral-sh/setup-uv', 'actions/setup-python'];

/** Where the pins are read, relative to the repository: the Python generator and the workflows. */
export const PIN_SOURCES = ['packages/generator/src/python', '.github/workflows'];

/** One pin of a watched action: `uses: <action>@<ref> # <tag>`, the same pin in every file listed. */
export interface ActionPin {
  action: string;
  ref: string;
  /** The tag of the trailing comment of a commit pin (`# v10.4.2`). */
  tag?: string;
  files: string[];
}

export interface ActionCheck extends ActionPin {
  /**
   * `up-to-date`; `update`: a newer release; `sha-mismatch`: the pinned commit is not the commit of its tag, or its tag
   * does not exist; `error`: GitHub did not answer, or a commit pin without its `# <tag>` comment; `not-checked`: no
   * GitHub client (or one that cannot resolve tags, for a commit pin).
   */
  status: 'up-to-date' | 'update' | 'sha-mismatch' | 'error' | 'not-checked';
  latestTag?: string;
  latestPublishedAt?: string;
  /** The commit of the latest tag, for a commit pin. */
  latestSha?: string;
  error?: string;
}

/** One minor of endoflife.date's Python product (or one major of its .NET product, plan 10i). */
export interface PythonCycle {
  name: string;
  releaseDate?: string;
  eolFrom?: string;
  isEol?: boolean;
  latest?: string;
}

export interface PythonMinorCheck {
  minor: string;
  inCatalog: boolean;
  releaseDate?: string;
  eolFrom?: string;
  latest?: string;
  /**
   * `supported`; `eol-soon`: end of life within 180 days; `eol`: past its end of life; `new`: a released minor newer
   * than every catalog minor; `unknown`: endoflife.date does not list a catalog minor.
   */
  status: 'supported' | 'eol-soon' | 'eol' | 'new' | 'unknown';
}

export interface PythonCiReport {
  actions: ActionCheck[];
  pythonMinors: PythonMinorCheck[];
  errors: string[];
}

export interface EndoflifeClient {
  /** The minors of Python (`GET /api/v1/products/python`). */
  pythonCycles(): Promise<PythonCycle[]>;
  /** The majors of .NET (`GET /api/v1/products/dotnet`, plan 10i). Optional: without it they are not checked. */
  dotnetCycles?(): Promise<PythonCycle[]>;
}

export const ENDOFLIFE_API = 'https://endoflife.date/api/v1';

export interface HttpEndoflifeClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  retries?: number;
  /** Base of the linear wait before a retry; tests pass 0. */
  retryDelayMs?: number;
  /** The timeout of one request (default 30 s); a timeout is retried like a network error (security review RN3-2). */
  timeoutMs?: number;
}

export function httpEndoflifeClient(options: HttpEndoflifeClientOptions = {}): EndoflifeClient {
  const doFetch = options.fetch ?? fetch;
  const base = (options.baseUrl ?? ENDOFLIFE_API).replace(/\/+$/, '');
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const headers = { accept: 'application/json', 'user-agent': 'aqa-framework-builder-freshness' };

  /** The body; retries network errors, timeouts, 5xx and 429. */
  async function get(url: string): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      let answer: { response: Response; text?: string } | undefined;
      let failure: unknown;
      try {
        answer = await fetchWithTimeout(doFetch, url, headers, timeoutMs);
      } catch (error) {
        failure = error;
      }
      const status = answer?.response.status;
      const retryable = status === undefined || status >= 500 || status === 429;
      if (!retryable || attempt >= retries) {
        if (answer === undefined) throw new Error(`GET ${url}: ${String(failure)}`);
        if (!answer.response.ok) throw new Error(`GET ${url}: HTTP ${status}`);
        return answer.text ?? '';
      }
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }

  async function cycles(product: string): Promise<PythonCycle[]> {
    const url = `${base}/products/${product}`;
    const body = JSON.parse(await get(url)) as { result?: { releases?: Record<string, unknown>[] } };
    const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
    return (body.result?.releases ?? []).map((r): PythonCycle => {
      const latest = r['latest'];
      const out: PythonCycle = { name: String(r['name']) };
      const releaseDate = str(r['releaseDate']);
      const eolFrom = str(r['eolFrom']);
      const latestName = typeof latest === 'object' && latest !== null ? str((latest as Record<string, unknown>)['name']) : undefined;
      if (releaseDate !== undefined) out.releaseDate = releaseDate;
      if (eolFrom !== undefined) out.eolFrom = eolFrom;
      if (typeof r['isEol'] === 'boolean') out.isEol = r['isEol'];
      if (latestName !== undefined) out.latest = latestName;
      return out;
    });
  }

  return { pythonCycles: () => cycles('python'), dotnetCycles: () => cycles('dotnet') };
}

/** The pins of the `watched` actions in `files` (path relative to the repository → text), merged by action and ref. */
export function actionPins(files: { path: string; text: string }[], watched: readonly string[] = WATCHED_ACTIONS): ActionPin[] {
  const pins = new Map<string, ActionPin>();
  const pattern = /uses:\s*([\w.-]+\/[\w.-]+)@([\w.-]+)(?:\s*#\s*(v?\d[\w.-]*))?/g;
  for (const file of files) {
    for (const m of file.text.matchAll(pattern)) {
      const [action, ref, tag] = [m[1]!, m[2]!, m[3]];
      if (!watched.includes(action)) continue;
      const key = `${action}@${ref}`;
      const pin = pins.get(key) ?? { action, ref, ...(tag === undefined ? {} : { tag }), files: [] };
      if (!pin.files.includes(file.path)) pin.files.push(file.path);
      pins.set(key, pin);
    }
  }
  return [...pins.values()].map((p) => ({ ...p, files: p.files.sort() })).sort((a, b) => (`${a.action}@${a.ref}` < `${b.action}@${b.ref}` ? -1 : 1));
}

/** The text files below `sources` (`PIN_SOURCES`) of the repository at `root` whose name matches `pattern`. */
export async function pinSourceFiles(root: string, sources: readonly string[] = PIN_SOURCES, pattern = /\.(ts|ya?ml)$/): Promise<{ path: string; text: string }[]> {
  const files: { path: string; text: string }[] = [];
  for (const source of sources) {
    let entries;
    try {
      entries = await readdir(join(root, ...source.split('/')), { recursive: true, withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !pattern.test(entry.name)) continue;
      const full = join(entry.parentPath, entry.name);
      files.push({ path: relative(root, full).split(sep).join('/'), text: await readFile(full, 'utf8') });
    }
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const isSha = (ref: string): boolean => /^[0-9a-f]{40}$/.test(ref);

/** A tag without its `v`, for comparing `v7.1.0` with `7.1.0`. */
const bare = (tag: string): string => tag.replace(/^v/, '');

/** One pin against the latest release of its action and the commits of its tags. */
export async function checkAction(pin: ActionPin, github: GithubClient | undefined): Promise<ActionCheck> {
  if (github === undefined) return { ...pin, status: 'not-checked' };
  try {
    const latest = await github.latestRelease(pin.action);
    if (latest === null) return { ...pin, status: 'error', error: 'no GitHub release' };
    const result: ActionCheck = { ...pin, status: 'up-to-date', latestTag: latest.tag, latestPublishedAt: latest.publishedAt };
    const pinnedTag = isSha(pin.ref) ? pin.tag : pin.ref;
    if (isSha(pin.ref)) {
      // A commit pin is checked against the commit of its own tag, the latest one or an older one (QA QN3-3), and fails
      // closed: no tag comment, a tag GitHub does not know or no tag lookup is never up to date (security review RN3-3).
      if (pin.tag === undefined) return { ...result, status: 'error', error: 'a commit pin needs its `# <tag>` comment' };
      if (github.tagCommit === undefined) return { ...result, status: 'not-checked' };
      const sha = await github.tagCommit(pin.action, latest.tag);
      if (sha !== null) result.latestSha = sha;
      const pinnedSha = bare(pin.tag) === bare(latest.tag) ? sha : await github.tagCommit(pin.action, pin.tag);
      if (pinnedSha === null) return { ...result, status: 'sha-mismatch', error: `tag ${pin.tag} not found` };
      if (pinnedSha !== pin.ref) result.status = 'sha-mismatch';
    }
    if (result.status === 'up-to-date' && (pinnedTag === undefined || comparePep440(bare(latest.tag), bare(pinnedTag)) > 0)) result.status = 'update';
    return result;
  } catch (error) {
    return { ...pin, status: 'error', error: error instanceof Error ? error.message : String(error) };
  }
}

/** The catalog minors and the released minors above them, from endoflife.date's cycles. */
export function pythonMinorChecks(catalogMinors: string[], cycles: PythonCycle[], today: string): PythonMinorCheck[] {
  const byName = new Map(cycles.map((c) => [c.name, c]));
  const highest = [...catalogMinors].sort(comparePep440).at(-1);
  const minors = new Set(catalogMinors);
  for (const c of cycles) {
    if (!/^\d+\.\d+$/.test(c.name) || highest === undefined || comparePep440(c.name, highest) <= 0) continue;
    if (c.releaseDate !== undefined && c.releaseDate <= today) minors.add(c.name);
  }
  return [...minors].sort(comparePep440).map((minor): PythonMinorCheck => {
    const inCatalog = catalogMinors.includes(minor);
    const cycle = byName.get(minor);
    const base = {
      minor,
      inCatalog,
      ...(cycle?.releaseDate === undefined ? {} : { releaseDate: cycle.releaseDate }),
      ...(cycle?.eolFrom === undefined ? {} : { eolFrom: cycle.eolFrom }),
      ...(cycle?.latest === undefined ? {} : { latest: cycle.latest }),
    };
    if (!inCatalog) return { ...base, status: 'new' };
    if (cycle === undefined) return { ...base, status: 'unknown' };
    if (cycle.isEol === true || (cycle.eolFrom !== undefined && cycle.eolFrom <= today)) return { ...base, status: 'eol' };
    if (cycle.eolFrom !== undefined && -staleness(cycle.eolFrom, today).ageDays <= 180) return { ...base, status: 'eol-soon' };
    return { ...base, status: 'supported' };
  });
}

export interface PythonCiDeps {
  github?: GithubClient;
  endoflife?: EndoflifeClient;
  /** The pin sources (`pinSourceFiles`); none: no action is checked. */
  files: { path: string; text: string }[];
  catalogMinors: string[];
  today: string;
}

/** Checks the action pins and the Python minors; failures become `errors`, never a failed run. */
export async function checkPythonCi(deps: PythonCiDeps): Promise<PythonCiReport> {
  const errors: string[] = [];
  const actions = await Promise.all(actionPins(deps.files).map((pin) => checkAction(pin, deps.github)));
  let cycles: PythonCycle[] = [];
  if (deps.endoflife === undefined) errors.push('endoflife.date: not checked (no client)');
  else {
    try {
      cycles = await deps.endoflife.pythonCycles();
    } catch (error) {
      errors.push(`endoflife.date: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const pythonMinors = deps.endoflife === undefined || errors.length > 0 ? [] : pythonMinorChecks(deps.catalogMinors, cycles, deps.today);
  return { actions, pythonMinors, errors };
}

export const ACTION_STATUS: Record<ActionCheck['status'], string> = {
  'up-to-date': 'up to date',
  update: 'newer release',
  'sha-mismatch': 'pinned commit is not the commit of its tag',
  error: 'error',
  'not-checked': 'not checked (no GitHub client)',
};

const MINOR_STATUS: Record<PythonMinorCheck['status'], string> = {
  supported: 'supported',
  'eol-soon': 'end of life within 180 days',
  eol: 'past its end of life',
  new: 'released, not in the catalog',
  unknown: 'not listed by endoflife.date',
};

const cell = (text: string): string => text.replace(/\|/g, '\\|');

function table(header: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ['None.', ''];
  return [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''];
}

/** The Markdown section of the report. */
export function renderPythonCi(report: PythonCiReport): string[] {
  return [
    '## Python CI actions (report-only, edit by hand)',
    '',
    'The GitHub Actions the Python generator writes into a project (`githubSetup` in `packages/generator/src/python/package-manager.ts`) ' +
      "and this repository's workflows pin. setup-uv has no major-version tag and is pinned by the commit of its tag: a new release needs the new commit in every file listed.",
    '',
    ...table(
      ['Action', 'Pinned', 'Files', 'Latest release', 'Status'],
      report.actions.map((a) => [
        `\`${a.action}\``,
        a.tag === undefined ? a.ref : `${a.ref} (${a.tag})`,
        a.files.map((f) => `\`${f}\``).join(', '),
        a.latestTag === undefined ? '' : `${a.latestTag}${a.latestSha === undefined ? '' : ` (${a.latestSha})`}${a.latestPublishedAt === undefined ? '' : `, ${a.latestPublishedAt}`}`,
        a.error === undefined ? ACTION_STATUS[a.status] : `${ACTION_STATUS[a.status]}: ${a.error}`,
      ]),
    ),
    '## Python versions of the catalog (endoflife.date, report-only)',
    '',
    ...table(
      ['Python', 'In the catalog', 'Released', 'End of life', 'Latest patch', 'Status'],
      report.pythonMinors.map((m) => [m.minor, m.inCatalog ? 'yes' : 'no', m.releaseDate ?? '', m.eolFrom ?? '', m.latest ?? '', MINOR_STATUS[m.status]]),
    ),
    ...(report.errors.length === 0 ? [] : ['Not checked this run:', '', ...report.errors.map((e) => `- ${e}`), '']),
  ];
}
