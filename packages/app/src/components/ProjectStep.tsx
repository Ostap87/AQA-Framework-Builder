import { useMemo, useState } from 'react';
import type { Ref } from 'react';
import { resolve } from '@fb/engine';
import type { Catalog, I18n, ProjectInfo, ResolvedProject, Selection, SelectionIssue, StepId } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import { buildZip } from '../model/build.ts';
import { downloadBytes } from '../model/download.ts';
import type { Action } from '../model/state.ts';
import { FileTreePreview } from './FileTreePreview.tsx';
import { IssueList } from './IssueList.tsx';
import { ModuleEditor, MODULES_ID } from './ModuleEditor.tsx';
import { ProjectFields } from './ProjectFields.tsx';
import { Summary } from './Summary.tsx';

export interface Resolution {
  /** The project Build would generate; `null` while there are issues or the module names are unusable. */
  resolved: ResolvedProject | null;
  /** The project with default module names, for the module editor; `null` while there are issues. */
  withDefaultModules: ResolvedProject | null;
  /** The selection has no issues, but its module renames are rejected by the engine. */
  modulesInvalid: boolean;
}

const tryResolve = (catalog: Catalog, selection: Selection): ResolvedProject | null => {
  try {
    return resolve(catalog, selection);
  } catch {
    return null;
  }
};

export function resolution(catalog: Catalog, selection: Selection, issues: SelectionIssue[]): Resolution {
  if (issues.length > 0) return { resolved: null, withDefaultModules: null, modulesInvalid: false };
  const { moduleRenames: _renames, ...withoutRenames } = selection;
  const withDefaultModules = tryResolve(catalog, withoutRenames);
  const resolved = tryResolve(catalog, selection);
  return { resolved, withDefaultModules, modulesInvalid: resolved === null && withDefaultModules !== null };
}

/** Both a web UI tool and an API tool are chosen, so a multi-module layout is recommended. */
export const hasWebAndApi = (selection: Selection): boolean =>
  (selection.choices['web'] ?? []).length > 0 && (selection.choices['api'] ?? []).length > 0;

export interface ProjectStepProps {
  catalog: Catalog;
  selection: Selection;
  issues: SelectionIssue[];
  headingRef: Ref<HTMLHeadingElement>;
  dispatch: (action: Action) => void;
  stepTitle: (stepId: StepId) => string;
  onGoToStep: (stepId: StepId) => void;
}

type BuildState = 'idle' | 'working' | 'failed';

/** The last step: project fields, structure and modules, a summary, a file preview and Build. */
export function ProjectStep({ catalog, selection, issues, headingRef, dispatch, stepTitle, onGoToStep }: ProjectStepProps) {
  const t = useT();
  const [build, setBuild] = useState<BuildState>('idle');
  const { resolved, withDefaultModules, modulesInvalid } = useMemo(
    () => resolution(catalog, selection, issues),
    [catalog, selection, issues],
  );
  const fieldErrors = useMemo(() => {
    const errors: Partial<Record<keyof ProjectInfo, I18n[]>> = {};
    for (const issue of issues) {
      if (issue.code !== 'PROJECT_INVALID' || issue.field === undefined) continue;
      (errors[issue.field] ??= []).push(...(issue.reasons ?? []));
    }
    return errors;
  }, [issues]);

  const blocked = resolved === null;
  const zipName = `${selection.project.artifactId}.zip`;
  const renames = selection.moduleRenames ?? {};

  const onBuild = async () => {
    if (blocked || build === 'working') return;
    setBuild('working');
    try {
      const bytes = await buildZip(selection, catalog);
      downloadBytes(bytes, zipName, 'application/zip');
      setBuild('idle');
    } catch {
      setBuild('failed');
    }
  };

  return (
    <section className="step project-step" aria-labelledby="project-title">
      <h2 id="project-title" ref={headingRef} tabIndex={-1}>
        {t('step.project')}
      </h2>

      <IssueList
        catalog={catalog}
        issues={issues}
        modulesInvalid={modulesInvalid}
        stepTitle={stepTitle}
        onGoToStep={onGoToStep}
      />

      <section aria-labelledby="project-details-title">
        <h3 id="project-details-title">{t('project.details')}</h3>
        <ProjectFields
          project={selection.project}
          errors={fieldErrors}
          onChange={(change) => dispatch({ type: 'setProjectField', ...change })}
        />
      </section>

      <fieldset className="structure">
        <legend>{t('structure.legend')}</legend>
        {(['single', 'multi'] as const).map((structure) => (
          <div className="field-check" key={structure}>
            <input
              id={`structure-${structure}`}
              type="radio"
              name="structure"
              value={structure}
              checked={selection.structure === structure}
              aria-describedby={`structure-${structure}-hint`}
              onChange={() => dispatch({ type: 'setStructure', structure })}
            />
            <label htmlFor={`structure-${structure}`}>{t(`structure.${structure}`)}</label>
            <p className="field-hint" id={`structure-${structure}-hint`}>
              {t(`structure.${structure}Hint`)}
            </p>
          </div>
        ))}
        {hasWebAndApi(selection) && (
          <p className="tip">
            <span aria-hidden="true">💡 </span>
            {t('structure.recommendMulti')}
          </p>
        )}
      </fieldset>

      {selection.structure === 'multi' && (
        <section aria-labelledby={MODULES_ID}>
          <h3 id={MODULES_ID} tabIndex={-1}>
            {t('modules.title')}
          </h3>
          {withDefaultModules !== null ? (
            <ModuleEditor
              tree={withDefaultModules.modules}
              renames={renames}
              onRename={(from, to) => dispatch({ type: 'renameModule', from, to })}
            />
          ) : (
            <p className="field-hint">{t('modules.unavailable')}</p>
          )}
          {Object.keys(renames).length > 0 && (
            <button
              type="button"
              onClick={() => Object.keys(renames).forEach((from) => dispatch({ type: 'renameModule', from, to: '' }))}
            >
              {t('modules.reset')}
            </button>
          )}
        </section>
      )}

      <section aria-labelledby="project-summary-title">
        <h3 id="project-summary-title">{t('summary.title')}</h3>
        {resolved !== null ? (
          <Summary options={resolved.options} />
        ) : (
          <p className="field-hint">{t('summary.unavailable')}</p>
        )}
      </section>

      <div className="build">
        <button
          type="button"
          className="primary"
          aria-disabled={blocked || build === 'working'}
          aria-describedby="build-note"
          onClick={() => void onBuild()}
        >
          {t('nav.build')}
        </button>
        <p id="build-note" className="field-hint">
          {blocked ? t('build.blocked') : t('build.ready', { file: zipName })}
        </p>
        <p role="status" className="build-status">
          {build === 'working' ? t('build.working') : build === 'failed' ? t('build.failed') : ''}
        </p>
      </div>

      <section aria-labelledby="project-files-title">
        <h3 id="project-files-title">{t('preview.title')}</h3>
        <FileTreePreview catalog={catalog} selection={selection} />
      </section>
    </section>
  );
}
