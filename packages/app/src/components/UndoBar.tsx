import { useT } from '../i18n/useT.ts';
import { MAX_UNDO } from '../model/undo.ts';

/**
 * Offers the selections that share links, imports and earlier restores replaced (plan z2a), newest first. Separate from
 * `Notice`: it stays until the stack is empty, whatever notices come and go. Not a live region: the notice announces the
 * replacement.
 */
export function UndoBar({
  rows,
  volatile,
  onRestore,
  onDiscard,
}: {
  /** The replaced selections, newest first (at least one). */
  rows: readonly { project: string; language: string }[];
  /** Not all of them are in the browser's storage: a reload loses the others. */
  volatile: boolean;
  /** Called with the index of the row. */
  onRestore: (row: number) => void;
  onDiscard: () => void;
}) {
  const t = useT();
  return (
    <div className="notice undo-bar" role="group" aria-label={t('undo.label')}>
      <p>
        {t('undo.text', { limit: MAX_UNDO })}
        {volatile && ` ${t('storage.volatile')}`}
      </p>
      <ul className="undo-list">
        {rows.map(({ project, language }, row) => {
          // The number keeps the names apart when the project and the language are the same.
          const name = t('undo.name', { number: row + 1, project: project.trim() === '' ? t('undo.unnamed') : project, language });
          return (
            <li key={row}>
              <span className="undo-name">{name}</span>
              <button type="button" aria-label={t('undo.restoreOne', { name })} onClick={() => onRestore(row)}>
                {t('undo.restore')}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onDiscard}>
        {rows.length > 1 ? t('undo.discardAll', { count: rows.length }) : t('undo.discard')}
      </button>
    </div>
  );
}
