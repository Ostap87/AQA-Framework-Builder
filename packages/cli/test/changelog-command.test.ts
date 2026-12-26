import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { optionsChangedSince, validateCatalog } from '@fb/engine';
import type { CatalogChangelog } from '@fb/engine';
import { checkChangelogFiles } from '../src/changelog/command.ts';
import { renderChangelogMarkdown, serializeChangelog } from '../src/changelog/files.ts';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';

const CATALOG = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');
/** The day of the newest changelog entry: a release may not be dated before it, so no fixed date here. */
const TODAY = /^ +date: "?(\d{4}-\d{2}-\d{2})/m.exec(readFileSync(join(CATALOG, 'changelog.yaml'), 'utf8'))![1]!;

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

const dirs: string[] = [];
function copyCatalog(): string {
  const root = mkdtempSync(join(tmpdir(), 'fb-changelog-'));
  dirs.push(root);
  const dir = join(root, 'java');
  cpSync(CATALOG, dir, { recursive: true });
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Bumps catalogVersion and deprecates Gitleaks in a catalog copy: one tracked change. */
function release(dir: string, version = '2026.12.40'): void {
  const json = join(dir, 'catalog.json');
  writeFileSync(json, readFileSync(json, 'utf8').replace(/"catalogVersion": "[^"]+"/, `"catalogVersion": "${version}"`));
  const option = join(dir, 'options', 'quality', 'gitleaks.yaml');
  const text = readFileSync(option, 'utf8');
  expect(text).toMatch(/^status: active$/m);
  writeFileSync(
    option,
    text.replace(/^status: active$/m, 'status: deprecated\ndeprecatedNote:\n  en: Test note.\n  uk: Тестова примітка.'),
  );
}

const ADD = ['--source', 'test', '--summary-en', 'Gitleaks deprecated.', '--summary-uk', 'Gitleaks застарів.', '--today', TODAY];

describe('the real catalog changelog (plan 5b)', () => {
  it('records every release up to catalogVersion, and changelog.yaml and CHANGELOG.md are what render writes', async () => {
    const catalog = await loadCatalogFromDir(CATALOG);
    expect(catalog.changelog?.entries[0]?.catalogVersion).toBe(catalog.catalogVersion);
    expect(validateCatalog(catalog, await loadSchemas(CATALOG))).toEqual([]);
    // If this fails after editing changelog.yaml, run `npm run catalog:changelog`.
    expect(await checkChangelogFiles(CATALOG, catalog)).toEqual([]);
  });
});

// Each test copies, loads and validates the whole catalog, which is slow under a parallel `npm test`.
describe('fb changelog', { timeout: 30_000 }, () => {
  it('fails validation and render --check when the catalog changes without an entry, then add records the release', async () => {
    const dir = copyCatalog();
    release(dir);
    const issues = validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir));
    expect(issues.map((i) => i.message)).toEqual([
      expect.stringMatching(/^changelog: catalogVersion 2026\.12\.40 has no changelog entry \(newest: 2026\.12\.39\)/),
      expect.stringMatching(/^changelog: the catalog differs from its changelog \(1 unrecorded change\(s\): option gitleaks: status\)/),
    ]);

    const check = capture();
    expect(await run(['changelog', 'render', '--check', '--catalog', dir], check.io)).toBe(1);
    expect(check.out.stderr).toContain('has no changelog entry');

    const draft = capture();
    expect(await run(['changelog', 'draft', '--catalog', dir], draft.io)).toBe(0);
    expect(draft.out.stdout).toContain('# catalogVersion 2026.12.40, newest changelog entry 2026.12.39');
    expect(parse(draft.out.stdout)).toEqual({
      options: { changed: [{ id: 'gitleaks', name: 'Gitleaks', status: { from: 'active', to: 'deprecated' }, note: { en: 'Test note.', uk: 'Тестова примітка.' } }] },
    });

    const add = capture();
    expect(await run(['changelog', 'add', '--catalog', dir, ...ADD, '--note-en', 'N.', '--note-uk', 'П.'], add.io)).toBe(0);
    const catalog = await loadCatalogFromDir(dir);
    expect(catalog.changelog!.entries[0]).toEqual({
      catalogVersion: '2026.12.40',
      date: TODAY,
      source: 'test',
      summary: { en: 'Gitleaks deprecated.', uk: 'Gitleaks застарів.' },
      notes: [{ en: 'N.', uk: 'П.' }],
      changes: parse(draft.out.stdout),
    });
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
    const markdown = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
    expect(markdown).toContain(`## 2026.12.40 - ${TODAY}\n\nGitleaks deprecated. _(test)_\n\n- N.\n\n### Deprecated\n\n- **Gitleaks** (\`gitleaks\`): Test note.`);
    expect(await run(['changelog', 'render', '--check', '--catalog', dir], capture().io)).toBe(0);
  });

  it('add refuses a catalog without a version bump; --amend recomputes the newest entry and keeps its texts', async () => {
    const dir = copyCatalog();
    release(dir, '2026.12.39');
    const refused = capture();
    expect(await run(['changelog', 'add', '--catalog', dir, ...ADD], refused.io)).toBe(1);
    expect(refused.out.stderr).toContain('catalogVersion 2026.12.39 already has a changelog entry');

    const before = (await loadCatalogFromDir(dir)).changelog!.entries[0]!;
    expect(await run(['changelog', 'add', '--amend', '--catalog', dir], capture().io)).toBe(0);
    const catalog = await loadCatalogFromDir(dir);
    const amended = catalog.changelog!.entries[0]!;
    expect(amended).toMatchObject({ catalogVersion: '2026.12.39', date: before.date, source: before.source, summary: before.summary });
    expect(amended.changes.options?.added).toBeUndefined();
    // The newest entry's own changes stay; the gitleaks deprecation is added to them, or joins the record the entry already has.
    const own = before.changes.options?.changed ?? [];
    const had = own.find((c) => c.id === 'gitleaks');
    expect(amended.changes.options?.changed).toHaveLength(own.length + (had ? 0 : 1));
    expect(amended.changes.options?.changed).toEqual(
      expect.arrayContaining([
        ...own.filter((c) => c.id !== 'gitleaks'),
        expect.objectContaining({ ...had, id: 'gitleaks', status: { from: 'active', to: 'deprecated' } }),
      ]),
    );
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
  });

  it('--output-changed marks an option whose generated output changed; --amend keeps the mark (R-P644)', async () => {
    const dir = copyCatalog();
    release(dir);
    expect(await run(['changelog', 'add', '--catalog', dir, ...ADD, '--output-changed', 'zap', '--output-changed', 'gitleaks'], capture().io)).toBe(0);
    const marked = (await loadCatalogFromDir(dir)).changelog!.entries[0]!.changes.options?.changed;
    expect(marked).toEqual([
      { id: 'gitleaks', name: 'Gitleaks', status: { from: 'active', to: 'deprecated' }, note: { en: 'Test note.', uk: 'Тестова примітка.' }, output: true },
      { id: 'zap', name: 'ZAP (dynamic security scan)', output: true },
    ]);
    expect(await run(['changelog', 'add', '--amend', '--catalog', dir], capture().io)).toBe(0);
    const catalog = await loadCatalogFromDir(dir);
    expect(catalog.changelog!.entries[0]!.changes.options?.changed).toEqual(marked);
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
    expect(optionsChangedSince(catalog.changelog, '2026.12.28', ['zap'])).toEqual([{ id: 'zap', name: 'ZAP (dynamic security scan)', removed: false }]);
    expect(readFileSync(join(dir, 'CHANGELOG.md'), 'utf8')).toContain('- **ZAP (dynamic security scan)** (`zap`): generated output changed (see the notes).');

    const unknown = capture();
    expect(await run(['changelog', 'add', '--amend', '--catalog', dir, '--output-changed', 'nope'], unknown.io)).toBe(1);
    expect(unknown.out.stderr).toContain("--output-changed: option 'nope' is not in the catalog.");
  });

  it('render normalises a hand-edited changelog.yaml and regenerates CHANGELOG.md', async () => {
    const dir = copyCatalog();
    const yaml = join(dir, 'changelog.yaml');
    const changelog = parse(readFileSync(yaml, 'utf8')) as CatalogChangelog;
    changelog.entries[0]!.summary.en = 'Edited by hand.';
    writeFileSync(yaml, JSON.stringify(changelog));
    const check = capture();
    expect(await run(['changelog', 'render', '--check', '--catalog', dir], check.io)).toBe(1);
    expect(check.out.stderr).toBe('changelog.yaml is not normalised\nCHANGELOG.md is out of date\n');
    expect(await run(['changelog', 'render', '--catalog', dir], capture().io)).toBe(0);
    expect(readFileSync(yaml, 'utf8')).toBe(serializeChangelog(changelog));
    expect(readFileSync(join(dir, 'CHANGELOG.md'), 'utf8')).toContain(`Edited by hand. _(${changelog.entries[0]!.source})_`);
  });

  it('diff prints the tracked changes between two catalog folders', async () => {
    const dir = copyCatalog();
    release(dir);
    const out = capture();
    expect(await run(['changelog', 'diff', '--from', CATALOG, '--to', dir], out.io)).toBe(0);
    expect(parse(out.out.stdout).options.changed[0]).toMatchObject({ id: 'gitleaks', status: { from: 'active', to: 'deprecated' } });
    const all = capture();
    expect(await run(['changelog', 'diff', '--from', 'none', '--to', CATALOG], all.io)).toBe(0);
    expect(parse(all.out.stdout).options.added).toHaveLength((await loadCatalogFromDir(CATALOG)).options.length);
  });

  it('rejects bad arguments with the usage exit code', async () => {
    for (const argv of [[], ['bogus'], ['diff', '--to', CATALOG], ['add', '--summary-en', 'x'], ['add', '--today', '12/12/2026', ...ADD.slice(0, 6)]]) {
      const { out, io } = capture();
      expect(await run(['changelog', ...argv], io)).toBe(64);
      expect(out.stderr).toContain('Usage: fb changelog');
    }
  });
});

describe('changelog rendering', () => {
  const changelog: CatalogChangelog = {
    entries: [
      {
        catalogVersion: '2026.1.2',
        date: '2026-01-02',
        source: 'test',
        summary: { en: 'Second.', uk: 'Друга.' },
        changes: {
          steps: { removed: ['old'] },
          options: {
            changed: [
              { id: 'a', name: 'A', versions: { from: ['1.0'], to: ['2.0', '1.0'] } },
              { id: 'b', name: 'B', status: { from: 'deprecated', to: 'active' }, step: { from: 'old', to: 'new' } },
            ],
            removed: [{ id: 'c', name: 'C', step: 'old' }],
          },
        },
      },
      {
        catalogVersion: '2026.1.1',
        date: '2026-01-01',
        source: 'test',
        summary: { en: 'First.', uk: 'Перша.' },
        changes: {
          steps: { added: ['old'] },
          options: { added: [{ id: 'h', name: 'H', step: 'old', status: 'hidden', versions: ['n/a'] }] },
        },
      },
    ],
  };

  it('names the catalog by its catalog.json title, else by the capitalised language (plan 7a)', () => {
    const md = renderChangelogMarkdown(changelog, 'typescript', 'TypeScript');
    expect(md).toMatch(/^# Changelog: TypeScript catalog\n/);
    expect(md).toContain('All notable changes to the TypeScript catalog of AQA Framework Builder (`catalog/typescript`)');
    expect(renderChangelogMarkdown(changelog, 'typescript')).toMatch(/^# Changelog: Typescript catalog\n/);
  });

  it('groups changes as Keep a Changelog sections', () => {
    const md = renderChangelogMarkdown(changelog, 'java');
    expect(md).toMatch(/^# Changelog: Java catalog\n/);
    expect(md).toContain(
      [
        '## 2026.1.2 - 2026-01-02',
        '',
        'Second. _(test)_',
        '',
        '### Changed',
        '',
        '- **A** (`a`): 1.0 → 2.0, 1.0.',
        '- **B** (`b`) is no longer deprecated (now active).',
        '- **B** (`b`) moved from step `old` to `new`.',
        '',
        '### Removed',
        '',
        '- Wizard step `old`.',
        '- **C** (`c`), step `old`.',
        '',
        '## 2026.1.1 - 2026-01-01',
        '',
        'First. _(test)_',
        '',
        '### Added',
        '',
        '- Wizard step `old`.',
        '- **H** (`h`), step `old`: n/a (hidden companion option).',
        '',
      ].join('\n'),
    );
    expect(md.endsWith('(hidden companion option).\n')).toBe(true);
  });

  it('writes lists and from/to pairs on one line and round-trips', () => {
    const text = serializeChangelog(changelog);
    expect(text).toContain('versions: { from: [ "1.0" ], to: [ "2.0", "1.0" ] }');
    expect(text).toContain('added: [ old ]');
    expect(parse(text)).toEqual(changelog);
  });
});
