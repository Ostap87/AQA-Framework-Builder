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
      <Summary options={r.options} language={r.language} />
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
describe('Summary: npm and PyPI packages (audit P1-3)', () => {
  const project = {
    name: 'Demo', artifactId: 'demo', groupId: 'com.example', basePackage: 'com.example.demo',
    version: '0.1.0', description: 'd', environments: ['dev'], includeExamples: true,
  };
  const resolvedIn = async (language: string, choices: Record<string, string[]>) => {
    const c = await loadCatalogFromDir(join(import.meta.dirname, '../../../../catalog', language));
    const base = defaultSelection(c, project);
    return resolve(c, { ...base, language: c.language, choices: { ...base.choices, ...choices } });
  };
  const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;
  /** The `<code>` of a row whose text starts with the prefix (a package name is split by `<wbr>` after '/'). */
  const code = (name: string, prefix: string) =>
    within(row(name)).getByText((_, el) => el?.tagName === 'CODE' && el.textContent!.startsWith(prefix)).textContent;

  it('TypeScript: name@version, the dev packages noted, the version shown instead of a dash', async () => {
    const r = await resolvedIn('typescript', { data: ['faker'], quality: ['eslint'] });
    show(r);
    const faker = r.options.find((o) => o.option.id === 'faker')!;
    expect(code(faker.option.name, '@faker-js/faker@')).toBe(`@faker-js/faker@${faker.variant.packages![0]!.version}`);
    const eslint = r.options.find((o) => o.option.id === 'eslint')!;
    const dev = eslint.variant.packages!.find((p) => p.dev === true)!;
    expect(code(eslint.option.name, `${dev.name}@`)).toBe(`${dev.name}@${dev.version} (dev dependency)`);
    expect(within(row(faker.option.name)).getAllByRole('cell')[0]!.textContent).not.toBe('—');
    cleanup();
    show(r, 'uk');
    expect(within(row(eslint.option.name)).getAllByText(/dev-залежність/).length).toBeGreaterThan(0);
  });

  it('Python: name[extras]==version without a dev note (every PyPI package is in the dev group)', async () => {
    const r = await resolvedIn('python', { db: ['mysql'] });
    show(r);
    const mysql = r.options.find((o) => o.option.id === 'mysql')!;
    const pkg = mysql.variant.packages!.find((p) => (p.extras ?? []).length > 0)!;
    expect(code(mysql.option.name, `${pkg.name}[`)).toBe(`${pkg.name}[${pkg.extras!.join(',')}]==${pkg.version}`);
    expect(screen.queryByText(/dev dependency/)).toBeNull();
  });

  it('C#: Id Version of Directory.Packages.props without a note (plan 10a, M-3)', async () => {
    const r = await resolvedIn('csharp', {});
    show(r);
    const nunit = r.options.find((o) => o.option.id === 'nunit')!;
    const pkg = nunit.variant.nuget![0]!;
    expect(code(nunit.option.name, `${pkg.id} `)).toBe(`${pkg.id} ${pkg.version}`);
    expect(within(row(nunit.option.name)).getAllByRole('listitem')).toHaveLength(nunit.variant.nuget!.length);
    expect(screen.queryByText(/dev dependency/)).toBeNull();
  });
});