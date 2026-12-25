import { useEffect, useRef, useState } from 'react';
import type { Catalog } from '@fb/engine';
import { App, browserLang, dropShareHash, hasShareHash } from '../App.tsx';
import { translate } from '../i18n/useT.ts';
import { startCatalogs } from '../model/catalog-source.ts';
import type { CatalogSource } from '../model/catalog-source.ts';
import { storedLang } from '../model/persist.ts';

/** Loads the catalogs the wizard starts with, then shows it (plan w1, R-U213). */
export function CatalogLoader({ source, today }: { source: CatalogSource; today?: string }) {
  const [lang] = useState(() => storedLang() ?? browserLang());
  const [catalogs, setCatalogs] = useState<readonly Catalog[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const status = useRef<HTMLParagraphElement>(null);
  const retry = () => {
    // The button goes away while it loads.
    status.current?.focus();
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  useEffect(() => {
    let current = true;
    document.documentElement.lang = lang;
    startCatalogs(source, () => location.hash).then(
      (loaded) => current && setCatalogs(loaded),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [source, attempt, lang]);
  if (catalogs !== null) return <App source={source} catalogs={catalogs} takeFocus={attempt > 0} {...(today === undefined ? {} : { today })} />;
  return (
    <div className="app">
      <header className="app-header">
        <h1>{translate(lang, 'app.title')}</h1>
      </header>
      <main className="app-main">
        <p ref={status} role="status" tabIndex={-1}>{failed ? '' : translate(lang, 'start.loading')}</p>
        {failed && (
          <div className="start-failed" role="alert">
            <p>{translate(lang, 'start.failed')}</p>
            <div className="start-failed-actions">
              <button type="button" className="primary" onClick={retry}>
                {translate(lang, 'load.retry')}
              </button>
              <button type="button" onClick={() => location.reload()}>
                {translate(lang, 'build.reload')}
              </button>
              {/* The link may be for a language that keeps failing; the saved work does not need it. */}
              {hasShareHash() && (
                <button
                  type="button"
                  onClick={() => {
                    dropShareHash();
                    retry();
                  }}
                >
                  {translate(lang, 'start.withoutLink')}
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
