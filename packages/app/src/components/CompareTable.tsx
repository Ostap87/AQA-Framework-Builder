import { useContext, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { directDependencies } from '@fb/engine';
import type { CatalogMetrics, Criterion, CriterionValue, ImplicitDefault, Lang, Language, Option, OptionId, VersionVariant } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import { isNuget, packageMetrics } from '../model/popularity.ts';
import { DefaultBadge } from './Badges.tsx';

export interface CompareTableProps {
  stepTitle: string;
  options: Option[];
  optionName: (optionId: OptionId) => string;
  /** The catalog language: which artifacts or packages are the dependencies of an option. */
  language: Language;
  /** The step's comparison criteria (plan 3f2, A3 tier 3): one column each. */
  criteria?: Criterion[] | undefined;
  /** The catalog's GitHub metrics (A3 tier 2): a column when given. */
  metrics?: CatalogMetrics | undefined;
  /** The tool the step uses without a choice (plan w1, R-U209): the first row. */
  implicitDefault?: ImplicitDefault | undefined;
}

const isSafeUrl = (url: string | undefined): url is string => url !== undefined && /^https:\/\/[^\s]+$/.test(url);

/** The version the generator writes by default (`current`, else the first variant), plus any conditional ones. */
function versionText(option: Option, optionName: (id: OptionId) => string, t: ReturnType<typeof useT>): string[] {
  const unconditional = option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
  const conditional = option.versions.filter((v: VersionVariant) => v !== unconditional && v.requiresAnyOf !== undefined);
  const lines = unconditional !== undefined && unconditional.version !== 'n/a' ? [unconditional.version] : [];
  for (const v of conditional) {
    lines.push(t('compare.for', { version: v.version, names: (v.requiresAnyOf ?? []).map(optionName).join(', ') }));
  }
  return lines;
}

/**
 * Direct dependencies of the default variant: Maven `groupId:artifactId` (version pins and plugins are not dependencies)
 * or npm / PyPI package names (dev packages included) or NuGet package ids.
 */
function dependencies(option: Option, language: Language): string[] {
  const variant = option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
  return variant === undefined ? [] : directDependencies(variant, language).map((d) => (d.ecosystem === 'maven' ? d.key : d.ecosystem === 'nuget' ? d.pkg.id : d.pkg.name));
}

/** The title of the metrics column: GitHub, plus npm (plan 7i2), PyPI (plan 9i) or NuGet (plan 10i) when packages have downloads. */
function metricsTitle(metrics: CatalogMetrics): 'compare.github' | 'compare.githubNpm' | 'compare.githubPypi' | 'compare.githubNuget' {
  if (metrics.packages === undefined) return 'compare.github';
  if (isNuget(metrics)) return 'compare.githubNuget';
  return metrics.downloadsSource?.startsWith('https://pypistats.org/') === true ? 'compare.githubPypi' : 'compare.githubNpm';
}

/** npm packages (plan 7i2), PyPI projects (plan 9i) or NuGet packages (plan 10i) of the default variant that have metrics, in catalog order. */
function measuredPackages(option: Option, metrics: CatalogMetrics): string[] {
  const variant = option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
  if (isNuget(metrics)) return (variant?.nuget ?? []).map((p) => p.id).filter((id) => packageMetrics(metrics, id) !== undefined);
  return (variant?.packages ?? []).map((p) => p.name).filter((name) => metrics.packages?.[name] !== undefined);
}

/**
 * Stars, last push and latest release of the option's repository, or "not on GitHub"; for npm packages (plan 7i2) the
 * repository of the first measured package when the option names none, and each package's weekly (NuGet: total) downloads.
 */
function githubCell(option: Option, metrics: CatalogMetrics, lang: Lang, t: ReturnType<typeof useT>): ReactNode {
  const packages = measuredPackages(option, metrics);
  const repoName = option.githubRepo ?? packages.map((p) => packageMetrics(metrics, p)!.repository).find((r) => r !== null) ?? undefined;
  const repo = repoName === undefined ? undefined : metrics.repositories[repoName];
  const downloads = packages.map((p) => {
    const { weeklyDownloads, totalDownloads } = packageMetrics(metrics, p)!;
    const key = totalDownloads === undefined ? 'compare.downloads' : 'compare.totalDownloads';
    return <li key={`npm-${p}`}>{t(key, { name: p, count: numberFormat(lang).format(totalDownloads ?? weeklyDownloads ?? 0) })}</li>;
  });
  if (repo === undefined) {
    if (downloads.length === 0) return <span className="compare-none">{t('compare.noGithub')}</span>;
    return (
      <ul className="compare-list">
        <li className="compare-none">{t('compare.noGithub')}</li>
        {downloads}
      </ul>
    );
  }
  return (
    <ul className="compare-list">
      <li>
        {isSafeUrl(repo.url) ? (
          <a href={repo.url} target="_blank" rel="noopener noreferrer">
            {repoName} <span className="visually-hidden">{t('option.newTab')}</span>
          </a>
        ) : (
          repoName
        )}
      </li>
      <li>{t('compare.stars', { count: numberFormat(lang).format(repo.stars) })}</li>
      <li>{t('compare.pushed', { date: repo.pushedAt })}</li>
      <li>
        {repo.latestRelease === null
          ? t('compare.noRelease')
          : t('compare.release', { tag: repo.latestRelease.tag, date: repo.latestRelease.publishedAt })}
      </li>
      {repo.archived && <li className="compare-archived">{t('compare.archived')}</li>}
      {downloads}
    </ul>
  );
}

function constraintLines(option: Option, optionName: (id: OptionId) => string, t: ReturnType<typeof useT>): string[] {
  const keys: Record<string, UiKey> = { requiresAnyOf: 'compare.requires', conflictsWith: 'compare.conflicts', warnWith: 'compare.caveat' };
  return (option.constraints ?? []).map((c) => t(keys[c.type]!, { names: c.options.map(optionName).join(', ') }));
}

const numberFormat = (lang: Lang) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-US');

/** A criterion value as text: yes/no, a number, a comma-separated list or the localized text. */
function criterionText(kind: Criterion['kind'], entry: CriterionValue, lang: Lang, t: ReturnType<typeof useT>): string {
  const { value } = entry;
  if (kind === 'boolean') return t(value === true ? 'compare.yes' : 'compare.no');
  if (kind === 'number') return numberFormat(lang).format(value as number);
  if (kind === 'list') return (value as string[]).join(', ');
  return (value as Record<Lang, string>)[lang];
}

function SourceLink({ href, label }: { href: string; label: string }): ReactNode {
  const t = useT();
  if (!isSafeUrl(href)) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="compare-source">
      {t('compare.source')} <span className="visually-hidden">{label} {t('option.newTab')}</span>
    </a>
  );
}

/**
 * The step's visible options side by side, behind a disclosure button (`aria-expanded`), as a plain table so the
 * comparison is read row by row with screen readers and needs no dialog (plan 3f R-P7).
 */
export function CompareTable({ stepTitle, options, optionName, language, criteria = [], metrics, implicitDefault }: CompareTableProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const [open, setOpen] = useState(false);
  if (options.length + (implicitDefault === undefined ? 0 : 1) < 2) return null;
  // The catalog describes the default tool only briefly; the columns it has no facts for say so.
  const unknown = (key: string) => (
    <td key={key}>
      <span className="compare-none">{t('compare.notCompared')}</span>
    </td>
  );
  const list = (items: string[]) =>
    items.length === 0 ? (
      <span className="compare-none">{t('compare.none')}</span>
    ) : (
      <ul className="compare-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  return (
    <div className="compare">
      <button type="button" className="link-button" aria-expanded={open} aria-controls={`${id}-table`} onClick={() => setOpen(!open)}>
        {t('compare.show')}
      </button>
      <div id={`${id}-table`} className="compare-scroll" hidden={!open}>
        {open && (
          <table className="compare-table">
            <caption>{t('compare.caption', { title: stepTitle })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('compare.option')}</th>
                <th scope="col">{t('compare.summary')}</th>
                <th scope="col">{t('compare.license')}</th>
                <th scope="col">{t('compare.pricing')}</th>
                <th scope="col">{t('compare.status')}</th>
                <th scope="col">{t('compare.version')}</th>
                <th scope="col">{t('compare.dependencies')}</th>
                <th scope="col">{t('compare.constraints')}</th>
                {criteria.map((c) => (
                  <th scope="col" key={c.id}>
                    {c.label[lang]}
                  </th>
                ))}
                {metrics !== undefined && (
                  <th scope="col">{t(metricsTitle(metrics), { date: metrics.collectedAt })}</th>
                )}
                <th scope="col">{t('compare.verified')}</th>
                <th scope="col">{t('compare.docs')}</th>
              </tr>
            </thead>
            <tbody>
              {implicitDefault !== undefined && (
                <tr>
                  <th scope="row">
                    {implicitDefault.title[lang]} <DefaultBadge />
                  </th>
                  <td>{implicitDefault.summary[lang]}</td>
                  <td>{implicitDefault.license.spdx}</td>
                  {['pricing', 'status', 'version', 'dependencies', 'constraints', ...criteria.map((c) => `criterion-${c.id}`)].map(unknown)}
                  {metrics !== undefined && unknown('metrics')}
                  {unknown('verified')}
                  <td>
                    {isSafeUrl(implicitDefault.docsUrl) && (
                      <a href={implicitDefault.docsUrl} target="_blank" rel="noopener noreferrer">
                        {implicitDefault.title[lang]} <span className="visually-hidden">{t('option.newTab')}</span>
                      </a>
                    )}
                  </td>
                </tr>
              )}
              {options.map((option) => (
                <tr key={option.id}>
                  <th scope="row">{option.name}</th>
                  <td>{option.summary[lang]}</td>
                  <td>{option.license.spdx}</td>
                  <td>{t(`pricing.${option.pricing.model}`)}</td>
                  <td>{t(`status.${option.status}`)}</td>
                  <td>{list(versionText(option, optionName, t))}</td>
                  <td>{list(dependencies(option, language))}</td>
                  <td>{list(constraintLines(option, optionName, t))}</td>
                  {criteria.map((c) => {
                    const entry = option.criteria?.[c.id];
                    return (
                      <td key={c.id}>
                        {entry === undefined ? (
                          <span className="compare-none">{t('compare.notCompared')}</span>
                        ) : (
                          <>
                            {criterionText(c.kind, entry, lang, t)}
                            {entry.note !== undefined && <span className="compare-note">{entry.note[lang]}</span>}
                            <span className="compare-meta">
                              <SourceLink href={entry.source} label={`${option.name}, ${c.label[lang]}`} />{' '}
                              {t('compare.checked', { date: entry.verifiedAt })}
                            </span>
                          </>
                        )}
                      </td>
                    );
                  })}
                  {metrics !== undefined && <td>{githubCell(option, metrics, lang, t)}</td>}
                  <td>{option.verifiedAt}</td>
                  <td>
                    {isSafeUrl(option.docsUrl) ? (
                      <a href={option.docsUrl} target="_blank" rel="noopener noreferrer">
                        {option.name} <span className="visually-hidden">{t('option.newTab')}</span>
                      </a>
                    ) : (
                      <span className="compare-none">{t('compare.none')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
