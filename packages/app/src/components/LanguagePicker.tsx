import { useContext, useEffect, useId, useRef } from 'react';
import type { Lang, Language } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { LanguageInfo } from '../model/languages.ts';

/** The name of a language in the picker: the catalog's `title` (plan 7a), else its id. */
export function languageTitle(of: Pick<LanguageInfo, 'language' | 'title'>, lang: Lang): string {
  return of.title?.[lang] ?? of.language;
}

export interface LanguagePickerProps {
  /** Every language the wizard offers, in the picker's order; their catalogs need not be loaded (plan w1). */
  languages: readonly LanguageInfo[];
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
export function LanguagePicker({ languages, language, onChoose }: LanguagePickerProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  if (languages.length < 2) return null;
  return (
    <div className="language-picker" role="group" aria-labelledby={`${id}-legend`}>
      <span className="language-legend" id={`${id}-legend`}>
        {t('language.legend')}
      </span>
      <div className="segmented">
        {languages.map((info) => (
          <button key={info.language} type="button" aria-pressed={info.language === language} onClick={() => onChoose(info.language)}>
            <span className="language-name">{languageTitle(info, lang)}</span>{' '}
            <span className="language-size">{t('language.size', { count: info.options })}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface LanguageConfirmProps {
  current: Pick<LanguageInfo, 'language' | 'title'>;
  target: LanguageInfo;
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
