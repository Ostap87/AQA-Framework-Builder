import { useContext, useEffect, useId, useRef } from 'react';
import type { Catalog, Lang, Language } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';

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
 * The programming-language choice in the header, before step 1 (plan 7a R-T12): a radio group shown as a segmented
 * control, one radio per catalog. Nothing is shown when the app offers a single language. The radios stay on the
 * current language until the app switches, so a cancelled switch leaves them unchanged.
 */
export function LanguagePicker({ catalogs, language, onChoose }: LanguagePickerProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  if (catalogs.length < 2) return null;
  return (
    <fieldset className="language-picker">
      <legend id={`${id}-legend`}>{t('language.legend')}</legend>
      <div className="segmented">
        {catalogs.map((catalog) => (
          <label key={catalog.language} className={catalog.language === language ? 'is-current' : undefined}>
            <input
              type="radio"
              name={`${id}-language`}
              value={catalog.language}
              checked={catalog.language === language}
              onChange={() => onChoose(catalog.language)}
            />
            {languageTitle(catalog, lang)}
          </label>
        ))}
      </div>
    </fieldset>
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
