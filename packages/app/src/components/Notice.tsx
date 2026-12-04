import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n/useT.ts';

/**
 * A polite live region that is always in the DOM. It mounts empty and receives its message after
 * mount, because screen readers announce changes to an existing live region but often skip a region
 * that appears with its content already inside. `message: null` renders the empty region. `children`
 * (extra content such as a link to copy by hand) is shown with the message.
 */
export function Notice({
  message,
  onDismiss,
  children,
}: {
  message: string | null;
  onDismiss: () => void;
  children?: ReactNode;
}) {
  const t = useT();
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => setShown(message), [message]);
  return (
    <div className={shown === null ? 'notice-region' : 'notice-region notice'} role="status">
      {shown !== null && (
        <>
          <div className="notice-body">
            <p>{shown}</p>
            {children}
          </div>
          <button type="button" onClick={onDismiss}>
            {t('notice.dismiss')}
          </button>
        </>
      )}
    </div>
  );
}
