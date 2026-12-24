import type { OptionState, StepId } from '@fb/engine';
import { useContext } from 'react';
import { LangContext, useT } from '../i18n/useT.ts';

export interface OptionReasonsProps {
  /** For `aria-describedby` of the option's input. */
  id: string;
  reasons: Extract<OptionState, { state: 'disabled' }>['reasons'];
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
  optionName: (optionId: string) => string;
}

/** Why an option is not available: each reason with a button to the step that fixes it and the alternatives. */
export function OptionReasons({ id, reasons, onGoToStep, stepTitle, optionName }: OptionReasonsProps) {
  const t = useT();
  const lang = useContext(LangContext);
  return (
    <div className="card-reasons" id={id}>
      <p className="card-reasons-title">{t('option.unavailable')}</p>
      <ul>
        {reasons.map((r, i) => (
          <li key={i}>
            <span>{r.reason[lang]}</span>{' '}
            <button type="button" className="link-button" onClick={() => onGoToStep(r.fixStep)}>
              {t('option.goToStep', { title: stepTitle(r.fixStep) })}
            </button>
            {r.alternatives.length > 0 && (
              <span className="card-alternatives">
                {t('option.alternatives', { names: r.alternatives.map(optionName).join(', ') })}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
