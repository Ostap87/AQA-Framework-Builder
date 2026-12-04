import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

describe('styles.css layout media queries', () => {
  it('uses one min-width breakpoint over narrow base styles, so no width falls between two rules', () => {
    const widthQueries = [...css.matchAll(/@media\s*\(([^)]*width[^)]*)\)/g)].map((m) => m[1]!.replace(/\s+/g, ''));
    expect(widthQueries).toEqual(['min-width:52rem']);
  });

  it('hides the step list by default and shows it when open or on wide screens', () => {
    expect(css).toMatch(/\n\.step-nav\s*\{\s*display:\s*none;/);
    expect(css).toMatch(/\.is-open\s*>\s*\.step-nav\s*\{\s*display:\s*block;/);
    const wide = css.slice(css.indexOf('@media (min-width: 52rem)'));
    expect(wide).toMatch(/\.step-nav-wrap\s*>\s*\.step-nav\s*\{\s*display:\s*block;/);
    expect(wide).toMatch(/\.step-nav-wrap\s*>\s*\.step-nav-toggle\s*\{\s*display:\s*none;/);
  });
});
