// Turns the harness timings into the wizard's approximate build time (plan 3f2 R-P4).
//
// Usage: node harness/build-times.mjs [--timings <file>] [--date YYYY-MM-DD]
// - Reads <timings> (default: <HARNESS_OUT_DIR or harness/.out>/timings.json, written by run-harness.mjs): the duration of
//   the first smoke run of every passed combo.
// - Classifies every combo by the complexity level of its selection (the engine's `complexity`, as the wizard does).
// - Writes catalog/java/build-time.json: min, median and max seconds per level, with the command, the host and the basis.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import { applyRequiredDefaults, complexity, resolve, selectionLanguage, summarizeBuildTimes } from '../packages/engine/src/index.ts';
import { loadCatalogFromDir } from '../packages/cli/src/fs-catalog.ts';
import { readCombo } from './combo.mjs';

const HARNESS_DIR = import.meta.dirname;
const REPO_ROOT = join(HARNESS_DIR, '..');
const OUT_DIR = process.env.HARNESS_OUT_DIR ? resolvePath(process.env.HARNESS_OUT_DIR) : join(HARNESS_DIR, '.out');

const { values } = parseArgs({ options: { timings: { type: 'string' }, date: { type: 'string' } } });
const timingsPath = values.timings ?? join(OUT_DIR, 'timings.json');
const measuredAt = values.date ?? new Date().toISOString().slice(0, 10);
const timings = JSON.parse(readFileSync(timingsPath, 'utf8'));
const catalogDir = join(REPO_ROOT, 'catalog', 'java');
const catalog = await loadCatalogFromDir(catalogDir);

// Java combos only: the estimate is Java's (run-harness.mjs does not record TypeScript combos; older files may).
const samples = Object.entries(timings.combos).flatMap(([name, seconds]) => {
  const { selection } = readCombo(join(HARNESS_DIR, 'combos', `${name}.json`));
  if (selectionLanguage(selection) !== 'java') return [];
  const { level } = complexity(resolve(catalog, applyRequiredDefaults(catalog, selection)));
  return [{ level, seconds }];
});
const host = `${timings.host.os}, ${timings.host.cpus} CPUs, Node.js ${timings.host.node}`;
const buildTime = {
  measuredAt,
  command: timings.command,
  host,
  basis: {
    en:
      `Duration of the first smoke run (${timings.command}: compile and smoke tests) of ${samples.length} harness combos, ` +
      'grouped by complexity level, on one developer machine with a warm Maven cache. Excludes downloading dependencies, ' +
      'Docker images and browsers; a first build on a new machine takes longer.',
    uk:
      `Тривалість першого smoke-запуску (${timings.command}: компіляція та smoke-тести) ${samples.length} комбінацій harness, ` +
      'згрупована за рівнем складності, на одній машині розробника з прогрітим кешем Maven. Не враховує завантаження ' +
      'залежностей, Docker-образів і браузерів; перша збірка на новій машині триває довше.',
  },
  levels: summarizeBuildTimes(samples),
};
const target = join(catalogDir, 'build-time.json');
writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
console.log(`${target}: ${JSON.stringify(buildTime.levels)}`);
