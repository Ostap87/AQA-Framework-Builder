import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { evaluate, validateSelection } from '@fb/engine';
import type { Catalog, Lang, SelectionIssue, StepId } from '@fb/engine';
import { bundledCatalog } from './data/catalog-bundle.ts';
import { LangContext, translate } from './i18n/useT.ts';
import { loadState, save } from './model/persist.ts';
import { resolution } from './model/resolution.ts';
import { fromShareHash } from './model/share.ts';
import { createReducer, initialState } from './model/state.ts';
import type { AppState } from './model/state.ts';
import { Layout } from './components/Layout.tsx';
import { LangSwitch } from './components/LangSwitch.tsx';
import { Notice } from './components/Notice.tsx';
import { ProjectStep } from './components/ProjectStep.tsx';
import { StepNav } from './components/StepNav.tsx';
import { StepView } from './components/StepView.tsx';
import { TransferBar } from './components/TransferBar.tsx';
import type { NoticeData } from './components/TransferBar.tsx';
import './styles.css';

/** Longest list of dropped ids shown in the notice; the rest are counted. */
export const MAX_DROPPED_SHOWN = 20;

function browserLang(): Lang {
  const language = globalThis.navigator?.language ?? '';
  return language.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}

const SHARE_PREFIX = '#cfg=';

/**
 * Saved progress if there is any, otherwise defaults. The saved language wins; the browser language
 * is used when nothing (or no valid language) is saved. A `#cfg=` share link takes precedence over the
 * saved selection and opens on the Project step; the hash itself is removed after mount.
 */
function boot(catalog: Catalog): { state: AppState; notice: NoticeData | null } {
  const lang = browserLang();
  const loaded = loadState(catalog, undefined, lang);
  const base = loaded?.state ?? { ...initialState(catalog), lang };
  const storedDropped = loaded?.dropped ?? [];
  const hash = globalThis.location?.hash ?? '';
  if (hash.startsWith(SHARE_PREFIX)) {
    const shared = fromShareHash(hash, catalog);
    if (shared.ok) {
      const state = createReducer(catalog)(base, { type: 'replaceSelection', selection: shared.selection });
      return {
        state: { ...state, stepIndex: catalog.steps.length },
        notice: { lead: 'transfer.sharedLoaded', dropped: shared.dropped },
      };
    }
    return { state: base, notice: { lead: 'transfer.sharedFailed', error: shared.error, dropped: storedDropped } };
  }
  return { state: base, notice: storedDropped.length > 0 ? { dropped: storedDropped } : null };
}

/** The dropped-ids message: at most `MAX_DROPPED_SHOWN` ids, then "and N more". */
function droppedMessage(lang: Lang, dropped: string[]): string {
  const shown = dropped.slice(0, MAX_DROPPED_SHOWN).join(', ');
  const rest = dropped.length - MAX_DROPPED_SHOWN;
  const items = rest > 0 ? `${shown} ${translate(lang, 'notice.more', { count: rest })}` : shown;
  return translate(lang, 'notice.dropped', { count: dropped.length, items });
}

/** The notice text in `lang`: lead, then the error, then the dropped ids. */
function noticeMessage(lang: Lang, notice: NoticeData): string {
  const parts = [
    notice.lead !== undefined ? translate(lang, notice.lead) : '',
    notice.error?.[lang] ?? '',
    notice.dropped !== undefined && notice.dropped.length > 0 ? droppedMessage(lang, notice.dropped) : '',
  ];
  return parts.filter((p) => p !== '').join(' ');
}

export function App({ catalog = bundledCatalog }: { catalog?: Catalog }) {
  const reducer = useMemo(() => createReducer(catalog), [catalog]);
  const [initial] = useState(() => boot(catalog));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const [notice, setNoticeData] = useState(initial.notice);
  // Bumped on every new notice, so the live region announces a repeated, identical message again.
  const [noticeRevision, setNoticeRevision] = useState(0);
  const setNotice = (next: NoticeData | null) => {
    setNoticeData(next);
    setNoticeRevision((r) => r + 1);
  };
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(state.stepIndex);
  const { lang, selection, stepIndex } = state;

  const states = useMemo(() => evaluate(catalog, selection), [catalog, selection]);
  const issues = useMemo(() => validateSelection(catalog, selection), [catalog, selection]);
  const resolved = useMemo(() => resolution(catalog, selection, issues), [catalog, selection, issues]);
  // A resolve problem without issues (e.g. module names) still marks the Project step in the nav.
  const navIssues = useMemo<SelectionIssue[]>(
    () => (resolved.problem !== null ? [...issues, { code: 'PROJECT_INVALID', stepId: 'project' }] : issues),
    [issues, resolved.problem],
  );

  useEffect(() => save(state), [state]);
  // The share link has been read (boot); drop it from the address so a reload uses saved progress.
  useEffect(() => {
    if (location.hash.startsWith(SHARE_PREFIX)) history.replaceState(history.state, '', location.pathname + location.search);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  // Move focus to the new step's heading on every step change (not on first render).
  useEffect(() => {
    if (shownStep.current === stepIndex) return;
    shownStep.current = stepIndex;
    headingRef.current?.focus();
  }, [stepIndex]);

  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(lang, key, vars);
  const projectIndex = catalog.steps.length;
  const step = catalog.steps[stepIndex];
  const stepTitle = (id: StepId) =>
    id === 'project' ? t('step.project') : (catalog.steps.find((s) => s.id === id)?.title[lang] ?? id);
  const goTo = (index: number) => dispatch({ type: 'goToStep', index });
  const goToStepId = (id: StepId) => {
    const index = id === 'project' ? projectIndex : catalog.steps.findIndex((s) => s.id === id);
    if (index >= 0) goTo(index);
  };
  const navItems = [
    ...catalog.steps.map((s) => ({ id: s.id, title: s.title[lang] })),
    { id: 'project', title: t('step.project') },
  ];

  return (
    <LangContext.Provider value={lang}>
      <Layout
        headerEnd={
          <>
            <TransferBar
              catalog={catalog}
              selection={selection}
              onReplace={(next) => dispatch({ type: 'replaceSelection', selection: next })}
              onNotice={setNotice}
            />
            <LangSwitch lang={lang} onChange={(next) => dispatch({ type: 'setLang', lang: next })} />
          </>
        }
        nav={<StepNav items={navItems} current={stepIndex} issues={navIssues} onGo={goTo} />}
      >
        <Notice
          message={notice !== null ? noticeMessage(lang, notice) : null}
          revision={noticeRevision}
          onDismiss={() => setNotice(null)}
        >
          {notice?.link !== undefined && (
            <input
              className="share-link"
              type="text"
              readOnly
              value={notice.link}
              aria-label={t('transfer.linkLabel')}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </Notice>
        {step !== undefined ? (
          <StepView
            catalog={catalog}
            step={step}
            chosen={selection.choices[step.id] ?? []}
            states={states}
            headingRef={headingRef}
            onToggle={(optionId) => dispatch({ type: 'toggleOption', stepId: step.id, optionId })}
            onGoToStep={goToStepId}
            stepTitle={stepTitle}
          />
        ) : (
          <ProjectStep
            catalog={catalog}
            selection={selection}
            issues={issues}
            resolution={resolved}
            headingRef={headingRef}
            dispatch={dispatch}
            stepTitle={stepTitle}
            onGoToStep={goToStepId}
          />
        )}
        <div className="step-actions">
          <button type="button" disabled={stepIndex === 0} onClick={() => goTo(stepIndex - 1)}>
            {t('nav.back')}
          </button>
          {stepIndex < projectIndex && (
            <button type="button" className="primary" onClick={() => goTo(stepIndex + 1)}>
              {t('nav.next')}
            </button>
          )}
        </div>
      </Layout>
    </LangContext.Provider>
  );
}
