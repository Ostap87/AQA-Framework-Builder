import type { SelectionIssue, Step } from '@fb/engine';

/** Whether the catalog marks key steps (`Step.simple`): without them simple mode has nothing to leave out. */
export function hasSimpleMode(steps: readonly Pick<Step, 'simple'>[]): boolean {
  return steps.some((s) => s.simple === true) && steps.some((s) => s.simple !== true);
}

/**
 * The indexes of the steps the wizard lists, in order; `steps.length` is the Project step, which is always there. In
 * simple mode (plan v5, R-U290): the key steps, the first step (it holds the tutorial, the domains and the presets), the
 * open step and every step with a problem, so nothing that blocks the project is out of sight.
 */
export function listedSteps(steps: readonly Pick<Step, 'id' | 'simple'>[], simple: boolean, current: number, issues: readonly SelectionIssue[]): number[] {
  const all = [...steps.map((_, index) => index), steps.length];
  if (!simple || !hasSimpleMode(steps)) return all;
  const problems = new Set(issues.map((i) => i.stepId));
  return all.filter((index) => {
    const step = steps[index];
    return step === undefined || step.simple === true || index === 0 || index === current || problems.has(step.id);
  });
}
