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

/** Ordered step list. Status is shown as an icon plus visible text, never by colour alone. */
export function StepNav({ items, current, issues, onGo }: StepNavProps) {
  const t = useT();
  return (
    <nav className="step-nav" aria-label={t('nav.steps')}>
      <ol>
        {items.map((item, index) => {
          const status = stepStatus(item.id, issues);
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`step-link status-${status}`}
                aria-current={index === current ? 'step' : undefined}
                onClick={() => onGo(index)}
              >
                <span className="step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="step-text">
                  <span className="step-title">{item.title}</span>
                  <span className="step-status">
                    <span className="step-status-icon" aria-hidden="true">
                      {STATUS[status].icon}
                    </span>{' '}
                    {t(STATUS[status].key)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
