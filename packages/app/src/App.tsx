import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { applyTexts, evaluate, selectionLanguage, validateSelection } from '@fb/engine';
import type { Catalog, I18n, Lang, Language, OptionId, Selection, SelectionIssue, Starter, StepId } from '@fb/engine';
import { bundledCatalogs } from './data/catalog-bundle.ts';
import { LangContext, translate } from './i18n/useT.ts';
import { catalogOf } from './model/languages.ts';
import {
  clearUndo,
  hasStoredState,
  loadLanguageState,
  loadLearning,
  loadState,
  loadUndo,
  restoreLanguageEntries,
  save,
  saveLearning,
  saveUndo,
  storedLanguageEntry,
} from './model/persist.ts';
import { resolution } from './model/resolution.ts';
import type { CatalogUpdate } from './model/catalog-update.ts';
import { openShareLink } from './model/share-open.ts';
import {
  canonicalJson,
  choosePreset,
  createReducer,
  differsFromDefaults,
  initialState,
  PROJECT_STEP,
  switchLanguage,
  tutorialStep,
  visitedSteps,
} from './model/state.ts';
import { isoDay, TodayContext } from './model/today.ts';
import type { AppState } from './model/state.ts';
import { keepReplaced } from './model/undo.ts';
import type { UndoRecord } from './model/undo.ts';
import { DomainPanel } from './components/DomainPanel.tsx';
import { LanguageConfirm, LanguagePicker } from './components/LanguagePicker.tsx';
import { Layout } from './components/Layout.tsx';
import { LangSwitch } from './components/LangSwitch.tsx';
import { LearningToggle } from './components/LearningToggle.tsx';
import { Notice } from './components/Notice.tsx';
import { ProjectStep } from './components/ProjectStep.tsx';
import { applyStarterWithDomain, StartersPanel } from './components/StartersPanel.tsx';
import { StepNav } from './components/StepNav.tsx';
import { StepView } from './components/StepView.tsx';
import { TransferBar } from './components/TransferBar.tsx';
import { TutorialPanel } from './components/TutorialPanel.tsx';
import { UndoBar } from './components/UndoBar.tsx';
import type { NoticeData } from './components/TransferBar.tsx';
import './styles.css';

/** Longest list of dropped ids shown in the notice; the rest are counted. */
export const MAX_DROPPED_SHOWN = 20;

function browserLang(): Lang {
  const language = globalThis.navigator?.language ?? '';
  return language.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}

const SHARE_PREFIX = '#cfg=';

/** The steps opened earlier in `catalog`'s language, as saved in this browser (plan y4a). */
const savedVisited = (catalog: Catalog): readonly StepId[] => loadLanguageState(catalog)?.visited ?? [];

/**
 * Saved progress if there is any, otherwise defaults (of the first catalog: Java). The saved language wins; the browser
 * language is used when nothing (or no valid language) is saved. The saved selection's programming language picks the
 * catalog (absent: Java). A `#cfg=` share link takes precedence over the saved selection and opens on the Project step,
 * in the link's programming language; the saved state it replaced goes into the undo record (plan z2a), and the hash
 * itself is removed after mount.
 *
 * `firstVisit` (plan y4a): no learning-mode preference, nothing stored as the state, and no share link that opened.
 */
interface Boot {
  state: AppState;
  notice: NoticeData | null;
  undo: UndoRecord | null;
  firstVisit: boolean;
}

function boot(catalogs: readonly Catalog[]): Boot {
  const lang = browserLang();
  const loaded = loadState(catalogs, undefined, lang);
  const base = loaded?.state ?? { ...initialState(catalogs[0]!), lang };
  const storedDropped = loaded?.dropped ?? [];
  const firstVisit = loadLearning() === null && !hasStoredState();
  const undo = loadUndo(catalogs, undefined, lang);
  const hash = globalThis.location?.hash ?? '';
  if (hash.startsWith(SHARE_PREFIX)) {
    const opened = openShareLink(catalogs, base, hash, loaded !== null, savedVisited);
    if (opened.ok) {
      return {
        state: opened.state,
        notice: { lead: 'transfer.sharedLoaded', dropped: opened.dropped },
        // The entry the link is about to overwrite is read here, before the first save.
        undo:
          opened.previous === null
            ? undo
            : keepReplaced(undo, opened.previous, opened.state.selection, storedLanguageEntry(selectionLanguage(opened.state.selection))),
        firstVisit: false,
      };
    }
    return {
      state: base,
      notice: { lead: 'transfer.sharedFailed', error: opened.error, dropped: storedDropped },
      undo,
      firstVisit,
    };
  }
  return { state: base, notice: storedDropped.length > 0 ? { dropped: storedDropped } : null, undo, firstVisit };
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

export interface AppProps {
  /** A single catalog (tests): the wizard offers only its language and shows no language picker. */
  catalog?: Catalog;
  /** Every catalog the wizard offers, in the picker's order (default: every bundled catalog, Java first). */
  catalogs?: readonly Catalog[];
  today?: string;
}

/**
 * `today` (`YYYY-MM-DD`) dates the freshness badges; it defaults to the browser's local date and is a prop so tests
 * can fix it. The catalog follows the selection's programming language (plan 7a): `selection.language`, absent = Java.
 */
export function App({ catalog: single, catalogs: given, today }: AppProps) {
  const [day] = useState(() => today ?? isoDay(new Date()));
  const [catalogs] = useState<readonly Catalog[]>(() => given ?? (single !== undefined ? [single] : bundledCatalogs));
  // Each action runs against the catalog of the state's language; a state of another language (a switch, an import, a
  // share link) brings its own catalog along: the step index is kept inside that catalog's steps, and an imported
  // selection gets the visited steps of its language (the other two bring theirs in the state).
  const reducer = useMemo(
    () => (current: AppState, action: Parameters<ReturnType<typeof createReducer>>[1]): AppState => {
      const next = createReducer(catalogOf(catalogs, current.selection))(current, action);
      if (selectionLanguage(next.selection) === selectionLanguage(current.selection)) return next;
      const target = catalogOf(catalogs, next.selection);
      const stepIndex = next.stepIndex > target.steps.length ? 0 : next.stepIndex;
      const visited = action.type === 'replaceSelection' ? (action.visited ?? []) : next.visited;
      return { ...next, stepIndex, visited: visitedSteps(target, visited, stepIndex) };
    },
    [catalogs],
  );
  const [initial] = useState(() => boot(catalogs));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const catalog = catalogOf(catalogs, state.selection);
  const language = catalog.language;
  // A language chosen in the picker while the selection differs from its defaults: the switch waits for confirmation.
  const [pendingLanguage, setPendingLanguage] = useState<Language | null>(null);
  // After a confirmed switch the dialog is gone: focus goes to the heading of the new language's first step.
  const focusAfterSwitch = useRef(false);
  const [notice, setNoticeData] = useState(initial.notice);
  // The state a starter or a domain replaced; its notice offers to restore it. Kept in memory only.
  const [previous, setPrevious] = useState<AppState | null>(null);
  // What a share link or an import replaced (plan z2a): saved, and offered by its own bar whatever the notice shows.
  const [undo, setUndo] = useState(initial.undo);
  // Bumped on every new notice, so the live region announces a repeated, identical message again.
  const [noticeRevision, setNoticeRevision] = useState(0);
  // Learning mode (plan 5d): a UI preference of its own, not part of AppState (share links and export stay as they are).
  // On for a first visit (plan y4a), else as the user left it.
  const [learning, setLearningState] = useState(() => loadLearning() ?? initial.firstVisit);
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
  const keepForUndo = (replaced: AppState, next: Selection) => {
    // Read now: by the time React runs the updater again, the entry may be overwritten.
    const overwritten = storedLanguageEntry(selectionLanguage(next));
    setUndo((existing) => keepReplaced(existing, replaced, next, overwritten));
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
  // The options the project would get, with the ones added automatically, decide which always-included items apply;
  // while the selection does not resolve, the chosen options do.
  const selectedIds = useMemo(
    () => resolved.resolved?.options.map(({ option }) => option.id) ?? Object.values(selection.choices).flat(),
    [resolved.resolved, selection.choices],
  );
  // A resolve problem without issues (e.g. module names) still marks the Project step in the nav.
  const navIssues = useMemo<SelectionIssue[]>(
    () => (resolved.problem !== null ? [...issues, { code: 'PROJECT_INVALID', stepId: 'project' }] : issues),
    [issues, resolved.problem],
  );

  // Before the state is saved, so the replaced one is stored first.
  useEffect(() => {
    if (undo === null) clearUndo();
    else saveUndo(undo);
  }, [undo]);
  useEffect(() => {
    latestState.current = state;
    save(state);
  }, [state]);
  // The state is saved from the first render on, so a reload would look like a returning user: record the mode now.
  useEffect(() => {
    if (initial.firstVisit) saveLearning(true);
  }, [initial]);
  // The share link has been read (boot); drop it from the address so a reload uses saved progress.
  useEffect(dropShareHash, []);
  // A share link pasted into this already open tab only changes the hash: open it the same way as on load.
  useEffect(() => {
    const onHashChange = () => {
      if (!location.hash.startsWith(SHARE_PREFIX)) return;
      const opened = openShareLink(catalogs, latestState.current, location.hash, true, savedVisited);
      if (opened.ok) {
        if (opened.previous !== null) keepForUndo(opened.previous, opened.state.selection);
        dispatch({ type: 'replaceState', state: opened.state });
        setNotice({ lead: 'transfer.sharedLoaded', dropped: opened.dropped });
      } else {
        setNotice({ lead: 'transfer.sharedFailed', error: opened.error });
      }
      dropShareHash();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [catalogs]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (!focusAfterSwitch.current) return;
    focusAfterSwitch.current = false;
    headingRef.current?.focus();
  }, [language]);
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
  const bringBack = (previous: AppState) => {
    // The button disappears; keep focus on the step heading (moved again if the step or the language changes).
    headingRef.current?.focus();
    // Restoring brings the selection and the step back; the steps opened since in the same language stay visited.
    const sameLanguage = selectionLanguage(previous.selection) === selectionLanguage(selection);
    const visited = visitedSteps(
      catalogOf(catalogs, previous.selection),
      sameLanguage ? [...previous.visited, ...state.visited] : previous.visited,
      previous.stepIndex,
    );
    focusAfterSwitch.current = !sameLanguage;
    setPendingLanguage(null);
    dispatch({ type: 'replaceState', state: { ...previous, lang, visited } });
    setNotice({ lead: 'transfer.restored' });
  };
  /** Brings back what a link or an import replaced, with the saved entries of other languages it overwrote. */
  const restoreReplaced = (record: UndoRecord) => {
    restoreLanguageEntries(record.languages);
    setUndo(null);
    bringBack(record.state);
  };
  const discardReplaced = () => {
    headingRef.current?.focus();
    setUndo(null);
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
  /** Switches to `next`'s language: its last saved state, else its defaults with the current project fields. */
  const applyLanguage = (next: Language) => {
    setPendingLanguage(null);
    const target = catalogs.find((c) => c.language === next);
    if (target === undefined || next === language) return;
    focusAfterSwitch.current = pendingLanguage !== null;
    dispatch({ type: 'replaceState', state: switchLanguage(target, state, loadLanguageState(target, undefined, lang)) });
    setNotice({ lead: 'language.switched', detail: target.title ?? { en: target.language, uk: target.language } });
  };
  /** The picker's choice: asks first when the current selection differs from its language's defaults. */
  const chooseLanguage = (next: Language) => {
    if (next === language) return;
    if (differsFromDefaults(catalog, selection)) setPendingLanguage(next);
    else applyLanguage(next);
  };
  const pendingCatalog = pendingLanguage === null ? undefined : catalogs.find((c) => c.language === pendingLanguage);
  const navItems = [
    ...shown.steps.map((s) => ({
      id: s.id,
      title: s.title[lang],
      // An empty step with an implicit default still uses that tool (plan y4b), so nothing is skipped there.
      skippable: !s.required && s.implicitDefault === undefined && (selection.choices[s.id] ?? []).length === 0,
    })),
    { id: PROJECT_STEP, title: t('step.project') },
  ];

  return (
    <LangContext.Provider value={lang}>
      <TodayContext.Provider value={day}>
        <Layout
          headerEnd={
            <>
              <LanguagePicker catalogs={catalogs} language={language} onChoose={chooseLanguage} />
              <TransferBar
                catalogs={catalogs}
                catalog={catalog}
                selection={selection}
                onReplace={(next) => {
                  setPendingLanguage(null);
                  // Reading the file took a while: compare with the state of now.
                  const current = latestState.current;
                  if (canonicalJson(current.selection) !== canonicalJson(next)) keepForUndo(current, next);
                  dispatch({ type: 'replaceSelection', selection: next, visited: savedVisited(catalogOf(catalogs, next)) });
                }}
                onNotice={setNotice}
              />
              <LearningToggle on={learning} onChange={setLearning} />
              <LangSwitch lang={lang} onChange={(next) => dispatch({ type: 'setLang', lang: next })} />
            </>
          }
          nav={<StepNav items={navItems} current={stepIndex} visited={state.visited} issues={navIssues} onGo={goTo} />}
        >
          {pendingCatalog !== undefined && (
            <LanguageConfirm
              current={catalog}
              target={pendingCatalog}
              onConfirm={() => applyLanguage(pendingCatalog.language)}
              onCancel={() => {
                setPendingLanguage(null);
                // Back to the picker's checked radio, where the choice started.
                document.querySelector<HTMLInputElement>('.language-picker input:checked')?.focus();
              }}
            />
          )}
          <Notice
            message={notice !== null ? noticeMessage(lang, notice) : null}
            revision={noticeRevision}
            onDismiss={() => setNotice(null)}
          >
            {previous !== null && (
              <button type="button" onClick={() => bringBack(previous)}>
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
          {undo !== null && <UndoBar onRestore={() => restoreReplaced(undo)} onDiscard={discardReplaced} />}
          {stepIndex === 0 && (
            <>
              <DomainPanel catalog={shown} selection={selection} onChoose={chooseDomain} />
              <StartersPanel
                starters={catalog.starters ?? []}
                selection={selection}
                onApply={applyStarterChoice}
                resultOf={starterResult}
              />
              <TutorialPanel
                catalog={shown}
                selection={selection}
                states={states}
                onToggle={(stepId, optionId) => dispatch({ type: 'toggleOption', stepId, optionId })}
                onGoToStep={goToStepId}
                stepTitle={stepTitle}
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
              selected={selectedIds}
              includeExamples={selection.project.includeExamples}
              note={step.id === tutorialStep(catalog)?.id ? t('tutorial.sameChoice') : undefined}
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
