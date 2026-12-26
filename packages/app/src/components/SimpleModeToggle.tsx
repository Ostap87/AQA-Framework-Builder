import { useT } from '../i18n/useT.ts';

/** The simple-mode switch (plan v5, R-U290): the step list and Back / Next keep to the key steps. Like `LearningToggle`. */
export function SimpleModeToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useT();
  return (
    <button type="button" className="learning-toggle simple-toggle" aria-pressed={on} title={t('simple.hint')} onClick={() => onChange(!on)}>
      <span aria-hidden="true">🧭 </span>
      {t('simple.toggle')}
    </button>
  );
}
