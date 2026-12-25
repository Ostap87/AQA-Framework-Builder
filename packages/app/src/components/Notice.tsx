import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n/useT.ts';

/** Pause between emptying and refilling the region for a repeated message. */
export const NOTICE_REFILL_MS = 100;

/**
 * A polite live region that is always in the DOM. It mounts empty and receives its message after
 * mount, because screen readers announce changes to an existing live region but often skip a region
 * that appears with its content already inside. `message: null` renders the empty region. `children`
 * (extra content such as a link to copy by hand) is shown with the message.
 *
 * A new `revision` with the same text empties the region first and refills it after
 * `NOTICE_REFILL_MS`, so assistive technology announces the repeated message again.
 */
export function Notice({
  message,
  revision = 0,
  onDismiss,
  children,
}: {
  message: string | null;
  revision?: number;
  onDismiss: () => void;
  children?: ReactNode;
}) {
  const t = useT();
  const [shown, setShown] = useState<string | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const last = useRef<{ message: string | null; revision: number } | null>(null);
  useEffect(() => {
    const before = last.current;
    const repeated = before !== null && before.message === message && before.revision !== revision;
    last.current = { message, revision };
    if (!repeated || message === null) {
      setShown(message);
      return;
    }
    setShown(null);
    const timer = setTimeout(() => setShown(message), NOTICE_REFILL_MS);
    return () => clearTimeout(timer);
  }, [message, revision]);
  return (
    <div ref={region} className={shown === null ? 'notice-region' : 'notice-region notice'} role="status" tabIndex={-1}>
      {shown !== null && (
        <>
          <div className="notice-body">
            <p>{shown}</p>
            {children}
          </div>
          <button
            type="button"
            onClick={() => {
              // The button goes away; Tab goes on from the region.
              region.current?.focus();
              onDismiss();
            }}
          >
            {t('notice.dismiss')}
          </button>
        </>
      )}
    </div>
  );
}
