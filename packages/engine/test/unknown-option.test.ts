import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { defaultSelection, validateSelection } from '../src/evaluate.ts';
import { LANGUAGES } from '../src/types.ts';
import type { Catalog, Language, ProjectInfo } from '../src/types.ts';
import { explainUnknownOption } from '../src/unknown-option.ts';

const project: ProjectInfo = {
  name: 'Demo', artifactId: 'demo-tests', groupId: 'com.example', basePackage: 'com.example.demo', version: '1.0.0',
  description: '', environments: ['dev'], includeExamples: true,
};
const catalogs = {} as Record<Language, Catalog>;
beforeAll(async () => {
  for (const l of LANGUAGES) catalogs[l] = await loadCatalogFromDir(join(import.meta.dirname, '..', '..', '..', 'catalog', l));
});

describe('explainUnknownOption', () => {
  it('says that the default build tool is chosen by an empty step, whatever step or case it is written in', () => {
    for (const [language, id, others] of [
      ['java', 'maven', 'gradle'],
      ['typescript', 'npm', 'pnpm, yarn'],
      ['python', 'uv', 'pip, poetry'],
    ] as const) {
      for (const step of ['buildtool', 'build', 'build-tool', undefined]) {
        for (const written of [id, id.toUpperCase()]) {
          const found = explainUnknownOption(catalogs[language], written, step);
          expect(found.implicitDefaultOf, `${language} ${step}`).toBe('buildtool');
          expect(found.reason.en).toContain(`is what step "buildtool" uses when nothing is chosen there, so it has no option id: leave "buildtool" out or empty`);
          expect(found.reason.en).toContain(`(other choices: ${others})`);
          expect(found.reason.en.includes('Remove it from step'), String(step)).toBe(step !== undefined && step !== 'buildtool');
          expect(found.reason.uk).toContain('"buildtool"');
        }
      }
    }
  });

  it('names the step an option belongs to', () => {
    expect(explainUnknownOption(catalogs.java, 'gradle', 'build').reason.en).toBe('"gradle" belongs to step "buildtool", not to "build".');
    expect(explainUnknownOption(catalogs.java, 'gradle', 'build-tool').reason.en).toBe('There is no step "build-tool"; "gradle" belongs to step "buildtool".');
  });

  it('suggests the id of a display name or of a typing mistake', () => {
    expect(explainUnknownOption(catalogs.java, 'JUnit 6', 'runner').reason.en).toContain('Did you mean "junit6"?');
    expect(explainUnknownOption(catalogs.java, 'playwrigth', 'web').reason.en).toContain('Did you mean "playwright"?');
  });

  it('lists the ids of the step, else the steps, when nothing is close', () => {
    expect(explainUnknownOption(catalogs.java, 'zzzzzz', 'buildtool').reason.en).toBe('The options of step "buildtool" are: gradle.');
    expect(explainUnknownOption(catalogs.java, 'zzzzzz', 'nostep').reason.en).toMatch(/^There is no step "nostep"\. The steps are: build, buildtool, /);
    expect(explainUnknownOption(catalogs.java, 'zzzzzz').reason.en).toMatch(/^It is not in the java catalog\. The steps are: /);
  });

  it('never suggests a hidden option', () => {
    const hidden = { ...catalogs.java, options: catalogs.java.options.map((o) => (o.id === 'gradle' ? { ...o, status: 'hidden' as const } : o)) };
    expect(explainUnknownOption(hidden, 'gradlee', 'buildtool').reason.en).toBe('Step "buildtool" has no options to choose.');
  });

  it('is the reason of UNKNOWN_OPTION, in both languages', () => {
    const selection = defaultSelection(catalogs.java, project);
    const issues = validateSelection(catalogs.java, { ...selection, choices: { ...selection.choices, buildtool: ['maven'] } });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'UNKNOWN_OPTION', stepId: 'buildtool', optionId: 'maven' });
    expect(issues[0]!.reasons).toEqual([explainUnknownOption(catalogs.java, 'maven', 'buildtool').reason]);
  });
});
