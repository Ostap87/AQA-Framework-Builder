import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { SelectionIssue } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import { stepStatuses } from '../model/step-status.ts';
import type { StepStatus, StepStatusItem } from '../model/step-status.ts';

const STATUS: Record<StepStatus, { icon: string; key: UiKey }> = {
  issue: { icon: '!', key: 'status.issue' },
  requiredEmpty: { icon: '○', key: 'status.requiredEmpty' },
  current: { icon: '►', key: 'status.current' },
  skipped: { icon: '»', key: 'status.skipped' },
  visited: { icon: '✓', key: 'status.visited' },
  notVisited: { icon: '–', key: 'status.notVisited' },
};

export interface StepNavItem extends StepStatusItem {
  title: string;
}

export interface StepNavProps {
  /** Catalog steps in order, then the Project step. */
  items: StepNavItem[];
  current: number;
  /** The steps the user has opened (`AppState.visited`). */
  visited: readonly string[];
  issues: SelectionIssue[];
  onGo: (index: number) => void;
  /** Controls of the list, above it. They are not in the header: a row more there hides content on narrow screens. */
  before?: ReactNode;
  /** Simple mode (plan v5): how many steps the list leaves out, and how to list them all. */
  hidden?: { count: number; onShowAll: () => void } | undefined;
}

function StatusText({ status }: { status: StepStatus }) {
  const t = useT();
  // The leading space separates the status from the title in the button's accessible name.
  return (
    <>
      {' '}
      <span className="step-status">
        <span className="step-status-icon" aria-hidden="true">
          {STATUS[status].icon}
        </span>{' '}
        {t(STATUS[status].key)}
      </span>
    </>
  );
}

/**
 * Scrolls the step list, and only it, so that the step is inside it with a neighbour next to it. `scrollIntoView`
 * would move the page as well. The jump is instant, so there is no motion to reduce. Does nothing when the list does not
 * scroll (narrow screens) or the step is already fully inside.
 */
function reveal(list: HTMLElement, item = list.querySelector('[aria-current="step"]')): void {
  if (item === null || list.scrollHeight <= list.clientHeight) return;
  const box = list.getBoundingClientRect();
  const { top, bottom, height } = item.getBoundingClientRect();
  if (top < box.top) list.scrollTop -= box.top - top + height;
  else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom + height;
}

/**
 * Ordered step list. Status is shown as an icon plus visible text, never by colour alone.
 * On narrow screens (CSS) the list is collapsed behind a "Step N of M" toggle button with
 * `aria-expanded`; on wide screens the toggle is hidden and the list is always shown. Choosing another
 * step moves focus to its heading (App); choosing the current one returns focus to the toggle.
 * The wide list scrolls on its own inside the window and keeps the current step in view (plan y4a).
 * The toggle already names the current step, so it adds a status only for a problem (plan y4a).
 */
export function StepNav({ items, current, visited, issues, onGo, before, hidden }: StepNavProps) {
  const t = useT();
  const navId = useId();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const currentId = items[current]?.id;
  // Another UI language: longer titles wrap and move the steps, though the list itself keeps its height.
  const titles = items.map((item) => item.title).join('\n');
  useEffect(() => {
    if (listRef.current !== null) reveal(listRef.current);
  }, [current, currentId, titles]);
  // The window or the header changed the height of the list: a step that has the focus must not leave the view.
  useEffect(() => {
    const list = listRef.current;
    if (list === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => reveal(list, list.querySelector(':focus') ?? undefined));
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  const statuses = stepStatuses(items, current, visited, issues);
  const currentItem = items[current];
  const currentStatus = statuses[current];
  return (
    <div className={open ? 'step-nav-wrap is-open' : 'step-nav-wrap'}>
      {currentItem !== undefined && currentStatus !== undefined && (
        <button
          ref={toggleRef}
          type="button"
          className={`step-nav-toggle status-${currentStatus}`}
          aria-expanded={open}
          aria-controls={navId}
          onClick={() => setOpen(!open)}
        >
          <span className="step-text">
            <span className="step-title">
              {t('nav.compact', { current: current + 1, total: items.length, title: currentItem.title })}
            </span>
            {(currentStatus === 'issue' || currentStatus === 'requiredEmpty') && <StatusText status={currentStatus} />}
          </span>
          <span className="step-nav-chevron" aria-hidden="true">
            ▾
          </span>
        </button>
      )}
      <nav className="step-nav" ref={listRef} id={navId} aria-label={t('nav.steps')}>
        {before}
        <ol>
          {items.map((item, index) => {
            const status = statuses[index]!;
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
        {hidden !== undefined && hidden.count > 0 && (
          <div className="step-nav-hidden">
            <p>{t('simple.hidden', { count: hidden.count })}</p>
            <button
              type="button"
              onClick={() => {
                // The button goes away with the short list; the focus stays in the list.
                listRef.current?.querySelector<HTMLElement>('[aria-current="step"]')?.focus();
                hidden.onShowAll();
              }}
            >
              {t('simple.showAll')}
            </button>
          </div>
        )}
      </nav>
    </div>
  );
}
