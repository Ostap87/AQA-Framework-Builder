import { describe, expect, it } from 'vitest';
import type { SelectionIssue } from '@fb/engine';
import { stepStatuses } from '../../src/model/step-status.ts';
import type { StepStatusItem } from '../../src/model/step-status.ts';

/** Four catalog steps (the second and third optional and empty), then Project. */
const items: StepStatusItem[] = [
  { id: 'build' },
  { id: 'web', skippable: true },
  { id: 'logging', skippable: true },
  { id: 'runner' },
  { id: 'project' },
];
const at = (current: number, visited: string[], issues: SelectionIssue[] = []) => stepStatuses(items, current, visited, issues);
const empty = (stepId: string): SelectionIssue => ({ code: 'REQUIRED_STEP_EMPTY', stepId });
const broken = (stepId: string): SelectionIssue => ({ code: 'SELECTED_DISABLED', stepId, optionId: 'x' });

describe('stepStatuses (plan y4a)', () => {
  it('a fresh wizard: the first step is current, the rest is not visited, defaults or not', () => {
    expect(at(0, ['build'])).toEqual(['current', 'notVisited', 'notVisited', 'notVisited', 'notVisited']);
  });

  it('an optional empty step that was opened and left is skipped, an opened step with a choice is visited', () => {
    expect(at(0, ['build', 'web', 'runner'])).toEqual(['current', 'skipped', 'skipped', 'visited', 'notVisited']);
    expect(at(3, ['build', 'web', 'runner'])[0]).toBe('visited');
  });

  it('a passed optional empty step is skipped without being opened; a passed step with a choice is not visited', () => {
    expect(at(4, ['project'])).toEqual(['notVisited', 'skipped', 'skipped', 'notVisited', 'current']);
  });

  it('the furthest step opened counts, not the current one', () => {
    expect(at(0, ['build', 'project'])).toEqual(['current', 'skipped', 'skipped', 'notVisited', 'visited']);
  });

  it('an optional empty step ahead of every opened step is not visited', () => {
    expect(at(1, ['build', 'web'])[2]).toBe('notVisited');
  });

  it('the current step is current even when it is optional and empty, or missing from the list', () => {
    expect(at(1, ['build', 'web'])[1]).toBe('current');
    expect(at(1, [])[1]).toBe('current');
  });

  it('a problem wins over every other status, on the current step too; an issue wins over required-empty', () => {
    expect(at(0, ['build'], [empty('build')])[0]).toBe('requiredEmpty');
    expect(at(0, ['build'], [broken('build')])[0]).toBe('issue');
    expect(at(0, ['build'], [empty('build'), broken('build')])[0]).toBe('issue');
    expect(at(4, ['build', 'web', 'project'], [broken('web'), empty('runner')])).toEqual([
      'visited',
      'issue',
      'skipped',
      'requiredEmpty',
      'current',
    ]);
    expect(at(0, ['build'], [{ code: 'PROJECT_INVALID', stepId: 'project' }])[4]).toBe('issue');
  });
});
