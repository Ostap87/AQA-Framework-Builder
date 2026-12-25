import { useEffect, useState } from 'react';
import type { Catalog } from '@fb/engine';
import { App, browserLang } from '../App.tsx';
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
  if (catalogs !== null) return <App source={source} catalogs={catalogs} {...(today === undefined ? {} : { today })} />;
  return (
    <div className="app">
      <header className="app-header">
        <h1>{translate(lang, 'app.title')}</h1>
      </header>
      <main className="app-main">
        <p role="status">{failed ? '' : translate(lang, 'start.loading')}</p>
        {failed && (
          <div className="start-failed" role="alert">
            <p>{translate(lang, 'start.failed')}</p>
            <div className="start-failed-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                {translate(lang, 'load.retry')}
              </button>
              <button type="button" onClick={() => location.reload()}>
                {translate(lang, 'build.reload')}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
