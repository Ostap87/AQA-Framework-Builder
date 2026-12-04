import type { Lang } from '@fb/engine';
import { useT } from '../i18n/useT.ts';

const LANGS: { lang: Lang; short: string }[] = [
  { lang: 'en', short: 'EN' },
  { lang: 'uk', short: 'УК' },
];

/** Two toggle buttons; each is named in its own language and marked with `lang`. */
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
          aria-label={t(l.lang === 'en' ? 'lang.en' : 'lang.uk')}
          onClick={() => onChange(l.lang)}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
