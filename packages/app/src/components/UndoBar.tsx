import { useT } from '../i18n/useT.ts';

/**
 * Offers the selection a share link or an import replaced (plan z2a). Separate from `Notice`: it stays until one of its
 * buttons is used, whatever notices come and go. Not a live region: the notice announces the replacement.
 */
export function UndoBar({ onRestore, onDiscard }: { onRestore: () => void; onDiscard: () => void }) {
  const t = useT();
  return (
    <div className="notice undo-bar" role="group" aria-label={t('undo.label')}>
      <p>{t('undo.text')}</p>
      <div className="undo-actions">
        <button type="button" onClick={onRestore}>
          {t('undo.restore')}
        </button>
        <button type="button" onClick={onDiscard}>
          {t('undo.discard')}
        </button>
      </div>
    </div>
  );
}
