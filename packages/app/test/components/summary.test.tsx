import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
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
    expect(screen.getByText(new RegExp(`io\.cucumber:cucumber-java:${cucumber.replace(/\./g, '\.')}`))).toBeTruthy();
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
});
