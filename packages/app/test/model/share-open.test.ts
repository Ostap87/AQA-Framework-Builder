import { describe, expect, it } from 'vitest';
import { openShareLink } from '../../src/model/share-open.ts';
import { toShareHash } from '../../src/model/share.ts';
import { createReducer, initialState } from '../../src/model/state.ts';
import type { AppState } from '../../src/model/state.ts';
import { smallCatalog } from './fixtures.ts';

const current: AppState = createReducer(smallCatalog)({ ...initialState(smallCatalog), lang: 'en' }, { type: 'goToStep', index: 1 });
const other = { ...current.selection, choices: { ...current.selection.choices, web: ['selenide'] } };

describe('openShareLink', () => {
  it('opens the shared selection on the Project step and keeps the replaced state', () => {
    const r = openShareLink(smallCatalog, current, toShareHash(other), true);
    expect(r).toMatchObject({ ok: true, dropped: [], previous: current });
    if (!r.ok) return;
    expect(r.state.selection).toEqual(other);
    expect(r.state.stepIndex).toBe(smallCatalog.steps.length);
    expect(r.state.lang).toBe('en');
  });

  it('adds the Project step to the visited ones; on an empty browser only Project is visited (plan y4a)', () => {
    const visited = (hasPrevious: boolean) => {
      const r = openShareLink(smallCatalog, current, toShareHash(other), hasPrevious);
      return r.ok ? r.state.visited : null;
    };
    expect(visited(true)).toEqual(['build', 'web', 'project']);
    expect(visited(false)).toEqual(['project']);
  });

  it('keeps no previous state when there was none', () => {
    expect(openShareLink(smallCatalog, current, toShareHash(other), false)).toMatchObject({ ok: true, previous: null });
  });

  it('keeps no previous state when the link holds the same selection (key order ignored)', () => {
    const { project, structure, choices } = current.selection;
    const reordered = { choices, structure, project: Object.fromEntries(Object.entries(project).reverse()) };
    const r = openShareLink(smallCatalog, current, toShareHash(reordered as never), true);
    expect(r).toMatchObject({ ok: true, previous: null });
  });

  it('applies the link like replaceSelection (touched flags follow the shared project)', () => {
    const shared = { ...other, project: { ...other.project, artifactId: 'hand-made' } };
    const r = openShareLink(smallCatalog, current, toShareHash(shared), true);
    const expected = createReducer(smallCatalog)(current, { type: 'replaceSelection', selection: shared });
    if (r.ok) expect(r.state.touched).toEqual(expected.touched);
    expect(r.ok).toBe(true);
  });

  it('returns the bilingual error of a damaged link', () => {
    const r = openShareLink(smallCatalog, current, '#cfg=%%%damaged', true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.uk).not.toBe(r.error.en);
  });
});
