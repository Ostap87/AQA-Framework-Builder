import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject } from '@fb/engine';
import { loadCatalogFromDir } from '../../../cli/src/fs-catalog.ts';
import { Summary } from '../../src/components/Summary.tsx';
import { LangContext } from '../../src/i18n/useT.ts';

const show = (r: ResolvedProject, lang: 'en' | 'uk' = 'en') =>
  render(
    <LangContext.Provider value={lang}>
      <Summary options={r.options} />
    </LangContext.Provider>,
  );

afterEach(cleanup);

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../../catalog/java'));
});

function resolved(runner: string): ResolvedProject {
  const base = defaultSelection(catalog, {
    name: 'Demo', artifactId: 'demo', groupId: 'com.example', basePackage: 'com.example.demo',
    version: '0.1.0', description: 'd', environments: ['dev'], includeExamples: true,
  });
  return resolve(catalog, {
    ...base,
    choices: { ...base.choices, runner: [runner], approach: ['cucumber'], reports: ['allure'] },
  });
}

describe('Summary: BOM-managed artifacts', () => {
  it.each([
    ['junit6', '8.1.0'],
    ['junit5', '7.34.9'],
  ])('%s: junit-platform-suite has no version, only the BOM note (Cucumber is %s)', (runner, cucumber) => {
    show(resolved(runner));
    const row = screen.getByText(/org\.junit\.platform:junit-platform-suite/).closest('code')!;
    expect(row.textContent).toBe('org.junit.platform:junit-platform-suite (test, version from BOM)');
    expect(row.textContent).not.toContain(cucumber);
    // The artifacts with their own version keep it.
    expect(screen.getByText((text) => text.includes(`io.cucumber:cucumber-java:${cucumber}`))).toBeTruthy();
  });

  it('the note is localized', () => {
    show(resolved('junit6'), 'uk');
    expect(screen.getByText(/junit-platform-suite/).closest('code')!.textContent).toBe(
      'org.junit.platform:junit-platform-suite (test, версія з BOM)',
    );
  });

  it('the Allure Cucumber adapter row also shows the BOM note instead of a version', () => {
    show(resolved('junit6'));
    expect(screen.getByText(/allure-cucumber8-jvm/).closest('code')!.textContent).toBe(
      'io.qameta.allure:allure-cucumber8-jvm (test, version from BOM)',
    );
  });

  it('shows the dash only for "n/a" without artifacts; an artifact keeps its version, a real version stays', () => {
    const base = resolved('junit6');
    const [first] = base.options;
    const mk = (version: string, artifacts: unknown[]) =>
      ({ ...first!, variant: { ...first!.variant, version, artifacts } }) as ResolvedProject['options'][number];
    const artifact = { groupId: 'g', artifactId: 'a', version: 'n/a' };
    show({ ...base, options: [mk('n/a', []), mk('n/a', [artifact]), mk('21', [])] });
    const versions = screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent);
    expect(versions).toEqual(['—', 'n/a', '21']);
  });
});

describe('Summary: build plugin artifacts', () => {
  it('marks a build plugin and its engine with the localized note', () => {
    const base = resolved('junit6');
    const choices = { ...base.selection.choices, quality: ['spotless', 'pmd'] };
    const r = resolve(catalog, { ...base.selection, choices });
    show(r);
    expect(screen.getByText(/spotless-maven-plugin/).closest('code')!.textContent).toBe(
      'com.diffplug.spotless:spotless-maven-plugin:3.12.0 (build plugin)',
    );
    expect(screen.getByText(/net\.sourceforge\.pmd:pmd-java:/).closest('code')!.textContent).toMatch(/^net\.sourceforge\.pmd:pmd-java:\S+ \(build plugin\)$/);
    cleanup();
    show(r, 'uk');
    expect(screen.getByText(/spotless-maven-plugin/).closest('code')!.textContent).toContain('(плагін збірки)');
  });
});