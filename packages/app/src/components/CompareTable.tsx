import { useContext, useId, useState } from 'react';
import type { Option, OptionId, VersionVariant } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';

export interface CompareTableProps {
  stepTitle: string;
  options: Option[];
  optionName: (optionId: OptionId) => string;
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

/** Direct artifacts of the default variant (`groupId:artifactId`); version pins and plugins are not dependencies. */
function artifacts(option: Option): string[] {
  const variant = option.versions.find((v) => v.label === 'current' && v.requiresAnyOf === undefined) ?? option.versions[0];
  return (variant?.artifacts ?? []).filter((a) => a.managedOnly !== true && a.plugin !== true).map((a) => `${a.groupId}:${a.artifactId}`);
}

function constraintLines(option: Option, optionName: (id: OptionId) => string, t: ReturnType<typeof useT>): string[] {
  const keys: Record<string, UiKey> = { requiresAnyOf: 'compare.requires', conflictsWith: 'compare.conflicts', warnWith: 'compare.caveat' };
  return (option.constraints ?? []).map((c) => t(keys[c.type]!, { names: c.options.map(optionName).join(', ') }));
}

/**
 * The step's visible options side by side, behind a disclosure button (`aria-expanded`), as a plain table so the
 * comparison is read row by row with screen readers and needs no dialog (plan 3f R-P7).
 */
export function CompareTable({ stepTitle, options, optionName }: CompareTableProps) {
  const t = useT();
  const lang = useContext(LangContext);
  const id = useId();
  const [open, setOpen] = useState(false);
  if (options.length < 2) return null;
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
                <th scope="col">{t('compare.artifacts')}</th>
                <th scope="col">{t('compare.constraints')}</th>
                <th scope="col">{t('compare.verified')}</th>
                <th scope="col">{t('compare.docs')}</th>
              </tr>
            </thead>
            <tbody>
              {options.map((option) => (
                <tr key={option.id}>
                  <th scope="row">{option.name}</th>
                  <td>{option.summary[lang]}</td>
                  <td>{option.license.spdx}</td>
                  <td>{t(`pricing.${option.pricing.model}`)}</td>
                  <td>{t(`status.${option.status}`)}</td>
                  <td>{list(versionText(option, optionName, t))}</td>
                  <td>{list(artifacts(option))}</td>
                  <td>{list(constraintLines(option, optionName, t))}</td>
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
