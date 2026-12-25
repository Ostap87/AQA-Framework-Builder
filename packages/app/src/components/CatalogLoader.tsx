import { useEffect, useRef, useState } from 'react';
import type { Catalog, Language } from '@fb/engine';
import { App, browserLang, dropShareHash, hasShareHash } from '../App.tsx';
import { translate } from '../i18n/useT.ts';
import { startCatalogs } from '../model/catalog-source.ts';
import type { CatalogSource } from '../model/catalog-source.ts';
import { storedLang, storedLanguage } from '../model/persist.ts';

/** After this time the page offers a way out: a connection may hang without failing. */
export const SLOW_START_MS = 15_000;

/** Loads the catalogs the wizard starts with, then shows it (plan w1, R-U213). */
export function CatalogLoader({ source, today }: { source: CatalogSource; today?: string }) {
  const [lang] = useState(() => storedLang() ?? browserLang());
  const [catalogs, setCatalogs] = useState<readonly Catalog[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);
  // The languages asked for in this attempt whose catalogs are not there: they failed, or still load.
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  // The wizard takes the focus over from the buttons of this page, which go away.
  const takeFocus = useRef(false);
  const status = useRef<HTMLParagraphElement>(null);
  const retry = () => {
    // The button goes away while it loads.
    status.current?.focus();
    setFailed(false);
    setSlow(false);
    setAttempt((n) => n + 1);
  };
  useEffect(() => {
    let current = true;
    document.documentElement.lang = lang;
    setMissing(new Set());
    const load = async (language: Language) => {
      if (current) setMissing((languages) => new Set([...languages, language]));
      const catalog = await source.load(language);
      if (current) setMissing((languages) => new Set([...languages].filter((l) => l !== language)));
      return catalog;
    };
    startCatalogs({ ...source, load }, () => location.hash).then(
      (loaded) => {
        if (!current) return;
        takeFocus.current = document.activeElement !== null && document.activeElement !== document.body;
        setCatalogs(loaded);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [source, attempt, lang]);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_START_MS);
    return () => clearTimeout(timer);
  }, [attempt]);
  // Without the link the wizard needs the catalog of the saved work only: no help while that one is missing itself.
  const linkInTheWay = () => {
    const saved = storedLanguage();
    const needed = source.languages.find((l) => l.language === saved) ?? source.languages[0]!;
    return hasShareHash() && !missing.has(needed.language);
  };
  if (catalogs !== null) return <App source={source} catalogs={catalogs} takeFocus={takeFocus.current} {...(today === undefined ? {} : { today })} />;
  return (
    <div className="app">
      <header className="app-header">
        <h1>{translate(lang, 'app.title')}</h1>
      </header>
      <main className="app-main">
        <p ref={status} role="status" tabIndex={-1}>
          {failed ? '' : translate(lang, slow ? 'start.slow' : 'start.loading')}
        </p>
        {(failed || slow) && (
          <div className="start-failed">
            {failed && <p role="alert">{translate(lang, 'start.failed')}</p>}
            <div className="start-failed-actions">
              <button type="button" className="primary" onClick={retry}>
                {translate(lang, 'load.retry')}
              </button>
              <button type="button" onClick={() => location.reload()}>
                {translate(lang, 'build.reload')}
              </button>
              {/* The link may be for a language that keeps failing; the saved work does not need it. */}
              {linkInTheWay() && (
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
