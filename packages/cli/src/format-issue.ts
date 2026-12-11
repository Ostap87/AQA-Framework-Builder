import type { SelectionIssue } from '@fb/engine';

/** One line for a selection issue: `[CODE] step/option: reasons (fix: step)`. */
export function formatIssue(issue: SelectionIssue): string {
  const target =
    issue.code === 'PROJECT_INVALID'
      ? `project.${issue.field}`
      : issue.optionId
        ? `${issue.stepId}/${issue.optionId}`
        : issue.stepId;
  const reasons = issue.reasons?.map((r) => r.en).join('; ');
  const fix = issue.fixStep ? ` (fix: ${issue.fixStep})` : '';
  return `[${issue.code}] ${target}${reasons ? `: ${reasons}` : ''}${fix}`;
}
