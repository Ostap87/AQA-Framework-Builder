/**
 * The Python + pytest generator (plan 9a): a `ResolvedProject` of the Python catalog plus the `templates/python` tree
 * → the files of the generated project. Skeleton: implemented by plan 9a stream C.
 */
import type { ResolvedProject } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import type { TemplateSource } from '../template-source.ts';

export function generatePython(_resolved: ResolvedProject, _templates: TemplateSource, _meta: GeneratorMeta): FileTree {
  throw new Error('The Python generator is not implemented yet (plan 9a).');
}