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

const NODE_MODULES =
  'fs|path|process|os|child_process|worker_threads|http|https|net|stream|url|util|zlib|crypto|buffer';
// from 'x', side-effect import 'x', dynamic import('x'), require('x'); incl. node: prefix and subpaths.
const forbiddenImport = new RegExp(
  `(?:from\\s*|import\\s*\\(?\\s*|require\\s*\\(\\s*)['"](?:node:)?(?:${NODE_MODULES})(?:/[^'"]*)?['"]`,
);
const forbiddenGlobal = /(?<![\w$.])(?:process\.|window\.|document\.)/;
// The clock: generation and the engine must be deterministic (dates come from the catalog or from the caller).
const forbiddenClock = /\bDate\.now\s*\(|\bnew\s+Date\s*\(\s*\)|\bperformance\.now\s*\(/;

function violations(src: string): string[] {
  const out: string[] = [];
  if (forbiddenImport.test(src)) out.push('forbidden Node module import');
  if (forbiddenGlobal.test(src)) out.push('forbidden Node/DOM global');
  if (forbiddenClock.test(src)) out.push('forbidden clock access');
  return out;
}

describe('purity check patterns', () => {
  it.each([
    "import { x } from 'fs';",
    "import { x } from 'node:fs/promises';",
    'import x from "fs/promises";',
    "import 'node:path';",
    "const fs = require('fs');",
    'const fs = require( "node:fs" );',
    "const m = await import('node:os');",
    'const e = process.env.X;',
    'document.title = "x";',
    'const t = Date.now();',
    'const d = new Date();',
  ])('flags %s', (code) => {
    expect(violations(code)).not.toEqual([]);
  });

  it.each([
    "import Ajv from 'ajv/dist/2020.js';",
    "import { a } from './types.ts';",
    'const x = pathway.process.length;',
    'const y = preprocess.run();',
    "const d = new Date('2026-12-06');",
  ])('allows %s', (code) => {
    expect(violations(code)).toEqual([]);
  });
});

describe('engine/generator purity', () => {
  it('has source files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [f]))('%s has no Node/browser-only APIs', (file) => {
    expect(violations(readFileSync(file, 'utf8'))).toEqual([]);
  });
});
