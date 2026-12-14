import { describe, expect, it } from 'vitest';
import { compareNpmVersions, continuesPreRelease, isNpmPreRelease, parseSemVer, sameRelease, satisfiesRange, supportsNodeMajor } from '../src/freshness/semver.ts';

describe('npm versions (plan 7i2, R-T601)', () => {
  it('parses SemVer with pre-release and build parts', () => {
    expect(parseSemVer('1.0.0-rc.6+abc')).toEqual({ numbers: [1, 0, 0], pre: ['rc', '6'] });
    expect(parseSemVer('22.20.8')).toEqual({ numbers: [22, 20, 8], pre: [] });
    expect(parseSemVer('1.2')).toBeUndefined();
  });

  it('orders by SemVer 2.0 precedence, numeric identifiers numerically', () => {
    const sorted = ['1.0.0', '1.0.0-rc.10', '0.45.2', '1.0.0-rc.9', '1.0.0-beta.1', '1.0.1', '1.0.0-rc.9.1'].sort(compareNpmVersions);
    expect(sorted).toEqual(['0.45.2', '1.0.0-beta.1', '1.0.0-rc.9', '1.0.0-rc.9.1', '1.0.0-rc.10', '1.0.0', '1.0.1']);
    expect(compareNpmVersions('1.66.0', '1.65.2')).toBeGreaterThan(0);
    expect(compareNpmVersions('1.0.0-alpha', '1.0.0-1')).toBeGreaterThan(0);
  });

  it('tells pre-releases and shared releases', () => {
    expect(isNpmPreRelease('1.67.0-alpha-2026-12-14')).toBe(true);
    expect(isNpmPreRelease('1.66.0')).toBe(false);
    expect(sameRelease('1.0.0-rc.6', '1.0.0')).toBe(true);
    expect(sameRelease('1.0.0-rc.6', '1.0.1-rc.1')).toBe(false);
  });

  it('continues a pinned pre-release only with the same or a later stage, never with a snapshot build', () => {
    expect(continuesPreRelease('1.0.0-rc.6', '1.0.0-rc.7')).toBe(true);
    expect(continuesPreRelease('1.0.0-beta.3', '1.0.0-rc.1')).toBe(true);
    expect(continuesPreRelease('1.0.0-rc.6', '1.0.0-rc.5-ab785fc')).toBe(false);
    expect(continuesPreRelease('1.0.0-rc.6', '1.0.0-beta.9')).toBe(false);
    expect(continuesPreRelease('1.0.0-rc.6', '1.0.1-rc.1')).toBe(false);
    expect(continuesPreRelease('2.0.0-next.3', '2.0.0-next.4')).toBe(true);
    expect(continuesPreRelease('2.0.0-next.3', '2.0.0-next.4.1')).toBe(false);
  });
});

describe('engines ranges (plan 7i2, R-T604)', () => {
  it.each([
    ['>=18', '22.0.0', true],
    ['>= 6', '26.1.0', true],
    ['>=24', '22.20.0', false],
    ['^20.19.0 || ^22.12.0 || >=24', '22.11.0', false],
    ['^20.19.0 || ^22.12.0 || >=24', '22.12.0', true],
    ['~1.2', '1.2.9', true],
    ['~1.2', '1.3.0', false],
    ['18.x || 20', '20.5.1', true],
    ['1.2.3 - 2.3', '2.3.9', true],
    ['1.2.3 - 2.3', '2.4.0', false],
    ['<23', '22.99.0', true],
    ['>22', '22.5.0', false],
    ['>22', '23.0.0', true],
    ['*', '1.0.0', true],
  ])('%s satisfied by %s: %s', (range, version, expected) => {
    expect(satisfiesRange(range, version)).toBe(expected);
  });

  it('checks whether some release of a Node.js major satisfies the range', () => {
    expect(supportsNodeMajor('>=20', 22)).toBe(true);
    expect(supportsNodeMajor('^20.19.0 || ^22.12.0 || >=24', 22)).toBe(true);
    expect(supportsNodeMajor('^20.19.0 || ^22.12.0 || >=24', 23)).toBe(false);
    expect(supportsNodeMajor('>=24.3.0', 22)).toBe(false);
    expect(supportsNodeMajor('>=24.3.0', 26)).toBe(true);
    expect(supportsNodeMajor('<22', 22)).toBe(false);
    expect(supportsNodeMajor(undefined, 22)).toBe(true);
    expect(supportsNodeMajor('not a range', 22)).toBeUndefined();
  });
});
