import { decompressFromEncodedURIComponent } from 'lz-string';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT } from '../../src/model/state.ts';
import { fromShareHash, toShareHash } from '../../src/model/share.ts';
import { uiMessage } from '../../src/i18n/ui.ts';
import { smallCatalog } from './fixtures.ts';

const selection = {
  project: DEFAULT_PROJECT,
  structure: 'multi' as const,
  choices: { build: ['maven'], web: ['selenide'], logging: ['slf4j', 'log4j'] },
  moduleRenames: { core: 'engine' },
};

describe('share link', () => {
  it('round-trips a selection through the hash', () => {
    const hash = toShareHash(selection);
    expect(hash.startsWith('#cfg=')).toBe(true);
    expect(hash).toMatch(/^#cfg=[A-Za-z0-9+\-$]+$/);
    expect(fromShareHash(hash, smallCatalog)).toEqual({ ok: true, selection, dropped: [] });
  });

  it('accepts the hash without the leading #', () => {
    expect(fromShareHash(toShareHash(selection).slice(1), smallCatalog).ok).toBe(true);
  });

  it('returns a bilingual error for garbage, never throws', () => {
    for (const hash of ['#cfg=@@@', '#cfg=', '', '#other=abc', '#cfg=NoIgIgDgxgNgpgOwEQ', '#cfg=%E0%A4%A']) {
      const r = fromShareHash(hash, smallCatalog);
      expect(r.ok, hash).toBe(false);
      if (!r.ok) {
        expect(r.error.en).not.toBe('');
        expect(r.error.uk).not.toBe(r.error.en);
      }
    }
  });

  it('rejects a body over 100000 characters even when it would decode', () => {
    // Pseudo-random text compresses poorly, so the hash body grows past the cap.
    let seed = 1;
    const noise = Array.from({ length: 200_000 }, () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return String.fromCharCode(97 + (seed % 26));
    }).join('');
    const big = { ...selection, project: { ...DEFAULT_PROJECT, description: noise } };
    const hash = toShareHash(big);
    const body = hash.slice('#cfg='.length);
    expect(body.length).toBeGreaterThan(100_000);
    // Without the cap this body would decode to the selection.
    expect(JSON.parse(decompressFromEncodedURIComponent(body))).toEqual(big);
    expect(fromShareHash(hash, smallCatalog)).toEqual({ ok: false, error: uiMessage('error.share.invalid') });
  });
});
