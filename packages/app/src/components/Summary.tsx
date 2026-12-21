import { Fragment, useId } from 'react';
import type { I18n, Language, MavenArtifact, NpmPackage, OptionId, ResolvedOption } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import { CaveatBadges } from './Badges.tsx';

/** The catalog's version placeholder for an option that adds no library; shown as a dash only when there are no dependencies. */
const NO_VERSION_PLACEHOLDER = 'n/a';
const DASH = '—';

/**
 * `groupId:artifactId:version` (the variant version when the artifact has none of its own), plus the scope.
 * A `bomManaged` artifact has no version of its own and the variant version is not its version: it shows
 * `bomNote` ("version from BOM") instead. A `plugin` artifact is a build plugin or its engine, not a dependency: `pluginNote`.
 */
export function coordinates(artifact: MavenArtifact, variantVersion: string, bomNote: string, pluginNote: string): string {
  const ga = `${artifact.groupId}:${artifact.artifactId}`;
  const gav = artifact.bomManaged ? ga : `${ga}:${artifact.version ?? variantVersion}`;
  const notes = [artifact.scope, artifact.bomManaged ? bomNote : undefined, artifact.plugin ? pluginNote : undefined].filter((n) => n !== undefined);
  return notes.length > 0 ? `${gav} (${notes.join(', ')})` : gav;
}

/**
 * An npm package as `name@version` (`dev dependency` noted), or a PyPI package as `name[extras]==version`. Every PyPI
 * package of the catalog is in the `dev` dependency group of `pyproject.toml`, so it carries no note.
 */
export function packageCoordinates(pkg: NpmPackage, language: Language, devNote: string): string {
  if (language === 'python') return `${pkg.name}${pkg.extras?.length ? `[${pkg.extras.join(',')}]` : ''}==${pkg.version}`;
  return pkg.dev === true ? `${pkg.name}@${pkg.version} (${devNote})` : `${pkg.name}@${pkg.version}`;
}

/** Coordinates with line-break opportunities after each ':' or '/', so a narrow column wraps between parts. */
function Breakable({ text }: { text: string }) {
  const parts = text.split(/(?<=[:/])/);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </>
  );
}

/**
 * One row per resolved option, in the generated project's order. On narrow screens the table scrolls
 * sideways inside a focusable, labelled region, so keyboard users can scroll it too.
 */
export function Summary({
  options,
  warnings = {},
  language = 'java',
}: {
  options: ResolvedOption[];
  /** The catalog language: how npm and PyPI packages are written. */
  language?: Language;
  /** `warnWith` reasons of each option that apply to the current selection. */
  warnings?: Record<OptionId, I18n[] | undefined>;
}) {
  const t = useT();
  const captionId = useId();
  return (
    <div className="table-scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className="summary">
        <caption id={captionId}>{t('summary.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('summary.option')}</th>
            <th scope="col">{t('summary.version')}</th>
            <th scope="col">{t('summary.added')}</th>
            <th scope="col">{t('summary.dependencies')}</th>
          </tr>
        </thead>
        <tbody>
          {options.map(({ option, variant, auto }) => (
            <tr key={option.id}>
              <th scope="row">{option.name}</th>
              <td>{variant.version === NO_VERSION_PLACEHOLDER && variant.artifacts.length === 0 && (variant.packages ?? []).length === 0 ? DASH : variant.version}</td>
              <td>
                {t(auto ? 'summary.auto' : 'summary.chosen')}
                {/* Caveats live in a cell, not in the row header: screen readers repeat the header on every cell. */}
                <CaveatBadges warnings={warnings[option.id] ?? []} />
              </td>
              <td>
                {variant.artifacts.length === 0 && (variant.packages ?? []).length === 0 ? (
                  DASH
                ) : (
                  <ul className="coordinates">
                    {variant.artifacts.map((a) => (
                      <li key={`${a.groupId}:${a.artifactId}`}>
                        <code>
                          <Breakable text={coordinates(a, variant.version, t('summary.bomManaged'), t('summary.plugin'))} />
                        </code>
                      </li>
                    ))}
                    {(variant.packages ?? []).map((p) => (
                      <li key={`package:${p.name}`}>
                        <code>
                          <Breakable text={packageCoordinates(p, language, t('summary.devDependency'))} />
                        </code>
                      </li>
                    ))}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
