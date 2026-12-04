import type { ReactNode } from 'react';
import { useT } from '../i18n/useT.ts';

export interface LayoutProps {
  /** Controls at the end of the header (language switch; Task 6 adds transfer actions). */
  headerEnd: ReactNode;
  nav: ReactNode;
  children: ReactNode;
}

/** Page shell: header, then step navigation beside the main content (stacked on narrow screens). */
export function Layout({ headerEnd, nav, children }: LayoutProps) {
  const t = useT();
  return (
    <div className="app">
      <header className="app-header">
        <h1>{t('app.title')}</h1>
        <div className="app-header-end">{headerEnd}</div>
      </header>
      <div className="app-body">
        {nav}
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
