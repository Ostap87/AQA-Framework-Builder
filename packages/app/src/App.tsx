import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { applyTexts, evaluate, validateSelection } from '@fb/engine';
import type { Catalog, I18n, Lang, OptionId, SelectionIssue, Starter, StepId } from '@fb/engine';
import { bundledCatalog } from './data/catalog-bundle.ts';
import { LangContext, translate } from './i18n/useT.ts';
import { loadLearning, loadState, save, saveLearning } from './model/persist.ts';
import { resolution } from './model/resolution.ts';
import type { CatalogUpdate } from './model/catalog-update.ts';
import { openShareLink } from './model/share-open.ts';
import { choosePreset, createReducer, initialState } from './model/state.ts';
import { isoDay, TodayContext } from './model/today.ts';
import type { AppState } from './model/state.ts';
import { DomainPanel } from './components/DomainPanel.tsx';
import { Layout } from './components/Layout.tsx';
import { LangSwitch } from './components/LangSwitch.tsx';
import { LearningToggle } from './components/LearningToggle.tsx';
import { Notice } from './components/Notice.tsx';
import { ProjectStep } from './components/ProjectStep.tsx';
import { applyStarterWithDomain, StartersPanel } from './components/StartersPanel.tsx';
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
 * saved selection and opens on the Project step; the saved state it replaced is returned as `previous`
 * (so it can be restored), and the hash itself is removed after mount.
 */
function boot(catalog: Catalog): { state: AppState; notice: NoticeData | null; previous: AppState | null } {
  const lang = browserLang();
  const loaded = loadState(catalog, undefined, lang);
  const base = loaded?.state ?? { ...initialState(catalog), lang };
  const storedDropped = loaded?.dropped ?? [];
  const hash = globalThis.location?.hash ?? '';
  if (hash.startsWith(SHARE_PREFIX)) {
    const opened = openShareLink(catalog, base, hash, loaded !== null);
    if (opened.ok) {
      return {
        state: opened.state,
        notice: { lead: 'transfer.sharedLoaded', dropped: opened.dropped },
        previous: opened.previous,
      };
    }
    return {
      state: base,
      notice: { lead: 'transfer.sharedFailed', error: opened.error, dropped: storedDropped },
      previous: null,
    };
  }
  return { state: base, notice: storedDropped.length > 0 ? { dropped: storedDropped } : null, previous: null };
}

/** Removes a `#cfg=` hash from the address (without a history entry), so a reload uses saved progress. */
function dropShareHash(): void {
  if (location.hash.startsWith(SHARE_PREFIX)) history.replaceState(history.state, '', location.pathname + location.search);
}

/** The dropped-ids message: at most `MAX_DROPPED_SHOWN` ids, then "and N more". */
function droppedMessage(lang: Lang, dropped: string[]): string {
  const shown = dropped.slice(0, MAX_DROPPED_SHOWN).join(', ');
  const rest = dropped.length - MAX_DROPPED_SHOWN;
  const items = rest > 0 ? `${shown} ${translate(lang, 'notice.more', { count: rest })}` : shown;
  return translate(lang, 'notice.dropped', { count: dropped.length, items });
}

/** The catalog-update message: releases since the file's catalog, then its chosen options they changed or removed. */
function catalogUpdateMessage(lang: Lang, update: CatalogUpdate): string {
  const parts = [translate(lang, 'notice.catalogUpdate', { from: update.from, to: update.to, count: update.releases })];
  const changed = update.options.filter((o) => !o.removed).map((o) => o.name);
  const removed = update.options.filter((o) => o.removed).map((o) => o.name);
  if (changed.length > 0) parts.push(translate(lang, 'notice.catalogChanged', { items: changed.join(', ') }));
  if (removed.length > 0) parts.push(translate(lang, 'notice.catalogRemoved', { items: removed.join(', ') }));
  return parts.join(' ');
}

/** The notice text in `lang`: lead, then the error, then the dropped ids, then what changed in the catalog. */
function noticeMessage(lang: Lang, notice: NoticeData): string {
  const parts = [
    notice.lead !== undefined ? translate(lang, notice.lead) : '',
    notice.detail?.[lang] ?? '',
    notice.error?.[lang] ?? '',
    notice.dropped !== undefined && notice.dropped.length > 0 ? droppedMessage(lang, notice.dropped) : '',
    notice.catalogUpdate !== undefined ? catalogUpdateMessage(lang, notice.catalogUpdate) : '',
  ];
  return parts.filter((p) => p !== '').join(' ');
}

/**
 * `today` (`YYYY-MM-DD`) dates the freshness badges; it defaults to the browser's local date and is a prop so tests
 * can fix it.
 */
export function App({ catalog = bundledCatalog, today }: { catalog?: Catalog; today?: string }) {
  const [day] = useState(() => today ?? isoDay(new Date()));
  const reducer = useMemo(() => createReducer(catalog), [catalog]);
  const [initial] = useState(() => boot(catalog));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const [notice, setNoticeData] = useState(initial.notice);
  // The state a share link replaced; the share notice offers to restore it. Kept in memory only.
  const [previous, setPrevious] = useState(initial.previous);
  // Bumped on every new notice, so the live region announces a repeated, identical message again.
  const [noticeRevision, setNoticeRevision] = useState(0);
  // Learning mode (plan 5d): a UI preference of its own, not part of AppState (share links and export stay as they are).
  const [learning, setLearningState] = useState(() => loadLearning());
  const setLearning = (on: boolean) => {
    setLearningState(on);
    saveLearning(on);
  };
  /** Shows `next`; `restorable` is the state its restore button brings back (any other notice drops it). */
  const setNotice = (next: NoticeData | null, restorable: AppState | null = null) => {
    setNoticeData(next);
    setPrevious(restorable);
    setNoticeRevision((r) => r + 1);
  };
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(state.stepIndex);
  // The latest state for the hashchange listener, which is registered once.
  const latestState = useRef(state);
  const { lang, selection, stepIndex } = state;

  // Plan 6c: the catalog with the texts the selection shows (`textsWith`, e.g. Gradle wording while Gradle is chosen).
  // Evaluating and validating read it only for their constraint reasons; resolving, building and the preview read
  // `catalog`.
  const shown = useMemo(() => applyTexts(catalog, new Set(Object.values(selection.choices).flat())), [catalog, selection.choices]);
  const states = useMemo(() => evaluate(shown, selection), [shown, selection]);
  const issues = useMemo(() => validateSelection(shown, selection), [shown, selection]);
  const resolved = useMemo(() => resolution(catalog, selection, issues), [catalog, selection, issues]);
  // A resolve problem without issues (e.g. module names) still marks the Project step in the nav.
  const navIssues = useMemo<SelectionIssue[]>(
    () => (resolved.problem !== null ? [...issues, { code: 'PROJECT_INVALID', stepId: 'project' }] : issues),
    [issues, resolved.problem],
  );

  useEffect(() => {
    latestState.current = state;
    save(state);
  }, [state]);
  // The share link has been read (boot); drop it from the address so a reload uses saved progress.
  useEffect(dropShareHash, []);
  // A share link pasted into this already open tab only changes the hash: open it the same way as on load.
  useEffect(() => {
    const onHashChange = () => {
      if (!location.hash.startsWith(SHARE_PREFIX)) return;
      const opened = openShareLink(catalog, latestState.current, location.hash, true);
      if (opened.ok) {
        dispatch({ type: 'replaceState', state: opened.state });
        setNotice({ lead: 'transfer.sharedLoaded', dropped: opened.dropped }, opened.previous);
      } else {
        setNotice({ lead: 'transfer.sharedFailed', error: opened.error });
      }
      dropShareHash();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [catalog]);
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
  const step = shown.steps[stepIndex];
  const stepTitle = (id: StepId) =>
    id === 'project' ? t('step.project') : (shown.steps.find((s) => s.id === id)?.title[lang] ?? id);
  const goTo = (index: number) => dispatch({ type: 'goToStep', index });
  const goToStepId = (id: StepId) => {
    const index = id === 'project' ? projectIndex : catalog.steps.findIndex((s) => s.id === id);
    if (index >= 0) goTo(index);
  };
  const restorePrevious = () => {
    if (previous === null) return;
    // The button disappears with the notice; keep focus on the step heading (moved again if the step changes).
    headingRef.current?.focus();
    dispatch({ type: 'replaceState', state: { ...previous, lang } });
    setNotice({ lead: 'transfer.restored' });
  };
  /**
   * Replaces structure and choices with the starter's (project fields stay) and re-applies the chosen domain; the
   * notice offers the old state back.
   */
  const applyStarterChoice = (starter: Starter) => {
    const applied = applyStarterWithDomain(catalog, selection, starter);
    dispatch({ type: 'replaceSelection', selection: applied.selection, presetAdded: applied.added });
    setNotice({ lead: 'starters.applied', detail: starter.title }, state);
  };
  const starterResult = useMemo(() => {
    const results = new Map<string, ReturnType<typeof applyStarterWithDomain>['selection']>();
    return (starter: Starter) => {
      const known = results.get(starter.id);
      if (known !== undefined) return known;
      const result = applyStarterWithDomain(catalog, selection, starter).selection;
      results.set(starter.id, result);
      return result;
    };
  }, [catalog, selection]);
  const optionName = (id: OptionId) => shown.options.find((o) => o.id === id)?.name ?? id;
  /** Sets the domain preset (plan 3l); the notice lists what it pre-selected or withdrew and offers the old state back. */
  const chooseDomain = (presetId: string | null) => {
    const result = choosePreset(catalog, state, presetId);
    dispatch({ type: 'replaceState', state: result.state });
    const preset = catalog.presets?.find((p) => p.id === presetId);
    // `withdrawn` lists the last added first; the notice names them in the order they were added.
    const names = (ids: OptionId[]) => ids.map(optionName).join(', ');
    const text = (l: Lang) =>
      [
        preset !== undefined ? `${preset.title[l]}.` : translate(l, 'domain.cleared'),
        preset === undefined
          ? ''
          : result.added.length > 0
            ? translate(l, 'domain.added', { names: names(result.added) })
            : translate(l, 'domain.addedNone'),
        result.withdrawn.length > 0 ? translate(l, 'domain.withdrawn', { names: names([...result.withdrawn].reverse()) }) : '',
      ]
        .filter((part) => part !== '')
        .join(' ');
    const detail: I18n = { en: text('en'), uk: text('uk') };
    setNotice(preset !== undefined ? { lead: 'domain.applied', detail } : { detail }, state);
  };
  const recommendation = useMemo(() => {
    const preset = catalog.presets?.find((p) => p.id === selection.preset);
    const reasons = new Map((preset?.recommends ?? []).map((r) => [r.option, r.reason]));
    return (optionId: OptionId) => {
      const reason = reasons.get(optionId);
      return preset !== undefined && reason !== undefined ? { domain: preset.title[lang], reason } : undefined;
    };
  }, [catalog, selection.preset, lang]);
  const navItems = [
    ...shown.steps.map((s) => ({ id: s.id, title: s.title[lang] })),
    { id: 'project', title: t('step.project') },
  ];

  return (
    <LangContext.Provider value={lang}>
      <TodayContext.Provider value={day}>
        <Layout
          headerEnd={
            <>
              <TransferBar
                catalog={catalog}
                selection={selection}
                onReplace={(next) => dispatch({ type: 'replaceSelection', selection: next })}
                onNotice={setNotice}
              />
              <LearningToggle on={learning} onChange={setLearning} />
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
            {previous !== null && (
              <button type="button" onClick={restorePrevious}>
                {t('transfer.restorePrevious')}
              </button>
            )}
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
          {stepIndex === 0 && (
            <>
              <DomainPanel catalog={shown} selection={selection} onChoose={chooseDomain} />
              <StartersPanel
                starters={catalog.starters ?? []}
                selection={selection}
                onApply={applyStarterChoice}
                resultOf={starterResult}
              />
            </>
          )}
          {step !== undefined ? (
            <StepView
              catalog={shown}
              step={step}
              chosen={selection.choices[step.id] ?? []}
              states={states}
              headingRef={headingRef}
              onToggle={(optionId) => dispatch({ type: 'toggleOption', stepId: step.id, optionId })}
              onGoToStep={goToStepId}
              stepTitle={stepTitle}
              recommendation={recommendation}
              learning={learning}
            />
          ) : (
            <ProjectStep
              catalog={catalog}
              shown={shown}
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
      </TodayContext.Provider>
    </LangContext.Provider>
  );
}
