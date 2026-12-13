export { diffLines, mergeLines, MAX_EDIT_DISTANCE } from './diff3.ts';
export type { Hunk as LineHunk, MergeLabels, MergeResult } from './diff3.ts';
export { decodeText, equivalent as equivalentContent, normalizeText } from './text.ts';
export type { Content as FileContent } from './text.ts';
export { assertSafeTreePath } from './paths.ts';
export { ATTENTION_STATUSES, needsAttention, planUpgrade, SIDE_FILE_SUFFIX, STAMP_PATH } from './plan.ts';
export type { UpgradeAction, UpgradeEntry, UpgradeInput, UpgradePlan, UpgradeStatus } from './plan.ts';
export { countStatuses, renderUpgradeReport, REPORT_MARKER, REPORT_PATHS, summarizeUpgrade } from './report.ts';
export type { UpgradeReportMeta } from './report.ts';
