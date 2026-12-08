import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import type { PomClient } from '../src/freshness/maven.ts';
import type { CatalogFile } from '../src/freshness/targets.ts';
import { GithubNotFoundError } from '../src/metrics/github.ts';
import type { GithubClient, GithubRepository } from '../src/metrics/github.ts';
import { checkStatus } from '../src/status/check.ts';
import { renderStatusMarkdown, statusSummary } from '../src/status/report.ts';
import { fakeClient } from './freshness-fake.ts';

const TODAY = '2026-12-07';

function option(id: string, githubRepo: string | undefined, versions = ''): CatalogFile {
  const yaml = `id: ${id}\nverifiedAt: "2026-12-01"\n${githubRepo === undefined ? '' : `githubRepo: ${githubRepo}\n`}${versions === '' ? '' : `versions:\n${versions}`}`;
  return { path: `options/${id}.yaml`, text: yaml, option: parse(yaml) as Option };
}

function github(repos: Record<string, Partial<GithubRepository> | Error | 'missing'>): GithubClient {
  return {
    async repository(name) {
      const entry = repos[name];
      if (entry === undefined || entry === 'missing') throw new GithubNotFoundError(name);
      if (entry instanceof Error) throw entry;
      return { fullName: name, url: `https://github.com/${name}`, stars: 1, archived: false, pushedAt: '2026-12-01', ...entry };
    },
    async latestRelease() {
      return null;
    },
  };
}

const RELOCATED = (to: string, message?: string): string =>
  `<project><distributionManagement><relocation><artifactId>${to}</artifactId>${message === undefined ? '' : `<message>${message}</message>`}</relocation></distributionManagement></project>`;

function poms(map: Record<string, string | undefined | Error>): PomClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async pom(g, a, v) {
      const key = `${g}:${a}:${v}`;
      calls.push(key);
      const entry = key in map ? map[key] : '<project/>';
      if (entry instanceof Error) throw entry;
      return entry;
    },
  };
}

describe('checkStatus: GitHub repositories', () => {
  it('reports archived, disabled, not found, renamed, inactive and errors with the options that name the repository', async () => {
    const files = [
      option('b', 'o/archived'),
      option('a', 'o/archived'),
      option('c', 'o/disabled'),
      option('d', 'o/gone'),
      option('e', 'o/old-name'),
      option('f', 'O/Case'),
      option('g', 'o/quiet'),
      option('h', 'o/edge'),
      option('i', 'o/limited'),
      option('j', undefined),
    ];
    const report = await checkStatus(
      files,
      {
        github: github({
          'o/archived': { archived: true, pushedAt: '2020-01-01' },
          'o/disabled': { disabled: true },
          'o/old-name': { fullName: 'o/new-name' },
          'O/Case': { fullName: 'o/case' },
          'o/quiet': { pushedAt: '2025-12-07' },
          'o/edge': { pushedAt: '2025-12-08' },
          'o/limited': new Error('HTTP 403'),
        }),
        maven: fakeClient({}),
        pom: poms({}),
      },
      { today: TODAY, inactiveDays: 365 },
    );
    expect(report.repositories.checked).toBe(8);
    expect(report.repositories.findings).toEqual([
      { kind: 'archived', repo: 'o/archived', options: ['a', 'b'] },
      { kind: 'disabled', repo: 'o/disabled', options: ['c'] },
      { kind: 'not-found', repo: 'o/gone', options: ['d'] },
      { kind: 'renamed', repo: 'o/old-name', options: ['e'], renamedTo: 'o/new-name' },
      { kind: 'inactive', repo: 'o/quiet', options: ['g'], pushedAt: '2025-12-07', ageDays: 365 },
      { kind: 'error', repo: 'o/limited', options: ['i'], error: 'HTTP 403' },
    ]);
    expect(report.actionable).toBe(4);
  });
});

describe('checkStatus: Maven relocations', () => {
  const files = [
    option('allure', undefined, `  - label: current\n    version: 2.35.6\n    artifacts:\n      - { groupId: io.qameta.allure, artifactId: allure-junit5 }\n`),
    option('moving', undefined, `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: org.m, artifactId: old, version: 1.0.0 }\n  - label: newer\n    version: 1.2.0\n    artifacts:\n      - { groupId: org.m, artifactId: old, version: 1.2.0 }\n`),
    option('stays', undefined, `  - label: current\n    version: 3.0.0\n    artifacts:\n      - { groupId: org.s, artifactId: s }\n      - { groupId: org.s, artifactId: s-extra, bomManaged: true }\n`),
    option('gone', undefined, `  - label: current\n    version: 0.9.0\n    artifacts:\n      - { groupId: org.g, artifactId: g, version: 0.9.0 }\n`),
    option('broken', undefined, `  - label: current\n    version: 5.0.0\n    artifacts:\n      - { groupId: org.b, artifactId: b }\n`),
    option('none', undefined, `  - label: current\n    version: n/a\n`),
  ];
  const maven = fakeClient({
    'io.qameta.allure:allure-junit5': { '2.35.6': '2026-01-01', '2.36.0': '2026-02-01' },
    'org.m:old': { '1.0.0': 'x', '1.2.0': 'x', '1.3.0': 'x', '2.0.0-RC1': 'x' },
    'org.s:s': { '3.0.0': 'x', '3.1.0': 'x' },
    'org.g:g': { '0.9.0': 'x' },
    'org.b:b': new Error('HTTP 503'),
  });

  it('reports a relocated catalog version, a relocation in the newest release, a missing POM and errors', async () => {
    const pom = poms({
      'io.qameta.allure:allure-junit5:2.35.6': RELOCATED('allure-jupiter', 'allure-junit5 has been renamed to allure-jupiter.'),
      'org.m:old:1.3.0': RELOCATED('new'),
      'org.g:g:0.9.0': undefined,
    });
    const report = await checkStatus(files, { github: github({}), maven, pom }, { today: TODAY, inactiveDays: 365 });
    expect(report.artifacts).toEqual({
      checked: 6,
      coordinates: 5,
      findings: [
        {
          kind: 'relocated',
          coordinate: 'io.qameta.allure:allure-junit5',
          version: '2.35.6',
          options: ['allure'],
          target: 'io.qameta.allure:allure-jupiter:2.35.6',
          message: 'allure-junit5 has been renamed to allure-jupiter.',
        },
        { kind: 'relocated-later', coordinate: 'org.m:old', version: '1.2.0', options: ['moving'], release: '1.3.0', target: 'org.m:new:1.3.0' },
        { kind: 'pom-not-found', coordinate: 'org.g:g', version: '0.9.0', options: ['gone'] },
        { kind: 'error', coordinate: 'org.b:b', version: '5.0.0', options: ['broken'], error: 'HTTP 503' },
      ],
    });
    expect(report.actionable).toBe(3);
    // Every catalog version once, the newest release only when newer than the catalog and never for a relocated coordinate.
    expect([...pom.calls].sort()).toEqual([
      'io.qameta.allure:allure-junit5:2.35.6',
      'org.b:b:5.0.0',
      'org.g:g:0.9.0',
      'org.m:old:1.0.0',
      'org.m:old:1.2.0',
      'org.m:old:1.3.0',
      'org.s:s:3.0.0',
      'org.s:s:3.1.0',
    ]);
  });

  it('renders every section, "None." for the empty ones, and a summary line', async () => {
    const pom = poms({ 'io.qameta.allure:allure-junit5:2.35.6': RELOCATED('allure-jupiter') });
    const report = await checkStatus(
      [...files, option('x', 'o/archived'), option('y', 'o/a|b')],
      { github: github({ 'o/archived': { archived: true }, 'o/a|b': { fullName: 'o/c' } }), maven, pom },
      { today: TODAY, inactiveDays: 365 },
    );
    const markdown = renderStatusMarkdown(report);
    expect(markdown).toContain('# Catalog status check (2026-12-07)');
    expect(markdown).toContain('- To review: 3');
    expect(markdown).toContain('| [o/archived](https://github.com/o/archived) | archived | x |');
    expect(markdown).toContain('| `o/a\\|b` | [o/c](https://github.com/o/c) | y |');
    expect(markdown).toContain('| `io.qameta.allure:allure-junit5` | 2.35.6 | `io.qameta.allure:allure-jupiter:2.35.6` |  | allure |');
    expect(markdown).toMatch(/## POM not found on Maven Central\n\nNone\./);
    expect(markdown).toContain('| `org.b:b:5.0.0` | HTTP 503 |');
    expect(markdown.endsWith('\n')).toBe(true);
    expect(statusSummary(report)).toBe(
      'status 2026-12-07: 3 to review; 2 repositories (1 archived, 0 disabled, 0 not found, 1 renamed, 0 inactive, 0 error(s)); ' +
        '6 artifact versions (1 relocated, 0 relocated in a newer release, 0 POM not found, 1 error(s))',
    );
  });
});
