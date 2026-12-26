import type { OptionId, OptionState, StepId } from '@fb/engine';
import { useContext } from 'react';
import { LangContext, useT } from '../i18n/useT.ts';

/** What the shown step itself offers for an unavailable option: "Go to step" would lead nowhere (plan w1, R-U206). */
export interface StepFix {
  /** The step on the screen. */
  step: StepId;
  /** The chosen options to take out so that the option can be chosen; `null`: a replacement does not help. */
  replace: readonly OptionId[] | null;
  /** The options that decide about it, when a replacement does not help. */
  show: readonly OptionId[];
  onReplace: () => void;
  onShow: (optionId: OptionId) => void;
}

export interface OptionReasonsProps {
  /** For `aria-describedby` of the option's input. */
  id: string;
  reasons: Extract<OptionState, { state: 'disabled' }>['reasons'];
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
  optionName: (optionId: string) => string;
  /** The option's name, for the replacement button. */
  name?: string;
  stepFix?: StepFix | undefined;
  /** Set for a chosen option the user can deselect: the "Remove" action (R-C189). */
  onRemove?: (() => void) | undefined;
}

/**
 * Why an option is not available: each reason with a button to the step that fixes it and the alternatives. Reasons of
 * the shown step get one replacement button, or buttons that lead to the options in question.
 */
export function OptionReasons({ id, reasons, onGoToStep, stepTitle, optionName, name = '', stepFix, onRemove }: OptionReasonsProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const fixedHere = stepFix !== undefined && (stepFix.replace !== null || stepFix.show.length > 0);
  return (
    <div className="card-reasons" id={id}>
      <p className="card-reasons-title">{t('option.unavailable')}</p>
      <ul>
        {reasons.map((r, i) => (
          <li key={i}>
            <span>{r.reason[lang]}</span>{' '}
            {!(fixedHere && r.fixStep === stepFix.step) && (
              <button type="button" className="link-button" onClick={() => onGoToStep(r.fixStep)}>
                {t('option.goToStep', { title: stepTitle(r.fixStep) })}
              </button>
            )}
            {r.alternatives.length > 0 && (
              <span className="card-alternatives">
                {t('option.alternatives', { names: r.alternatives.map(optionName).join(', ') })}
              </span>
            )}
          </li>
        ))}
      </ul>
      {fixedHere && (
        <div className="card-fixes">
          {stepFix.replace !== null ? (
            <button type="button" className="link-button" onClick={stepFix.onReplace}>
              {t('option.replace', { names: stepFix.replace.map(optionName).join(', '), name })}
            </button>
          ) : (
            stepFix.show.map((optionId) => (
              <button key={optionId} type="button" className="link-button" onClick={() => stepFix.onShow(optionId)}>
                {t('option.show', { name: optionName(optionId) })}
              </button>
            ))
          )}
        </div>
      )}
      {onRemove !== undefined && (
        <button type="button" className="link-button" onClick={onRemove}>
          {t('option.remove', { option: name })}
        </button>
      )}
    </div>
  );
}
