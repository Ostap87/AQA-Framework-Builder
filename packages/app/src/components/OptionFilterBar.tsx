import { useId, useRef } from 'react';
import type { Option } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import { NO_FILTER } from '../model/option-filter.ts';
import type { OptionFilter } from '../model/option-filter.ts';

/**
 * Search and conditions above the options of a long step (plan v5, R-U291). A condition is offered only when the step has
 * options it would leave out. The status line says how many are shown; a chosen option always stays in the list.
 */
export function OptionFilterBar({
  options,
  shown,
  filter,
  onChange,
}: {
  options: readonly Option[];
  shown: number;
  filter: OptionFilter;
  onChange: (filter: OptionFilter) => void;
}) {
  const t = useT();
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const active = filter.text.trim() !== '' || filter.freeOnly || filter.hideDeprecated;
  const check = (key: 'freeOnly' | 'hideDeprecated', label: string) => (
    <label className="option-filter-check">
      <input type="checkbox" checked={filter[key]} onChange={(event) => onChange({ ...filter, [key]: event.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="option-filter" role="search">
      <label htmlFor={id}>{t('filter.label')}</label>
      <input id={id} ref={search} type="search" value={filter.text} autoComplete="off" onChange={(event) => onChange({ ...filter, text: event.target.value })} />
      {options.some((o) => o.pricing.model !== 'free') && check('freeOnly', t('filter.free'))}
      {options.some((o) => o.status === 'deprecated') && check('hideDeprecated', t('filter.deprecated'))}
      {active && (
        <button
          type="button"
          onClick={() => {
            search.current?.focus(); // the button goes away with the filter; keep the focus next to it
            onChange(NO_FILTER);
          }}
        >
          {t('filter.clear')}
        </button>
      )}
      <p className="option-filter-status" role="status">
        {!active ? '' : shown === 0 ? t('filter.nothing', { total: options.length }) : t('filter.shown', { shown, total: options.length })}
      </p>
    </div>
  );
}
