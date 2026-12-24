import { useT } from '../i18n/useT.ts';
import { MAX_UNDO } from '../model/undo.ts';

/**
 * Offers the selections that share links, imports and earlier restores replaced (plan z2a). Separate from `Notice`: it
 * stays until the stack is empty, whatever notices come and go. Not a live region: the notice announces the replacement.
 */
export function UndoBar({
  count,
  volatile,
  onRestore,
  onDiscard,
}: {
  /** How many replaced selections are kept (at least one). */
  count: number;
  /** They are not in the browser's storage: a reload loses them. */
  volatile: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const t = useT();
  return (
    <div className="notice undo-bar" role="group" aria-label={t('undo.label')}>
      <p>
        {t('undo.text', { limit: MAX_UNDO })}
        {volatile && ` ${t('storage.volatile')}`}
      </p>
      <div className="undo-actions">
        <button type="button" onClick={onRestore}>
          {t('undo.restore')}
        </button>
        <button type="button" onClick={onDiscard}>
          {count > 1 ? t('undo.discardAll', { count }) : t('undo.discard')}
        </button>
      </div>
    </div>
  );
}
