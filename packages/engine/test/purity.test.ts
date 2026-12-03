import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');

function listTs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listTs(full) : full.endsWith('.ts') ? [full] : [];
  });
}

const files = [
  ...listTs(join(root, 'engine', 'src')),
  ...listTs(join(root, 'generator', 'src')),
];

describe('engine/generator purity', () => {
  it('has source files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [f]))('%s has no Node/browser-only APIs', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).not.toMatch(/from ['"](node:)?(fs|path|process|os|child_process)['"]/);
    expect(src).not.toMatch(/\b(window|document)\./);
  });
});
