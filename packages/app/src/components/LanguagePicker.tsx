import { useContext, useEffect, useId, useRef } from 'react';
import type { Catalog, Lang, Language } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { catalogSize } from '../model/languages.ts';

/** The name of a language in the picker: the catalog's `title` (plan 7a), else its id. */
export function languageTitle(catalog: Catalog, lang: Lang): string {
  return catalog.title?.[lang] ?? catalog.language;
}

export interface LanguagePickerProps {
  /** Every catalog the wizard offers, in the picker's order. */
  catalogs: readonly Catalog[];
  language: Language;
  /** A language other than the current one was chosen (the app may ask before switching). */
  onChoose: (language: Language) => void;
}

/**
 * The programming-language choice in the header, before step 1 (plan 7a R-T12): one toggle button per catalog with the
 * number of its options, counted from the catalog (plan w1, R-U204 and R-U212). Buttons, not radios: a radio switches on
 * every arrow key, and a switch replaces the whole wizard. Nothing is shown when the app offers a single language. The
 * pressed button follows the app, so a cancelled switch leaves it unchanged.
 */
export function LanguagePicker({ catalogs, language, onChoose }: LanguagePickerProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  if (catalogs.length < 2) return null;
  return (
    <div className="language-picker" role="group" aria-labelledby={`${id}-legend`}>
      <span className="language-legend" id={`${id}-legend`}>
        {t('language.legend')}
      </span>
      <div className="segmented">
        {catalogs.map((catalog) => (
          <button
            key={catalog.language}
            type="button"
            aria-pressed={catalog.language === language}
            onClick={() => onChoose(catalog.language)}
          >
            <span className="language-name">{languageTitle(catalog, lang)}</span>{' '}
            <span className="language-size">{t('language.size', { count: catalogSize(catalog).options })}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface LanguageConfirmProps {
  current: Catalog;
  target: Catalog;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before switching the language when the current selection differs from its defaults (plan 7a R-T12). An inline
 * alert dialog at the top of the page: focus moves to the confirm button, Escape cancels.
 */
export function LanguageConfirm({ current, target, onConfirm, onCancel }: LanguageConfirmProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => confirmRef.current?.focus(), []);
  const vars = { language: languageTitle(target, lang), current: languageTitle(current, lang) };
  return (
    <section
      className="language-confirm"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <h2 id={`${id}-title`}>{t('language.confirmTitle', vars)}</h2>
      <p id={`${id}-text`}>{t('language.confirmText', vars)}</p>
      <div className="language-confirm-actions">
        <button ref={confirmRef} type="button" className="primary" onClick={onConfirm}>
          {t('language.confirm', vars)}
        </button>
        <button type="button" onClick={onCancel}>
          {t('language.cancel', vars)}
        </button>
      </div>
    </section>
  );
}
