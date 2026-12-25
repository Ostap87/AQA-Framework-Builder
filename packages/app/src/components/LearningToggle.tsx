import { useT } from '../i18n/useT.ts';

/**
 * The learning-mode switch (plan 5d): a toggle button (`aria-pressed`). When on, every step explains what it is for; the
 * options stay as the user left them (plan w1, R-U203). The title says what it does; the visible label is the accessible name.
 */
export function LearningToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useT();
  return (
    <button type="button" className="learning-toggle" aria-pressed={on} title={t('learning.hint')} onClick={() => onChange(!on)}>
      <span aria-hidden="true">🎓 </span>
      {t('learning.toggle')}
    </button>
  );
}
