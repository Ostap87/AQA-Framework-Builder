import { useContext, useId } from 'react';
import { staleness } from '@fb/engine';
import type { I18n, Option, OptionState, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { TodayContext } from '../model/today.ts';
import { Badges } from './Badges.tsx';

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
  /** Learning mode (plan 5d): the "Why choose it" details start open. */
  detailsOpen?: boolean;
  /** Set while the option is selected but unavailable and can be deselected: the "Remove" action (R-C189). */
  onRemove?: (() => void) | undefined;
}

/** Catalog links are rendered only when they are plain https URLs. */
const isSafeUrl = (url: string | undefined): url is string => url !== undefined && /^https:\/\/[^\s]+$/.test(url);

/**
 * One option. The label covers the whole card (a stretched overlay, see `.card-label::after`) while
 * the disclosure and the "Go to step" buttons sit above it, outside the label, so the markup stays
 * valid: interactive content is not allowed inside a `<label>`.
 */
export function OptionCard(props: OptionCardProps) {
  const { option, state, selected, input, group, onToggle, onGoToStep, stepTitle, optionName, recommendation, detailsOpen = false, onRemove } = props;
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
        <div className="card-reasons" id={reasonsId}>
          <p className="card-reasons-title">{t('option.unavailable')}</p>
          <ul>
            {state.reasons.map((r, i) => (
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
          {selected && onRemove !== undefined && (
            <button type="button" className="link-button" onClick={onRemove}>
              {t('option.remove', { option: option.name })}
            </button>
          )}
        </div>
      )}
      {/* Keyed by the mode, so switching it re-applies the default even after the user toggled the disclosure. */}
      <details className="card-details" open={detailsOpen} key={detailsOpen ? 'learning' : 'default'}>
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
