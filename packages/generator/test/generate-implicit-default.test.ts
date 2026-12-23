import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Language, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan y4b (R-U112): the wizard shows `implicitDefault` of a step as its chosen card while nothing in the step is
// chosen. The generator never reads the field, so these tests tie the card's text to what an empty step generates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const STEP = 'buildtool';

interface Case {
  language: Language;
  combo: string;
  title: string;
  spdx: string;
  /** Whether the generated project is one of the default tool. */
  isDefault: (tree: FileTree) => boolean;
  /** What the summary names, each with a proof that the project really has or uses it. */
  named: [name: string, proof: (tree: FileTree) => boolean][];
}

const text = (tree: FileTree, path: string): string => {
  const content = tree.get(path)?.content;
  return content === undefined ? '' : typeof content === 'string' ? content : new TextDecoder().decode(content);
};

const CASES: Case[] = [
  {
    language: 'java',
    combo: 'defaults-multi',
    title: 'Maven',
    spdx: 'Apache-2.0',
    isDefault: (tree) => tree.has('pom.xml'),
    named: [
      ['Maven 3.9', (tree) => /apache-maven-3\.9\.\d+-bin/.test(text(tree, '.mvn/wrapper/maven-wrapper.properties'))],
      ['pom.xml', (tree) => tree.has('pom.xml')],
      ['mvnw', (tree) => tree.has('mvnw') && tree.has('mvnw.cmd')],
    ],
  },
  {
    language: 'typescript',
    combo: 'ts-defaults-node24-single',
    title: 'npm',
    spdx: 'Artistic-2.0',
    isDefault: (tree) => !('packageManager' in (JSON.parse(text(tree, 'package.json')) as object)),
    named: [
      ['package.json', (tree) => tree.has('package.json')],
      ['npm run', (tree) => text(tree, 'README.md').includes('npm run ')],
      ['package-lock.json', (tree) => text(tree, 'README.md').includes('package-lock.json')],
    ],
  },
  {
    language: 'python',
    combo: 'py-defaults-single',
    title: 'uv',
    spdx: 'MIT OR Apache-2.0',
    isDefault: (tree) => text(tree, 'pyproject.toml').includes('[tool.uv]'),
    named: [
      ['Python', (tree) => /it installs Python [\d.]+ \(`\.python-version`\) when the machine\s+does not have it/.test(text(tree, 'README.md'))],
      ['.venv', (tree) => text(tree, 'README.md').includes('.venv')],
      ['uv sync', (tree) => text(tree, 'README.md').includes('\nuv sync\n')],
      ['uv run', (tree) => text(tree, 'README.md').includes('uv run ')],
      ['uv.lock', (tree) => text(tree, 'README.md').includes('uv.lock')],
    ],
  },
];

describe.each(CASES)('implicit default of the $language build tool step (plan y4b)', ({ language, combo, title, spdx, isDefault, named }) => {
  const base = readCombo(join(ROOT, 'harness', 'combos', `${combo}.json`)).selection as Selection;
  const load = () => loadCatalogFromDir(join(ROOT, 'catalog', language));
  const templates = fsTemplateSource(join(ROOT, 'templates', language));

  it('is what the generator uses with an empty step and with no step, and not with any option of the step', async () => {
    const catalog = await load();
    const gen = (choice: string[] | undefined): FileTree => {
      const { [STEP]: _own, ...choices } = coreSelection(base).choices;
      return generate(
        resolve(catalog, { ...coreSelection(base), choices: choice === undefined ? choices : { ...choices, [STEP]: choice } }),
        templates,
        { generatorVersion: '0.1.0' },
      );
    };
    const options = catalog.options.filter((o) => o.step === STEP && o.status !== 'hidden');
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) expect(isDefault(gen([option.id])), option.id).toBe(false);

    const step = catalog.steps.find((s) => s.id === STEP)!;
    for (const tree of [gen(undefined), gen([])]) {
      expect(isDefault(tree)).toBe(true);
      for (const [name, proof] of named) {
        expect(step.implicitDefault?.summary.en, name).toContain(name);
        expect(step.implicitDefault?.summary.uk, name).toContain(name);
        expect(proof(tree), name).toBe(true);
      }
    }
  });

  it('is described once, by the field and not in the always-included list', async () => {
    const step = (await load()).steps.find((s) => s.id === STEP)!;
    expect(step.implicitDefault).toMatchObject({ title: { en: title, uk: title }, license: { spdx } });
    expect(step.defaults).toBeUndefined();
  });
});
