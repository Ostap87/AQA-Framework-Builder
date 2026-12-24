import { useT } from '../i18n/useT.ts';
import { MAX_UNDO } from '../model/undo.ts';

/**
 * Offers the selections that share links, imports and earlier restores replaced (plan z2a), newest first. Separate from
 * `Notice`: it stays until the stack is empty, whatever notices come and go. Only its storage warning is a live region: the
 * notice announces the replacement.
 */
export function UndoBar({
  rows,
  volatile,
  onRestore,
  onDiscard,
}: {
  /** The replaced selections, newest first (at least one). */
  rows: readonly { id: string; project: string; language: string; also: string }[];
  /** Not all of them are in the browser's storage: a reload loses the others. */
  volatile: boolean;
  /** Called with the id of the row. */
  onRestore: (id: string) => void;
  onDiscard: () => void;
}) {
  const t = useT();
  return (
    <div className="notice undo-bar" role="group" aria-label={t('undo.label')}>
      <p>
        {t('undo.text', { limit: MAX_UNDO })}
        <span role="status">{volatile && ` ${t('storage.volatile')}`}</span>
      </p>
      <ul className="undo-list">
        {rows.map(({ id, project, language, also }, row) => {
          // The number keeps the names apart when the project and the language are the same.
          const numbered = `${row + 1}. ${project}`;
          const details = `${language}${also}`;
          const name = `${numbered} ${details}`;
          return (
            <li key={id}>
              <span className="undo-name" title={name}>
                <span className="undo-project">{numbered}</span> <span>{details}</span>
              </span>
              <button type="button" aria-label={t('undo.restoreOne', { name })} onClick={() => onRestore(id)}>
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
