import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/main.ts';
import { githubAnnotation, summaryMarkdown } from '../src/validate/report.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const CATALOG = join(REPO, 'catalog', 'java');
const COMBOS = join(REPO, 'harness', 'combos');
/** Every folder of catalog/ with a catalog.json, so a new language gets its test too. */
const LANGUAGES = readdirSync(join(REPO, 'catalog')).filter((name) => existsSync(join(REPO, 'catalog', name, 'catalog.json'))).sort();
const ANY_COUNTS = '\\d+ steps, \\d+ starters, \\d+ presets';
const COUNTS: Record<string, string> = {
  // The C# catalog grows step by step (plan 10), so its step count is the number of its step files.
  csharp: `${readdirSync(join(REPO, 'catalog', 'csharp', 'steps')).filter((n) => n.endsWith('.yaml')).length} steps, 11 starters, 14 presets`,
  python: '23 steps, 8 starters, 14 presets',
};

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A temp root with a copy of the catalog in `catalog/` and an empty `combos/`; paths print relative to the root. */
function fixture(): { root: string; catalog: string; combos: string } {
  const root = mkdtempSync(join(tmpdir(), 'fb-validate-'));
  dirs.push(root);
  const catalog = join(root, 'catalog');
  cpSync(CATALOG, catalog, { recursive: true });
  const combos = join(root, 'combos');
  mkdirSync(combos);
  return { root, catalog, combos };
}

async function validate(root: string, args: string[], repoRoot = REPO) {
  const { out, io } = capture();
  const code = await run(['validate', ...args], io, { cwd: root, repoRoot, now: () => new Date('2026-12-12T10:00:00Z') });
  return { code, lines: out.stdout.trimEnd().split('\n'), stderr: out.stderr };
}

/** The 1-based line of the first line of `file` matching `re`. */
function lineOf(file: string, re: RegExp): number {
  const index = readFileSync(file, 'utf8').split('\n').findIndex((l) => re.test(l));
  expect(index, String(re)).toBeGreaterThanOrEqual(0);
  return index + 1;
}

function edit(file: string, from: RegExp, to: string): void {
  const text = readFileSync(file, 'utf8');
  expect(text).toMatch(from);
  writeFileSync(file, text.replace(from, to));
}

// Most tests copy and validate a whole catalog, which is slow under a parallel `npm test`.
describe('fb validate (plan 5c)', { timeout: 60_000 }, () => {
  // Plan 7a: every language catalog of the repository, each with its own templates and the harness combos of its language.
  // W5: one test per catalog, so that the time limit does not depend on how many languages there are.
  it.each(LANGUAGES)('passes on the real %s catalog with the real templates and harness combos', async (language) => {
    const { code, lines } = await validate(REPO, ['--catalog', join(REPO, 'catalog', language)]);
    expect(lines).toEqual([
      expect.stringMatching(new RegExp(`^Catalog OK: \\d+ options, ${COUNTS[language] ?? ANY_COUNTS}; \\d+ harness combos\\.$`)),
    ]);
    expect(code).toBe(0);
  });

  it('checks every catalog of the repository without --catalog, each verdict with its language in folder order', async () => {
    expect(LANGUAGES).toEqual(['csharp', 'java', 'python', 'typescript']);
    // The command finds the four real catalogs: with one it would accept --templates.
    const { io, out } = capture();
    expect(await run(['validate', '--templates', 'x'], io)).toBe(64);
    expect(out.stderr).toContain('--templates needs --catalog when the repository has several catalogs.');
    // An empty catalog is valid, so this repository is checked fast.
    const root = mkdtempSync(join(tmpdir(), 'fb-validate-'));
    dirs.push(root);
    mkdirSync(join(root, 'harness', 'combos'), { recursive: true });
    for (const language of LANGUAGES) {
      const dir = join(root, 'catalog', language);
      for (const folder of ['steps', 'options', 'starters']) mkdirSync(join(dir, folder), { recursive: true });
      cpSync(join(REPO, 'catalog', language, 'schema'), join(dir, 'schema'), { recursive: true });
      writeFileSync(join(dir, 'catalog.json'), `${JSON.stringify({ catalogVersion: '2026.12.1', language })}\n`);
      const entry = ['--source', 'test', '--summary-en', 'Empty', '--summary-uk', 'Порожній', '--today', '2026-12-12'];
      expect(await run(['changelog', 'add', '--catalog', dir, ...entry], capture().io)).toBe(0);
    }
    // A folder without catalog.json is no catalog.
    mkdirSync(join(root, 'catalog', 'notes'));
    const ok = (language: string) => `${language}: Catalog OK: 0 options, 0 steps, 0 starters, 0 presets; 0 harness combos.`;
    expect(await validate(root, [], root)).toMatchObject({ code: 0, lines: LANGUAGES.map(ok) });

    // A problem of any one catalog fails the command, also when the catalogs after it are fine.
    for (const broken of LANGUAGES) {
      const extra = join(root, 'catalog', broken, 'extra.txt');
      writeFileSync(extra, '');
      const { code, lines } = await validate(root, [], root);
      expect(code, broken).toBe(1);
      expect(lines).toEqual(
        LANGUAGES.flatMap((language) =>
          language === broken
            ? [expect.stringMatching(new RegExp(`^catalog/${broken}/extra\\.txt: Unexpected file`)), `${broken}: fb validate: 1 problem.`]
            : [ok(language)],
        ),
      );
      rmSync(extra);
    }
  });

  it('reports syntax errors with their line and column and skips the remaining checks', async () => {
    const { root, catalog, combos } = fixture();
    const option = join(catalog, 'options', 'quality', 'gitleaks.yaml');
    edit(option, /^status: active$/m, 'status: [active');
    const starter = join(catalog, 'starters', 'minimal.json');
    edit(starter, /^ {2}"order": (\d+),$/m, '  "order": $1,,');
    const { code, lines } = await validate(root, ['--catalog', catalog, '--combos', combos]);
    expect(code).toBe(1);
    expect(lines).toContainEqual(expect.stringMatching(/^catalog\/options\/quality\/gitleaks\.yaml:\d+:\d+: Syntax error: /));
    expect(lines).toContainEqual(
      expect.stringMatching(new RegExp(`^catalog/starters/minimal\\.json:${lineOf(starter, /"order"/)}:\\d+: Syntax error: `)),
    );
    expect(lines.at(-1)).toBe('fb validate: 2 problems (fix these first; the remaining checks were skipped).');
  });

  it('points schema errors at the field, an unknown property at its key, and checks the layout', async () => {
    const { root, catalog, combos } = fixture();
    const option = join(catalog, 'options', 'quality', 'gitleaks.yaml');
    edit(option, /^depth: (\w+)$/m, 'depth: deep\ncolour: blue');
    mkdirSync(join(catalog, 'options', 'web', 'extra'));
    writeFileSync(join(catalog, 'options', 'web', 'extra', 'x.yaml'), 'id: x\n');
    writeFileSync(join(catalog, 'options', 'web', 'notes.yml'), 'id: notes\n');
    const preset = join(catalog, 'presets', 'finance.yaml');
    edit(preset, /^id: finance$/m, 'id: banking');
    const { code, lines } = await validate(root, ['--catalog', catalog, '--combos', combos]);
    expect(code).toBe(1);
    const at = (re: RegExp) => `catalog/options/quality/gitleaks.yaml:${lineOf(option, re)}:1: `;
    expect(lines).toContainEqual(expect.stringMatching(new RegExp(`^${at(/^depth:/)}option /depth must be equal to one of the allowed values`)));
    expect(lines).toContainEqual(expect.stringMatching(new RegExp(`^${at(/^colour:/)}option .*must NOT have additional properties`)));
    expect(lines).toContainEqual('catalog/options/web/extra/x.yaml: Misplaced option file: options are options/<step>/<id>.yaml.');
    // The loader still reads it, so its schema errors point into it.
    expect(lines).toContainEqual("catalog/options/web/extra/x.yaml:1:1: option / must have required property 'step'");
    expect(lines).toContainEqual(expect.stringMatching(/^catalog\/options\/web\/notes\.yml: Unexpected file/));
    expect(lines).toContainEqual(`catalog/presets/finance.yaml:${lineOf(preset, /^id:/)}:1: id must equal the file name 'finance' (got "banking").`);
  });

  it('checks the template folders, the changelog files, the combos and that every selectable option is in one', async () => {
    const { root, catalog, combos } = fixture();
    const option = join(catalog, 'options', 'quality', 'gitleaks.yaml');
    edit(option, /^templates:\n {2}- ([\w-]+)$/m, 'templates:\n  - $1-missing');
    writeFileSync(join(catalog, 'CHANGELOG.md'), '# stale\n');
    const combo = JSON.parse(readFileSync(join(COMBOS, 'minimal-junit6-single.json'), 'utf8')) as { choices: Record<string, string[]> };
    combo.choices['web'] = ['no-such-tool'];
    const comboFile = join(combos, 'broken.json');
    writeFileSync(comboFile, `${JSON.stringify(combo, null, 2)}\n`);
    const { code, lines } = await validate(root, ['--catalog', catalog, '--combos', combos]);
    expect(code).toBe(1);
    expect(lines).toContainEqual(
      `catalog/options/quality/gitleaks.yaml:${lineOf(option, /-missing$/)}:5: template folder '${/^ {2}- ([\w-]+)-missing$/m.exec(readFileSync(option, 'utf8'))![1]}-missing' does not exist in the templates directory.`,
    );
    expect(lines).toContainEqual('catalog/CHANGELOG.md:1:1: CHANGELOG.md is out of date (run npm run catalog:changelog).');
    expect(lines).toContainEqual(expect.stringMatching(new RegExp(`^combos/broken\\.json:${lineOf(comboFile, /"no-such-tool"/)}:\\d+: combo broken\\.json: \\[`)));
    expect(lines).toContainEqual(expect.stringMatching(/^catalog\/options\/db\/oracle\.yaml:1:1: option 'oracle' is in no harness combo/));
  });

  it('reports roadmap promises in the templates but not in vendored or licence files (audit P1-6)', async () => {
    const { root, catalog, combos } = fixture();
    const templates = join(root, 'templates');
    mkdirSync(join(templates, 'core', 'vendor', 'lib'), { recursive: true });
    writeFileSync(join(templates, 'core', 'README.md.hbs'), '# Project\n\nThe server ships in step 18 (a later release).\nA later rule wins.\nGradle support is planned for\n  later.\n');
    writeFileSync(join(templates, 'core', 'LICENSE'), 'or (at your option) any later version.\n');
    writeFileSync(join(templates, 'core', 'vendor', 'lib', 'NOTES.md'), 'Planned for a later release.\n');
    const { lines } = await validate(root, ['--catalog', catalog, '--templates', templates, '--combos', combos]);
    const promises = lines.filter((l) => l.includes('roadmap promise in a template'));
    expect(promises).toEqual([
      'templates/core/README.md.hbs:3:29: roadmap promise in a template ("(a later release)"): describe what exists today.',
      'templates/core/README.md.hbs:5:19: roadmap promise in a template ("planned for later"): describe what exists today.',
    ]);
  });

  it('with --base, needs a recent verifiedAt on added options and changed versions, and summarises the changes', async () => {
    const { root, catalog, combos } = fixture();
    const base = join(root, 'base');
    cpSync(CATALOG, base, { recursive: true });
    const changed = join(catalog, 'options', 'quality', 'gitleaks.yaml');
    edit(changed, /^( {4}version: )(.+)$/m, '$1"99.0.0"');
    edit(changed, /^verifiedAt: .+$/m, 'verifiedAt: "2026-01-01"');
    const textOnly = join(catalog, 'options', 'tms', 'testrail.yaml');
    edit(textOnly, /^name: TestRail$/m, 'name: TestRail CLI');
    const added = join(catalog, 'options', 'tms', 'testrail-copy.yaml');
    writeFileSync(added, readFileSync(textOnly, 'utf8').replace(/^id: testrail$/m, 'id: testrail-copy').replace(/^verifiedAt: .+$/m, 'verifiedAt: "2026-12-20"'));
    const summary = join(root, 'summary.md');
    writeFileSync(summary, '# before\n');
    const { code, lines } = await validate(root, ['--catalog', catalog, '--combos', combos, '--base', base, '--summary', summary]);
    expect(code).toBe(1);
    const freshness = lines.filter((l) => l.includes('verifiedAt 20'));
    expect(freshness).toEqual([
      `catalog/options/quality/gitleaks.yaml:${lineOf(changed, /^verifiedAt:/)}:1: its versions changed, but verifiedAt 2026-01-01 is 345 days old: check the versions, licence and pricing against the sourceUrls and set verifiedAt to that date (at most 30 days ago).`,
      `catalog/options/tms/testrail-copy.yaml:${lineOf(added, /^verifiedAt:/)}:1: verifiedAt 2026-12-20 is in the future (today is 2026-12-12).`,
    ]);
    const markdown = readFileSync(summary, 'utf8');
    expect(markdown).toMatch(/^# before\n## Catalog validation\n\n❌ fb validate: \d+ problems\.\n/);
    expect(markdown).toContain('| options | `testrail-copy` | `gitleaks`, `testrail` | — |');
    expect(markdown).toContain('| steps | — | — | — |');
  });

  it('writes GitHub annotations with escaped properties and data, and rejects bad arguments', async () => {
    expect(githubAnnotation({ file: '/r/a,b:c.yaml', line: 3, col: 7, message: '50% done\nnext' }, '/r')).toBe(
      '::error file=a%2Cb%3Ac.yaml,line=3,col=7,title=fb validate::50%25 done%0Anext',
    );
    expect(githubAnnotation({ message: 'no file' }, '/r')).toBe('::error title=fb validate::no file');
    const md = summaryMarkdown(
      { problems: [{ file: '/r/x.yaml', line: 2, message: 'a | b' }], counts: undefined, diff: undefined, skipped: undefined },
      '/r',
    );
    expect(md).toContain('| `x.yaml` | 2 | a \\| b |');
    const { io, out } = capture();
    expect(await run(['validate', '--format', 'xml'], io)).toBe(64);
    expect(out.stderr).toContain('--format must be text or github');
  });
});
