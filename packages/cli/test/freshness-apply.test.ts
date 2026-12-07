import { describe, expect, it } from 'vitest';
import { applyEdits, nextCatalogVersion, reviewNotes, setCatalogVersion } from '../src/freshness/apply.ts';
import type { FreshnessReport } from '../src/freshness/check.ts';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';

const SOURCE = `# Header comment: Demo 1.0.0 is kept here.
id: demo
summary:
  en: >-
    Demo 1.0.0 library,
    folded text.
verifiedAt: "2026-11-01"
versions:
  - label: current
    version: '1.0.0'   # trailing comment
    artifacts:
      - { groupId: org.d, artifactId: demo, version: "1.0.0", scope: test }
      - groupId: org.d
        artifactId: plain
        version: 1.0.0 # plain
sourceUrls:
  - https://example.org/demo/1.0.0/
`;

describe('applyEdits', () => {
  it('changes only the version scalars and keeps quotes, comments and folded text', () => {
    const out = applyEdits(SOURCE, [
      { path: ['versions', 0, 'version'], value: '1.0.1' },
      { path: ['versions', 0, 'artifacts', 0, 'version'], value: '1.0.1' },
      { path: ['versions', 0, 'artifacts', 1, 'version'], value: '1.0.1' },
      { path: ['verifiedAt'], value: '2026-12-06' },
    ]);
    expect(out).toBe(
      SOURCE.replace(`version: '1.0.0'`, `version: '1.0.1'`)
        .replace(`version: "1.0.0"`, `version: "1.0.1"`)
        .replace(`version: 1.0.0 # plain`, `version: 1.0.1 # plain`)
        .replace(`verifiedAt: "2026-11-01"`, `verifiedAt: "2026-12-06"`),
    );
  });

  it('quotes a plain value that would not read back as a string, keeps CRLF and rejects missing paths', () => {
    const crlf = 'id: x\r\nversions:\r\n  - version: 1.0.0\r\n';
    expect(applyEdits(crlf, [{ path: ['versions', 0, 'version'], value: '1.88' }])).toBe('id: x\r\nversions:\r\n  - version: "1.88"\r\n');
    expect(() => applyEdits(crlf, [{ path: ['versions', 1, 'version'], value: '2' }])).toThrow(/No scalar/);
  });
});

describe('catalog version', () => {
  it('counts up the last number and keeps the JSON layout', () => {
    expect(nextCatalogVersion('2026.12.10')).toBe('2026.12.11');
    expect(nextCatalogVersion('2026.12.9')).toBe('2026.12.10');
    expect(setCatalogVersion('{\n  "catalogVersion": "2026.12.10",\n  "language": "java"\n}\n', '2026.12.11')).toBe(
      '{\n  "catalogVersion": "2026.12.11",\n  "language": "java"\n}\n',
    );
  });
});

describe('reviewNotes', () => {
  it('lists mentions of the old version that the edits leave, and artifact-less variants on the old version', () => {
    const file = { path: 'options/demo.yaml', text: SOURCE, option: parse(SOURCE) as Option };
    const report: FreshnessReport = {
      today: '2026-12-06',
      minAgeDays: 3,
      groups: [
        {
          status: 'bump',
          version: '1.0.0',
          proposed: '1.0.1',
          coordinates: ['org.d:demo', 'org.d:plain'],
          heldBack: [],
          holds: [],
          errors: [],
          targets: [
            { optionId: 'demo', variantLabel: 'current', kind: 'variant', file: file.path, path: ['versions', 0, 'version'], pin: false },
            { optionId: 'demo', variantLabel: 'current', kind: 'artifact', file: file.path, path: ['versions', 0, 'artifacts', 0, 'version'], pin: false },
            { optionId: 'demo', variantLabel: 'current', kind: 'artifact', file: file.path, path: ['versions', 0, 'artifacts', 1, 'version'], pin: false },
          ],
        },
      ],
      generatorPins: [],
      unchecked: [{ optionId: 'docs', variantLabel: 'current', version: '1.0.0', reason: 'no-artifacts' }],
      stale: [],
    };
    expect(reviewNotes([file], report)).toEqual([
      { optionId: 'docs', message: 'variant current shows 1.0.0 without artifacts; org.d:demo moves to 1.0.1' },
      { optionId: 'demo', file: file.path, line: 1, message: 'still mentions 1.0.0: # Header comment: Demo 1.0.0 is kept here.' },
      { optionId: 'demo', file: file.path, line: 5, message: 'still mentions 1.0.0: Demo 1.0.0 library,' },
      { optionId: 'demo', file: file.path, line: 17, message: 'still mentions 1.0.0: - https://example.org/demo/1.0.0/' },
    ]);
  });
});
