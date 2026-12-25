import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Package W: docs/decisions.md is frozen and every change records its decisions in a file of its own
// (docs/decisions/README.md), so two parallel branches cannot see each other's ids. This test finds the collisions.
const docs = join(import.meta.dirname, '..', '..', '..', 'docs');
const dir = join(docs, 'decisions');
const FILE_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;

/** The ids a file defines: list items `- ✅ **Рішення R-X1:** ...`; a mention of an id elsewhere is no definition. */
function decisionIds(markdown: string): string[] {
  return [...markdown.matchAll(/^\s*[-*] .{0,4}\*\*Рішення (R-[A-Z]+\d+(?:-\d+)?[a-z]?)(?![\w-])/gmu)].map((m) => m[1]!);
}

/** Every id defined more than once, with the files that define it. */
function duplicateIds(files: Record<string, string>): Record<string, string[]> {
  const where = new Map<string, string[]>();
  for (const [name, text] of Object.entries(files)) {
    for (const id of decisionIds(text)) where.set(id, [...(where.get(id) ?? []), name]);
  }
  return Object.fromEntries([...where].filter(([, names]) => names.length > 1));
}

const names = readdirSync(dir).filter((name) => name !== 'README.md');
const files = Object.fromEntries(names.map((name) => [name, readFileSync(join(dir, name), 'utf8')]));

describe('decision log (docs/decisions)', () => {
  it('finds an id defined twice, in one file or in two, and ignores mentions', () => {
    const found = duplicateIds({
      'a.md': '- ✅ **Рішення R-X1:** a\n- ✅ **Рішення R-X2:** див. R-X3\n- 🟡 **Рішення R-X2 (рев\'ю):** b\n',
      'b.md': '- ✅ **Рішення R-X1:** c\n- ✅ **Рішення R-X3:** d\n- ✅ **Рішення R-X10:** e\n- **Рішення R-X1a:** f\n',
    });
    expect(found).toEqual({ 'R-X1': ['a.md', 'b.md'], 'R-X2': ['a.md', 'a.md'] });
  });

  it('reads the ids of the frozen log, so the pattern matches the real style', () => {
    expect(decisionIds(readFileSync(join(docs, 'decisions.md'), 'utf8')).length).toBeGreaterThan(1000);
  });

  it('has no id defined twice in the files of docs/decisions', () => {
    expect(duplicateIds(files)).toEqual({});
  });

  it('names every file YYYY-MM-DD-<topic>.md and defines at least one decision in it', () => {
    expect(names.filter((name) => !FILE_NAME.test(name))).toEqual([]);
    expect(names.filter((name) => decisionIds(files[name]!).length === 0)).toEqual([]);
  });

  it('has the rule in README.md and the note at the top of the frozen file', () => {
    expect(readFileSync(join(dir, 'README.md'), 'utf8')).toContain('YYYY-MM-DD-');
    expect(readFileSync(join(docs, 'decisions.md'), 'utf8').split('\n').slice(0, 5).join('\n')).toContain('](decisions/README.md)');
  });
});
