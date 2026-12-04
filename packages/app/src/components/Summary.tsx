import { Fragment, useId } from 'react';
import type { MavenArtifact, ResolvedOption } from '@fb/engine';
import { useT } from '../i18n/useT.ts';

/** `groupId:artifactId:version` (the variant version when the artifact has none of its own), plus the scope. */
export function coordinates(artifact: MavenArtifact, variantVersion: string): string {
  const gav = `${artifact.groupId}:${artifact.artifactId}:${artifact.version ?? variantVersion}`;
  return artifact.scope !== undefined ? `${gav} (${artifact.scope})` : gav;
}

/** Coordinates with line-break opportunities after each ':', so a narrow column wraps between parts. */
function Breakable({ text }: { text: string }) {
  const parts = text.split(/(?<=:)/);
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
export function Summary({ options }: { options: ResolvedOption[] }) {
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
            <th scope="col">{t('summary.coordinates')}</th>
          </tr>
        </thead>
        <tbody>
          {options.map(({ option, variant, auto }) => (
            <tr key={option.id}>
              <th scope="row">{option.name}</th>
              <td>{variant.version}</td>
              <td>{t(auto ? 'summary.auto' : 'summary.chosen')}</td>
              <td>
                <ul className="coordinates">
                  {variant.artifacts.map((a) => (
                    <li key={`${a.groupId}:${a.artifactId}`}>
                      <code>
                        <Breakable text={coordinates(a, variant.version)} />
                      </code>
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
