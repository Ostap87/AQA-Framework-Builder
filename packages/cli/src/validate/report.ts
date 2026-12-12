import { relative, sep } from 'node:path';

/** A finding of `fb validate`; `file` is absolute, `line`/`col` 1-based. */
export interface Problem {
  file?: string;
  line?: number;
  col?: number;
  message: string;
}

/** Added, changed and removed ids of one kind of catalog entity against the base catalog. */
export interface EntityDiff {
  added: string[];
  changed: string[];
  removed: string[];
}

export interface ValidateResult {
  problems: Problem[];
  counts: { options: number; steps: number; starters: number; presets: number; combos: number } | undefined;
  diff: Record<'options' | 'steps' | 'starters' | 'presets', EntityDiff> | undefined;
  skipped: string | undefined;
}

export function displayPath(file: string, cwd: string): string {
  return relative(cwd, file).split(sep).join('/');
}

function where(problem: Problem, cwd: string): string {
  if (problem.file === undefined) return '';
  const position = problem.line === undefined ? '' : `:${problem.line}:${problem.col ?? 1}`;
  return `${displayPath(problem.file, cwd)}${position}: `;
}

/** Escaping of workflow-command properties (actions/toolkit `escapeProperty`). */
function escapeProperty(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/** Escaping of workflow-command data (actions/toolkit `escapeData`). */
function escapeData(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

/** A GitHub Actions `::error` workflow command, shown as an annotation on the file and line of the pull request. */
export function githubAnnotation(problem: Problem, cwd: string): string {
  const props: string[] = [];
  if (problem.file !== undefined) props.push(`file=${escapeProperty(displayPath(problem.file, cwd))}`);
  if (problem.line !== undefined) props.push(`line=${problem.line}`, `col=${problem.col ?? 1}`);
  props.push(`title=${escapeProperty('fb validate')}`);
  return `::error ${props.join(',')}::${escapeData(problem.message)}`;
}

export function textLine(problem: Problem, cwd: string): string {
  return `${where(problem, cwd)}${problem.message}`;
}

export function verdict(result: ValidateResult): string {
  if (result.problems.length > 0) {
    return `fb validate: ${result.problems.length} problem${result.problems.length === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped})` : ''}.`;
  }
  const c = result.counts!;
  return `Catalog OK: ${c.options} options, ${c.steps} steps, ${c.starters} starters, ${c.presets} presets; ${c.combos} harness combos.`;
}

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function ids(list: string[]): string {
  return list.length === 0 ? '—' : list.map((id) => `\`${id}\``).join(', ');
}

const MAX_SUMMARY_PROBLEMS = 50;

/**
 * The Markdown summary for `$GITHUB_STEP_SUMMARY`: the verdict, the problems and the changes against the base; `language`
 * names the catalog in the heading when several are checked (plan 7a).
 */
export function summaryMarkdown(result: ValidateResult, cwd: string, language?: string): string {
  const out = [language === undefined ? '## Catalog validation' : `## Catalog validation (${language})`, ''];
  out.push(`${result.problems.length === 0 ? '✅' : '❌'} ${verdict(result)}`, '');
  if (result.problems.length > 0) {
    out.push('| File | Line | Problem |', '| --- | --- | --- |');
    for (const p of result.problems.slice(0, MAX_SUMMARY_PROBLEMS)) {
      const file = p.file === undefined ? '' : `\`${displayPath(p.file, cwd)}\``;
      out.push(`| ${file} | ${p.line ?? ''} | ${cell(p.message)} |`);
    }
    if (result.problems.length > MAX_SUMMARY_PROBLEMS) {
      out.push('', `…and ${result.problems.length - MAX_SUMMARY_PROBLEMS} more (see the job log).`);
    }
    out.push('');
  }
  if (result.diff !== undefined) {
    out.push('### Changes against the base branch', '', '| | Added | Changed | Removed |', '| --- | --- | --- | --- |');
    for (const [kind, d] of Object.entries(result.diff)) {
      out.push(`| ${kind} | ${ids(d.added)} | ${ids(d.changed)} | ${ids(d.removed)} |`);
    }
    out.push('');
  }
  return `${out.join('\n')}\n`;
}
