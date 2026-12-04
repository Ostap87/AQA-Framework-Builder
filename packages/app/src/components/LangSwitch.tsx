import type { Lang } from '@fb/engine';
import { useT } from '../i18n/useT.ts';

const LANGS: { lang: Lang; short: string }[] = [
  { lang: 'en', short: 'EN' },
  { lang: 'uk', short: 'УК' },
];

/**
 * Two toggle buttons, each marked with `lang`. The visible short label starts the accessible name and
 * the full language name follows as visually hidden text, so the name contains what is shown (WCAG
 * 2.5.3 Label in Name) and still says the whole language name.
 */
export function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  const t = useT();
  return (
    <div className="lang-switch" role="group" aria-label={t('lang.label')}>
      {LANGS.map((l) => (
        <button
          key={l.lang}
          type="button"
          lang={l.lang}
          aria-pressed={lang === l.lang}
          onClick={() => onChange(l.lang)}
        >
          {l.short}
          <span className="visually-hidden"> {t(l.lang === 'en' ? 'lang.en' : 'lang.uk')}</span>
        </button>
      ))}
    </div>
  );
}
