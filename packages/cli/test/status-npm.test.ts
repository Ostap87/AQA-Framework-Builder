import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import type { CatalogFile } from '../src/freshness/targets.ts';
import { GithubNotFoundError } from '../src/metrics/github.ts';
import type { GithubClient, GithubRepository } from '../src/metrics/github.ts';
import { checkStatus } from '../src/status/check.ts';
import { renderStatusMarkdown, statusSummary } from '../src/status/report.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNpm } from './npm-fake.ts';

const TODAY = '2026-12-14';
const OLD = '2026-11-01';

function option(id: string, versions: string, extra = ''): CatalogFile {
  const yaml = `id: ${id}\nverifiedAt: "2026-12-01"\n${extra}versions:\n${versions}`;
  return { path: `options/${id}.yaml`, text: yaml, option: parse(yaml) as Option };
}

function github(repos: Record<string, Partial<GithubRepository> | 'missing'>, asked: string[] = []): GithubClient {
  return {
    async repository(name) {
      asked.push(name);
      const entry = repos[name];
      if (entry === undefined || entry === 'missing') throw new GithubNotFoundError(name);
      return { fullName: name, url: `https://github.com/${name}`, stars: 1, archived: false, pushedAt: '2026-12-01', ...entry };
    },
    async latestRelease() {
      return null;
    },
  };
}

const pkg = (name: string, version: string): string => `  - label: current\n    version: ${version}\n    artifacts: []\n    packages:\n      - { name: "${name}", version: ${version} }\n`;
const noPoms = { async pom() { throw new Error('no POM expected'); } };

describe('checkStatus with npm packages (plan 7i2, R-T607)', () => {
  it('reports deprecated, missing and deprecated-latest packages and the GitHub repositories behind them', async () => {
    const files = [
      option('req', pkg('request', '2.88.2'), 'sourceUrls:\n  - https://www.npmjs.com/package/request\n  - https://github.com/request/request\n'),
      option('old', pkg('oldlib', '1.0.0')),
      option('gone', pkg('gone', '1.0.0')),
      option('ver', pkg('lib', '9.9.9')),
      option('ok', pkg('fine', '2.0.0'), 'githubRepo: Fine/Fine\nsourceUrls:\n  - https://github.com/orgs/fine/discussions\n'),
    ];
    const npm = fakeNpm({
      request: { versions: { '2.88.2': { date: OLD, deprecated: 'request has been deprecated', repo: 'request/request' } } },
      oldlib: { versions: { '1.0.0': { date: OLD, repo: 'old/oldlib' }, '2.0.0': { date: OLD, deprecated: 'renamed to newlib' } } },
      lib: { versions: { '1.0.0': OLD } },
      fine: { versions: { '2.0.0': { date: OLD, repo: 'fine/fine' } } },
    });
    const asked: string[] = [];
    const report = await checkStatus(
      files,
      { github: github({ 'request/request': { archived: true }, 'old/oldlib': {}, 'Fine/Fine': {} }, asked), maven: fakeClient({}), pom: noPoms, npm },
      { today: TODAY, inactiveDays: 365 },
    );
    expect(report.packages).toEqual({
      checked: 5,
      names: 5,
      findings: [
        { kind: 'package-not-found', name: 'gone', version: '1.0.0', options: ['gone'] },
        { kind: 'version-not-found', name: 'lib', version: '9.9.9', options: ['ver'] },
        { kind: 'deprecated', name: 'request', version: '2.88.2', options: ['req'], message: 'request has been deprecated' },
        { kind: 'deprecated-latest', name: 'oldlib', version: '1.0.0', options: ['old'], release: '2.0.0', message: 'renamed to newlib' },
      ],
    });
    expect(asked.sort()).toEqual(['Fine/Fine', 'old/oldlib', 'request/request']);
    expect(report.repositories).toEqual({ checked: 3, findings: [{ kind: 'archived', repo: 'request/request', options: ['req'] }] });
    expect(report.artifacts).toEqual({ checked: 0, coordinates: 0, findings: [] });
    expect(report.actionable).toBe(5);
    expect(statusSummary(report)).toContain('; 5 npm package versions (1 deprecated, 1 with a deprecated latest release, 1 package not found, 1 version not found, 0 error(s))');
    const md = renderStatusMarkdown(report);
    expect(md).toContain('| `request` | 2.88.2 | request has been deprecated | req |');
    expect(md).toContain('| `oldlib` | 1.0.0 | 2.0.0 | renamed to newlib | old |');
    expect(md).toContain('- npm packages: 5 versions of 5 packages checked; deprecated: 1;');
  });

  it('keeps the report of a catalog without packages unchanged (no npm fields, no npm calls)', async () => {
    const files = [option('maven', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: org.a, artifactId: a }\n`)];
    const npm = fakeNpm({});
    const report = await checkStatus(
      files,
      { github: github({}), maven: fakeClient({ 'org.a:a': { '1.0.0': OLD } }), pom: { async pom() { return '<project/>'; } }, npm },
      { today: TODAY, inactiveDays: 365 },
    );
    expect(report).not.toHaveProperty('packages');
    expect(npm.calls).toEqual([]);
    expect(renderStatusMarkdown(report)).not.toContain('npm');
  });
});
