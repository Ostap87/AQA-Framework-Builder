import { useContext, useId } from 'react';
import type { Catalog, OptionId, OptionState, Selection, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { tutorialStep } from '../model/state.ts';
import { CaveatBadges } from './Badges.tsx';
import { OptionReasons } from './OptionReasons.tsx';
import { visibleOptions } from './StepView.tsx';

export interface TutorialPanelProps {
  catalog: Catalog;
  selection: Selection;
  states: Record<OptionId, OptionState>;
  onToggle: (stepId: StepId, optionId: OptionId) => void;
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
}

/**
 * The tutorial, first on the first screen (plan y4a; its place: plan w1, R-U203): a compact radio group over the choice of the
 * tutorial step, so both places always show the same. Names, summaries and availability come from the catalog.
 */
export function TutorialPanel({ catalog, selection, states, onToggle, onGoToStep, stepTitle }: TutorialPanelProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const step = tutorialStep(catalog);
  if (step === undefined) return null;
  const options = visibleOptions(catalog, step, states);
  if (options.length === 0) return null;
  const chosen = selection.choices[step.id]?.[0];
  const optionName = (optionId: string) => catalog.options.find((o) => o.id === optionId)?.name ?? optionId;
  return (
    <section className="tutorial" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{step.title[lang]}</h2>
      <p className="step-hint" id={`${id}-hint`}>
        {t('tutorial.hint', { title: step.title[lang] })}
      </p>
      <div className="tutorial-options" role="radiogroup" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
        <div className="tutorial-option">
          <label>
            <input
              type="radio"
              name={`${id}-tutorial`}
              value=""
              checked={chosen === undefined}
              onChange={() => {
                if (chosen !== undefined) onToggle(step.id, chosen); // toggling the chosen option clears an optional step
              }}
              aria-describedby={`${id}-none`}
            />
            {t('option.none')}
          </label>
          <p className="field-hint" id={`${id}-none`}>
            {t('tutorial.noneSummary')}
          </p>
        </div>
        {options.map(({ option, state }) => {
          const summaryId = `${id}-${option.id}`;
          const reasonsId = `${summaryId}-reasons`;
          const unavailable = state.state === 'disabled';
          return (
            <div className="tutorial-option" key={option.id}>
              <label>
                <input
                  type="radio"
                  name={`${id}-tutorial`}
                  value={option.id}
                  checked={chosen === option.id}
                  // As on the option cards: a chosen option that became unavailable stays operable.
                  disabled={unavailable && chosen !== option.id}
                  onChange={() => onToggle(step.id, option.id)}
                  aria-describedby={unavailable ? `${summaryId} ${reasonsId}` : summaryId}
                />
                {option.name}
              </label>
              <CaveatBadges warnings={state.warnings} />
              <p className="field-hint" id={summaryId}>
                {option.summary[lang]}
              </p>
              {state.state === 'disabled' && (
                <OptionReasons
                  id={reasonsId}
                  reasons={state.reasons}
                  onGoToStep={onGoToStep}
                  stepTitle={stepTitle}
                  optionName={optionName}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
