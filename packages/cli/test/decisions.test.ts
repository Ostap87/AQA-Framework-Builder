import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Package W: docs/decisions.md is frozen and every change records its decisions in a file of its own
// (docs/decisions/README.md), so two parallel branches cannot see each other's ids. This test finds the collisions.
const docs = join(import.meta.dirname, '..', '..', '..', 'docs');
const dir = join(docs, 'decisions');
const FILE_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;

const withoutCode = (markdown: string) => markdown.replace(/^ *```[\s\S]*?^ *```/gm, '');

/** The ids a file defines: list items `- ✅ **Рішення R-X1:** ...`; a mention of an id elsewhere is no definition. */
function decisionIds(markdown: string): string[] {
  return [...withoutCode(markdown).matchAll(/^\s*[-*] .{0,4}\*\*Рішення (R-[A-Z]+\d+(?:-\d+)?[a-z]?)(?![\w-])/gmu)].map((m) => m[1]!);
}

const HEAD =
  /^\s*(?:(?:(?:[-*]|\d+\.)\s+[^\p{L}\p{N}]{0,6})?\*\*(?:Рішення[^:]*\bR-[A-Z]+\d|R-[A-Z]+\d+[^:]*:)|#+\s+[^\p{L}\p{N}]{0,6}(?:Рішення\s+R-[A-Z]+\d|R-[A-Z]+\d+[^:]*:))/u;
const SEVERAL_IDS = /R-[A-Z]+\d+[a-z]?\s*(?:,|;|\/|\+|&|–|—|-|…|\.\.|і\s|та\s)\s*R-/;
/** The part of a definition before the colon, without a reference in brackets: `Рішення R-X5 (уточнює R-X1, R-X2):`. */
const title = (line: string) => line.split(':')[0]!.replace(/\([^)]*\)?/g, '');

/**
 * Lines that look like a definition but are not in the one form `decisionIds` reads, so a duplicate would hide in them:
 * a heading or a numbered item, `**R-X1:**` without the word, or several ids in one item (`R-X1, R-X2`, `R-X1–R-X3`).
 */
function unreadable(markdown: string): string[] {
  return withoutCode(markdown)
    .split('\n')
    .filter((line) => HEAD.test(line))
    .filter((line) => decisionIds(line).length === 0 || SEVERAL_IDS.test(title(line)));
}

/** An entry: a decision, or an addition to an earlier one (`- ✅ **Доповнення до R-X1:** ...`), which defines no id. */
const hasEntry = (markdown: string) =>
  decisionIds(markdown).length > 0 || /^\s*[-*] .{0,4}\*\*Доповнення до R-[A-Z]+\d/mu.test(withoutCode(markdown));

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

  it('ignores code blocks and finds the definitions it could not read', () => {
    expect(decisionIds('```markdown\n- ✅ **Рішення R-X1:** приклад\n```\n- ✅ **Рішення R-X2:** a\n')).toEqual(['R-X2']);
    const wrong = ['1. ✅ **Рішення R-X1:** a', '### Рішення R-X1', '- **R-X1:** a', '- ✅ **Рішення R-X1, R-X2:** a', '- ✅ **Рішення R-X1–R-X3:** a', '- ✅ **Рішення R-X1/R-X2:** a', '- ✅ **Рішення R-X1 + R-X2:** a'];
    for (const line of wrong) expect(unreadable(line), line).toEqual([line]);
    const right = ['- ✅ **Рішення R-X1:** див. R-X2, R-X3', "- ✅ **Рішення R-X1 (рев'ю):** a", '- ✅ **Доповнення до R-X1:** a', 'Рішення описано вище, R-X1.', '# План X', '- Хук R-X1 маскує лише точні значення: a', '- R-X1 лишається чинним: так', '- ✅ **Рішення R-X5 (уточнює R-X1, R-X2):** a'];
    for (const line of right) expect(unreadable(line), line).toEqual([]);
  });

  it('reads the ids of the frozen log, so the pattern matches the real style', () => {
    expect(decisionIds(readFileSync(join(docs, 'decisions.md'), 'utf8')).length).toBeGreaterThan(1000);
  });

  it('has no id defined twice in the files of docs/decisions', () => {
    expect(duplicateIds(files)).toEqual({});
  });

  it('has no id of the frozen log defined again', () => {
    const old = new Set(decisionIds(readFileSync(join(docs, 'decisions.md'), 'utf8')));
    expect(names.flatMap((name) => decisionIds(files[name]!).filter((id) => old.has(id)).map((id) => `${name}: ${id}`))).toEqual([]);
  });

  it('writes every definition in the form the check reads', () => {
    expect(names.flatMap((name) => unreadable(files[name]!).map((line) => `${name}: ${line.slice(0, 80)}`))).toEqual([]);
  });

  it('names every file YYYY-MM-DD-<topic>.md with at least one entry in it', () => {
    expect(names.filter((name) => !FILE_NAME.test(name))).toEqual([]);
    expect(names.filter((name) => !hasEntry(files[name]!))).toEqual([]);
  });

  it('has the rule in README.md and the note at the top of the frozen file', () => {
    expect(readFileSync(join(dir, 'README.md'), 'utf8')).toContain('YYYY-MM-DD-');
    expect(readFileSync(join(docs, 'decisions.md'), 'utf8').split('\n').slice(0, 5).join('\n')).toContain('](decisions/README.md)');
  });
});
