import { describe, expect, it } from 'vitest';
import { comparePep440, isCatalogRelease, isPep440PreRelease, satisfiesPep440, supportsPythonMinor } from '../src/freshness/pep440.ts';
import { normalizePypiName } from '../src/freshness/pypi.ts';

describe('PEP 440 order (plan 9i, N3)', () => {
  it('sorts dev, pre, final, post and local releases', () => {
    const shuffled = ['1.0.post1', '1.0+local.2', '1.0rc1', '1.0', '1.0.dev1', '1.0a2', '1.0b1', '1.0a1.dev1', '1.0+local.10', '1.0a1', '1!0.1', '0.9.9'];
    expect([...shuffled].sort(comparePep440)).toEqual([
      '0.9.9',
      '1.0.dev1',
      '1.0a1.dev1',
      '1.0a1',
      '1.0a2',
      '1.0b1',
      '1.0rc1',
      '1.0',
      '1.0+local.2',
      '1.0+local.10',
      '1.0.post1',
      '1!0.1',
    ]);
  });

  it('compares releases numerically and ignores trailing zeros', () => {
    expect(comparePep440('17.4', '17.4.0')).toBe(0);
    expect(comparePep440('2.10.0', '2.9.1')).toBeGreaterThan(0);
    expect(comparePep440('2.33.0.20261030', '2.33.0.20260101')).toBeGreaterThan(0);
    expect(comparePep440('1.0-ALPHA.1', '1.0a1')).toBe(0);
  });

  it('keeps only final releases of 2 to 4 numbers for the catalog', () => {
    expect(['26.3.1', '17.4', '2.33.0.20261030'].every(isCatalogRelease)).toBe(true);
    expect(['1.0.post1', '1.0rc1', '1!1.0', '1.0+x', '1', '1.2.3.4.5'].some(isCatalogRelease)).toBe(false);
    expect(isPep440PreRelease('2.0rc1')).toBe(true);
    expect(isPep440PreRelease('2.0.dev3')).toBe(true);
    expect(isPep440PreRelease('2.0.post1')).toBe(false);
  });

  it('normalises project names as PEP 503 does', () => {
    expect(normalizePypiName('Typing_Extensions')).toBe('typing-extensions');
    expect(normalizePypiName('zope.interface')).toBe('zope-interface');
    expect(normalizePypiName('a-_.b')).toBe('a-b');
  });
});

describe('PEP 440 specifiers and Requires-Python (plan 9i, N3)', () => {
  it('evaluates the comparison operators', () => {
    expect(satisfiesPep440('>=3.9,<4', '3.12.1')).toBe(true);
    expect(satisfiesPep440('>=3.13', '3.12.9')).toBe(false);
    expect(satisfiesPep440('~=3.10', '3.14.0')).toBe(true);
    expect(satisfiesPep440('~=3.10.2', '3.11.0')).toBe(false);
    expect(satisfiesPep440('!=3.12.*', '3.12.4')).toBe(false);
    expect(satisfiesPep440('==3.12.*', '3.12.4')).toBe(true);
    expect(satisfiesPep440('<3.13', '3.13.0rc1')).toBe(false);
    expect(satisfiesPep440('>3.12', '3.12.post1')).toBe(false);
    expect(satisfiesPep440('>=3.9 ; bogus', '3.12.0')).toBeUndefined();
  });

  it('tells whether a Python minor is still supported', () => {
    expect(supportsPythonMinor(undefined, '3.12')).toBe(true);
    expect(supportsPythonMinor('>=3.10', '3.12')).toBe(true);
    expect(supportsPythonMinor('>=3.13', '3.12')).toBe(false);
    expect(supportsPythonMinor('>=3.12.5', '3.12')).toBe(true);
    expect(supportsPythonMinor('!=3.12.*,>=3.10', '3.12')).toBe(false);
    expect(supportsPythonMinor('<3.15', '3.15')).toBe(false);
    expect(supportsPythonMinor('>=three', '3.12')).toBeUndefined();
  });
});
