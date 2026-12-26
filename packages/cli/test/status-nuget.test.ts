import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import type { CatalogFile } from '../src/freshness/targets.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { checkStatus } from '../src/status/check.ts';
import { renderStatusMarkdown, statusSummary } from '../src/status/report.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNuget } from './nuget-fake.ts';

const OLD = '2026-11-01';

function pkg(id: string, version: string, sourceUrls = ''): CatalogFile {
  const text = `id: ${id.toLowerCase()}\nstep: x\nverifiedAt: "2026-12-01"\n${sourceUrls}versions:\n  - label: current\n    version: ${version}\n    nuget:\n      - id: ${id}\n        version: ${version}\n`;
  return { path: `options/${id}.yaml`, text, option: parse(text) as Option };
}

const github: GithubClient = {
  async repository(name) {
    return { fullName: name, url: `https://github.com/${name}`, stars: 1, archived: name === 'acme/fine', pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return null;
  },
};
const maven = { ...fakeClient({}), pom: async () => undefined };

describe('fb status for NuGet packages (plan 10i)', () => {
  it('reports deprecated, unlisted and missing versions and the repositories of the packages', async () => {
    const nuget = fakeNuget({
      Fine: { releases: { '1.0.0': OLD }, repo: 'acme/fine' },
      Old: { releases: { '1.0.0': { date: OLD, deprecated: { reasons: ['Legacy'], message: 'no longer maintained', alternate: 'New.Lib' } }, '1.1.0': { date: OLD, deprecated: { reasons: ['Legacy'] } } } },
      Hidden: { releases: { '1.0.0': { date: OLD, unlisted: true } } },
      NewestGone: { releases: { '1.0.0': OLD, '2.0.0': { date: OLD, deprecated: { reasons: ['Other'], message: 'renamed' } }, '3.0.0-beta': OLD } },
      Moved: { releases: { '2.0.0': OLD } },
      Down: new Error('HTTP 503'),
    });
    const files = [
      pkg('Fine', '1.0.0'),
      pkg('Old', '1.0.0'),
      pkg('Hidden', '1.0.0'),
      pkg('NewestGone', '1.0.0'),
      pkg('Moved', '1.0.0', 'sourceUrls:\n  - https://github.com/acme/moved/releases\n'),
      pkg('Ghost', '1.0.0'),
      pkg('Down', '1.0.0'),
    ];
    const report = await checkStatus(files, { github, maven, pom: maven, nuget }, { today: '2026-12-26', inactiveDays: 365, packageRegistry: 'nuget' });
    expect(report.packages).toMatchObject({ checked: 7, names: 7, registry: 'nuget' });
    expect(report.packages!.findings.map((f) => [f.kind, f.name, f.message ?? f.error ?? ''])).toEqual([
      ['package-not-found', 'Ghost', ''],
      ['version-not-found', 'Moved', ''],
      ['unlisted', 'Hidden', ''],
      ['deprecated', 'Old', 'Legacy; no longer maintained; use New.Lib'],
      ['deprecated-latest', 'NewestGone', 'Other; renamed'],
      ['error', 'Down', 'HTTP 503'],
    ]);
    expect(report.repositories).toMatchObject({ checked: 2, findings: [{ kind: 'archived', repo: 'acme/fine', options: ['fine'] }] });
    expect(report.artifacts.checked).toBe(0);
    expect(report.actionable).toBe(6);
    expect(statusSummary(report)).toContain(
      '7 NuGet package versions (1 deprecated, 1 with a deprecated newest release, 1 unlisted, 1 package not found, 1 version not found, 1 error(s))',
    );
    const markdown = renderStatusMarkdown(report);
    expect(markdown).toContain('| `Hidden` | 1.0.0 | unlisted | hidden |');
    expect(markdown).toContain('| `Old` | 1.0.0 | Legacy; no longer maintained; use New.Lib | old |');
    expect(markdown).toContain('| `NewestGone` | 1.0.0 | 2.0.0 | Other; renamed | newestgone |');
    expect(markdown).not.toMatch(/npm|PyPI/);
  });
});
