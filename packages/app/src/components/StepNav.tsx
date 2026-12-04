import { useId, useRef, useState } from 'react';
import type { SelectionIssue } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';

export type StepStatus = 'complete' | 'requiredEmpty' | 'issue';

/** Status of one step (a catalog step id or `'project'`) from the current selection issues. */
export function stepStatus(stepId: string, issues: SelectionIssue[]): StepStatus {
  const own = issues.filter((i) => i.stepId === stepId);
  if (own.some((i) => i.code !== 'REQUIRED_STEP_EMPTY')) return 'issue';
  if (own.length > 0) return 'requiredEmpty';
  return 'complete';
}

const STATUS: Record<StepStatus, { icon: string; key: UiKey }> = {
  complete: { icon: '✓', key: 'status.complete' },
  requiredEmpty: { icon: '○', key: 'status.requiredEmpty' },
  issue: { icon: '!', key: 'status.issue' },
};

export interface StepNavItem {
  id: string;
  title: string;
}

export interface StepNavProps {
  /** Catalog steps in order, then the Project step. */
  items: StepNavItem[];
  current: number;
  issues: SelectionIssue[];
  onGo: (index: number) => void;
}

function StatusText({ status }: { status: StepStatus }) {
  const t = useT();
  return (
    <span className="step-status">
      <span className="step-status-icon" aria-hidden="true">
        {STATUS[status].icon}
      </span>{' '}
      {t(STATUS[status].key)}
    </span>
  );
}

/**
 * Ordered step list. Status is shown as an icon plus visible text, never by colour alone.
 * On narrow screens (CSS) the list is collapsed behind a "Step N of M" toggle button with
 * `aria-expanded`; on wide screens the toggle is hidden and the list is always shown. Choosing another
 * step moves focus to its heading (App); choosing the current one returns focus to the toggle.
 */
export function StepNav({ items, current, issues, onGo }: StepNavProps) {
  const t = useT();
  const navId = useId();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const currentItem = items[current];
  return (
    <div className={open ? 'step-nav-wrap is-open' : 'step-nav-wrap'}>
      {currentItem !== undefined && (
        <button
          ref={toggleRef}
          type="button"
          className={`step-nav-toggle status-${stepStatus(currentItem.id, issues)}`}
          aria-expanded={open}
          aria-controls={navId}
          onClick={() => setOpen(!open)}
        >
          <span className="step-text">
            <span className="step-title">
              {t('nav.compact', { current: current + 1, total: items.length, title: currentItem.title })}
            </span>
            <StatusText status={stepStatus(currentItem.id, issues)} />
          </span>
          <span className="step-nav-chevron" aria-hidden="true">
            ▾
          </span>
        </button>
      )}
      <nav className="step-nav" id={navId} aria-label={t('nav.steps')}>
        <ol>
          {items.map((item, index) => {
            const status = stepStatus(item.id, issues);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`step-link status-${status}`}
                  aria-current={index === current ? 'step' : undefined}
                  onClick={() => {
                    // Choosing the current step in the open compact list only closes it; the list is
                    // then hidden, so focus goes back to the toggle instead of being lost.
                    if (open && index === current) toggleRef.current?.focus();
                    setOpen(false);
                    onGo(index);
                  }}
                >
                  <span className="step-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="step-text">
                    <span className="step-title">{item.title}</span>
                    <StatusText status={status} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
