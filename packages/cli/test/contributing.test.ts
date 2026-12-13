import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { validateCatalog } from '@fb/engine';
import type { Catalog, Option } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const repoRoot = join(import.meta.dirname, '..', '..', '..');
const catalogDir = join(repoRoot, 'catalog', 'java');
const read = (file: string) => readFileSync(join(repoRoot, file), 'utf8');
const guides = { en: read('CONTRIBUTING.md'), uk: read('CONTRIBUTING.uk.md') };

const headings = (md: string) => [...md.matchAll(/^(#+) (.+)$/gm)].map((m) => ({ level: m[1]!.length, text: m[2]! }));
const codeBlocks = (md: string) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1]!, body: m[2]! }));
/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens (letters of any script kept). */
const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');

describe('contributing guides (plan 5c)', () => {
  it('have the same sections and the same code blocks in English and Ukrainian', () => {
    expect(headings(guides.uk).map((h) => h.level)).toEqual(headings(guides.en).map((h) => h.level));
    expect(codeBlocks(guides.en).length).toBeGreaterThan(4);
    expect(codeBlocks(guides.uk)).toEqual(codeBlocks(guides.en));
    expect(guides.uk).not.toMatch(/\?\?\?|\uFFFD/);
    expect(guides.uk).toMatch(/[іїєґ]/);
  });

  it('link to files and headings that exist, and name only existing npm scripts', () => {
    const scripts = Object.keys((JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts);
    for (const md of Object.values(guides)) {
      const anchors = new Set(headings(md).map((h) => slug(h.text)));
      for (const [, target] of md.matchAll(/\]\(([^)]+)\)/g)) {
        if (target!.startsWith('#')) expect(anchors, target).toContain(target!.slice(1));
        else if (!target!.startsWith('http')) expect(existsSync(join(repoRoot, target!)), target).toBe(true);
      }
      for (const [, script] of md.matchAll(/npm run ([\w:-]+)/g)) expect(scripts, script).toContain(script);
    }
  });

  it('shows an example option that the catalog validation accepts', async () => {
    const yamlBlocks = codeBlocks(guides.en).filter((b) => b.lang === 'yaml' && /^id: /m.test(b.body));
    expect(yamlBlocks).toHaveLength(1);
    const example = parse(yamlBlocks[0]!.body) as Option;
    const real = await loadCatalogFromDir(catalogDir);
    expect(real.options.some((o) => o.id === example.id)).toBe(false);
    const catalog: Catalog = { ...real, options: [...real.options, example] };
    delete catalog.changelog;
    const issues = validateCatalog(catalog, await loadSchemas(catalogDir)).filter((i) => i.entityId === example.id);
    expect(issues).toEqual([]);
  });

  it('shows a textsWith example that the catalog validation accepts on the option it describes (plan 6c)', async () => {
    const fragments = codeBlocks(guides.en).filter((b) => b.lang === 'yaml' && /^textsWith:/m.test(b.body));
    expect(fragments).toHaveLength(1);
    const { textsWith } = parse(fragments[0]!.body) as Pick<Option, 'textsWith'>;
    const real = await loadCatalogFromDir(catalogDir);
    const plugin = /\{gradlePlugin:([^}]+)\}/.exec(fragments[0]!.body)?.[1];
    const target = real.options.find((o) => o.versions.some((v) => v.gradlePlugins?.some((p) => p.id === plugin)));
    expect(target, plugin).toBeDefined();
    const catalog: Catalog = { ...real, options: real.options.map((o) => (o === target ? { ...o, textsWith } : o)) };
    delete catalog.changelog;
    const issues = validateCatalog(catalog, await loadSchemas(catalogDir)).filter((i) => i.entityId === target!.id);
    expect(issues).toEqual([]);
  });
});

describe('issue forms and pull-request template (plan 5c)', () => {
  const form = (name: string) => parse(read(`.github/ISSUE_TEMPLATE/${name}`)) as {
    name: string;
    description: string;
    labels?: string[];
    body: { type: string; id?: string; attributes: { options?: string[] } }[];
  };

  it('offer every wizard step, in wizard order, in the new tool form', () => {
    const steps = readdirSync(join(catalogDir, 'steps'))
      .map((f) => parse(readFileSync(join(catalogDir, 'steps', f), 'utf8')) as { id: string; order: number })
      .sort((a, b) => a.order - b.order)
      .map((s) => s.id);
    const step = form('new-tool.yml').body.find((b) => b.id === 'step');
    expect(step?.attributes.options).toEqual([...steps, 'other']);
  });

  it('use only the labels GitHub creates by default, and point to the guide', () => {
    for (const name of ['new-tool.yml', 'outdated-version.yml']) {
      const f = form(name);
      expect(f.name && f.description, name).toBeTruthy();
      for (const label of f.labels ?? []) expect(['bug', 'enhancement', 'documentation', 'question']).toContain(label);
    }
    expect(read('.github/ISSUE_TEMPLATE/config.yml')).toContain('CONTRIBUTING.md');
    const template = read('.github/pull_request_template.md');
    for (const step of ['npm run catalog:validate', 'changelog add', 'npm run harness']) expect(template).toContain(step);
  });
});
