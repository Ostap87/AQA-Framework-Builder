import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { displayProject, evaluate, selectionLanguage } from '@fb/engine';
import type { Catalog, I18n, OptionId, ProjectInfo, Selection, SelectionIssue, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { downloadBytes } from '../model/download.ts';
import { LoadError, loadPart } from '../model/load-part.ts';
import type { Resolution } from '../model/resolution.ts';
import { hasWebAndApi, supportedStructures } from '../model/state.ts';
import type { Action } from '../model/state.ts';
import { ComplexityPanel } from './ComplexityPanel.tsx';
import { FileTreePreview } from './FileTreePreview.tsx';
import { IssueList } from './IssueList.tsx';
import { ModuleEditor, MODULES_ID } from './ModuleEditor.tsx';
import { ProjectFields } from './ProjectFields.tsx';
import { Summary } from './Summary.tsx';

export interface ProjectStepProps {
  catalog: Catalog;
  /** Plan 6c: `catalog` with the texts the selection shows (`applyTexts`), for names, reasons and the summary. */
  shown: Catalog;
  selection: Selection;
  issues: SelectionIssue[];
  /** `resolution(catalog, selection, issues)`, computed by the App (the step nav needs it too). */
  resolution: Resolution;
  headingRef: Ref<HTMLHeadingElement>;
  dispatch: (action: Action) => void;
  stepTitle: (stepId: StepId) => string;
  onGoToStep: (stepId: StepId) => void;
}

type BuildState = { kind: 'idle' | 'working' | 'failedLoad' } | { kind: 'done'; file: string } | { kind: 'failed'; message: string };

/** The last step: project fields, structure and modules, a summary, complexity and catalog freshness, Build and a file preview. */
export function ProjectStep({
  catalog,
  shown,
  selection,
  issues,
  resolution,
  headingRef,
  dispatch,
  stepTitle,
  onGoToStep,
}: ProjectStepProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const domain = catalog.presets?.find((p) => p.id === selection.preset);
  const [build, setBuild] = useState<BuildState>({ kind: 'idle' });
  const { resolved, defaultModules, problem } = resolution;
  // A result belongs to the selection it was built from; any change clears it. A part that did not load stays missing.
  useEffect(() => setBuild((b) => (b.kind === 'failed' || b.kind === 'done' ? { kind: 'idle' } : b)), [selection]);
  const fieldErrors = useMemo(() => {
    const errors: Partial<Record<keyof ProjectInfo, I18n[]>> = {};
    for (const issue of issues) {
      if (issue.code !== 'PROJECT_INVALID' || issue.field === undefined) continue;
      (errors[issue.field] ??= []).push(...(issue.reasons ?? []));
    }
    return errors;
  }, [issues]);

  const warnings = useMemo(() => {
    const result: Record<OptionId, I18n[]> = {};
    for (const [id, state] of Object.entries(evaluate(shown, selection))) {
      if (state.state !== 'hidden' && state.warnings.length > 0) result[id] = state.warnings;
    }
    return result;
  }, [shown, selection]);
  const summaryOptions = useMemo(() => (resolved !== null ? displayProject(resolved).options : null), [resolved]);

  const blocked = resolved === null;
  const zipName = `${selection.project.artifactId}.zip`;
  const renames = selection.moduleRenames ?? {};
  const structures = supportedStructures(catalog);

  // The selection on the screen, for a build that ends after a change: its result says nothing about the new one.
  const current = useRef(selection);
  current.current = selection;
  const onBuild = async () => {
    if (blocked || build.kind === 'working') return;
    setBuild({ kind: 'working' });
    try {
      // The generator and templates load on first use, outside the initial chunk.
      const { buildZip } = await loadPart(() => import('../model/build.ts'));
      const bytes = await buildZip(selection, catalog);
      downloadBytes(bytes, zipName, 'application/zip');
      setBuild(current.current === selection ? { kind: 'done', file: zipName } : { kind: 'idle' });
    } catch (error) {
      if (current.current !== selection && !(error instanceof LoadError)) setBuild({ kind: 'idle' });
      else setBuild(error instanceof LoadError ? { kind: 'failedLoad' } : { kind: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  };
  const buildStatus = () => {
    switch (build.kind) {
      case 'idle':
        return '';
      case 'working':
        return t('build.working');
      case 'done':
        return t('build.done', { file: build.file });
      case 'failed':
        return t('build.failed', { message: build.message });
      case 'failedLoad':
        return t('build.failedLoad');
    }
  };

  return (
    <section className="step project-step" aria-labelledby="project-title">
      <h2 id="project-title" ref={headingRef} tabIndex={-1}>
        {t('step.project')}
      </h2>

      <IssueList
        catalog={shown}
        issues={issues}
        problem={problem}
        stepTitle={stepTitle}
        onGoToStep={onGoToStep}
        onRemove={(stepId, optionId) => dispatch({ type: 'toggleOption', stepId, optionId })}
      />

      <section aria-labelledby="project-details-title">
        <h3 id="project-details-title">{t('project.details')}</h3>
        <ProjectFields
          project={selection.project}
          language={selectionLanguage(selection)}
          errors={fieldErrors}
          onChange={(change) => dispatch({ type: 'setProjectField', ...change })}
        />
      </section>

      {/* A language with one structure has nothing to choose here. */}
      {structures.length > 1 && (
        <fieldset className="structure">
          <legend>{t('structure.legend')}</legend>
          {structures.map((structure) => (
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
          {hasWebAndApi(selection) && structures.includes('multi') && (
            <p className="tip">
              <span aria-hidden="true">💡 </span>
              {t('structure.recommendMulti')}
            </p>
          )}
        </fieldset>
      )}

      {selection.structure === 'multi' && (
        <section aria-labelledby={MODULES_ID}>
          <h3 id={MODULES_ID} tabIndex={-1}>
            {t('modules.title')}
          </h3>
          {selectionLanguage(selection) === 'csharp' ? (
            <p className="field-hint">{t('modules.csharp')}</p>
          ) : defaultModules !== null ? (
            <ModuleEditor
              tree={defaultModules}
              rootName={selection.project.artifactId}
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
        {domain !== undefined && <p className="summary-domain">{t('summary.domain', { name: domain.title[lang] })}</p>}
        {summaryOptions !== null ? (
          <Summary options={summaryOptions} steps={shown.steps} warnings={warnings} language={selectionLanguage(selection)} />
        ) : (
          <p className="field-hint">{t('summary.unavailable')}</p>
        )}
      </section>

      {resolved !== null && <ComplexityPanel resolved={resolved} stepTitle={stepTitle} />}

      <div className="build">
        <button
          type="button"
          className="primary"
          aria-disabled={blocked || build.kind === 'working'}
          aria-describedby="build-note"
          onClick={() => void onBuild()}
        >
          {t('nav.build')}
        </button>
        <p id="build-note" className="field-hint">
          {blocked ? t('build.blocked') : t('build.ready', { file: zipName })}
        </p>
        <p role="status" className={build.kind === 'done' ? 'build-status is-done' : 'build-status'}>
          {buildStatus()}
        </p>
        {build.kind === 'failedLoad' && (
          <button type="button" onClick={() => location.reload()}>
            {t('build.reload')}
          </button>
        )}
      </div>

      <section aria-labelledby="project-files-title">
        <h3 id="project-files-title">{t('preview.title')}</h3>
        <FileTreePreview catalog={catalog} selection={selection} unavailable={issues.length > 0} />
      </section>
    </section>
  );
}
