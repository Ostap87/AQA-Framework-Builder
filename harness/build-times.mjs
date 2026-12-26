// Turns the harness timings into the wizard's approximate build time (plan 3f2 R-P4).
//
// Usage: node harness/build-times.mjs [--timings <file>]... [--date YYYY-MM-DD] [--language java|typescript|python|csharp] [--allow-unpaired]
// - Reads <timings> (default: <HARNESS_OUT_DIR or harness/.out>/timings.json, written by run-harness.mjs): the duration of
//   the first smoke run of every passed combo.
// - Classifies every combo by the complexity level of its selection (the engine's `complexity`, as the wizard does).
// - Writes catalog/java/build-time.json: min, median and max seconds per level, with the command, the host and the basis.
// - Plan 7i2: with --language typescript, reads the `typescript` entries instead (dependency install plus the first
//   smoke run, per package manager) and writes catalog/typescript/build-time.json with `levels` over every combo and
//   `packageManagers` (npm, pnpm, yarn) for the wizard's estimate of the selected package manager.
// - Plan 9i (N4): with --language python, reads the `python` entries of every --timings file (run-harness.mjs with
//   HARNESS_PYTHON_PACKAGE_MANAGER=uv on every combo, and with poetry and pip on a sample of them, repeated) and writes
//   catalog/python/build-time.json: `levels` and `packageManagers.uv` over the uv runs; Poetry as uv plus the median
//   difference and pip as uv times the median ratio on the combos timed with both (`estimates`, the engine's
//   `pairedBuildTimes` with `PYTHON_MODELS`). Repeated runs count as their median.
//   It fails unless every package manager a buildtool option pins (poetry, pip) has a run paired with uv on the same combo;
//   --allow-unpaired writes the file anyway, and the wizard then shows the uv time for the unpaired ones (the basis says so).
//   The pure part is `pythonBuildTime` in python-build-time.mjs.
// - Plan 10i: with --language csharp, reads the `csharp` entries of every --timings file (restore, build and first smoke
//   run) and writes catalog/csharp/build-time.json with `levels`; repeated runs count as their median. The pure part is
//   `csharpBuildTime` in csharp-build-time.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import { applyRequiredDefaults, complexity, resolve, selectionLanguage, summarizeBuildTimes } from '../packages/engine/src/index.ts';
import { loadCatalogFromDir } from '../packages/cli/src/fs-catalog.ts';
import { readCombo } from './combo.mjs';
import { csharpBuildTime } from './csharp-build-time.mjs';
import { pythonBuildTime } from './python-build-time.mjs';

const HARNESS_DIR = import.meta.dirname;
const REPO_ROOT = join(HARNESS_DIR, '..');
const OUT_DIR = process.env.HARNESS_OUT_DIR ? resolvePath(process.env.HARNESS_OUT_DIR) : join(HARNESS_DIR, '.out');

const { values } = parseArgs({
  options: {
    timings: { type: 'string', multiple: true },
    date: { type: 'string' },
    language: { type: 'string', default: 'java' },
    'allow-unpaired': { type: 'boolean', default: false },
  },
});
// Java and TypeScript read one file (the first); Python and C# read every one (plans 9i, 10i: one file per harness run).
const timingsPaths = values.timings ?? [join(OUT_DIR, 'timings.json')];
const timingsPath = timingsPaths[0];
const measuredAt = values.date ?? new Date().toISOString().slice(0, 10);
const timings = JSON.parse(readFileSync(timingsPath, 'utf8'));
if (!['java', 'typescript', 'python', 'csharp'].includes(values.language)) throw new Error(`--language must be java, typescript, python or csharp, got ${values.language}`);
const catalogDir = join(REPO_ROOT, 'catalog', values.language);
const catalog = await loadCatalogFromDir(catalogDir);
if (values.language === 'typescript') {
  writeTypeScript();
  process.exit(0);
}
if (values.language === 'python') {
  writePython();
  process.exit(0);
}
if (values.language === 'csharp') {
  writeCsharp();
  process.exit(0);
}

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
      `Тривалість першого smoke-запуску (${timings.command}: компіляція та smoke-тести) ${samples.length} контрольних комбінацій, ` +
      'згрупована за рівнем складності, на одній машині розробника з прогрітим кешем Maven. Не враховує завантаження ' +
      'залежностей, Docker-образів і браузерів; перша збірка на новій машині триває довше.',
  },
  levels: summarizeBuildTimes(samples),
};
const target = join(catalogDir, 'build-time.json');
writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
console.log(`${target}: ${JSON.stringify(buildTime.levels)}`);

/** Plan 7i2: catalog/typescript/build-time.json from the `typescript` entries of timings.json. */
function writeTypeScript() {
  const samples = Object.entries(timings.typescript ?? {}).flatMap(([name, t]) => {
    const { selection } = readCombo(join(HARNESS_DIR, 'combos', `${name}.json`));
    if (selectionLanguage(selection) !== 'typescript') return [];
    const { level } = complexity(resolve(catalog, applyRequiredDefaults(catalog, selection)));
    return [{ level, seconds: t.installSeconds + t.smokeSeconds, packageManager: t.packageManager }];
  });
  if (samples.length === 0) throw new Error(`${timingsPath} has no TypeScript timings (run the ts-* combos first)`);
  const host = `${timings.host.os}, ${timings.host.cpus} CPUs, Node.js ${timings.host.node}`;
  const managers = [...new Set(samples.map((s) => s.packageManager))].sort();
  // The real commands of every measured package manager, e.g. `npm install + npm run test:smoke; pnpm install + ...`.
  const command = managers.map((pm) => `${pm} install + ${pm} run test:smoke`).join('; ');
  const buildTime = {
    measuredAt,
    command,
    host,
    basis: {
      en:
        `Duration of the dependency install and the first smoke run (${command}) of ${samples.length} TypeScript harness combos ` +
        `(${managers.join(', ')}), grouped by complexity level, on one developer machine with a warm package cache (npm cache, pnpm store, ` +
        'Yarn cache). Excludes the type check and lint, Docker images and browsers; a first install on a new machine takes longer.',
      uk:
        `Тривалість встановлення залежностей і першого smoke-запуску (${command}) ${samples.length} контрольних TypeScript-комбінацій ` +
        `(${managers.join(', ')}), згрупована за рівнем складності, на одній машині розробника з прогрітим кешем пакетів (кеш npm, сховище pnpm, ` +
        'кеш Yarn). Не враховує перевірку типів і запуск лінтера, Docker-образи й браузери; перше встановлення на новій машині триває довше.',
    },
    levels: summarizeBuildTimes(samples),
    packageManagers: Object.fromEntries(managers.map((pm) => [pm, summarizeBuildTimes(samples.filter((s) => s.packageManager === pm))])),
  };
  const target = join(catalogDir, 'build-time.json');
  writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
  console.log(`${target}: ${JSON.stringify(buildTime.levels)}`);
}

/** Plan 9i (N4): catalog/python/build-time.json from the `python` entries of every timings file (`pythonBuildTime`). */
function writePython() {
  const { buildTime, estimates } = pythonBuildTime({
    catalog,
    files: timingsPaths.map((path) => JSON.parse(readFileSync(path, 'utf8'))),
    selectionOf: (name) => readCombo(join(HARNESS_DIR, 'combos', `${name}.json`)).selection,
    measuredAt,
    allowUnpaired: values['allow-unpaired'],
  });
  const target = join(catalogDir, 'build-time.json');
  writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
  console.log(`${target}: ${JSON.stringify(buildTime.levels)} ${JSON.stringify(estimates)}`);
}

/** Plan 10i: catalog/csharp/build-time.json from the `csharp` entries of every timings file (`csharpBuildTime`). */
function writeCsharp() {
  const buildTime = csharpBuildTime({
    catalog,
    files: timingsPaths.map((path) => JSON.parse(readFileSync(path, 'utf8'))),
    selectionOf: (name) => readCombo(join(HARNESS_DIR, 'combos', `${name}.json`)).selection,
    measuredAt,
  });
  const target = join(catalogDir, 'build-time.json');
  writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
  console.log(`${target}: ${JSON.stringify(buildTime.levels)}`);
}
