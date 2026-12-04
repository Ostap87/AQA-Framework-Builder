import { useContext, useId } from 'react';
import type { Ref } from 'react';
import type { Catalog, OptionId, OptionState, Step, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { OptionCard } from './OptionCard.tsx';

export interface StepViewProps {
  catalog: Catalog;
  step: Step;
  chosen: OptionId[];
  states: Record<OptionId, OptionState>;
  headingRef: Ref<HTMLHeadingElement>;
  onToggle: (optionId: OptionId) => void;
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
}

/** A catalog step: heading, selection hint, then one card per visible option. */
export function StepView({ catalog, step, chosen, states, headingRef, onToggle, onGoToStep, stepTitle }: StepViewProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const headingId = `${id}-title`;
  const hintId = `${id}-hint`;
  const single = step.select === 'single';
  const hint = !single ? t('hint.multi') : step.required ? t('hint.single') : t('hint.singleOptional');
  const optionName = (optionId: string) => catalog.options.find((o) => o.id === optionId)?.name ?? optionId;

  const cards = catalog.options.flatMap((option) => {
    const state = states[option.id];
    if (option.step !== step.id || option.status === 'hidden' || state === undefined || state.state === 'hidden') return [];
    return [
      <OptionCard
        key={option.id}
        option={option}
        state={state}
        selected={chosen.includes(option.id)}
        input={single ? 'radio' : 'checkbox'}
        group={step.id}
        onToggle={() => onToggle(option.id)}
        onGoToStep={onGoToStep}
        stepTitle={stepTitle}
        optionName={optionName}
      />,
    ];
  });

  const current = chosen[0];
  const none = single && !step.required && (
    <div className={chosen.length === 0 ? 'card is-selected' : 'card'}>
      <label className="card-label">
        <input
          type="radio"
          name={step.id}
          value=""
          checked={chosen.length === 0}
          onChange={() => {
            if (current !== undefined) onToggle(current); // toggling the chosen option clears an optional step
          }}
          aria-describedby={`${id}-none`}
        />
        <span className="card-name">{t('option.none')}</span>
      </label>
      <p className="card-summary" id={`${id}-none`}>
        {t('option.noneSummary')}
      </p>
    </div>
  );

  return (
    <section className="step" aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1}>
        {step.title[lang]}
      </h2>
      <p className="step-hint" id={hintId}>
        {hint}
      </p>
      <div
        className="cards"
        role={single ? 'radiogroup' : 'group'}
        aria-labelledby={headingId}
        aria-describedby={hintId}
        aria-required={single && step.required ? true : undefined}
      >
        {cards}
        {none}
      </div>
    </section>
  );
}
