import { Fragment, useContext, useId } from 'react';
import { assertNever, variantDependencies } from '@fb/engine';
import type { I18n, Language, MavenArtifact, OptionId, ResolvedOption, Step, VariantDependency } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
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

/** The notes of `dependencyCoordinates`, translated. */
export interface CoordinateNotes {
  bom: string;
  plugin: string;
  dev: string;
}

/**
 * One dependency as its build file writes it: a Maven artifact as `coordinates` does, an npm package as `name@version`
 * (`dev dependency` noted), a PyPI package as `name[extras]==version`, a NuGet package as `Id Version` (the
 * `<PackageVersion>` of `Directory.Packages.props`). Every PyPI package of the catalog is in the `dev` dependency group
 * of `pyproject.toml` and every NuGet package is referenced by the test project only, so they carry no note. A new
 * ecosystem fails to compile until it has a case.
 */
export function dependencyCoordinates(dependency: VariantDependency, variantVersion: string, notes: CoordinateNotes): string {
  switch (dependency.ecosystem) {
    case 'maven':
      return coordinates(dependency.artifact, variantVersion, notes.bom, notes.plugin);
    case 'npm': {
      const { name, version, dev } = dependency.pkg;
      return dev === true ? `${name}@${version} (${notes.dev})` : `${name}@${version}`;
    }
    case 'pypi': {
      const { name, version, extras } = dependency.pkg;
      return `${name}${extras?.length ? `[${extras.join(',')}]` : ''}==${version}`;
    }
    case 'nuget':
      return `${dependency.pkg.id} ${dependency.pkg.version}`;
    default:
      return assertNever(dependency);
  }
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
 * The rows of the table: the options, and before the first option of a later step the tool of every step that uses one
 * without a choice (`implicitDefault`) and got no option (plan w1, R-U209).
 */
export function summaryRows(options: readonly ResolvedOption[], steps: readonly Step[]): (ResolvedOption | Step)[] {
  const rows: (ResolvedOption | Step)[] = [...options];
  const order = (id: string) => steps.findIndex((s) => s.id === id);
  for (const step of steps) {
    if (step.implicitDefault === undefined || options.some(({ option }) => option.step === step.id)) continue;
    const at = rows.findIndex((row) => order('option' in row ? row.option.step : row.id) > order(step.id));
    rows.splice(at === -1 ? rows.length : at, 0, step);
  }
  return rows;
}

/**
 * One row per resolved option, in the generated project's order, and per tool used by default. On narrow screens the table scrolls
 * sideways inside a focusable, labelled region, so keyboard users can scroll it too.
 */
export function Summary({
  options,
  steps = [],
  warnings = {},
  language,
}: {
  options: ResolvedOption[];
  /** The catalog's steps, for the tools the project gets without a choice. */
  steps?: readonly Step[];
  /** The catalog language: which ecosystem the artifacts or packages belong to and how they are written. */
  language: Language;
  /** `warnWith` reasons of each option that apply to the current selection. */
  warnings?: Record<OptionId, I18n[] | undefined>;
}) {
  const t = useT();
  const lang = useContext(LangContext);
  const captionId = useId();
  const notes: CoordinateNotes = { bom: t('summary.bomManaged'), plugin: t('summary.plugin'), dev: t('summary.devDependency') };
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
          {summaryRows(options, steps).map((row) => {
            if (!('option' in row)) {
              return (
                <tr key={`step:${row.id}`}>
                  <th scope="row">{row.implicitDefault?.title[lang]}</th>
                  <td>{DASH}</td>
                  <td>{t('summary.default')}</td>
                  <td>{DASH}</td>
                </tr>
              );
            }
            const { option, variant, auto } = row;
            const dependencies = variantDependencies(variant, language);
            return (
              <tr key={option.id}>
                <th scope="row">{option.name}</th>
                <td>{variant.version === NO_VERSION_PLACEHOLDER && dependencies.length === 0 ? DASH : variant.version}</td>
                <td>
                  {t(auto ? 'summary.auto' : 'summary.chosen')}
                  {/* Caveats live in a cell, not in the row header: screen readers repeat the header on every cell. */}
                  <CaveatBadges warnings={warnings[option.id] ?? []} />
                </td>
                <td>
                  {dependencies.length === 0 ? (
                    DASH
                  ) : (
                    <ul className="coordinates">
                      {dependencies.map((d) => (
                        <li key={`${d.ecosystem}:${d.key}`}>
                          <code>
                            <Breakable text={dependencyCoordinates(d, variant.version, notes)} />
                          </code>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
