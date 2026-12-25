import { useContext, useId } from 'react';
import type { Catalog, Preset, Selection } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';

export interface DomainPanelProps {
  catalog: Catalog;
  selection: Selection;
  /** `null`: Generic. */
  onChoose: (presetId: string | null) => void;
  /** Leads to the last step; offered once a domain is chosen (plan w1, R-U200). */
  onSummary?: () => void;
}

/**
 * The domain preset on the first step (plan 3l): Generic or one of the catalog presets, then the chosen domain's
 * summary, notes and recommendations (each marked selected or not, with its reason).
 */
export function DomainPanel({ catalog, selection, onChoose, onSummary }: DomainPanelProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const presets = catalog.presets ?? [];
  if (presets.length === 0) return null;
  const preset: Preset | undefined = presets.find((p) => p.id === selection.preset);
  const chosen = new Set(Object.values(selection.choices).flat());
  const optionName = (optionId: string) => catalog.options.find((o) => o.id === optionId)?.name ?? optionId;
  return (
    <section className="domain" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t('domain.title')}</h2>
      <p className="step-hint" id={`${id}-hint`}>
        {t('domain.hint')}
      </p>
      <label htmlFor={`${id}-select`}>{t('domain.label')}</label>
      <select
        id={`${id}-select`}
        value={preset?.id ?? ''}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChoose(event.currentTarget.value === '' ? null : event.currentTarget.value)}
      >
        <option value="">{t('domain.generic')}</option>
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title[lang]}
          </option>
        ))}
      </select>
      {preset !== undefined && (
        <>
          <p className="domain-summary">
            {preset.summary[lang]}{' '}
            {onSummary !== undefined && (
              <button type="button" className="link-button" onClick={onSummary}>
                {t('nav.summary')}
              </button>
            )}
          </p>
          <details className="domain-details">
            <summary>{t('domain.notes')}</summary>
            <ul>
              {preset.notes.map((note, i) => (
                <li key={i}>{note[lang]}</li>
              ))}
            </ul>
            <h3>{t('domain.recommends')}</h3>
            <ul>
              {preset.recommends.map((r) => (
                <li key={r.option}>
                  <span aria-hidden="true">💡 </span>
                  <strong>{optionName(r.option)}</strong> (
                  {t(chosen.has(r.option) ? 'domain.recommendSelected' : 'domain.recommendNotSelected')}): {r.reason[lang]}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
