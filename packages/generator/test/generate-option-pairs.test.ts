import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
import type { Catalog, Option, OptionId, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

// R-YR30..: every allowed pair of options generates, so no two templates produce one file. All pairs (about 45 000)
// would take many minutes; two templates can only collide in one directory, so every pair whose templates have a file in
// the same directory is generated: single-module, multi-module and single-module on top of the defaults of the catalog.
// Left out: pairs without a common directory, and a collision that needs a third option which is neither a default nor
// required by the pair. An option without a partner in a directory is generated on its own.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const PROJECT: Selection['project'] = {
  name: 'Option Pairs',
  artifactId: 'option-pairs',
  groupId: 'com.example',
  basePackage: 'com.example.pairs',
  version: '0.1.0-SNAPSHOT',
  description: 'Pairs of options',
  environments: ['dev'],
  includeExamples: true,
};
type Choices = Selection['choices'];

const outputPath = (path: string): string => path.replace(/^_(maven|gradle)\//, '').replace(/\.hbs$/, '');

/** The output paths of an option's templates as far as they are known without rendering, with their folder. */
function filesOf(option: Option, templates: TemplateSource): Map<string, string> {
  const files = new Map<string, string>();
  for (const folder of option.templates ?? []) {
    for (const source of templates.list(folder)) {
      const path = outputPath(source.slice(folder.length + 1));
      // Fragments of the build files, merged by the generator.
      if (!/^(pom|gradle-build)\//.test(path)) files.set(path, folder);
    }
  }
  return files;
}

/** `templates` read from disk once: every generation lists the same folders. */
function cached(templates: TemplateSource): TemplateSource {
  const lists = new Map<string, string[]>();
  const files = new Map<string, string>();
  const once = <T>(cache: Map<string, T>, key: string, load: (key: string) => T): T => {
    if (!cache.has(key)) cache.set(key, load(key));
    return cache.get(key)!;
  };
  return { list: (folder) => once(lists, folder, templates.list), read: (path) => once(files, path, templates.read) };
}

/**
 * `templates` with a one-word file instead of every source or Markdown template whose output path only one folder has:
 * its content cannot matter for a collision, and rendering the READMEs would take most of the time.
 */
function sharedPathsOnly(templates: TemplateSource, options: Option[]): TemplateSource {
  const folders = new Map<string, Set<string>>();
  for (const folder of new Set(['core', ...options.flatMap((option) => option.templates ?? [])])) {
    for (const source of templates.list(folder)) {
      const path = outputPath(source.slice(folder.length + 1));
      folders.set(path, (folders.get(path) ?? new Set()).add(folder));
    }
  }
  return {
    list: templates.list,
    read: (source) => {
      const path = outputPath(source.slice(source.indexOf('/') + 1));
      const unique = folders.get(path)?.size === 1;
      return unique && /\.(md|java|ts|py)\.hbs$/.test(source) ? 'x\n' : templates.read(source);
    },
  };
}

class Pairs {
  readonly #catalog: Catalog;
  readonly #templates: TemplateSource;
  readonly #byId: Map<OptionId, Option>;

  constructor(catalog: Catalog, templates: TemplateSource) {
    this.#catalog = catalog;
    this.#templates = templates;
    this.#byId = new Map(catalog.options.map((option) => [option.id, option]));
  }

  /** The pairs with a file in the same directory, from different template folders. */
  list(): [OptionId, OptionId][] {
    const options = this.#catalog.options
      .filter((option) => option.status !== 'hidden')
      .map((option) => {
        const files = filesOf(option, this.#templates);
        const folders = new Map<string, Set<string>>();
        for (const [path, folder] of files) {
          const directory = posix.dirname(path);
          folders.set(directory, (folders.get(directory) ?? new Set()).add(folder));
        }
        return { id: option.id, folders };
      });
    return options.flatMap((a, i) =>
      options.slice(i + 1).flatMap((b) => {
        const sameDirectory = [...a.folders].some(([directory, ofA]) =>
          [...(b.folders.get(directory) ?? [])].some((folder) => !ofA.has(folder) || ofA.size > 1),
        );
        return sameDirectory ? [[a.id, b.id] as [OptionId, OptionId]] : [];
      }),
    );
  }

  /** `base` with the options added and what they require, or undefined when the catalog does not allow them together. */
  select(base: Choices, ids: OptionId[], structure: Selection['structure'], depth = 4): Selection | undefined {
    const choices: Choices = { ...base };
    for (const id of ids) {
      const step = this.#byId.get(id)!.step;
      const single = this.#catalog.steps.find((s) => s.id === step)!.select === 'single';
      if (single && ids.some((other) => other !== id && this.#byId.get(other)!.step === step)) return undefined;
      choices[step] = single ? [id] : [...new Set([...(choices[step] ?? []), id])];
    }
    const selection: Selection = { language: this.#catalog.language, project: PROJECT, structure, choices } as Selection;
    const issues = validateSelection(this.#catalog, selection);
    if (issues.length === 0) return selection;
    if (depth === 0) return undefined;
    const selected = new Set(Object.values(choices).flat());
    for (const { optionId } of issues) {
      const missing = this.#byId.get(optionId ?? '')?.constraints?.find(
        (c) => c.type === 'requiresAnyOf' && !c.options.some((id) => selected.has(id)),
      );
      for (const id of missing?.options ?? []) {
        if (this.#byId.get(id)?.status === 'hidden') continue;
        const found = this.select(base, [...ids, id], structure, depth - 1);
        if (found) return found;
      }
    }
    return undefined;
  }

  /** The error of a failed generation, or undefined. */
  error(selection: Selection): string | undefined {
    try {
      generate(resolve(this.#catalog, selection), this.#templates, { generatorVersion: '0.1.0' });
      return undefined;
    } catch (error) {
      return (error as Error).message;
    }
  }

  /** Only the steps that must have a choice, with their defaults. */
  minimal(): Choices {
    const defaults = defaultSelection(this.#catalog, PROJECT).choices;
    return Object.fromEntries(this.#catalog.steps.filter((s) => s.required).map((s) => [s.id, defaults[s.id] ?? []]));
  }

  defaults(): Choices {
    return defaultSelection(this.#catalog, PROJECT).choices;
  }
}

describe('pairs of options (R-YR30)', () => {
  it.each(['java', 'typescript', 'python'])('no pair of %s options makes two templates produce one file', async (language) => {
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', language));
    const pairs = new Pairs(catalog, sharedPathsOnly(cached(fsTemplateSource(join(ROOT, 'templates', language))), catalog.options));
    const candidates = pairs.list();
    const failures = new Set<string>();
    let generated = 0;
    const check = (ids: OptionId[], base: Choices, structure: Selection['structure']): boolean => {
      const selection = pairs.select(base, ids, structure);
      if (selection === undefined) return false;
      generated++;
      const error = pairs.error(selection);
      if (error !== undefined) failures.add(`${ids.join(' + ')}: ${error}`);
      return true;
    };
    const covered = new Set<OptionId>();
    for (const ids of candidates) {
      if (check(ids, pairs.minimal(), 'single')) for (const id of ids) covered.add(id);
      check(ids, pairs.minimal(), 'multi');
      check(ids, pairs.defaults(), 'single');
    }
    for (const option of catalog.options) {
      if (option.status !== 'hidden' && !covered.has(option.id)) check([option.id], pairs.minimal(), 'single');
    }
    expect([...failures]).toEqual([]);
    // The search for what a pair requires still works: most of the candidates are allowed.
    expect(generated).toBeGreaterThan(candidates.length * 2);
  }, 120_000);
});
