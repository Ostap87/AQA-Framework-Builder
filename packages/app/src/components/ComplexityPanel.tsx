import { useContext } from 'react';
import { buildTimeFor, complexity, staleness, STALE_AFTER_DAYS, verifiedRange } from '@fb/engine';
import type { BuildTimePackageManager, Language, OptionId, ResolvedProject, StepId } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import { TodayContext } from '../model/today.ts';
import { WhatsNew } from './WhatsNew.tsx';

export interface ComplexityPanelProps {
  resolved: ResolvedProject;
  stepTitle: (stepId: StepId) => string;
}

/** The package manager a catalog's build time assumes when no option pins one; Java measures Maven only. */
const DEFAULT_PACKAGE_MANAGER: Readonly<Record<Language, string>> = { java: 'maven', typescript: 'npm', python: 'uv', csharp: 'dotnet' };

/** The measuring host (`win32-x64, 22 CPUs, Node.js v24`) in the interface language: 22 ядра, 21 ядро, 25 ядер. */
function localHost(host: string, lang: string): string {
  if (lang !== 'uk') return host;
  return host.replace(/\b(\d+) CPUs?\b/, (_, digits: string) => {
    const n = Number(digits);
    const [one, few] = [n % 10, n % 100];
    const word = one === 1 && few !== 11 ? 'ядро' : one >= 2 && one <= 4 && (few < 12 || few > 14) ? 'ядра' : 'ядер';
    return `${n} ${word}`;
  });
}

/**
 * How heavy the selection is (plan 3f R-P8), roughly how long its smoke build takes (plan 3f2 R-P4) and how fresh the\n * catalog facts behind it are (plan 3f R-P9). Informational only:
 * nothing here blocks the build.
 */
export function ComplexityPanel({ resolved, stepTitle }: ComplexityPanelProps) {
  const t = useT();
  const today = useContext(TodayContext);
  const lang = useContext(LangContext);
  const c = complexity(resolved);
  const name = (id: OptionId) => resolved.options.find((o) => o.option.id === id)?.option.name ?? id;
  const names = (ids: OptionId[]) => ids.map(name).join(', ');
  const level = t(`complexity.${c.level}`);
  const buildTime = resolved.catalog.buildTime;
  // Plan 7i2: an npm catalog measures each package manager; npm (no packageManager option) is the default. Plan 9i: in
  // the Python catalog the build option pins uv, and uv is also the default when no option pins a package manager.
  const fallback = DEFAULT_PACKAGE_MANAGER[resolved.catalog.language];
  const manager = buildTime?.packageManagers === undefined ? undefined : (packageManagerOf(resolved) ?? fallback);
  const time = buildTimeFor(buildTime, c.level, manager);
  const ownTime = manager !== undefined && buildTime?.packageManagers?.[manager as BuildTimePackageManager]?.[c.level] !== undefined;
  // Plan 9i (R-P578): Poetry and pip times are estimated from uv, so they are not labelled as measured with them.
  const estimate = manager === undefined ? undefined : buildTime?.estimates?.[manager as BuildTimePackageManager];
  const managerNote = estimate === undefined
    ? t('complexity.buildTimePackageManager', { manager: manager! })
    : t('complexity.buildTimeEstimated', { base: estimate.from });
  const dates = resolved.options.map((o) => o.option.verifiedAt);
  const range = verifiedRange(dates);
  const stale = dates.filter((d) => staleness(d, today).stale).length;
  const counts: [Parameters<typeof t>[0], number][] = [
    ['complexity.chosen', c.chosen],
    ['complexity.auto', c.auto],
    ['complexity.dependencies', c.dependencies],
    // Build plugins are Maven artifacts only: npm and PyPI tools (ESLint, Ruff) are packages, counted as dependencies.
    ...(resolved.language === 'java' ? [['complexity.plugins', c.plugins] as [Parameters<typeof t>[0], number]] : []),
    ['complexity.modules', c.modules],
  ];

  return (
    <>
      <section aria-labelledby="project-complexity-title" className="complexity">
        <h3 id="project-complexity-title">{t('complexity.title')}</h3>
        <p className={`complexity-level complexity-${c.level}`}>{t('complexity.level', { level, score: c.score })}</p>
        <dl className="complexity-counts">
          {counts.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {buildTime !== undefined && time !== undefined && (
          <div className="complexity-build-time">
            <p>
              {t('complexity.buildTime', { median: time.medianSeconds, min: time.minSeconds, max: time.maxSeconds, combos: time.combos })}
              {ownTime && ` ${managerNote}`}
            </p>
            <p className="field-hint">
              {t('complexity.buildTimeBasis', { basis: buildTime.basis[lang], date: buildTime.measuredAt, host: localHost(buildTime.host, lang) })}
            </p>
          </div>
        )}
        {(c.overloads.length > 0 || c.deprecated.length > 0 || c.restrictive.length > 0 || c.paid.length > 0) && (
          <ul className="complexity-notes">
            {c.overloads.map((o) => (
              <li key={o.stepId}>{t('complexity.overload', { step: stepTitle(o.stepId), count: o.count })}</li>
            ))}
            {c.deprecated.length > 0 && <li>{t('complexity.deprecated', { names: names(c.deprecated) })}</li>}
            {c.restrictive.length > 0 && <li>{t('complexity.restrictive', { names: names(c.restrictive) })}</li>}
            {c.paid.length > 0 && <li>{t('complexity.paid', { names: names(c.paid) })}</li>}
          </ul>
        )}
        {c.level === 'heavy' && <p className="field-hint">{t('complexity.heavyHint')}</p>}
      </section>

      <section aria-labelledby="project-catalog-title" className="catalog-info">
        <h3 id="project-catalog-title">{t('catalog.title')}</h3>
        {range !== null && (
          <p>{t('catalog.version', { version: resolved.catalog.catalogVersion, from: range.from, to: range.to })}</p>
        )}
        <p>
          {stale > 0
            ? t('catalog.stale', { count: stale, days: STALE_AFTER_DAYS })
            : t('catalog.fresh', { days: STALE_AFTER_DAYS })}
        </p>
        <WhatsNew catalog={resolved.catalog} />
      </section>
    </>
  );
}

/**
 * The package manager of the selection (`pnpm` of `pnpm@12.29.0`), from the resolved variants' `packageManager`: the
 * last one in step order (plan 9i), because a Python build option pins uv and a later buildtool option (Poetry, pip)
 * replaces it. A TypeScript selection has at most one.
 */
function packageManagerOf(resolved: ResolvedProject): string | undefined {
  const order = new Map(resolved.catalog.steps.map((s) => [s.id, s.order]));
  const spec = resolved.options
    .filter((o) => o.variant.packageManager !== undefined)
    .sort((a, b) => (order.get(a.option.step) ?? 0) - (order.get(b.option.step) ?? 0))
    .at(-1)?.variant.packageManager;
  return spec === undefined ? undefined : spec.slice(0, spec.indexOf('@'));
}
