import type { SelectionIssue } from '@fb/engine';

/** What the step navigation says about a step, in order of priority: the first status that applies is shown (plan y4a). */
export type StepStatus = 'issue' | 'requiredEmpty' | 'current' | 'skipped' | 'visited' | 'notVisited';

export interface StepStatusItem {
  /** A catalog step id or `project`. */
  id: string;
  /**
   * An optional catalog step with nothing chosen or added automatically and no implicit default: once left or passed
   * it counts as skipped.
   */
  skippable?: boolean;
}

/** The problem of one step from the current selection issues, if it has any. */
function problem(stepId: string, issues: readonly SelectionIssue[]): 'issue' | 'requiredEmpty' | undefined {
  const own = issues.filter((i) => i.stepId === stepId);
  if (own.some((i) => i.code !== 'REQUIRED_STEP_EMPTY')) return 'issue';
  return own.length > 0 ? 'requiredEmpty' : undefined;
}

/**
 * The status of every step in `items` (the catalog steps, then Project). A step is passed when a later one has been
 * opened. A step that holds defaults the user has not looked at stays `notVisited`.
 */
export function stepStatuses(
  items: readonly StepStatusItem[],
  current: number,
  visited: readonly string[],
  issues: readonly SelectionIssue[],
): StepStatus[] {
  const opened = new Set(visited);
  const furthest = items.reduce((max, item, index) => (opened.has(item.id) ? Math.max(max, index) : max), current);
  return items.map((item, index) => {
    const own = problem(item.id, issues);
    if (own !== undefined) return own;
    if (index === current) return 'current';
    if (item.skippable === true && (opened.has(item.id) || index < furthest)) return 'skipped';
    return opened.has(item.id) ? 'visited' : 'notVisited';
  });
}
