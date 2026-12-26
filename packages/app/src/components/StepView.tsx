import { useContext, useId, useMemo, useState } from 'react';
import type { Ref } from 'react';
import { defaultApplies } from '@fb/engine';
import type { Catalog, I18n, Option, OptionId, OptionState, Step, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { CompareTable } from './CompareTable.tsx';
import { ImplicitDefaultCard } from './ImplicitDefaultCard.tsx';
import { OptionCard } from './OptionCard.tsx';
import { OptionFilterBar } from './OptionFilterBar.tsx';
import type { StepFix } from './OptionReasons.tsx';
import { FILTER_FROM, matchesFilter, NO_FILTER } from '../model/option-filter.ts';
import { mostPopular } from '../model/popularity.ts';

/** The options of `step` the user can see, each with its state: not hidden by the catalog or by the selection. */
export function visibleOptions(catalog: Catalog, step: Step, states: Record<OptionId, OptionState>) {
  return catalog.options.flatMap((option) => {
    const state = states[option.id];
    if (option.step !== step.id || option.status === 'hidden' || state === undefined || state.state === 'hidden') return [];
    return [{ option, state }];
  });
}

export interface StepViewProps {
  catalog: Catalog;
  step: Step;
  chosen: OptionId[];
  states: Record<OptionId, OptionState>;
  headingRef: Ref<HTMLHeadingElement>;
  onToggle: (optionId: OptionId) => void;
  onGoToStep: (stepId: StepId) => void;
  stepTitle: (stepId: StepId) => string;
  /** The 💡 recommendation of the chosen domain preset for an option, if any (plan 3l). */
  recommendation?: (optionId: OptionId) => { domain: string; reason: I18n } | undefined;
  /** Learning mode (plan 5d): show the step's `learn` text. */
  learning?: boolean;
  /** How to make an unavailable option of this step available without leaving the step (plan w1, R-U206). */
  stepFix?: (optionId: OptionId) => StepFix;
  /** The options chosen on every step: an always-included item with `appliesWhen` is listed only while it applies. */
  selected?: OptionId[];
  /** Whether the project includes example tests; some always-included items exist only in the examples. */
  includeExamples?: boolean;
  /** A sentence after the selection hint (plan y4a: the tutorial is the same choice as on the first step). */
  note?: string | undefined;
}

/** An "Always included" list this long starts collapsed, so the options stay near the top. */
const COLLAPSE_DEFAULTS_FROM = 4;

/** A catalog step: heading, selection hint, what every project already includes, the comparison disclosure, then one card per visible option. */
export function StepView(props: StepViewProps) {
  const { catalog, step, chosen, states, headingRef, onToggle, onGoToStep, stepTitle, recommendation, learning = false, selected, includeExamples = true, note, stepFix } = props;
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const headingId = `${id}-title`;
  const hintId = `${id}-hint`;
  const single = step.select === 'single';
  const hint = !single ? t('hint.multi') : step.required || step.implicitDefault !== undefined ? t('hint.single') : t('hint.singleOptional');
  const optionName = (optionId: string) => catalog.options.find((o) => o.id === optionId)?.name ?? optionId;

  const all = visibleOptions(catalog, step, states).map(({ option }) => option);
  // The filter belongs to one step: another step starts without it.
  // `kept`: the options chosen when the filter changed or toggled since. They stay in view, so an option the user has just
  // cleared does not vanish with the focus on it.
  const place = `${catalog.language}/${step.id}`; // several languages have a step with the same id
  const unfiltered = { place, filter: NO_FILTER, kept: [] as OptionId[] };
  const [stored, setFilter] = useState(unfiltered);
  if (stored.place !== place) setFilter(unfiltered);
  const filterable = all.length >= FILTER_FROM;
  const { filter, kept } = filterable && stored.place === place ? stored : unfiltered;
  const visible = all.filter((o) => chosen.includes(o.id) || kept.includes(o.id) || matchesFilter(o, filter, lang));
  const toggle = (optionId: OptionId) => {
    if (filterable) setFilter({ place, filter, kept: [...kept, optionId] });
    onToggle(optionId);
  };
  const popular = useMemo(() => mostPopular(catalog, step), [catalog, step]);
  const card = (option: Option) => {
    const state = states[option.id];
    if (state === undefined || state.state === 'hidden') return null;
    return (
      <OptionCard
        key={option.id}
        option={option}
        state={state}
        selected={chosen.includes(option.id)}
        input={single ? 'radio' : 'checkbox'}
        group={step.id}
        onToggle={() => toggle(option.id)}
        onGoToStep={onGoToStep}
        stepTitle={stepTitle}
        optionName={optionName}
        recommendation={recommendation?.(option.id)}
        popularity={popular.get(option.id)}
        stepFix={state.state === 'disabled' && state.reasons.some((r) => r.fixStep === step.id) ? stepFix?.(option.id) : undefined}
        onRemove={single && step.required ? undefined : () => onToggle(option.id)}
      />
    );
  };
  const groups = step.groups ?? [];
  const defaults = (step.defaults ?? []).filter((d) => selected === undefined || defaultApplies(d, selected, includeExamples));
  const sections = groups.flatMap((g) => {
    const members = visible.filter((o) => o.group === g.id);
    if (members.length === 0) return [];
    return [
      <section key={g.id} className="card-group" aria-labelledby={`${id}-group-${g.id}`}>
        <h3 id={`${id}-group-${g.id}`} className="card-group-title">
          {g.title[lang]}
        </h3>
        <div className="cards">{members.map(card)}</div>
      </section>,
    ];
  });
  const ungrouped = visible.filter((o) => !groups.some((g) => g.id === o.group));
  const cards = visible.map(card);

  const current = chosen[0];
  const clear = () => {
    if (current !== undefined) onToggle(current); // toggling the chosen option clears an optional step
  };
  const { implicitDefault } = step;
  const none = single && !step.required && implicitDefault === undefined && (
    <div className={chosen.length === 0 ? 'card is-selected' : 'card'}>
      <label className="card-label">
        <input
          type="radio"
          name={step.id}
          value=""
          checked={chosen.length === 0}
          onChange={clear}
          aria-describedby={`${id}-none`}
        />
        <span className="card-name">{t('option.none')}</span>
      </label>
      <p className="card-summary" id={`${id}-none`}>
        {t('option.noneSummary')}
      </p>
    </div>
  );

  return (
    <section className="step" aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1}>
        {step.title[lang]}
      </h2>
      {learning && step.learn !== undefined && (
        <p className="step-learn">
          <span aria-hidden="true">🎓 </span>
          <strong>{t('learning.label')}:</strong> {step.learn[lang]}
        </p>
      )}
      <p className="step-hint" id={hintId}>
        {note === undefined ? hint : `${hint}. ${note}`}
      </p>
      {defaults.length > 0 && (
        <section className="step-defaults" aria-labelledby={`${id}-defaults`}>
          <details key={step.id} open={defaults.length < COLLAPSE_DEFAULTS_FROM}>
            <summary>
              <span id={`${id}-defaults`}>
                {t('step.defaults')} ({defaults.length})
              </span>
            </summary>
            <p className="step-hint">{t('step.defaultsHint')}</p>
            <ul>
              {defaults.map((d) => (
                <li key={d.id}>
                  <strong>{d.title[lang]}</strong>: {d.summary[lang]}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <CompareTable stepTitle={step.title[lang]} options={all} implicitDefault={step.implicitDefault} optionName={optionName} language={catalog.language} criteria={step.criteria} metrics={catalog.metrics} />
      {filterable && (
        <OptionFilterBar options={all} shown={visible.length} filter={filter} onChange={(next) => setFilter({ place, filter: next, kept: chosen })} />
      )}
      <div
        className={groups.length > 0 ? 'card-groups' : 'cards'}
        role={single ? 'radiogroup' : 'group'}
        aria-labelledby={headingId}
        aria-describedby={hintId}
        aria-required={single && step.required ? true : undefined}
      >
        {implicitDefault !== undefined && (
          <ImplicitDefaultCard item={implicitDefault} group={step.id} selected={chosen.length === 0} onSelect={clear} />
        )}
        {groups.length > 0 ? (
          <>
            {sections}
            {ungrouped.length > 0 && <div className="cards">{ungrouped.map(card)}</div>}
          </>
        ) : (
          cards
        )}
        {none}
      </div>
    </section>
  );
}
