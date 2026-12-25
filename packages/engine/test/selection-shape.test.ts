import { describe, expect, it } from 'vitest';
import { selectionShapeProblems } from '../src/selection-shape.ts';

const project = {
  name: 'Demo', artifactId: 'demo-tests', groupId: 'com.example', basePackage: 'com.example.demo', version: '1.0.0',
  description: '', environments: ['dev'], includeExamples: true,
};
const selection = { project, structure: 'single', choices: { build: ['java-21'] } };
const problems = (value: unknown) => selectionShapeProblems(value as never).map((p) => p.en);

describe('selectionShapeProblems', () => {
  it('accepts a complete selection, with and without the optional keys', () => {
    expect(problems(selection)).toEqual([]);
    expect(problems({ ...selection, moduleRenames: { tests: 'checks' }, preset: 'finance', language: 'java' })).toEqual([]);
  });

  it('names a missing project field and one of the wrong type', () => {
    const { name: _name, ...noName } = project;
    expect(problems({ ...selection, project: noName })).toEqual(['"project.name" is missing: it must be a text.']);
    expect(problems({ ...selection, project: { ...project, version: 1 } })).toEqual(['"project.version" must be a text, not a number.']);
    expect(problems({ ...selection, project: { ...project, environments: 'dev' } })).toEqual(['"project.environments" must be a list of texts, for example ["dev"], not a text.']);
    expect(problems({ ...selection, project: { ...project, environments: ['dev', 1] } })).toEqual(['"project.environments" must be a list of texts: one entry is a number.']);
  });

  it('answers a project that is no object with one problem', () => {
    for (const [value, kind] of [[null, 'null'], [[], 'a list'], ['x', 'a text']] as const) {
      expect(problems({ ...selection, project: value })).toEqual([`"project" must be an object with the project fields, not ${kind}.`]);
    }
  });

  it('wants a list of option ids in every step', () => {
    expect(problems({ ...selection, choices: { web: 'playwright' } })).toEqual(['"choices.web" must be a list of option ids, for example ["playwright"], not a text.']);
    expect(problems({ ...selection, choices: { web: 5 } })).toEqual(['"choices.web" must be a list of option ids, for example [], not a number.']);
    expect(problems({ ...selection, choices: { web: [['x']] } })).toEqual(['"choices.web" must be a list of option ids: one entry is a list.']);
  });

  it('takes null for a step without a choice, as the engine does', () => {
    expect(problems({ ...selection, choices: { ...selection.choices, web: null } })).toEqual([]);
  });

  it('checks the optional keys when they are there', () => {
    expect(problems({ ...selection, moduleRenames: [] })).toEqual(['"moduleRenames" must be an object of module names, not a list.']);
    expect(problems({ ...selection, moduleRenames: { tests: 1 } })).toEqual(['"moduleRenames.tests" must be a text, not a number.']);
    expect(problems({ ...selection, preset: 5 })).toEqual(['"preset" must be a text, not a number.']);
  });

  it('does not ask a non-Java project for the Java-only fields', () => {
    const { groupId: _g, basePackage: _b, ...rest } = project;
    expect(problems({ ...selection, language: 'typescript', project: rest })).toEqual([]);
    expect(problems({ ...selection, project: rest })).toHaveLength(2);
    // `--language` decides over the file.
    expect(selectionShapeProblems({ ...selection, project: rest }, 'typescript')).toEqual([]);
    expect(selectionShapeProblems({ ...selection, language: 'typescript', project: rest }, 'java')).toHaveLength(2);
    expect(problems({ ...selection, language: 'typescript', project: { ...rest, groupId: 1 } })).toHaveLength(1);
  });

  it('names an unknown language, unless another one is given', () => {
    const list = 'java, typescript, python, csharp';
    for (const [language, shown] of [['ruby', '"ruby"'], [null, 'null'], [5, 'a number'], [[], 'a list']] as const) {
      expect(problems({ ...selection, language })).toEqual([`"language" must be one of ${list}, not ${shown}.`]);
      expect(selectionShapeProblems({ ...selection, language }, 'java')).toEqual([]);
    }
  });

  it('lists every problem at once, in both languages', () => {
    const all = selectionShapeProblems({ project: {}, choices: { web: 'x', api: 1 } } as never);
    expect(all.length).toBeGreaterThan(8);
    for (const p of all) expect(p.uk).toMatch(/[іїєґа-я]/);
  });
});
