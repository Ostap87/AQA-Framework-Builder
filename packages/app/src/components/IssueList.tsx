import { useContext } from 'react';
import type { Catalog, ProjectInfo, SelectionIssue, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { fieldId, fieldLabelKey } from './ProjectFields.tsx';
import { MODULES_ID } from './ModuleEditor.tsx';
import type { ResolveProblem } from '../model/resolution.ts';

export const ISSUES_ID = 'project-issues';

export interface IssueListProps {
  catalog: Catalog;
  issues: SelectionIssue[];
  /** No issues, yet the project cannot be resolved (module names, or anything else the engine rejects). */
  problem: ResolveProblem | null;
  stepTitle: (stepId: StepId) => string;
  onGoToStep: (stepId: StepId) => void;
  /** Deselects a selected option that is unavailable (R-C189); absent: no "Remove" action. */
  onRemove?: ((stepId: StepId, optionId: string) => void) | undefined;
}

const focusById = (id: string) => document.getElementById(id)?.focus();

/** Every problem that blocks Build, in the active language, each with a control that leads to its fix. */
export function IssueList({ catalog, issues, problem, stepTitle, onGoToStep, onRemove }: IssueListProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const count = issues.length + (problem !== null ? 1 : 0);
  if (count === 0) return null;
  const optionName = (id: string | undefined) => catalog.options.find((o) => o.id === id)?.name ?? id ?? '';
  // A selected option that became unavailable can be removed, unless its step needs exactly one choice.
  const removable = (issue: SelectionIssue) => {
    if (onRemove === undefined || issue.code !== 'SELECTED_DISABLED' || issue.optionId === undefined) return false;
    const step = catalog.steps.find((s) => s.id === issue.stepId);
    return step !== undefined && !(step.select === 'single' && step.required);
  };

  const item = (issue: SelectionIssue) => {
    if (issue.code === 'PROJECT_INVALID' && issue.field !== undefined) {
      const field: keyof ProjectInfo = issue.field;
      const label = t(fieldLabelKey(field));
      return (
        <>
          <strong>{label}:</strong> {issue.reasons?.map((r) => r[lang]).join(' ')}{' '}
          <button type="button" className="link-button" onClick={() => focusById(fieldId(field))}>
            {t('issues.goToField', { field: label })}
          </button>
        </>
      );
    }
    const option = optionName(issue.optionId);
    const text =
      issue.code === 'PROJECT_INVALID' ? '' : t(`issue.${issue.code}`, { option });
    return (
      <>
        <strong>{stepTitle(issue.stepId)}:</strong> {text}
        {issue.reasons !== undefined && issue.reasons.length > 0 && ` ${issue.reasons.map((r) => r[lang]).join(' ')}`}{' '}
        <button type="button" className="link-button" onClick={() => onGoToStep(issue.fixStep ?? issue.stepId)}>
          {t('option.goToStep', { title: stepTitle(issue.fixStep ?? issue.stepId) })}
        </button>
        {removable(issue) && (
          <>
            {' '}
            <button type="button" className="link-button" onClick={() => onRemove?.(issue.stepId, issue.optionId!)}>
              {t('option.remove', { option })}
            </button>
          </>
        )}
      </>
    );
  };

  return (
    <section className="issues" id={ISSUES_ID} aria-labelledby={`${ISSUES_ID}-title`}>
      <h3 id={`${ISSUES_ID}-title`}>{t('issues.title', { count })}</h3>
      <ul>
        {issues.map((issue, index) => (
          <li key={`${issue.code}:${issue.stepId}:${issue.optionId ?? issue.field ?? ''}:${index}`}>{item(issue)}</li>
        ))}
        {problem?.kind === 'modules' && (
          <li>
            <strong>{t('modules.title')}:</strong> {t('issue.modules')}{' '}
            <button type="button" className="link-button" onClick={() => focusById(MODULES_ID)}>
              {t('issues.goToModules')}
            </button>
          </li>
        )}
        {problem?.kind === 'generate' && (
          <li>
            <strong>{t('issues.generateTitle')}:</strong> {t('issue.generate', { message: problem.message })}
          </li>
        )}
      </ul>
    </section>
  );
}
