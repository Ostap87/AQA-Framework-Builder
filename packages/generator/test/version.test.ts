import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { GENERATOR_VERSION } from '../src/index.ts';

it('GENERATOR_VERSION equals the generator package.json version', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string };
  expect(GENERATOR_VERSION).toBe(pkg.version);
  expect(GENERATOR_VERSION).toBe('0.1.0');
});
