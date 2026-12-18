import { describe, expect, it } from 'vitest';
import type { ModuleNode, ProjectInfo } from '@fb/engine';
import { renderTemplate } from '../src/render.ts';
import type { TemplateContext } from '../src/render.ts';

const project: ProjectInfo = {
  name: 'Demo & Co',
  artifactId: 'demo',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0',
  description: 'Say "hi" <now>',
  environments: ['dev'],
  includeExamples: true,
};

const root: ModuleNode = {
  name: 'demo', dir: '', packaging: 'jar', kind: 'root', children: [], dependsOn: [], optionIds: ['junit6'],
};

const ctx: TemplateContext = {
  project,
  javaVersion: 21,
  runner: 'junit6',
  has: { junit6: true },
  here: { junit6: true },
  module: root,
  primaryTests: true,
  root,
  versions: { 'junit.version': '6.1.3' },
  gradlePlugins: {},
  packagePath: 'com/example/demo',
  env: 'dev',
  defaultEnv: 'dev',
  browsers: ['chrome'],
  defaultBrowser: 'chrome',
  playwrightDeps: 'chromium',
  excludedGroups: '',
  nonfunctionalRuns: [],
  generatorVersion: '0.1.0',
  catalogVersion: '2026.12.0',
  selection: { project, structure: 'single', choices: { runner: ['junit6'] } },
  domain: null,
  stack: [],
  structureTree: 'demo/',
  caveats: [],
  adrs: [],
  adr: null,
  learn: null,
};

describe('renderTemplate', () => {
  it('renders context values', () => {
    expect(renderTemplate('package {{project.basePackage}}; // Java {{javaVersion}}, {{versions.[junit.version]}}', ctx))
      .toBe('package com.example.demo; // Java 21, 6.1.3');
  });

  it('does not HTML-escape by default (noEscape)', () => {
    expect(renderTemplate('{{project.name}}', ctx)).toBe('Demo & Co');
  });

  it('throws on a missing variable (strict mode)', () => {
    expect(() => renderTemplate('{{project.missing}}', ctx)).toThrow(/missing/);
    expect(() => renderTemplate('{{nothing}}', ctx)).toThrow(/nothing/);
  });

  it('treats an absent option in `has` as false inside #if', () => {
    expect(renderTemplate('{{#if has.junit6}}J{{/if}}{{#if has.testng}}T{{else}}-{{/if}}', ctx)).toBe('J-');
  });

  it('xml helper escapes XML special characters', () => {
    expect(renderTemplate('<d>{{xml project.description}}</d>', ctx)).toBe('<d>Say &quot;hi&quot; &lt;now&gt;</d>');
    expect(renderTemplate('{{xml project.name}}', ctx)).toBe('Demo &amp; Co');
  });

  it('java helper escapes for a Java string literal', () => {
    const c = { ...ctx, project: { ...project, description: 'a "b" \\ c\nd' } };
    expect(renderTemplate('"{{java project.description}}"', c)).toBe('"a \\"b\\" \\\\ c\\nd"');
  });

  it('json helper pretty-prints and can indent continuation lines', () => {
    expect(renderTemplate('{{json selection.choices}}', ctx)).toBe('{\n  "runner": [\n    "junit6"\n  ]\n}');
    expect(renderTemplate('{ "a": {{json selection.choices 1}} }', ctx)).toBe(
      '{ "a": {\n    "runner": [\n      "junit6"\n    ]\n  } }',
    );
  });

  it('or helper is true when any argument is truthy, also for absent option ids', () => {
    const template = '{{#if (or has.playwright has.junit6)}}a{{/if}}{{#if (or has.playwright has.selenium)}}b{{/if}}';
    expect(renderTemplate(template, ctx)).toBe('a');
  });

  it('listOf helper joins the labels whose condition holds as an English list', () => {
    const list = (a: boolean, b: boolean, c: boolean): string =>
      renderTemplate('[{{listOf a "the A" b "the B" c "the C"}}]', { ...ctx, a, b, c });
    expect(list(false, false, false)).toBe('[]');
    expect(list(false, true, false)).toBe('[the B]');
    expect(list(true, false, true)).toBe('[the A and the C]');
    expect(list(true, true, true)).toBe('[the A, the B, and the C]');
    expect(renderTemplate('{{listOf has.junit6 "J" has.absent "X"}}', ctx)).toBe('J');
  });

  it('eq helper compares two values with strict equality', () => {
    expect(renderTemplate('{{#if (eq env "dev")}}a{{else}}b{{/if}}', { ...ctx, env: 'dev' })).toBe('a');
    expect(renderTemplate('{{#if (eq env "dev")}}a{{else}}b{{/if}}', { ...ctx, env: 'stage' })).toBe('b');
  });

  it('minorVersion helper keeps major.minor of a version', () => {
    expect(renderTemplate('{{minorVersion (lookup versions "junit.version")}}', ctx)).toBe('6.1');
  });

  it('helpers are not registered globally', async () => {
    const { default: Handlebars } = await import('handlebars');
    expect(Handlebars.helpers['xml']).toBeUndefined();
  });
});
