import { useContext, useId } from 'react';
import { staleness } from '@fb/engine';
import type { I18n, Option, OptionState, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { Popularity } from '../model/popularity.ts';
import { TodayContext } from '../model/today.ts';
import { Badges } from './Badges.tsx';
import { OptionReasons } from './OptionReasons.tsx';
import type { StepFix } from './OptionReasons.tsx';

export interface OptionCardProps {
  option: Option;
  state: Exclude<OptionState, { state: 'hidden' }>;
  selected: boolean;
  input: 'radio' | 'checkbox';
  /** The `name` shared by the radios of one step. */
  group: string;
  onToggle: () => void;
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
  optionName: (optionId: string) => string;
  /** Set when the chosen domain preset recommends this option (plan 3l): the domain title and the reason. */
  recommendation?: { domain: string; reason: I18n } | undefined;
  /** How to make an unavailable option available when the cause is in the option's own step (plan w1, R-U206). */
  stepFix?: StepFix | undefined;
  /** Set while the option is selected but unavailable and can be deselected: the "Remove" action (R-C189). */
  onRemove?: (() => void) | undefined;
  /** Set for the most popular option of a step whose options are comparable (plan v5). */
  popularity?: Popularity | undefined;
}

/** Catalog links are rendered only when they are plain https URLs. */
export const isSafeUrl = (url: string | undefined): url is string => url !== undefined && /^https:\/\/[^\s]+$/.test(url);

/**
 * One option. The label covers the whole card (a stretched overlay, see `.card-label::after`) while
 * the disclosure and the "Go to step" buttons sit above it, outside the label, so the markup stays
 * valid: interactive content is not allowed inside a `<label>`.
 */
export function OptionCard(props: OptionCardProps) {
  const { option, state, selected, input, group, onToggle, onGoToStep, stepTitle, optionName, recommendation, stepFix, onRemove, popularity } = props;
  const t = useT();
  const lang = useContext(LangContext);
  const today = useContext(TodayContext);
  const age = staleness(option.verifiedAt, today);
  const id = useId();
  const summaryId = `${id}-summary`;
  const reasonsId = `${id}-reasons`;
  const recommendationId = `${id}-recommendation`;
  const unavailable = state.state === 'disabled';
  // A selected option that became unavailable stays operable so the user can remove it.
  const locked = unavailable && !selected;
  const notes = [option.deprecatedNote?.[lang], ...state.warnings.map((w) => w[lang]), option.license.note?.[lang], option.pricing.note?.[lang]].filter(
    (n): n is string => n !== undefined && n !== '',
  );

  const classes = ['card', selected ? 'is-selected' : '', unavailable ? 'is-unavailable' : ''].filter(Boolean).join(' ');
  return (
    <div className={classes}>
      <label className="card-label">
        <input
          type={input}
          name={input === 'radio' ? group : undefined}
          value={option.id}
          checked={selected}
          disabled={locked}
          onChange={onToggle}
          aria-describedby={[summaryId, recommendation !== undefined ? recommendationId : '', unavailable ? reasonsId : '']
            .filter(Boolean)
            .join(' ')}
        />
        <span className="card-name">{option.name}</span>
        <Badges
          option={option}
          warnings={state.warnings}
          stale={age.stale ? { date: option.verifiedAt, days: age.ageDays } : undefined}
          recommendedFor={recommendation?.domain}
          popularity={popularity}
        />
      </label>
      <p className="card-summary" id={summaryId}>
        {option.summary[lang]}
      </p>
      {recommendation !== undefined && (
        <p className="card-recommendation" id={recommendationId}>
          <span aria-hidden="true">💡 </span>
          {t('option.recommendedFor', { domain: recommendation.domain })} {recommendation.reason[lang]}
        </p>
      )}
      {state.state === 'disabled' && (
        <OptionReasons
          id={reasonsId}
          reasons={state.reasons}
          onGoToStep={onGoToStep}
          stepTitle={stepTitle}
          optionName={optionName}
          name={option.name}
          stepFix={stepFix}
          onRemove={selected ? onRemove : undefined}
        />
      )}
      <details className="card-details">
        <summary>{t('option.why')}</summary>
        {notes.map((n, i) => (
          <p key={i} className="card-note">
            {n}
          </p>
        ))}
        <p>{option.details[lang]}</p>
        <p className="card-verified">{t('option.verified', { date: option.verifiedAt })}</p>
        {isSafeUrl(option.docsUrl) && (
          <p>
            <a href={option.docsUrl} target="_blank" rel="noopener noreferrer">
              {t('option.docs')} <span className="visually-hidden">{t('option.newTab')}</span>
            </a>
          </p>
        )}
      </details>
    </div>
  );
}
