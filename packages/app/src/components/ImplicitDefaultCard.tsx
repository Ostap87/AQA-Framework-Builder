import { useContext, useId } from 'react';
import type { ImplicitDefault } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { DefaultBadge } from './Badges.tsx';
import { isSafeUrl } from './OptionCard.tsx';

export interface ImplicitDefaultCardProps {
  item: ImplicitDefault;
  /** The `name` shared by the radios of the step. */
  group: string;
  /** Nothing in the step is chosen. */
  selected: boolean;
  /** Clears the chosen option of the step. */
  onSelect: () => void;
}

/**
 * What the project uses while no option of the step is chosen (plan y4b), as a radio card. It stands for the empty step:
 * its radio has no value and choosing it only clears the step. The link sits above the stretched label, as in `OptionCard`.
 */
export function ImplicitDefaultCard({ item, group, selected, onSelect }: ImplicitDefaultCardProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const summaryId = useId();
  return (
    <div className={selected ? 'card is-selected' : 'card'}>
      <label className="card-label">
        <input type="radio" name={group} value="" checked={selected} onChange={onSelect} aria-describedby={summaryId} />
        <span className="card-name">{item.title[lang]}</span>
        <DefaultBadge />
      </label>
      <p className="card-summary" id={summaryId}>
        {item.summary[lang]}
      </p>
      <p className="card-facts">
        {t('compare.license')}: {item.license.spdx}
        {isSafeUrl(item.docsUrl) && (
          <>
            {' · '}
            <a href={item.docsUrl} target="_blank" rel="noopener noreferrer">
              {t('option.docs')} <span className="visually-hidden">{t('option.newTab')}</span>
            </a>
          </>
        )}
      </p>
      {item.details !== undefined && (
        <details className="card-details">
          <summary>{t('option.why')}</summary>
          <p>{item.details[lang]}</p>
        </details>
      )}
    </div>
  );
}
