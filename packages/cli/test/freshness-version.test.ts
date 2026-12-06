import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  isPreRelease,
  lineDepth,
  lineOf,
  majorDepth,
  parseVersion,
  sameQualifier,
} from '../src/freshness/version.ts';

describe('parseVersion', () => {
  it('splits numbers and qualifier', () => {
    expect(parseVersion('33.8.0-jre')).toEqual({ numbers: [33, 8, 0], qualifier: '-jre' });
    expect(parseVersion('6.6.59.Final')).toEqual({ numbers: [6, 6, 59], qualifier: '.Final' });
    expect(parseVersion('4.10.5.0')).toEqual({ numbers: [4, 10, 5, 0], qualifier: '' });
    expect(parseVersion('20260814')).toEqual({ numbers: [20260814], qualifier: '' });
    expect(parseVersion('JDK')).toEqual({ numbers: [], qualifier: 'JDK' });
  });
});

describe('compareVersions', () => {
  it('orders numerically, pre-releases before releases', () => {
    const sorted = ['1.10.0', '1.9.0', '1.9.1-RC1', '1.9.1', '2.0.0-M3'].sort(compareVersions);
    expect(sorted).toEqual(['1.9.0', '1.9.1-RC1', '1.9.1', '1.10.0', '2.0.0-M3']);
    expect(compareVersions('1.9', '1.9.0')).toBe(0);
    expect(compareVersions('6.6.60.Final', '6.6.59.Final')).toBeGreaterThan(0);
    expect(compareVersions('4.10.5.1', '4.10.5.0')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  });
});

describe('isPreRelease', () => {
  it.each(['1.0.0-RC1', '6.7.0.CR2', '7.0.0-M3', '5.0.0.Beta1', '2.0.0-alpha-2', '1.1-SNAPSHOT', '1.0-preview', '26-ea', '3.0.0-rc.1', '1.0.0.M1', '2.0b1'])(
    '%s is a pre-release',
    (v) => expect(isPreRelease(v)).toBe(true),
  );
  it.each(['33.8.0-jre', '33.8.0-android', '6.6.59.Final', '6.8.1.RELEASE', '13.6.3.jre11', '1.2.3', '20260814'])(
    '%s is a release',
    (v) => expect(isPreRelease(v)).toBe(false),
  );
});

describe('qualifiers and lines', () => {
  it('compares qualifiers case-insensitively', () => {
    expect(sameQualifier('1.0.Final', '1.1.final')).toBe(true);
    expect(sameQualifier('33.8.0-jre', '33.9.0-android')).toBe(false);
    expect(sameQualifier('1.0', '1.1-RC1')).toBe(false);
  });

  it('builds lines', () => {
    expect(lineOf('2.25.6', 2)).toBe('2.25');
    expect(lineOf('2.25.6', 1)).toBe('2');
    expect(lineOf('20260814', 0)).toBe('');
  });

  it('chooses the line depth', () => {
    expect(majorDepth('5.4.2')).toBe(1);
    expect(majorDepth('0.2.0')).toBe(2);
    expect(majorDepth('20260814')).toBe(0);
    expect(lineDepth('2.25.6', ['2.25.6', '2.26.1'])).toBe(2);
    expect(lineDepth('2.25.6', ['2.25.6', '3.0.0'])).toBe(1);
    expect(lineDepth('0.11.2', [])).toBe(2);
    expect(lineDepth('20260814', ['20250107'])).toBe(0);
  });
});
