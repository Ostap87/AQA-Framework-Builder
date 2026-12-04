import { describe, expect, it } from 'vitest';
import { UI } from '../src/i18n/ui.ts';
import type { UiKey } from '../src/i18n/ui.ts';
import { translate } from '../src/i18n/useT.ts';

describe('UI strings', () => {
  it('en and uk have identical key sets', () => {
    expect(Object.keys(UI.uk).sort()).toEqual(Object.keys(UI.en).sort());
  });

  it('has no empty strings', () => {
    for (const lang of ['en', 'uk'] as const) {
      for (const [key, value] of Object.entries(UI[lang])) expect(value.trim(), `${lang}:${key}`).not.toBe('');
    }
  });

  it('uses the same {placeholders} in both languages', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(UI.en) as UiKey[]) expect(vars(UI.uk[key]), key).toEqual(vars(UI.en[key]));
  });
});

describe('translate', () => {
  it('interpolates {vars} and leaves unknown placeholders alone', () => {
    const text = translate('en', 'notice.dropped', { count: 2, items: 'a/b' });
    expect(text).toContain('2');
    expect(text).toContain('a/b');
    expect(translate('en', 'notice.dropped')).toContain('{count}');
  });

  it('picks the language', () => {
    expect(translate('uk', 'nav.back')).toBe(UI.uk['nav.back']);
    expect(translate('en', 'nav.back')).toBe(UI.en['nav.back']);
    expect(UI.uk['nav.back']).not.toBe(UI.en['nav.back']);
  });
});
