/**
 * The TypeScript + Playwright Test generator (plan 7a). Task 3 implements it; until then it refuses to generate, so a
 * TypeScript selection never falls through to the Java generator.
 */
import type { ResolvedProject } from '@fb/engine';
import type { FileTree, GeneratorMeta } from '../generate.ts';
import type { TemplateSource } from '../template-source.ts';

export function generateTypeScript(resolved: ResolvedProject, templates: TemplateSource, meta: GeneratorMeta): FileTree {
  void resolved;
  void templates;
  void meta;
  throw new Error('TypeScript generator is not implemented yet');
}
