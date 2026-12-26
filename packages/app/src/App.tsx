import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { applyTexts, evaluate, includedOptions, selectionLanguage, validateSelection } from '@fb/engine';
import type { Catalog, I18n, Lang, Language, OptionId, Selection, SelectionIssue, Starter, StepId } from '@fb/engine';
import { LangContext, translate } from './i18n/useT.ts';
import { loadedSource, mergeCatalogs } from './model/catalog-source.ts';
import type { CatalogSource } from './model/catalog-source.ts';
import { catalogOf } from './model/languages.ts';
import {
  hasStoredState,
  loadLanguageState,
  loadLearning,
  loadSimple,
  loadState,
  loadUndo,
  openRecord,
  recordLanguages,
  restoreStored,
  save,
  saveLearning,
  saveSimple,
  saveUndo,
  storedLanguage,
  storedLanguageEntry,
  storedState,
  UNDO_KEY,
  undoText,
} from './model/persist.ts';
import { resolution } from './model/resolution.ts';
import type { UndoStack } from './model/persist.ts';
import type { CatalogUpdate } from './model/catalog-update.ts';
import { blockersInStep, replacementFor } from './model/replace.ts';
import { shareLanguage, shareLearning } from './model/share.ts';
import { openShareLink } from './model/share-open.ts';
import {
  choosePreset,
  createReducer,
  differsFromDefaults,
  initialState,
  PROJECT_STEP,
  switchLanguage,
  toggleOutcome,
  tutorialStep,
  visitedSteps,
} from './model/state.ts';
import { isoDay, TodayContext } from './model/today.ts';
import { documentLanguage, importJson } from './model/transfer.ts';
import type { AppState } from './model/state.ts';
import { bringBack, keepOffered, keepReplaced, keepStartedOver, leaveApplied, ownRecord, selectionKey } from './model/undo.ts';
import type { EntryOf, ReplacedState, UndoRecord } from './model/undo.ts';
import { DomainPanel } from './components/DomainPanel.tsx';
import { LanguageConfirm, LanguagePicker, languageTitle } from './components/LanguagePicker.tsx';
import { Layout } from './components/Layout.tsx';
import { LangSwitch } from './components/LangSwitch.tsx';
import { LearningToggle } from './components/LearningToggle.tsx';
import { SimpleModeToggle } from './components/SimpleModeToggle.tsx';
import { hasSimpleMode, listedSteps } from './model/simple-mode.ts';
import { Notice } from './components/Notice.tsx';
import { ProjectStep } from './components/ProjectStep.tsx';
import { applyStarterWithDomain, StartersPanel } from './components/StartersPanel.tsx';
import { StepNav } from './components/StepNav.tsx';
import { StepView } from './components/StepView.tsx';
import type { StepFix } from './components/OptionReasons.tsx';
import { TransferBar } from './components/TransferBar.tsx';
import { TutorialPanel } from './components/TutorialPanel.tsx';
import { UndoBar } from './components/UndoBar.tsx';
import type { NoticeData } from './components/TransferBar.tsx';
import './styles.css';

/** Longest list of dropped ids shown in the notice; the rest are counted. */
export const MAX_DROPPED_SHOWN = 20;

export function browserLang(): Lang {
  const language = globalThis.navigator?.language ?? '';
  return language.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}

const SHARE_PREFIX = '#cfg=';

export const hasShareHash = (): boolean => location.hash.startsWith(SHARE_PREFIX);

/** The steps opened earlier in `catalog`'s language, as saved in this browser (plan y4a). */
const savedVisited = (catalog: Catalog): readonly StepId[] => loadLanguageState(catalog)?.visited ?? [];

/** Moves the focus to an option of the shown step; to its "Why choose it" while the option cannot be chosen itself. */
function showOption(id: OptionId): void {
  const input = [...document.querySelectorAll<HTMLInputElement>('.step .card input')].find((i) => i.value === id);
  if (input?.disabled === true) input.closest('.card')?.querySelector<HTMLElement>('.card-details summary')?.focus();
  else input?.focus();
}

/** For a button of the notice that may go away with its message: Tab goes on from the notice. */
const focusNotice = (button: HTMLElement): void => button.closest<HTMLElement>('.notice-region')?.focus();

/** Reads the saved entries that a replacement is about to overwrite (plan z2a). */
const savedEntries = (catalogs: readonly Catalog[]): EntryOf => (language) => {
  const catalog = catalogs.find((c) => c.language === language);
  return catalog === undefined ? null : storedLanguageEntry(catalog);
};

/**
 * Saved progress if there is any, otherwise defaults (of the first catalog: Java). The saved language wins; the browser
 * language is used when nothing (or no valid language) is saved. The saved selection's programming language picks the
 * catalog (absent: Java). A `#cfg=` share link takes precedence over the saved selection and opens on the Project step,
 * in the link's programming language; the saved state it replaced goes onto the undo stack (plan z2a), and the hash
 * itself is removed after mount.
 *
 * `firstVisit` (plan y4a): no learning-mode preference, nothing stored as the state, and no share link that opened.
 */
interface Boot {
  state: AppState;
  notice: NoticeData | null;
  undo: UndoStack;
  /** The opened link changed the stack: it is to be saved. */
  undoChanged: boolean;
  firstVisit: boolean;
  /** The opened link was copied in learning mode (plan w1, R-U208). */
  learningLink?: boolean;
}

function boot(catalogs: readonly Catalog[], known: readonly Language[]): Boot {
  const lang = browserLang();
  const loaded = loadState(catalogs, undefined, lang);
  const base = loaded?.state ?? { ...initialState(catalogs[0]!), lang };
  const storedDropped = loaded?.dropped ?? [];
  const firstVisit = loadLearning() === null && !hasStoredState();
  const undo = loadUndo(catalogs, undefined, known);
  const hash = globalThis.location?.hash ?? '';
  if (hash.startsWith(SHARE_PREFIX)) {
    const opened = openShareLink(catalogs, base, hash, loaded !== null, savedVisited);
    if (opened.ok) {
      const replaced = storedState(catalogs, undefined, lang);
      const records =
        replaced === null ? undo.records : keepReplaced(undo.records, replaced, opened.state.selection, savedEntries(catalogs));
      return {
        state: opened.state,
        notice: { lead: 'transfer.sharedLoaded', dropped: opened.dropped },
        // The entry the link is about to overwrite is read here, before the first save.
        undo: { ...undo, records },
        undoChanged: records !== undo.records,
        firstVisit: false,
        learningLink: shareLearning(hash),
      };
    }
    return {
      state: base,
      notice: { lead: 'transfer.sharedFailed', error: opened.error, dropped: storedDropped },
      undo,
      undoChanged: false,
      firstVisit,
    };
  }
  return { state: base, notice: storedDropped.length > 0 ? { dropped: storedDropped } : null, undo, undoChanged: false, firstVisit };
}

/** Removes a `#cfg=` hash from the address (without a history entry), so a reload uses saved progress. */
export function dropShareHash(): void {
  if (hasShareHash()) history.replaceState(history.state, '', location.pathname + location.search);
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

/** The notice text in `lang`: lead, then the error, then the dropped ids, what changed in the catalog, and the storage warning. */
function noticeMessage(lang: Lang, notice: NoticeData): string {
  const parts = [
    notice.lead !== undefined ? translate(lang, notice.lead) : '',
    notice.detail?.[lang] ?? '',
    notice.error?.[lang] ?? '',
    notice.dropped !== undefined && notice.dropped.length > 0 ? droppedMessage(lang, notice.dropped) : '',
    notice.catalogUpdate !== undefined ? catalogUpdateMessage(lang, notice.catalogUpdate) : '',
    notice.unsaved === true ? translate(lang, 'storage.volatile') : '',
  ];
  return parts.filter((p) => p !== '').join(' ');
}

/** What may need the catalog of another language, so it waits until that is loaded (plan w1, R-U214). */
type Task =
  | { kind: 'language'; language: Language; confirmed: boolean }
  | { kind: 'import'; text: string }
  | { kind: 'link'; hash: string }
  | { kind: 'restore'; record: UndoRecord }
  /** The record of a notice, not on the stack. */
  | { kind: 'restoreOwn'; record: UndoRecord }
  | { kind: 'startOver' };

/** The languages `task` reads or writes selections of. */
function taskLanguages(task: Task): (string | null)[] {
  if (task.kind === 'language') return [task.language];
  const own =
    task.kind === 'import' ? [documentLanguage(task.text)]
    : task.kind === 'link' ? [shareLanguage(task.hash)]
    : task.kind === 'startOver' ? []
    : recordLanguages(task.record);
  // What the task replaces is the stored state, which another tab may have saved in any language.
  return [...own, storedLanguage()];
}

export interface AppProps {
  /** A single catalog (tests): the wizard offers only its language and shows no language picker. */
  catalog?: Catalog;
  /** The catalogs that are loaded, in the picker's order; at least the ones `startCatalogs` gives. */
  catalogs?: readonly Catalog[];
  /** Every language the wizard offers, and where its catalog comes from (default: the languages of `catalogs`). */
  source?: CatalogSource;
  today?: string;
  /** The page before the wizard had the focus: the heading of the page takes it over. */
  takeFocus?: boolean;
}

/**
 * `today` (`YYYY-MM-DD`) dates the freshness badges; it defaults to the browser's local date and is a prop so tests
 * can fix it. The catalog follows the selection's programming language (plan 7a): `selection.language`, absent = Java.
 */
export function App({ catalog: single, catalogs: given, source: from, today, takeFocus = false }: AppProps) {
  const [day] = useState(() => today ?? isoDay(new Date()));
  const [catalogs, setCatalogs] = useState<readonly Catalog[]>(() => given ?? (single !== undefined ? [single] : []));
  const [source] = useState(() => from ?? loadedSource(catalogs));
  const infoOf = (language: string) => source.languages.find((l) => l.language === language);
  const [known] = useState(() => source.languages.map((l) => l.language));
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
  const [initial] = useState(() => boot(catalogs, known));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const catalog = catalogOf(catalogs, state.selection);
  const language = catalog.language;
  // A language chosen in the picker while the selection differs from its defaults: the switch waits for confirmation.
  const [pendingLanguage, setPendingLanguage] = useState<Language | null>(null);
  // A task whose catalogs are there now: it runs after the render that knows them. `retry`: one whose catalogs did not load.
  const [ready, setReady] = useState<Task | null>(null);
  const [retry, setRetry] = useState<Task | null>(null);
  // The task that waits for a catalog; a newer one takes its place.
  const waiting = useRef<Task | null>(null);
  // After a confirmed switch the dialog is gone: focus goes to the heading of the new language's first step.
  const focusAfterSwitch = useRef(false);
  const [notice, setNoticeData] = useState(initial.notice);
  // What a starter or a domain replaced; its notice offers to restore it. Kept in memory only.
  const [previous, setPrevious] = useState<UndoRecord | null>(null);
  const latestPrevious = useRef<UndoRecord | null>(null);
  // The notice that offered it: shown again when a task that waited for a catalog is given up.
  const offer = useRef<NoticeData | null>(null);
  // The offer there was when the waiting task began.
  const offeredBefore = useRef<UndoRecord | null>(null);
  // What links, imports and restores replaced (plan z2a): saved, and offered by its own bar whatever the notice shows.
  const [undo, setUndo] = useState(initial.undo);
  // The same stack for the event handlers, which act on it at once.
  const latestUndo = useRef(initial.undo);
  const showUndo = (next: UndoStack) => {
    latestUndo.current = next;
    setUndo(next);
  };
  /** Shows the stored stack when another tab has changed it; returns whether it had. */
  const refreshUndo = (): boolean => {
    if (undoText() === latestUndo.current.text) return false;
    showUndo(loadUndo(catalogs, undefined, known));
    return true;
  };
  /** Shows and saves a changed stack; an unchanged one is not written (a value of a newer build stays). */
  const storeUndo = (next: readonly UndoRecord[]) => {
    const { records } = latestUndo.current;
    if (next.length === records.length && next.every((record, i) => record === records[i])) return;
    showUndo(saveUndo(next));
  };
  /** Changes the stack, starting from the stored one: another tab may have changed it. */
  const updateUndo = (change: (records: readonly UndoRecord[]) => readonly UndoRecord[]) => {
    refreshUndo();
    storeUndo(change(latestUndo.current.records));
  };
  // The last state of every language that could not be saved: it lives in this tab only and is newer than the stored one
  // (`null`: the stored one was to be removed).
  const unsaved = useRef(new Map<string, AppState | null>());
  const languageState = (of: Catalog): AppState | null => {
    const inMemory = unsaved.current.get(of.language);
    return inMemory === undefined ? loadLanguageState(of, undefined, latestState.current.lang) : inMemory;
  };
  const visitedIn = (of: Catalog): readonly StepId[] => languageState(of)?.visited ?? [];
  const entryOf: EntryOf = (language) => {
    const inMemory = unsaved.current.get(language);
    return inMemory === undefined ? savedEntries(catalogs)(language) : inMemory;
  };
  // Bumped on every new notice, so the live region announces a repeated, identical message again.
  const [noticeRevision, setNoticeRevision] = useState(0);
  // Learning mode (plan 5d): a UI preference of its own, not part of AppState. As the user left it; without a preference
  // it is on for a first visit (plan y4a) and for a link copied in learning mode (plan w1, R-U208).
  const learningByDefault = initial.firstVisit || initial.learningLink === true;
  const [learning, setLearningState] = useState(() => loadLearning() ?? learningByDefault);
  const setLearning = (on: boolean) => {
    setLearningState(on);
    saveLearning(on);
  };
  // Simple mode (plan v5, R-U290): a UI preference like learning mode; off until the user switches it on.
  const [simple, setSimpleState] = useState(() => loadSimple());
  const setSimple = (on: boolean) => {
    setSimpleState(on);
    saveSimple(on);
  };
  /** Shows `next`; `restorable` is what its restore button brings back (any other notice drops it). */
  const setNotice = (next: NoticeData | null, restorable: UndoRecord | null = null) => {
    if (restorable !== null && next?.catalog === undefined) offer.current = next;
    latestPrevious.current = restorable;
    setNoticeData(next);
    setPrevious(restorable);
    setRetry(null);
    setNoticeRevision((r) => r + 1);
  };
  /** A notice of something new: with the offer to try a failed link again, the link leaves the address too. */
  const announce: typeof setNotice = (next, restorable) => {
    if (retry?.kind === 'link') dropShareHash();
    setNotice(next, restorable);
  };
  /** The state a replacement overwrites: the stored one (another tab may have saved it), or this tab's if it is not stored. */
  const replacedState = () => {
    const inMemory = latestState.current;
    const isSaved = !unsaved.current.has(selectionLanguage(inMemory.selection));
    return (isSaved ? storedState(catalogs) : null) ?? { stored: inMemory, state: inMemory };
  };
  /** Called before `next` is dispatched, so before it is saved over the stored entries. */
  const keepForUndo = (next: Selection) =>
    updateUndo((records) => keepReplaced(records, replacedState(), next, entryOf));
  // The warning that a state could not be saved was shown.
  const warnedUnsaved = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The option that takes the focus once it is chosen in place of another one (plan w1, R-U206).
  const focusOption = useRef<OptionId | null>(null);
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
  // The steps the project gets an option from, chosen or added automatically, also while the selection has a problem.
  const filledSteps = useMemo(
    () => new Set(includedOptions(catalog, selection.choices).map(({ option }) => option.step)),
    [catalog, selection.choices],
  );
  // A resolve problem without issues (e.g. module names) still marks the Project step in the nav.
  const navIssues = useMemo<SelectionIssue[]>(
    () => (resolved.problem !== null ? [...issues, { code: 'PROJECT_INVALID', stepId: 'project' }] : issues),
    [issues, resolved.problem],
  );

  // What the opened link replaced; before the state is saved, so the replaced one is stored first.
  useEffect(() => {
    if (initial.undoChanged) showUndo(saveUndo(initial.undo.records));
  }, [initial]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== UNDO_KEY && event.key !== null) return;
      const inBar = document.activeElement?.closest('.undo-bar') != null;
      // Discarded in another tab: the bar goes away, as after a discard here.
      if (refreshUndo() && inBar && latestUndo.current.records.length === 0) headingRef.current?.focus();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [catalogs]);
  useEffect(() => {
    latestState.current = state;
    const language = selectionLanguage(state.selection);
    if (save(state)) {
      unsaved.current.delete(language);
      return;
    }
    unsaved.current.set(language, state);
    if (warnedUnsaved.current) return;
    // Said once, after the message of the moment.
    warnedUnsaved.current = true;
    setNoticeData((shown) => ({ ...shown, unsaved: true }));
    setNoticeRevision((r) => r + 1);
  }, [state]);
  // The state is saved from the first render on, so a reload would look like a returning user: record the mode now.
  useEffect(() => {
    if (learningByDefault && loadLearning() === null) saveLearning(true);
  }, [initial]);
  // The share link has been read (boot); drop it from the address so a reload uses saved progress.
  useEffect(dropShareHash, []);
  /** The language question goes away, with what it was about; the focus does not go with it. */
  const closeQuestion = () => {
    if (document.activeElement?.closest('[role="alertdialog"]') != null) headingRef.current?.focus();
    setPendingLanguage(null);
  };
  const openLink = (hash: string) => {
    const opened = openShareLink(catalogs, latestState.current, hash, true, visitedIn);
    if (opened.ok) {
      closeQuestion();
      keepForUndo(opened.state.selection);
      dispatch({ type: 'replaceState', state: opened.state });
      setNotice({ lead: 'transfer.sharedLoaded', dropped: opened.dropped });
      if (shareLearning(hash) && loadLearning() === null) setLearning(true);
    } else {
      setNotice({ lead: 'transfer.sharedFailed', error: opened.error });
    }
    dropShareHash();
  };
  // The latest `perform`, for the listener, which is registered once.
  const performLatest = useRef<(task: Task) => void>(() => {});
  // A share link pasted into this already open tab only changes the hash: open it the same way as on load.
  useEffect(() => {
    const onHashChange = () => {
      if (location.hash.startsWith(SHARE_PREFIX)) performLatest.current({ kind: 'link', hash: location.hash });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (!focusAfterSwitch.current) return;
    focusAfterSwitch.current = false;
    headingRef.current?.focus();
  }, [language]);
  useEffect(() => {
    if (takeFocus) document.querySelector('h1')?.focus();
  }, []);
  // Move focus to the new step's heading on every step change (not on first render).
  useEffect(() => {
    if (shownStep.current === stepIndex) return;
    shownStep.current = stepIndex;
    headingRef.current?.focus();
  }, [stepIndex]);
  useEffect(() => {
    if (focusOption.current === null) return;
    showOption(focusOption.current);
    focusOption.current = null;
  }, [selection]);

  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(lang, key, vars);
  const projectIndex = catalog.steps.length;
  const step = shown.steps[stepIndex];
  const stepTitle = (id: StepId) =>
    id === 'project' ? t('step.project') : (shown.steps.find((s) => s.id === id)?.title[lang] ?? id);
  const goTo = (index: number) => dispatch({ type: 'goToStep', index });
  const goToStepId = (id: StepId) => {
    const index = id === 'project' ? projectIndex : catalog.steps.findIndex((s) => s.id === id);
    if (index === stepIndex) headingRef.current?.focus();
    else if (index >= 0) goTo(index);
  };
  /** What the shown step offers for an option that something in the same step makes unavailable (plan w1, R-U206). */
  const stepFix = (stepId: StepId) => (optionId: OptionId): StepFix => {
    const replace = replacementFor(shown, selection, optionId);
    return {
      step: stepId,
      replace,
      show: replace !== null ? [] : blockersInStep(shown, selection, optionId).filter((id) => states[id]?.state !== 'hidden'),
      onReplace: () => {
        focusOption.current = optionId;
        dispatch({ type: 'replaceOptions', stepId, remove: replace ?? [], add: optionId });
      },
      onShow: showOption,
    };
  };
  /** `previous` with the UI language of now and the visited steps. */
  const restoredState = (previous: AppState): AppState => {
    // Restoring brings the selection and the step back; the steps opened since in the same language stay visited.
    const sameLanguage = selectionLanguage(previous.selection) === selectionLanguage(selection);
    const visited = visitedSteps(
      catalogOf(catalogs, previous.selection),
      sameLanguage ? [...previous.visited, ...state.visited] : previous.visited,
      previous.stepIndex,
    );
    return { ...previous, lang, visited };
  };
  const showRestored = (restored: AppState, notice: Pick<NoticeData, 'dropped' | 'unsaved'> = {}) => {
    // The button disappears; keep focus on the step heading (moved again if the step or the language changes).
    headingRef.current?.focus();
    focusAfterSwitch.current = selectionLanguage(restored.selection) !== language;
    setPendingLanguage(null);
    dispatch({ type: 'replaceState', state: restored });
    setNotice({ lead: 'transfer.restored', ...notice });
  };
  /** Back to the defaults of the current language and the first step; the replaced selection goes onto the undo stack (plan w1, R-U205). */
  const startOver = () => {
    const fresh: AppState = { ...initialState(catalog), lang };
    // Another tab may have saved over what is on the screen: both go, so both are kept, the one on the screen on top.
    const shown = { stored: latestState.current, state: latestState.current };
    const key = (replaced: ReplacedState) => selectionKey(replaced.state.selection);
    const saved = replacedState();
    const gone = (key(saved) === key(shown) ? [saved] : [saved, shown]).filter((r) => key(r) !== selectionKey(fresh.selection));
    const same = gone.length === 0;
    if (!same) updateUndo((records) => gone.reduce((kept, r) => keepStartedOver(kept, r, fresh.selection, entryOf), records));
    // The focus stays on the button, next to the notice: the heading of the first step is far below both.
    shownStep.current = 0;
    closeQuestion();
    dispatch({ type: 'replaceState', state: fresh });
    setNotice({ lead: same ? 'startOver.nothing' : 'startOver.done' });
    requestAnimationFrame(() => document.querySelector('.notice-region')?.scrollIntoView?.({ block: 'nearest' }));
  };
  /** A click on a bar that shows another tab's old stack only refreshes the bar. */
  const isStaleClick = (): boolean => {
    if (!refreshUndo()) return false;
    if (latestUndo.current.records.length === 0) headingRef.current?.focus();
    return true;
  };
  /** What tells a replaced selection apart: its project name, its language, and the other languages whose saved choices it holds. */
  const describeReplaced = (record: UndoRecord, of: Lang) => {
    const title = (language: string) => infoOf(language)?.title?.[of] ?? language;
    const own = selectionLanguage(record.state.selection);
    // While its catalog is not loaded, the record is as it was stored: nothing in it has been checked.
    const stored: unknown = (record.state.selection.project as { name?: unknown } | undefined)?.name;
    const project = openRecord(catalogs, record)?.state.selection.project.name ?? (typeof stored === 'string' ? stored : '');
    const others = Object.keys(record.languages).filter((language) => language !== own && record.languages[language] !== null);
    return {
      project: project.trim() === '' ? translate(of, 'undo.unnamed') : project,
      language: `(${title(own)})`,
      also: others.length === 0 ? '' : translate(of, 'undo.also', { languages: others.map(title).join(', ') }),
    };
  };
  /**
   * Brings `record`, one of `records`, back, with the saved entries of other languages; what it replaces is kept.
   * Returns why it could not, when there is no room for that or the record is damaged: nothing has changed then.
   */
  const restoreRecord = (records: readonly UndoRecord[], record: UndoRecord): 'undo.failed' | 'undo.damaged' | null => {
    const opened = openRecord(catalogs, record, lang);
    // Only a record whose catalog came later: `loadUndo` leaves the others out.
    if (opened === null) return 'undo.damaged';
    const restored = restoredState(opened.state);
    const { records: next, pushed } = bringBack(records, records.indexOf(record), replacedState(), entryOf);
    const written = restoreStored(restored, opened.languages, records, pushed === null ? [] : [record, pushed]);
    if (written === 'failed') return 'undo.failed';
    for (const [of, entry] of Object.entries(opened.languages)) {
      if (written === 'blocked') unsaved.current.set(of, entry);
      else unsaved.current.delete(of);
    }
    // Storage that accepts nothing keeps its records: they are all a reload would find.
    if (written === 'blocked') showUndo({ records: next, text: undoText(), volatile: true });
    else storeUndo(next);
    showRestored(restored, { dropped: opened.dropped, unsaved: written === 'blocked' });
    return null;
  };
  const restoreFailed = (record: UndoRecord, reason: 'undo.failed' | 'undo.damaged'): NoticeData => {
    const text = (of: Lang) => {
      const { project, language } = describeReplaced(record, of);
      return translate(of, reason, { name: `${project} ${language}` });
    };
    return { detail: { en: text('en'), uk: text('uk') } };
  };
  const restoreReplaced = ({ id }: UndoRecord) => {
    if (isStaleClick()) return;
    const { records } = latestUndo.current;
    const record = records.find((r) => r.id === id);
    if (record === undefined) return;
    const reason = restoreRecord(records, record);
    if (reason !== null) setNotice(restoreFailed(record, reason));
  };
  /** The notice button of a starter or a domain: like the bar, it keeps what was done since; it stays after a failure. */
  const restorePrevious = (record: UndoRecord) => {
    refreshUndo();
    const reason = restoreRecord([...latestUndo.current.records, record], record);
    if (reason !== null) setNotice(restoreFailed(record, reason), record);
  };
  /** The rows of the bar, newest first. */
  const undoRows = useMemo(
    () => undo.records.map((record) => ({ id: record.id, ...describeReplaced(record, lang) })).reverse(),
    [undo.records, catalogs, lang],
  );
  const discardReplaced = () => {
    if (isStaleClick()) return;
    headingRef.current?.focus();
    showUndo(saveUndo([]));
  };
  /**
   * Replaces structure and choices with the starter's (project fields stay) and re-applies the chosen domain; the
   * notice offers the old state back.
   */
  const applyStarterChoice = (starter: Starter) => {
    const applied = applyStarterWithDomain(catalog, selection, starter);
    dispatch({ type: 'replaceSelection', selection: applied.selection, presetAdded: applied.added });
    announce({ lead: 'starters.applied', detail: starter.title }, ownRecord(state, applied.selection));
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
  /** Toggles an option; a default that yields to it (R-C189) is deselected and the notice says why. */
  const toggle = (stepId: StepId, optionId: OptionId) => {
    const { deselected } = toggleOutcome(catalog, state, stepId, optionId);
    dispatch({ type: 'toggleOption', stepId, optionId });
    if (deselected.length === 0) return;
    const text = (l: Lang) =>
      deselected.map((d) => translate(l, 'option.autoDeselected', { name: optionName(d.optionId), reason: d.reason[l] })).join(' ');
    setNotice({ detail: { en: text('en'), uk: text('uk') } });
  };
  /** Sets the domain preset (plan 3l); the notice lists what it pre-selected or withdrew and offers the old state back. */
  const chooseDomain = (presetId: string | null) => {
    const result = choosePreset(catalog, state, presetId);
    dispatch({ type: 'replaceState', state: result.state });
    const preset = catalog.presets?.find((p) => p.id === presetId);
    // Both domains may recommend the same option: it was taken out and put back, so nothing changed (plan w1, R-U210).
    const added = result.added.filter((id) => !result.withdrawn.includes(id));
    const withdrawn = result.withdrawn.filter((id) => !result.added.includes(id));
    // `withdrawn` lists the last added first; the notice names them in the order they were added.
    const names = (ids: OptionId[]) => ids.map(optionName).join(', ');
    const text = (l: Lang) =>
      [
        preset !== undefined ? `${preset.title[l]}.` : translate(l, 'domain.cleared'),
        preset === undefined
          ? ''
          : added.length > 0
            ? translate(l, 'domain.added', { names: names(added) })
            : translate(l, 'domain.addedNone'),
        withdrawn.length > 0 ? translate(l, 'domain.withdrawn', { names: names([...withdrawn].reverse()) }) : '',
      ]
        .filter((part) => part !== '')
        .join(' ');
    const detail: I18n = { en: text('en'), uk: text('uk') };
    announce(preset !== undefined ? { lead: 'domain.applied', detail } : { detail }, ownRecord(state, result.state.selection));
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
  const applyLanguage = (next: Language, confirmed: boolean) => {
    const target = catalogs.find((c) => c.language === next);
    if (target === undefined || next === language) return;
    focusAfterSwitch.current = confirmed;
    updateUndo(leaveApplied);
    dispatch({ type: 'replaceState', state: switchLanguage(target, state, languageState(target)) });
    setNotice({ lead: 'language.switched', detail: target.title ?? { en: target.language, uk: target.language } });
  };
  /** Reads an imported file and puts its selection in place of the current one. */
  const importText = (text: string) => {
    const result = importJson(text, catalogs);
    if (!result.ok) {
      setNotice({ lead: 'transfer.importFailed', error: result.error });
      return;
    }
    closeQuestion();
    keepForUndo(result.selection);
    dispatch({ type: 'replaceSelection', selection: result.selection, explicit: true, visited: visitedIn(catalogOf(catalogs, result.selection)) });
    setNotice({
      lead: 'transfer.imported',
      dropped: result.dropped,
      ...(result.catalogUpdate === undefined ? {} : { catalogUpdate: result.catalogUpdate }),
    });
  };
  const run = (task: Task) => {
    if (task.kind === 'language') applyLanguage(task.language, task.confirmed);
    else if (task.kind === 'import') importText(task.text);
    else if (task.kind === 'link') openLink(task.hash);
    else if (task.kind === 'restore') restoreReplaced(task.record);
    else if (task.kind === 'restoreOwn') restorePrevious(task.record);
    else startOver();
  };
  /**
   * Gives up the task that waits for a catalog; its link leaves the address, or a reload would still open it. An offer to
   * restore a selection that the task's notice took the place of comes back.
   */
  const giveUp = (next?: Task) => {
    // Also when another notice has taken the place of the one that offered to try the link again.
    if (next?.kind !== 'link') dropShareHash();
    if (waiting.current === null && retry === null) return;
    waiting.current = null;
    if (previous === null) setNotice(null);
    else setNotice(offer.current, previous);
  };
  /** Runs `task` at once when its catalogs are loaded, else after loading them; meanwhile the wizard stays as it is. */
  const perform = (task: Task) => {
    giveUp(task);
    const missing = known.filter((l) => taskLanguages(task).includes(l) && !catalogs.some((c) => c.language === l));
    if (missing.length === 0) {
      run(task);
      return;
    }
    const title = (of: Lang) => missing.map((l) => languageTitle(infoOf(l)!, of)).join(', ');
    const notice = (catalog: 'loading' | 'failed'): NoticeData => {
      const key = catalog === 'loading' ? 'language.loading' : 'language.loadFailed';
      return { catalog, detail: { en: translate('en', key, { language: title('en') }), uk: translate('uk', key, { language: title('uk') }) } };
    };
    waiting.current = task;
    offeredBefore.current = latestPrevious.current;
    // Nothing is replaced yet, so what a starter or a domain replaced can still be restored.
    setNotice(notice('loading'), latestPrevious.current);
    Promise.all(missing.map((l) => source.load(l))).then(
      (loaded) => {
        // Also when the task was given up: the catalogs are there now.
        setCatalogs((catalogs) => mergeCatalogs(source.languages, catalogs, loaded));
        if (waiting.current === task) setReady(task);
      },
      () => {
        if (waiting.current !== task) return;
        waiting.current = null;
        setNotice(notice('failed'), latestPrevious.current);
        setRetry(task);
      },
    );
  };
  useEffect(() => {
    performLatest.current = perform;
  });
  useEffect(() => {
    if (ready === null) return;
    setReady(null);
    if (waiting.current !== ready) return;
    // A starter or a domain chosen since: the task takes its offer away unasked, so the stack keeps what it replaced.
    const made = latestPrevious.current;
    if (made !== null && made !== offeredBefore.current) {
      updateUndo((records) => keepOffered(records, made, ready.kind === 'restore' ? ready.record.id : undefined));
    }
    perform(ready);
  }, [ready]);
  /** The picker's choice: asks first when the current selection differs from its language's defaults. */
  const chooseLanguage = (next: Language) => {
    if (next === language) {
      setPendingLanguage(null);
      giveUp();
    } else if (differsFromDefaults(catalog, selection)) {
      // The newest choice counts: nothing that still loads may change the wizard under the question.
      giveUp();
      setPendingLanguage(next);
    } else perform({ kind: 'language', language: next, confirmed: false });
  };
  const confirmLanguage = (next: Language) => {
    setPendingLanguage(null);
    // The dialog is gone; the heading of the new language takes the focus over once it is there.
    headingRef.current?.focus();
    perform({ kind: 'language', language: next, confirmed: true });
  };
  const pendingInfo = pendingLanguage === null ? undefined : infoOf(pendingLanguage);
  // A preset or a domain has filled the steps: the rest of the wizard can be skipped (plan w1, R-U200).
  const offersSummary = (notice?.lead === 'starters.applied' || notice?.lead === 'domain.applied') && stepIndex !== projectIndex;
  const navItems = [
    ...shown.steps.map((s) => ({
      id: s.id,
      title: s.title[lang],
      // An empty step with an implicit default still uses that tool (plan y4b), and one that gets an option
      // automatically still adds it (R-YR5), so nothing is skipped there.
      skippable: !s.required && s.implicitDefault === undefined && !filledSteps.has(s.id),
    })),
    { id: PROJECT_STEP, title: t('step.project') },
  ];
  const listed = listedSteps(shown.steps, simple, stepIndex, navIssues);
  // The open step is always listed, so its neighbours are too: Project is the last one.
  const position = listed.indexOf(stepIndex);

  return (
    <LangContext.Provider value={lang}>
      <TodayContext.Provider value={day}>
        <Layout
          headerEnd={
            <>
              <LanguagePicker languages={source.languages} language={language} onChoose={chooseLanguage} />
              <TransferBar
                catalog={catalog}
                selection={selection}
                onImport={(text) => performLatest.current({ kind: 'import', text })}
                onNotice={announce}
                learning={learning}
                onStartOver={() => perform({ kind: 'startOver' })}
              />
              <LearningToggle on={learning} onChange={setLearning} />
              <LangSwitch lang={lang} onChange={(next) => dispatch({ type: 'setLang', lang: next })} />
            </>
          }
          nav={
            <StepNav
              before={hasSimpleMode(shown.steps) && <SimpleModeToggle on={simple} onChange={setSimple} />}
              items={listed.map((index) => navItems[index]!)}
              current={position}
              visited={state.visited}
              issues={navIssues}
              onGo={(at) => goTo(listed[at]!)}
              hidden={{ count: navItems.length - listed.length, onShowAll: () => setSimple(false) }}
            />
          }
        >
          {pendingInfo !== undefined && (
            <LanguageConfirm
              key={pendingInfo.language}
              current={catalog}
              target={pendingInfo}
              onConfirm={() => confirmLanguage(pendingInfo.language)}
              onCancel={() => {
                // Back to the button of the picker that opened the question.
                const index = source.languages.indexOf(pendingInfo);
                setPendingLanguage(null);
                document.querySelectorAll<HTMLElement>('.language-picker button')[index]?.focus();
              }}
            />
          )}
          <Notice
            message={notice !== null ? noticeMessage(lang, notice) : null}
            revision={noticeRevision}
            onDismiss={() => (notice?.catalog !== undefined ? giveUp() : setNotice(null))}
          >
            {offersSummary && (
              <button type="button" className="primary" onClick={() => goTo(projectIndex)}>
                {t('nav.summary')}
              </button>
            )}
            {retry !== null && (
              <>
                <button
                  type="button"
                  className="primary"
                  onClick={(event) => {
                    focusNotice(event.currentTarget);
                    perform(retry);
                  }}
                >
                  {t('load.retry')}
                </button>
                <button type="button" onClick={() => location.reload()}>
                  {t('build.reload')}
                </button>
              </>
            )}
            {/* For a restore that failed, Try again is the same. */}
            {previous !== null && retry?.kind !== 'restoreOwn' && (
              <button
                type="button"
                onClick={(event) => {
                  focusNotice(event.currentTarget);
                  perform({ kind: 'restoreOwn', record: previous });
                }}
              >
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
          {undo.records.length > 0 && (
            <UndoBar
              rows={undoRows}
              volatile={undo.volatile}
              onRestore={(id) => {
                const record = undo.records.find((r) => r.id === id);
                if (record !== undefined) perform({ kind: 'restore', record });
              }}
              onDiscard={discardReplaced}
            />
          )}
          {stepIndex === 0 && (
            <>
              <TutorialPanel
                catalog={shown}
                selection={selection}
                states={states}
                onToggle={(stepId, optionId) => dispatch({ type: 'toggleOption', stepId, optionId })}
                onGoToStep={goToStepId}
                stepTitle={stepTitle}
              />
              <DomainPanel catalog={shown} selection={selection} onChoose={chooseDomain} onSummary={() => goTo(projectIndex)} />
              <StartersPanel
                starters={catalog.starters ?? []}
                selection={selection}
                onApply={applyStarterChoice}
                onSummary={() => goTo(projectIndex)}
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
              onToggle={(optionId) => toggle(step.id, optionId)}
              onGoToStep={goToStepId}
              stepTitle={stepTitle}
              recommendation={recommendation}
              learning={learning}
              stepFix={stepFix(step.id)}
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
            <button type="button" disabled={stepIndex === 0} onClick={() => goTo(listed[position - 1]!)}>
              {t('nav.back')}
            </button>
            {stepIndex < projectIndex && (
              <div className="step-actions-forward">
                {/* From the last catalog step, Next leads to the summary. */}
                {listed[position + 1] !== projectIndex && (
                  <button type="button" onClick={() => goTo(projectIndex)}>
                    {t('nav.summary')}
                  </button>
                )}
                <button type="button" className="primary" onClick={() => goTo(listed[position + 1]!)}>
                  {t('nav.next')}
                </button>
              </div>
            )}
          </div>
        </Layout>
      </TodayContext.Provider>
    </LangContext.Provider>
  );
}
