import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n/useT.ts';

export interface LayoutProps {
  /** Controls at the end of the header (language switch; Task 6 adds transfer actions). */
  headerEnd: ReactNode;
  nav: ReactNode;
  children: ReactNode;
}

/**
 * Page shell: header, then step navigation beside the main content (stacked on narrow screens). The header wraps, so its
 * height is passed to the CSS (`--header-height`): on wide screens the step list ends inside the window below it.
 */
export function Layout({ headerEnd, nav, children }: LayoutProps) {
  const t = useT();
  const appRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (header === null) return;
    const measure = () => appRef.current?.style.setProperty('--header-height', `${header.offsetHeight}px`);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="app" ref={appRef}>
      <header className="app-header" ref={headerRef}>
        <h1 tabIndex={-1}>{t('app.title')}</h1>
        <div className="app-header-end">{headerEnd}</div>
      </header>
      <div className="app-body">
        {nav}
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
