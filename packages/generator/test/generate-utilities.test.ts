import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const ROOT = join(import.meta.dirname, '../../..');
const TEMPLATES = join(ROOT, 'templates/java');

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog/java'));
});

describe('a selection made before the utilities step grew (3d era)', () => {
  it('generates the same files and pom dependencies as at catalog 2026.12.6', () => {
    const combo = JSON.parse(readFileSync(join(ROOT, 'harness/combos/retry-pioneer-playwright-junit5-single.json'), 'utf8')) as {
      project: ProjectInfo;
      structure: Selection['structure'];
      choices: Selection['choices'];
    };
    const selection: Selection = { project: combo.project, structure: combo.structure, choices: combo.choices };
    const tree = generate(resolve(catalog, selection), fsSource(TEMPLATES), { generatorVersion: '0.1.0' });
    const paths = [...tree.keys()].sort();
    const pom = tree.get('pom.xml')?.content;
    if (typeof pom !== 'string') throw new Error('pom.xml missing');
    const dependencies = [...pom.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].map((m) =>
      [...m[1]!.matchAll(/<(groupId|artifactId|version|scope|type)>([^<]*)</g)].map((x) => `${x[1]}=${x[2]}`).join(' '),
    );
    expect({ paths, dependencies }).toMatchSnapshot();
  });
});
