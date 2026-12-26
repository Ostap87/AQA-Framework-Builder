import { describe, expect, it } from 'vitest';
import { checkDotnetCi, DOTNET_PIN_FILES, DOTNET_PIN_SOURCES, dotnetVersionChecks, httpImageTagsClient, imagePins, renderDotnetCi } from '../src/freshness/dotnet-ci.ts';
import { httpEndoflifeClient, pinSourceFiles } from '../src/freshness/python-ci.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { join } from 'node:path';

const TODAY = '2026-12-26';
const SHA = '0f4a354dd5547a28c70b7853dbd95d5b67886e73';
const NEXT = 'f'.repeat(40);
const github: GithubClient = {
  async repository() {
    throw new Error('not used');
  },
  async latestRelease() {
    return { tag: 'v6.2.0', publishedAt: '2026-12-01' };
  },
  async tagCommit(_name, tag) {
    return tag === 'v6.2.0' ? NEXT : SHA;
  },
};
const FILES = [
  {
    path: 'templates/csharp/ci/tests.yml.hbs',
    text: `      - uses: actions/setup-dotnet@${SHA} # v6.1.0\n      - uses: actions/checkout@v9\n    image: mcr.microsoft.com/playwright:v{{cs.playwrightVersion}}-noble\n`,
  },
  { path: 'templates/csharp/x.cs.hbs', text: 'Image = "mcr.microsoft.com/iotedge/opc-plc:2.16.3";\nOther = "rustfs/rustfs:1.0.7";' },
  { path: 'packages/generator/src/csharp/generate-cs.ts', text: "tag: 'mcr.microsoft.com/mssql/server:2022-latest',\n`mcr.microsoft.com/dotnet/sdk:${v}.0-${distro}`; `mcr.microsoft.com/dotnet/sdk:10.0-${distro}`" },
];

describe('the .NET CI pins, images and versions (plan 10i, report-only)', () => {
  it('collects only literal tags of the Microsoft registry', () => {
    expect(imagePins(FILES).map((p) => `${p.repository}:${p.tag}`)).toEqual(['iotedge/opc-plc:2.16.3', 'mssql/server:2022-latest']);
  });

  it('reports a newer setup-dotnet, a newer or missing image and the .NET versions', async () => {
    const tags: Record<string, string[]> = {
      'iotedge/opc-plc': ['2.16.3', '2.9.0', '2.17.1', '3.0.0-preview', 'latest'],
      'mssql/server': ['2022-latest', '2025-latest'],
      'dotnet/sdk': ['10.0', '10.0-noble'],
    };
    const report = await checkDotnetCi({
      github,
      endoflife: {
        pythonCycles: async () => {
          throw new Error('not used');
        },
        dotnetCycles: async () => [
          { name: '12', releaseDate: '2027-11-09' },
          { name: '11', releaseDate: '2026-11-10', eolFrom: '2028-11-14', latest: '11.0.1' },
          { name: '10', releaseDate: '2025-11-11', eolFrom: '2028-11-14', latest: '10.0.11' },
        ],
      },
      imageTags: { tags: async (repository) => tags[repository] },
      files: FILES,
      sdkImages: [
        { image: 'mcr.microsoft.com/dotnet/sdk:10.0-noble', file: 'g.ts' },
        { image: 'mcr.microsoft.com/dotnet/sdk:11.0-resolute', file: 'g.ts' },
      ],
      catalogMajors: [10],
      today: TODAY,
    });
    expect(report.actions).toEqual([
      { action: 'actions/setup-dotnet', ref: SHA, tag: 'v6.1.0', files: ['templates/csharp/ci/tests.yml.hbs'], status: 'update', latestTag: 'v6.2.0', latestPublishedAt: '2026-12-01', latestSha: NEXT },
    ]);
    expect(report.images.map((i) => [`${i.repository}:${i.tag}`, i.status, i.latest])).toEqual([
      ['dotnet/sdk:10.0-noble', 'up-to-date', undefined],
      ['dotnet/sdk:11.0-resolute', 'not-found', undefined],
      ['iotedge/opc-plc:2.16.3', 'update', '2.17.1'],
      ['mssql/server:2022-latest', 'up-to-date', undefined],
    ]);
    expect(report.dotnetVersions.map((v) => [v.major, v.status])).toEqual([[10, 'supported'], [11, 'new']]);
    expect(report.errors).toEqual([]);
    const text = renderDotnetCi(report).join('\n');
    expect(text).toContain('## .NET CI actions (report-only, edit by hand)');
    expect(text).toContain('| `iotedge/opc-plc` | 2.16.3 | `templates/csharp/x.cs.hbs` | 2.17.1 | newer tag |');
    expect(text).toContain('| 11 | no | 2026-11-10 | 2028-11-14 | 11.0.1 | released, not in the catalog |');
  });

  it('turns every failure into a finding, never into a failed run', async () => {
    const down = async (): Promise<never> => {
      throw new Error('HTTP 503');
    };
    const report = await checkDotnetCi({
      github: { ...github, latestRelease: down },
      endoflife: { pythonCycles: down, dotnetCycles: down },
      imageTags: { tags: down },
      files: FILES,
      sdkImages: [],
      catalogMajors: [10],
      today: TODAY,
    });
    expect(report.actions.map((a) => a.status)).toEqual(['error']);
    expect(report.images.map((i) => i.status)).toEqual(['error', 'error']);
    expect(report.errors).toEqual(['endoflife.date: HTTP 503']);
    expect((await checkDotnetCi({ files: FILES, sdkImages: [], catalogMajors: [10], today: TODAY })).errors).toEqual(['endoflife.date: not checked (no client)']);
  });

  it('names a catalog version near or past its end of life', () => {
    const cycle = (name: string, eolFrom: string) => ({ name, releaseDate: '2024-11-12', eolFrom });
    expect(dotnetVersionChecks([8, 9, 10, 13], [cycle('8', '2026-11-10'), cycle('9', '2027-03-01'), cycle('10', '2028-11-14')], TODAY).map((v) => v.status)).toEqual(['eol', 'eol-soon', 'supported', 'unknown']);
  });

  it('reads the tags of the registry and the .NET cycles over HTTP, without following a redirect', async () => {
    const calls: { url: string; redirect: string | undefined }[] = [];
    const answers: Response[] = [new Response(null, { status: 503 }), new Response(JSON.stringify({ name: 'dotnet/sdk', tags: ['10.0'] })), new Response(null, { status: 404 })];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), redirect: init?.redirect });
      return answers.shift()!;
    }) as typeof fetch;
    const client = httpImageTagsClient({ fetch: fetchImpl, retryDelayMs: 0 });
    expect(await client.tags('dotnet/sdk')).toEqual(['10.0']);
    expect(await client.tags('no/such')).toBeUndefined();
    expect(calls[0]).toEqual({ url: 'https://mcr.microsoft.com/v2/dotnet/sdk/tags/list', redirect: 'error' });
    const eol = httpEndoflifeClient({
      fetch: (async (url: string | URL) => {
        expect(String(url)).toBe('https://endoflife.date/api/v1/products/dotnet');
        return new Response(JSON.stringify({ result: { releases: [{ name: '10', releaseDate: '2025-11-11', eolFrom: '2028-11-14', isEol: false, latest: { name: '10.0.11' } }] } }));
      }) as typeof fetch,
    });
    expect(await eol.dotnetCycles!()).toEqual([{ name: '10', releaseDate: '2025-11-11', eolFrom: '2028-11-14', isEol: false, latest: '10.0.11' }]);
  });

  it('finds the pins of the generated workflow and of the repository', async () => {
    const files = await pinSourceFiles(join(import.meta.dirname, '..', '..', '..'), DOTNET_PIN_SOURCES, DOTNET_PIN_FILES);
    const { actions, images } = await checkDotnetCi({ files, sdkImages: [], catalogMajors: [], today: TODAY });
    // One pin everywhere: a workflow that lags behind the generated CI would be a second row.
    expect(actions).toHaveLength(1);
    expect(actions[0]!.files).toEqual(expect.arrayContaining(['.github/workflows/ci.yml', 'templates/csharp/ci-github-actions/.github/workflows/tests.yml.hbs']));
    expect(images.length).toBeGreaterThan(2);
  });
});
