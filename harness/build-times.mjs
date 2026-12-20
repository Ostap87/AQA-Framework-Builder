// Turns the harness timings into the wizard's approximate build time (plan 3f2 R-P4).
//
// Usage: node harness/build-times.mjs [--timings <file>]... [--date YYYY-MM-DD] [--language java|typescript|python]
// - Reads <timings> (default: <HARNESS_OUT_DIR or harness/.out>/timings.json, written by run-harness.mjs): the duration of
//   the first smoke run of every passed combo.
// - Classifies every combo by the complexity level of its selection (the engine's `complexity`, as the wizard does).
// - Writes catalog/java/build-time.json: min, median and max seconds per level, with the command, the host and the basis.
// - Plan 7i2: with --language typescript, reads the `typescript` entries instead (dependency install plus the first
//   smoke run, per package manager) and writes catalog/typescript/build-time.json with `levels` over every combo and
//   `packageManagers` (npm, pnpm, yarn) for the wizard's estimate of the selected package manager.
// - Plan 9i (N4): with --language python, reads the `python` entries of every --timings file (run-harness.mjs with
//   HARNESS_PYTHON_PACKAGE_MANAGER=uv on every combo, and with poetry and pip on a sample of them, repeated) and writes
//   catalog/python/build-time.json: `levels` and `packageManagers.uv` over the uv runs, Poetry and pip as uv times the
//   median ratio on the combos timed with both (the engine's `pairedBuildTimes`). Repeated runs count as their median.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import { applyRequiredDefaults, complexity, pairedBuildTimes, resolve, selectionLanguage, summarizeBuildTimes } from '../packages/engine/src/index.ts';
import { loadCatalogFromDir } from '../packages/cli/src/fs-catalog.ts';
import { readCombo } from './combo.mjs';
import { withPythonPackageManager } from './python-combo.mjs';

const HARNESS_DIR = import.meta.dirname;
const REPO_ROOT = join(HARNESS_DIR, '..');
const OUT_DIR = process.env.HARNESS_OUT_DIR ? resolvePath(process.env.HARNESS_OUT_DIR) : join(HARNESS_DIR, '.out');

const { values } = parseArgs({
  options: { timings: { type: 'string', multiple: true }, date: { type: 'string' }, language: { type: 'string', default: 'java' } },
});
// Java and TypeScript read one file (the first); Python reads every one (plan 9i: one file per harness run).
const timingsPaths = values.timings ?? [join(OUT_DIR, 'timings.json')];
const timingsPath = timingsPaths[0];
const measuredAt = values.date ?? new Date().toISOString().slice(0, 10);
const timings = JSON.parse(readFileSync(timingsPath, 'utf8'));
if (!['java', 'typescript', 'python'].includes(values.language)) throw new Error(`--language must be java, typescript or python, got ${values.language}`);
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
  const command = '<package manager> install + <package manager> run test:smoke';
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
        `Тривалість встановлення залежностей і першого smoke-запуску (${command}) ${samples.length} TypeScript-комбінацій harness ` +
        `(${managers.join(', ')}), згрупована за рівнем складності, на одній машині розробника з прогрітим кешем пакетів (кеш npm, сховище pnpm, ` +
        'кеш Yarn). Не враховує перевірку типів і lint, Docker-образи й браузери; перше встановлення на новій машині триває довше.',
    },
    levels: summarizeBuildTimes(samples),
    packageManagers: Object.fromEntries(managers.map((pm) => [pm, summarizeBuildTimes(samples.filter((s) => s.packageManager === pm))])),
  };
  const target = join(catalogDir, 'build-time.json');
  writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
  console.log(`${target}: ${JSON.stringify(buildTime.levels)}`);
}

/** Plan 9i (N4): catalog/python/build-time.json from the `python` entries of every timings file. */
function writePython() {
  const files = timingsPaths.map((path) => JSON.parse(readFileSync(path, 'utf8')));
  const samples = files.flatMap((file) =>
    Object.entries(file.python ?? {}).flatMap(([name, t]) => {
      const { selection } = readCombo(join(HARNESS_DIR, 'combos', `${name}.json`));
      if (selectionLanguage(selection) !== 'python') return [];
      // The level of the selection as run: with the package manager the harness used (HARNESS_PYTHON_PACKAGE_MANAGER).
      const forced = withPythonPackageManager(catalog, selection.choices, t.packageManager);
      if (forced.problem) throw new Error(`${name}: ${forced.problem}`);
      const { level } = complexity(resolve(catalog, applyRequiredDefaults(catalog, { ...selection, choices: forced.choices })));
      return [{ combo: name, level, seconds: t.installSeconds + t.smokeSeconds, packageManager: t.packageManager }];
    }),
  );
  const { levels, packageManagers, factors } = pairedBuildTimes(samples, 'uv');
  if (Object.keys(levels).length === 0) throw new Error('the timings have no uv runs of Python combos (run the py-* combos with HARNESS_PYTHON_PACKAGE_MANAGER=uv)');
  const hosts = [...new Set(files.map((f) => `${f.host.os}, ${f.host.cpus} CPUs, Node.js ${f.host.node}`))];
  if (hosts.length !== 1) throw new Error(`the timings come from ${hosts.length} hosts: ${hosts.join('; ')}`);
  const uvRuns = new Map();
  for (const s of samples) if (s.packageManager === 'uv') uvRuns.set(s.combo, (uvRuns.get(s.combo) ?? 0) + 1);
  const uvCombos = uvRuns.size;
  // [runs, combos] pairs, fewest runs first: how many uv runs each combo's median is taken over.
  const runGroups = [...Map.groupBy(uvRuns.values(), (n) => n)].map(([n, list]) => [n, list.length]).sort((a, b) => a[0] - b[0]);
  const runs = (single, median) => runGroups.map(([n, c]) => (n === 1 ? single(c) : median(n, c))).join(', ');
  const derived = (on) => Object.entries(factors).map(([pm, f]) => `${pm} ×${f.factor.toFixed(2)} ${on} ${f.combos}`).join(', ');
  const command = 'uv sync | poetry sync | pip install + pytest -m smoke';
  const buildTime = {
    measuredAt,
    command,
    host: hosts[0],
    basis: {
      en:
        `Duration of the dependency install and the first smoke run (${command}) of ${uvCombos} Python harness combos with uv, ` +
        'grouped by complexity level, on one shared developer machine under background load, with a warm package cache ' +
        `(uv cache, after a warm-up run): ${runs((c) => `a single run for ${c} combos`, (n, c) => `the median of ${n} runs for ${c} combos`)}. ` +
        // The run-to-run spread of the plan 9i measurement (repeat spread median 10 %, p90 32 %).
        'Expect roughly ±15–30 % run-to-run noise. ' +
        `Poetry and pip: the uv time times their median ratio to uv on the same combos (${derived('on')} combos). ` +
        'Excludes the static checks, Docker images and browsers; a first install on a new machine takes longer.',
      uk:
        `Тривалість встановлення залежностей і першого smoke-запуску (${command}) ${uvCombos} Python-комбінацій harness з uv, ` +
        'згрупована за рівнем складності, на одній спільній машині розробника під фоновим навантаженням, з прогрітим кешем пакетів ' +
        `(кеш uv, після прогрівального запуску): ${runs((c) => `один запуск для ${c} комбінацій`, (n, c) => `медіана ${n} запусків для ${c} комбінацій`)}. ` +
        'Розкид між запусками — приблизно ±15–30 %. ' +
        `Poetry і pip: час uv, помножений на їхнє медіанне відношення до uv на тих самих комбінаціях (${derived('на')} комбінаціях). ` +
        'Не враховує статичні перевірки, Docker-образи й браузери; перше встановлення на новій машині триває довше.',
    },
    levels,
    packageManagers,
  };
  const target = join(catalogDir, 'build-time.json');
  writeFileSync(target, `${JSON.stringify(buildTime, null, 2)}\n`);
  console.log(`${target}: ${JSON.stringify(buildTime.levels)} ${JSON.stringify(factors)}`);
}
