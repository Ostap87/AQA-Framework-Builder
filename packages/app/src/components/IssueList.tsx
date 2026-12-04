import { useContext } from 'react';
import type { Catalog, ProjectInfo, SelectionIssue, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { fieldId, fieldLabelKey } from './ProjectFields.tsx';
import { MODULES_ID } from './ModuleEditor.tsx';

export const ISSUES_ID = 'project-issues';

export interface IssueListProps {
  catalog: Catalog;
  issues: SelectionIssue[];
  /** The selection is valid, but the module names cannot be used. */
  modulesInvalid: boolean;
  stepTitle: (stepId: StepId) => string;
  onGoToStep: (stepId: StepId) => void;
}

const focusById = (id: string) => document.getElementById(id)?.focus();

/** Every problem that blocks Build, in the active language, each with a control that leads to its fix. */
export function IssueList({ catalog, issues, modulesInvalid, stepTitle, onGoToStep }: IssueListProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const count = issues.length + (modulesInvalid ? 1 : 0);
  if (count === 0) return null;
  const optionName = (id: string | undefined) => catalog.options.find((o) => o.id === id)?.name ?? id ?? '';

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
        {modulesInvalid && (
          <li>
            <strong>{t('modules.title')}:</strong> {t('issue.modules')}{' '}
            <button type="button" className="link-button" onClick={() => focusById(MODULES_ID)}>
              {t('issues.goToModules')}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
