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

/** The custom properties declared in the first `:root { ... }` block after `from`. */
function tokens(from: number): Record<string, string> {
  const start = css.indexOf(':root {', from);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG 2.x contrast ratio. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The body of the first rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`\\n${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  expect(match, selector).not.toBeNull();
  return match![1]!;
}

const light = tokens(0);
const dark = { ...light, ...tokens(css.indexOf('@media (prefers-color-scheme: dark)')) };
const backgrounds = ['--bg', '--surface', '--card-bg', '--selected-bg'];

describe.each([
  ['light', light],
  ['dark', dark],
])('styles.css %s theme colours', (_name, theme) => {
  it.each(['--text', '--muted', '--accent', '--warn', '--danger', '--ok'])('%s text keeps 4.5:1 on every background', (fg) => {
    for (const bg of backgrounds) expect(contrast(theme[fg]!, theme[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('warning text keeps 4.5:1 on the warning background and the accent text on the accent', () => {
    expect(contrast(theme['--warn']!, theme['--warn-bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme['--accent-text']!, theme['--accent']!)).toBeGreaterThanOrEqual(4.5);
  });

  it('tile and panel outlines keep 3:1 against the page, the panels and the tiles (WCAG 1.4.11)', () => {
    for (const bg of ['--bg', '--surface', '--card-bg']) {
      expect(contrast(theme['--card-border']!, theme[bg]!), `--card-border on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('the selection accent and the focus ring keep 3:1 against every background', () => {
    for (const bg of backgrounds) {
      expect(contrast(theme['--accent']!, theme[bg]!), `--accent on ${bg}`).toBeGreaterThanOrEqual(3);
      expect(contrast(theme['--focus']!, theme[bg]!), `--focus on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('a selected tile stands out from an unselected one, and a tile from the page', () => {
    expect(contrast(theme['--selected-bg']!, theme['--card-bg']!)).toBeGreaterThanOrEqual(1.25);
    expect(theme['--card-bg']).not.toBe(theme['--bg']);
  });
});

describe('styles.css tiles and highlights use the contrast tokens', () => {
  it('tiles sit on their own background inside a 3:1 outline', () => {
    const card = rule('.card');
    expect(card).toMatch(/border:\s*1px solid var\(--card-border\)/);
    expect(card).toMatch(/background:\s*var\(--card-bg\)/);
  });

  it('a selected tile has the selection background, an accent border and an accent stripe', () => {
    const selected = rule('.card.is-selected');
    expect(selected).toMatch(/background:\s*var\(--selected-bg\)/);
    expect(selected).toMatch(/border:\s*2px solid var\(--accent\)/);
    expect(selected).toMatch(/box-shadow:\s*inset [^;]*var\(--accent\)/);
  });

  it('the current step uses the selection background', () => {
    expect(rule(".step-link[aria-current='step']")).toMatch(/background:\s*var\(--selected-bg\)/);
  });

  // Plan y4a: every status has its own text and icon colour, taken from the tokens checked above.
  it.each([
    ['.step-status', '--muted'],
    ['.status-current .step-status-icon', '--accent'],
    ['.status-visited .step-status-icon', '--ok'],
    ['.status-requiredEmpty .step-status', '--warn'],
    ['.status-issue .step-status', '--danger'],
  ])('%s uses %s, readable on the page, a hovered step and the current step', (selector, token) => {
    expect(rule(selector)).toMatch(new RegExp(`color:\\s*var\\(${token}\\)`));
    for (const theme of [light, dark]) {
      for (const bg of ['--bg', '--surface', '--selected-bg']) {
        expect(contrast(theme[token]!, theme[bg]!), `${token} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(['.starters', '.tutorial', '.domain', '.structure'])('the %s panel has a 3:1 outline', (selector) => {
    expect(rule(selector)).toMatch(/border:\s*1px solid var\(--card-border\)/);
  });
});
