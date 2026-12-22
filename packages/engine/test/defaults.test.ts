import { describe, expect, it } from 'vitest';
import { defaultApplies } from '../src/defaults.ts';

describe('defaultApplies', () => {
  it('needs min of the anyOf options when min is set', () => {
    const strategy = { appliesWhen: { anyOf: ['playwright', 'selenide', 'selenium'], min: 2 } };
    expect(defaultApplies(strategy, ['selenium'], true)).toBe(false);
    expect(defaultApplies(strategy, ['selenium', 'playwright'], true)).toBe(true);
  });

  it('applies an examples item only to a project with examples', () => {
    const component = { appliesWhen: { anyOf: ['selenium'], examples: true as const } };
    expect(defaultApplies(component, ['selenium'], true)).toBe(true);
    expect(defaultApplies(component, ['selenium'], false)).toBe(false);
  });

  it('counts the listed examples options only in a project with examples', () => {
    const basePage = { appliesWhen: { anyOf: ['playwright-web', 'selenium'], examples: ['selenium'] } };
    expect(defaultApplies(basePage, ['selenium'], false)).toBe(false);
    expect(defaultApplies(basePage, ['selenium'], true)).toBe(true);
    expect(defaultApplies(basePage, ['playwright-web'], false)).toBe(true);
  });

  it('rules an item out when one of its noneOf options is chosen', () => {
    const facade = { appliesWhen: { anyOf: ['selenium'], noneOf: ['cucumber', 'serenity'] } };
    expect(defaultApplies(facade, ['selenium'], true)).toBe(true);
    expect(defaultApplies(facade, ['selenium', 'cucumber'], true)).toBe(false);
  });
});
