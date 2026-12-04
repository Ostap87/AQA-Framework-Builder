import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { evaluate, validateSelection } from '@fb/engine';
import type { Catalog, Lang, StepId } from '@fb/engine';
import { bundledCatalog } from './data/catalog-bundle.ts';
import { LangContext, translate } from './i18n/useT.ts';
import { loadState, save } from './model/persist.ts';
import { createReducer, initialState } from './model/state.ts';
import type { AppState } from './model/state.ts';
import { Layout } from './components/Layout.tsx';
import { LangSwitch } from './components/LangSwitch.tsx';
import { StepNav } from './components/StepNav.tsx';
import { StepView } from './components/StepView.tsx';
import './styles.css';

/** Longest list of dropped ids shown in the notice; the rest are counted. */
export const MAX_DROPPED_SHOWN = 20;

function browserLang(): Lang {
  const language = globalThis.navigator?.language ?? '';
  return language.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}

/** Saved progress if there is any (the saved language wins), otherwise defaults in the browser language. */
function boot(catalog: Catalog): { state: AppState; dropped: string[] } {
  const loaded = loadState(catalog);
  if (loaded !== null) return loaded;
  return { state: { ...initialState(catalog), lang: browserLang() }, dropped: [] };
}

function DroppedNotice({ lang, dropped, onDismiss }: { lang: Lang; dropped: string[]; onDismiss: () => void }) {
  const shown = dropped.slice(0, MAX_DROPPED_SHOWN).join(', ');
  const rest = dropped.length - MAX_DROPPED_SHOWN;
  const items = rest > 0 ? `${shown} ${translate(lang, 'notice.more', { count: rest })}` : shown;
  return (
    <div className="notice" role="status">
      <p>{translate(lang, 'notice.dropped', { count: dropped.length, items })}</p>
      <button type="button" onClick={onDismiss}>
        {translate(lang, 'notice.dismiss')}
      </button>
    </div>
  );
}

export function App({ catalog = bundledCatalog }: { catalog?: Catalog }) {
  const reducer = useMemo(() => createReducer(catalog), [catalog]);
  const [initial] = useState(() => boot(catalog));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const [dropped, setDropped] = useState(initial.dropped);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(state.stepIndex);
  const { lang, selection, stepIndex } = state;

  const states = useMemo(() => evaluate(catalog, selection), [catalog, selection]);
  const issues = useMemo(() => validateSelection(catalog, selection), [catalog, selection]);

  useEffect(() => save(state), [state]);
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
        headerEnd={<LangSwitch lang={lang} onChange={(next) => dispatch({ type: 'setLang', lang: next })} />}
        nav={<StepNav items={navItems} current={stepIndex} issues={issues} onGo={goTo} />}
      >
        {dropped.length > 0 && <DroppedNotice lang={lang} dropped={dropped} onDismiss={() => setDropped([])} />}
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
          <section className="step" aria-labelledby="project-title">
            <h2 id="project-title" ref={headingRef} tabIndex={-1}>
              {t('step.project')}
            </h2>
            <p>{t('project.placeholder')}</p>
          </section>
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
