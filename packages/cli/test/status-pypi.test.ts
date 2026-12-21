import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import type { CatalogFile } from '../src/freshness/targets.ts';
import type { GithubClient, GithubRepository } from '../src/metrics/github.ts';
import { checkStatus } from '../src/status/check.ts';
import { renderStatusMarkdown, statusSummary } from '../src/status/report.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNpm } from './npm-fake.ts';
import { fakePypi } from './pypi-fake.ts';

const TODAY = '2026-12-17';
const OLD = '2026-11-01';

function option(id: string, versions: string, extra = ''): CatalogFile {
  const yaml = `id: ${id}\nverifiedAt: "2026-12-01"\n${extra}versions:\n${versions}`;
  return { path: `options/${id}.yaml`, text: yaml, option: parse(yaml) as Option };
}

function github(repos: Record<string, Partial<GithubRepository>>, asked: string[] = []): GithubClient {
  return {
    async repository(name) {
      asked.push(name);
      return { fullName: name, url: `https://github.com/${name}`, stars: 1, archived: false, pushedAt: '2026-12-01', ...repos[name] };
    },
    async latestRelease() {
      return null;
    },
  };
}

const pkg = (name: string, version: string): string =>
  `  - label: current\n    version: "${version}"\n    artifacts: []\n    packages:\n      - name: ${name}\n        version: "${version}"\n`;
const noMaven = { async pom() { throw new Error('no POM expected'); } };

describe('checkStatus with PyPI projects (plan 9i, N3)', () => {
  it('reports yanked releases, PEP 792 project status, missing projects and versions, and asks PyPI, never npm', async () => {
    const files = [
      option('yanked', pkg('broken', '1.0')),
      option('archived', pkg('old-lib', '2.0.0')),
      option('quarantined', pkg('evil', '0.1.0')),
      option('gone', pkg('ghost', '1.0.0')),
      option('ver', pkg('lib', '9.9.9')),
      option('odd', pkg('odd', '1.0.0')),
      option('ok', pkg('httpx', '0.29.0'), 'sourceUrls:\n  - https://github.com/encode/httpx\n'),
    ];
    const pypi = fakePypi({
      broken: { releases: { '1.0.0': { date: OLD, yanked: 'bad wheel' } }, repo: 'b/broken' },
      'old-lib': { releases: { '2.0.0': OLD }, status: { status: 'archived', reason: 'use new-lib' } },
      evil: { releases: { '0.1.0': OLD }, status: { status: 'quarantined' } },
      lib: { releases: { '1.0.0': OLD, '9.9.9': { noFiles: true } } },
      odd: { releases: { '1.0.0': OLD }, status: { status: 'frozen' } },
      httpx: { releases: { '0.29.0': OLD }, repo: 'encode/httpx' },
    });
    const asked: string[] = [];
    const npm = fakeNpm({});
    const report = await checkStatus(
      files,
      { github: github({ 'b/broken': { archived: true } }, asked), maven: fakeClient({}), pom: noMaven, pypi, npm },
      { today: TODAY, inactiveDays: 365, packageRegistry: 'pypi' },
    );
    expect(report.packages).toEqual({
      checked: 7,
      names: 7,
      registry: 'pypi',
      findings: [
        { kind: 'package-not-found', name: 'ghost', version: '1.0.0', options: ['gone'] },
        { kind: 'version-not-found', name: 'lib', version: '9.9.9', options: ['ver'] },
        { kind: 'project-archived', name: 'old-lib', version: '2.0.0', options: ['archived'], message: 'use new-lib' },
        { kind: 'project-quarantined', name: 'evil', version: '0.1.0', options: ['quarantined'] },
        { kind: 'yanked', name: 'broken', version: '1.0', options: ['yanked'], message: 'bad wheel' },
        { kind: 'error', name: 'odd', version: '1.0.0', options: ['odd'], error: 'unknown PyPI project status "frozen"' },
      ],
    });
    expect(asked.sort()).toEqual(['b/broken', 'encode/httpx']);
    expect(report.repositories.findings).toEqual([{ kind: 'archived', repo: 'b/broken', options: ['yanked'] }]);
    expect(report.actionable).toBe(6);
    expect(statusSummary(report)).toContain(
      '; 7 PyPI project versions (1 yanked, 1 archived, 0 deprecated, 1 quarantined, 1 project not found, 1 version not found, 1 error(s))',
    );
    const md = renderStatusMarkdown(report);
    expect(md).toContain('| `broken` | 1.0 | bad wheel | yanked |');
    expect(md).toContain('| `old-lib` | 2.0.0 | archived | use new-lib | archived |');
    expect(md).toContain('- PyPI projects: 7 versions of 7 projects checked; yanked: 1;');
    expect(md).not.toContain('npm');
    expect(npm.calls).toEqual([]);
  });
});
