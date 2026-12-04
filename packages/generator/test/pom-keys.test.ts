import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';
import { readCombo } from '../../../harness/combo.mjs';

const REPO = join(import.meta.dirname, '../../..');
const COMBOS = join(REPO, 'harness/combos');
const TEMPLATES = join(REPO, 'templates/java');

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

const parser = new XMLParser({ parseTagValue: false, isArray: (n) => n === 'plugin' || n === 'dependency' });

/* eslint-disable @typescript-eslint/no-explicit-any */
type X = any;

const pluginKey = (p: X): string => `${p.groupId ?? 'org.apache.maven.plugins'}:${p.artifactId}`;
const dependencyKey = (d: X): string =>
  `${d.groupId}:${d.artifactId}:${d.type ?? 'jar'}${d.classifier ? `:${d.classifier}` : ''}`;

/**
 * Every `<plugins>` list (build, pluginManagement, profiles) and every `<dependencies>` list (module,
 * dependencyManagement, plugin dependencies) as `[xml path, keys]`, wherever it sits in the POM.
 */
function keyedLists(node: X, path: string, out: [string, string[]][] = []): [string, string[]][] {
  if (Array.isArray(node)) {
    node.forEach((item, i) => keyedLists(item, `${path}[${i}]`, out));
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      const here = `${path}/${key}`;
      if (key === 'plugins' && value && typeof value === 'object') out.push([here, ((value as X).plugin ?? []).map(pluginKey)]);
      if (key === 'dependencies' && value && typeof value === 'object') {
        out.push([here, ((value as X).dependency ?? []).map(dependencyKey)]);
      }
      keyedLists(value, here, out);
    }
  }
  return out;
}

const duplicates = (keys: string[]): string[] => keys.filter((k, i) => keys.indexOf(k) !== i);

const comboNames = readdirSync(COMBOS)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''))
  .sort();

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(REPO, 'catalog/java'));
  templates = fsSource(TEMPLATES);
});

describe('generated POMs have unique plugin and dependency keys (Maven warns "must be unique")', () => {
  it('covers every harness combo, including the minimal one', () => {
    expect(comboNames).toEqual(
      expect.arrayContaining([
        'api-only-multi',
        'defaults-multi',
        'java25-junit6-playwright-single',
        'minimal-junit6-single',
        'testng-selenium-java17-single',
      ]),
    );
  });

  it.each(comboNames)('%s', (name) => {
    // Without the harness-only `expect` block: the selection the harness generates from.
    const { selection } = readCombo(join(COMBOS, `${name}.json`));
    expect(validateSelection(catalog, selection)).toEqual([]);
    const tree = generate(resolve(catalog, selection), templates, { generatorVersion: '0.1.0' });
    const poms = [...tree.keys()].filter((p) => p === 'pom.xml' || p.endsWith('/pom.xml'));
    expect(poms.length).toBeGreaterThan(0);
    let lists = 0;
    for (const path of poms) {
      const pom = parser.parse(tree.get(path)!.content as string).project;
      for (const [where, keys] of keyedLists(pom, path)) {
        lists++;
        expect(duplicates(keys), `${where}: ${keys.join(', ')}`).toEqual([]);
      }
    }
    expect(lists).toBeGreaterThan(poms.length);
  });
});
