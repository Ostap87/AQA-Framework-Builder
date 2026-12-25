import { useContext, useId } from 'react';
import { applyPreset } from '@fb/engine';
import type { Catalog, PresetApplication, Selection, Starter } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { TUTORIAL_STEP } from '../model/state.ts';

export interface StartersPanelProps {
  starters: Starter[];
  selection: Selection;
  onApply: (starter: Starter) => void;
  /** Leads to the last step; offered next to the preset that matches the selection (plan w1, R-U200). */
  onSummary?: () => void;
  /** The selection applying `starter` gives (default: its own choices); marks the starter that matches the selection. */
  resultOf?: (starter: Starter) => Pick<Selection, 'structure' | 'choices'>;
}

/**
 * The choices of a selection as a stable string (steps and ids sorted), to compare with a starter. An empty list equals an
 * absent step: both choose nothing, and a reload drops the empty lists a starter wrote (plan w1, R-U210). The tutorial
 * does not count: it is chosen next to the starters and applying one keeps it (plan y4a).
 */
function choicesKey(structure: Selection['structure'], choices: Selection['choices']): string {
  const entries = Object.entries(choices)
    .filter(([step, ids]) => step !== TUTORIAL_STEP && ids.length > 0)
    .map(([step, ids]) => [step, [...ids].sort()] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([structure, entries]);
}

/**
 * The selection a starter produces: its structure and choices, the user's project, no module renames. A tutorial the
 * user has chosen stays unless the starter chooses its own (plan y4a).
 */
export function applyStarter(selection: Selection, starter: Starter): Selection {
  const choices = Object.fromEntries(Object.entries(starter.choices).map(([step, ids]) => [step, [...ids]]));
  const tutorial = selection.choices[TUTORIAL_STEP] ?? [];
  if (tutorial.length > 0 && (choices[TUTORIAL_STEP] ?? []).length === 0) choices[TUTORIAL_STEP] = [...tutorial];
  const applied: Selection = { project: selection.project, structure: starter.structure, choices };
  // A starter belongs to the selection's catalog, so its language stays (only non-Java selections carry one).
  return selection.language === undefined ? applied : { language: selection.language, ...applied };
}

/** `applyStarter`, then the current domain preset re-applied (plan 3l, R-P4); Generic stays Generic. */
export function applyStarterWithDomain(catalog: Catalog, selection: Selection, starter: Starter): PresetApplication {
  return applyPreset(catalog, applyStarter(selection, starter), selection.preset ?? null);
}

/**
 * Preset selections on the first step: one button per starter, the one equal to the current selection marked. What each
 * contains waits in one closed disclosure, so the step itself starts higher (plan w1, R-U203); the buttons are described by a hidden copy.
 */
export function StartersPanel({ starters, selection, onApply, onSummary, resultOf = (starter) => starter }: StartersPanelProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  if (starters.length === 0) return null;
  const current = choicesKey(selection.structure, selection.choices);
  return (
    <section className="starters" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t('starters.title')}</h2>
      <p className="step-hint">{t('starters.hint')}</p>
      <ul className="starter-list">
        {starters.map((starter) => {
          const result = resultOf(starter);
          const matches = choicesKey(result.structure, result.choices) === current;
          return (
            <li key={starter.id} className={matches ? 'starter is-current' : 'starter'}>
              <button
                type="button"
                aria-describedby={matches ? `${id}-${starter.id} ${id}-current` : `${id}-${starter.id}`}
                aria-label={t('starters.apply', { name: starter.title[lang] })}
                onClick={() => onApply(starter)}
              >
                {starter.title[lang]}
              </button>
              {/* Outside the disclosure: a browser finds no text for the description inside a closed one. */}
              <span id={`${id}-${starter.id}`} hidden>
                {starter.summary[lang]}
              </span>
              {matches && (
                <>
                  <span className="starter-current" id={`${id}-current`}>
                    {t('starters.current')}
                  </span>
                  {onSummary !== undefined && (
                    <button type="button" className="link-button" onClick={onSummary}>
                      {t('nav.summary')}
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <details className="starter-details">
        <summary>{t('starters.details')}</summary>
        <dl>
          {starters.map((starter) => (
            <div key={starter.id}>
              <dt>{starter.title[lang]}</dt>
              <dd>{starter.summary[lang]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
