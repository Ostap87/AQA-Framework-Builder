/**
 * The report-only part of `fb freshness` for a C# catalog (plan 10i), the counterpart of `python-ci.ts`: the
 * actions/setup-dotnet pins of the generated CI and of this repository's workflows against the latest GitHub release;
 * the .NET SDK image of every catalog version and the other Microsoft images of the generated projects against the tags
 * of the Microsoft container registry; and the .NET versions of the catalog against endoflife.date. Nothing is applied.
 * Images of other registries and images whose tag follows a catalog package are not checked here.
 */
import { registryText } from '../registry-text.ts';
import { staleness } from '@fb/engine';
import { fetchWithTimeout, REQUEST_TIMEOUT_MS } from '../http-timeout.ts';
import type { GithubClient } from '../metrics/github.ts';
import { ACTION_STATUS, actionPins, checkAction } from './python-ci.ts';
import type { ActionCheck, EndoflifeClient, PythonCycle } from './python-ci.ts';
import { compareVersions } from './version.ts';

export const DOTNET_ACTIONS = ['actions/setup-dotnet'];

/** Where the pins are read, relative to the repository: the C# generator, its templates and the workflows. */
export const DOTNET_PIN_SOURCES = ['packages/generator/src/csharp', 'templates/csharp', '.github/workflows'];
/** The files of `DOTNET_PIN_SOURCES` that hold pins. */
export const DOTNET_PIN_FILES = /\.(ts|ya?ml|hbs)$/;

export const MCR_URL = 'https://mcr.microsoft.com';

/** The tags of a repository of the Microsoft container registry (`dotnet/sdk`), read without an account. */
export interface ImageTagsClient {
  /** Every tag; undefined when the registry does not know the repository (404). */
  tags(repository: string): Promise<string[] | undefined>;
}

export interface HttpImageTagsClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  retries?: number;
  /** Base of the linear wait before a retry; tests pass 0. */
  retryDelayMs?: number;
  timeoutMs?: number;
}

export function httpImageTagsClient(options: HttpImageTagsClientOptions = {}): ImageTagsClient {
  const doFetch = options.fetch ?? fetch;
  const base = (options.baseUrl ?? MCR_URL).replace(/\/+$/, '');
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const headers = { accept: 'application/json', 'user-agent': 'aqa-framework-builder-freshness' };
  return {
    async tags(repository) {
      const url = `${base}/v2/${repository}/tags/list`;
      for (let attempt = 0; ; attempt++) {
        let answer: { response: Response; text?: string } | undefined;
        let failure: unknown;
        try {
          answer = await fetchWithTimeout(doFetch, url, headers, options.timeoutMs ?? REQUEST_TIMEOUT_MS, 'error');
        } catch (error) {
          failure = error;
        }
        const status = answer?.response.status;
        if ((status !== undefined && status < 500 && status !== 429) || attempt >= retries) {
          if (answer === undefined) throw new Error(`GET ${url}: ${String(failure)}`);
          if (status === 404) return undefined;
          if (!answer.response.ok) throw new Error(`GET ${url}: HTTP ${status}`);
          const { tags } = JSON.parse(answer.text ?? '') as { tags?: unknown };
          if (!Array.isArray(tags)) throw new Error(`GET ${url}: no list of tags`);
          return tags.filter((t): t is string => typeof t === 'string');
        }
        if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
      }
    },
  };
}

/** One image of the Microsoft container registry and the files that pin it. */
export interface ImagePin {
  /** `dotnet/sdk`. */
  repository: string;
  tag: string;
  files: string[];
}

export interface ImageCheck extends ImagePin {
  /**
   * `up-to-date`: the tag exists and, for a numbered tag, none is newer; `update`: a newer tag of the same form;
   * `not-found`: the registry has no such tag or repository; `error`: it did not answer; `not-checked`: no client.
   */
  status: 'up-to-date' | 'update' | 'not-found' | 'error' | 'not-checked';
  latest?: string;
  error?: string;
}

/** The literal `mcr.microsoft.com/<repository>:<tag>` pins of `files`; a tag built from an expression is no pin. */
export function imagePins(files: { path: string; text: string }[]): ImagePin[] {
  const pins = new Map<string, ImagePin>();
  for (const file of files) {
    for (const m of file.text.matchAll(/mcr\.microsoft\.com\/([a-z0-9][a-z0-9._/-]*):([A-Za-z0-9_][\w.-]*)(?![\w.-]*(?:\{\{|\$\{))/g)) {
      const key = `${m[1]}:${m[2]}`;
      const pin = pins.get(key) ?? { repository: m[1]!, tag: m[2]!, files: [] };
      if (!pin.files.includes(file.path)) pin.files.push(file.path);
      pins.set(key, pin);
    }
  }
  return [...pins.values()].map((p) => ({ ...p, files: p.files.sort() })).sort((a, b) => (`${a.repository}:${a.tag}` < `${b.repository}:${b.tag}` ? -1 : 1));
}

async function checkImage(pin: ImagePin, client: ImageTagsClient | undefined): Promise<ImageCheck> {
  if (client === undefined) return { ...pin, status: 'not-checked' };
  try {
    const tags = await client.tags(pin.repository);
    if (tags === undefined || !tags.includes(pin.tag)) return { ...pin, status: 'not-found' };
    // Only a full version (`2.16.3`) has a newer one; `10.0-noble` and `2022-latest` move by themselves.
    if (!/^\d+\.\d+\.\d+$/.test(pin.tag)) return { ...pin, status: 'up-to-date' };
    const latest = tags.filter((t) => /^\d+\.\d+\.\d+$/.test(t)).reduce((a, b) => (compareVersions(b, a) > 0 ? b : a));
    return { ...pin, status: compareVersions(latest, pin.tag) > 0 ? 'update' : 'up-to-date', latest };
  } catch (error) {
    return { ...pin, status: 'error', error: error instanceof Error ? error.message : String(error) };
  }
}

export interface DotnetVersionCheck {
  /** The whole number of the version: `10`. */
  major: number;
  inCatalog: boolean;
  releaseDate?: string;
  eolFrom?: string;
  latest?: string;
  /**
   * `supported`; `eol-soon`: end of life within 180 days; `eol`: past its end of life; `new`: a released version newer
   * than every catalog version; `unknown`: endoflife.date does not list a catalog version.
   */
  status: 'supported' | 'eol-soon' | 'eol' | 'new' | 'unknown';
}

/** The catalog's .NET versions and the released ones above them, from endoflife.date's cycles. */
export function dotnetVersionChecks(catalogMajors: number[], cycles: PythonCycle[], today: string): DotnetVersionCheck[] {
  const byMajor = new Map(cycles.filter((c) => /^\d+(?:\.0)?$/.test(c.name)).map((c) => [Number.parseInt(c.name, 10), c]));
  const majors = new Set(catalogMajors);
  for (const [major, cycle] of byMajor) {
    if (catalogMajors.length > 0 && major > Math.max(...catalogMajors) && cycle.releaseDate !== undefined && cycle.releaseDate <= today) majors.add(major);
  }
  return [...majors].sort((a, b) => a - b).map((major): DotnetVersionCheck => {
    const inCatalog = catalogMajors.includes(major);
    const cycle = byMajor.get(major);
    const base = {
      major,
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

export interface DotnetCiReport {
  actions: ActionCheck[];
  images: ImageCheck[];
  dotnetVersions: DotnetVersionCheck[];
  errors: string[];
}

export interface DotnetCiDeps {
  github?: GithubClient;
  endoflife?: EndoflifeClient;
  imageTags?: ImageTagsClient;
  /** The pin sources; none: no action and only the SDK images are checked. */
  files: { path: string; text: string }[];
  /** The SDK image of every catalog version, as the generator writes it (`mcr.microsoft.com/dotnet/sdk:10.0-noble`). */
  sdkImages: { image: string; file: string }[];
  catalogMajors: number[];
  today: string;
}

/** Checks the action pins, the images and the .NET versions; failures become findings or `errors`, never a failed run. */
export async function checkDotnetCi(deps: DotnetCiDeps): Promise<DotnetCiReport> {
  const errors: string[] = [];
  const pins = imagePins([...deps.files, ...deps.sdkImages.map((s) => ({ path: s.file, text: s.image }))]);
  const [actions, images] = await Promise.all([
    Promise.all(actionPins(deps.files, DOTNET_ACTIONS).map((pin) => checkAction(pin, deps.github))),
    Promise.all(pins.map((pin) => checkImage(pin, deps.imageTags))),
  ]);
  let dotnetVersions: DotnetVersionCheck[] = [];
  if (deps.endoflife?.dotnetCycles === undefined) errors.push('endoflife.date: not checked (no client)');
  else {
    try {
      dotnetVersions = dotnetVersionChecks(deps.catalogMajors, await deps.endoflife.dotnetCycles(), deps.today);
    } catch (error) {
      errors.push(`endoflife.date: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { actions, images, dotnetVersions, errors };
}

const IMAGE_STATUS: Record<ImageCheck['status'], string> = {
  'up-to-date': 'up to date',
  update: 'newer tag',
  'not-found': 'the registry has no such tag',
  error: 'error',
  'not-checked': 'not checked (no registry client)',
};

const VERSION_STATUS: Record<DotnetVersionCheck['status'], string> = {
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

/** The Markdown sections of the report. */
export function renderDotnetCi(report: DotnetCiReport): string[] {
  const files = (list: string[]): string => list.map((f) => `\`${f}\``).join(', ');
  return [
    '## .NET CI actions (report-only, edit by hand)',
    '',
    "The actions/setup-dotnet pins of the generated GitHub Actions workflow and of this repository's workflows: a new release needs its commit and its tag comment in every file listed.",
    '',
    ...table(
      ['Action', 'Pinned', 'Files', 'Latest release', 'Status'],
      report.actions.map((a) => [
        `\`${a.action}\``,
        a.tag === undefined ? a.ref : `${a.ref} (${a.tag})`,
        files(a.files),
        a.latestTag === undefined ? '' : `${registryText(a.latestTag)}${a.latestSha === undefined ? '' : ` (${a.latestSha})`}${a.latestPublishedAt === undefined ? '' : `, ${a.latestPublishedAt}`}`,
        a.error === undefined ? ACTION_STATUS[a.status] : `${ACTION_STATUS[a.status]}: ${registryText(a.error)}`,
      ]),
    ),
    '## Microsoft container images of the generated projects (report-only)',
    '',
    'The .NET SDK image of every catalog version and the images pinned in the templates, on mcr.microsoft.com only: images of other registries, and tags that follow a catalog package, are not checked.',
    '',
    ...table(
      ['Image', 'Tag', 'Files', 'Newest tag', 'Status'],
      report.images.map((i) => [`\`${i.repository}\``, i.tag, files(i.files), registryText(i.latest), i.error === undefined ? IMAGE_STATUS[i.status] : `${IMAGE_STATUS[i.status]}: ${registryText(i.error)}`]),
    ),
    '## .NET versions of the catalog (endoflife.date, report-only)',
    '',
    ...table(
      ['.NET', 'In the catalog', 'Released', 'End of life', 'Latest patch', 'Status'],
      report.dotnetVersions.map((v) => [String(v.major), v.inCatalog ? 'yes' : 'no', registryText(v.releaseDate), registryText(v.eolFrom), registryText(v.latest), VERSION_STATUS[v.status]]),
    ),
    ...(report.errors.length === 0 ? [] : ['Not checked this run:', '', ...report.errors.map((e) => `- ${registryText(e)}`), '']),
  ];
}
