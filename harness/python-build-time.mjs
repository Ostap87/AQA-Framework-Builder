// Plan 9i (N4): the pure part of `build-times.mjs --language python`: parsed timings files in, the build-time.json object
// of the Python catalog out (no file access; the caller reads the files and the combos and writes the result).
import { applyRequiredDefaults, complexity, pairedBuildTimes, resolve, selectionLanguage } from '../packages/engine/src/index.ts';
import { withPythonPackageManager } from './python-combo.mjs';

const COMMAND = 'uv sync | poetry sync | pip install + pytest -m smoke';

/** The package managers the Python buildtool options pin (`poetry@…`, `pip@…`), sorted; each needs a factor against uv. */
export function pinnedPackageManagers(catalog) {
  const tools = catalog.options
    .filter((o) => o.step === 'buildtool')
    .flatMap((o) => o.versions.map((v) => v.packageManager?.split('@')[0]))
    .filter((tool) => tool !== undefined && tool !== 'uv');
  return [...new Set(tools)].sort();
}

/**
 * The Python build-time.json object from the `python` entries of every timings file (one file per harness run).
 * Throws when no uv run of a Python combo is found, when the files come from more than one host, or (unless
 * `allowUnpaired`) when a package manager of `pinnedPackageManagers` has no run paired with uv on the same combo:
 * without its factor the wizard would show the uv time for it.
 */
export function pythonBuildTime({ catalog, files, selectionOf, measuredAt, allowUnpaired = false }) {
  const samples = files.flatMap((file) =>
    Object.entries(file.python ?? {}).flatMap(([name, t]) => {
      const selection = selectionOf(name);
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
  const unpaired = pinnedPackageManagers(catalog).filter((tool) => factors[tool] === undefined);
  if (unpaired.length > 0 && !allowUnpaired) {
    throw new Error(
      `no run of ${unpaired.join(', ')} is paired with a uv run of the same combo, so the wizard would show the uv time for it ` +
        `(run a sample of the py-* combos with HARNESS_PYTHON_PACKAGE_MANAGER=${unpaired[0]} too, or pass --allow-unpaired)`,
    );
  }
  const uvRuns = new Map();
  for (const s of samples) if (s.packageManager === 'uv') uvRuns.set(s.combo, (uvRuns.get(s.combo) ?? 0) + 1);
  const uvCombos = uvRuns.size;
  // [runs, combos] pairs, fewest runs first: how many uv runs each combo's median is taken over.
  const runGroups = [...Map.groupBy(uvRuns.values(), (n) => n)].map(([n, list]) => [n, list.length]).sort((a, b) => a[0] - b[0]);
  const runs = (single, median) => runGroups.map(([n, c]) => (n === 1 ? single(c) : median(n, c))).join(', ');
  const derived = (on) => Object.entries(factors).map(([pm, f]) => `${pm} ×${f.factor.toFixed(2)} ${on} ${f.combos}`).join(', ');
  const paired = Object.keys(factors).length > 0;
  const buildTime = {
    measuredAt,
    command: COMMAND,
    host: hosts[0],
    basis: {
      en:
        `Duration of the dependency install and the first smoke run (${COMMAND}) of ${uvCombos} Python harness combos with uv, ` +
        'grouped by complexity level, on one shared developer machine under background load, with a warm package cache ' +
        `(uv cache, after a warm-up run): ${runs((c) => `a single run for ${c} combos`, (n, c) => `the median of ${n} runs for ${c} combos`)}. ` +
        // The run-to-run spread of the plan 9i measurement (repeat spread median 10 %, p90 32 %).
        'Expect roughly ±15–30 % run-to-run noise. ' +
        (paired ? `Poetry and pip: the uv time times their median ratio to uv on the same combos (${derived('on')} combos). ` : '') +
        (unpaired.length > 0 ? `Not paired with uv, shown with the uv time: ${unpaired.join(', ')}. ` : '') +
        'Excludes the static checks, Docker images and browsers; a first install on a new machine takes longer.',
      uk:
        `Тривалість встановлення залежностей і першого smoke-запуску (${COMMAND}) ${uvCombos} Python-комбінацій harness з uv, ` +
        'згрупована за рівнем складності, на одній спільній машині розробника під фоновим навантаженням, з прогрітим кешем пакетів ' +
        `(кеш uv, після прогрівального запуску): ${runs((c) => `один запуск для ${c} комбінацій`, (n, c) => `медіана ${n} запусків для ${c} комбінацій`)}. ` +
        'Розкид між запусками — приблизно ±15–30 %. ' +
        (paired ? `Poetry і pip: час uv, помножений на їхнє медіанне відношення до uv на тих самих комбінаціях (${derived('на')} комбінаціях). ` : '') +
        (unpaired.length > 0 ? `Без пари з uv, показано час uv: ${unpaired.join(', ')}. ` : '') +
        'Не враховує статичні перевірки, Docker-образи й браузери; перше встановлення на новій машині триває довше.',
    },
    levels,
    packageManagers,
  };
  return { buildTime, factors };
}
