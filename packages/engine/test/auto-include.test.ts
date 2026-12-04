import { describe, expect, it } from 'vitest';
import type { Option } from '../src/types.ts';
import { autoIncludeRefs, autoIncludeTargets } from '../src/auto-include.ts';

const owner = (autoInclude: Option['autoInclude']): Option => ({ autoInclude }) as Option;
const sel = (...ids: string[]): ReadonlySet<string> => new Set(ids);

describe('autoIncludeTargets', () => {
  it('applies a plain entry always and ifSelected when any listed option is selected', () => {
    const o = owner(['p', { option: 'q', ifSelected: ['a', 'b'] }]);
    expect(autoIncludeTargets(o, sel(), sel())).toEqual(['p']);
    expect(autoIncludeTargets(o, sel('b'), sel('b'))).toEqual(['p', 'q']);
  });

  it('unlessSelected alone applies while none of the listed options is explicitly selected', () => {
    const o = owner([{ option: 'b', unlessSelected: ['c'] }]);
    expect(autoIncludeTargets(o, sel(), sel())).toEqual(['b']);
    expect(autoIncludeTargets(o, sel('c'), sel('c'))).toEqual([]);
    expect(autoIncludeTargets(owner([{ option: 'b', unlessSelected: ['c', 'd'] }]), sel('d'), sel('d'))).toEqual([]);
  });

  it('unlessSelected ignores options that are only auto-included (order independent)', () => {
    const o = owner([{ option: 'b', unlessSelected: ['c'] }]);
    expect(autoIncludeTargets(o, sel('x', 'c'), sel('x'))).toEqual(['b']);
  });

  it('ifSelected sees auto-included options, unlessSelected only explicit ones', () => {
    const o = owner([{ option: 'b', ifSelected: ['a'], unlessSelected: ['c'] }]);
    expect(autoIncludeTargets(o, sel('a', 'c'), sel('a', 'c'))).toEqual([]);
    expect(autoIncludeTargets(o, sel('a'), sel('a'))).toEqual(['b']);
    expect(autoIncludeTargets(o, sel('a', 'c'), sel('a'))).toEqual(['b']);
    expect(autoIncludeTargets(o, sel(), sel())).toEqual([]);
  });
});

describe('autoIncludeRefs', () => {
  it('lists target, ifSelected and unlessSelected ids', () => {
    const o = owner([{ option: 'b', ifSelected: ['a'], unlessSelected: ['c'] }, 'd']);
    expect(autoIncludeRefs(o)).toEqual(['b', 'a', 'c', 'd']);
  });
});
