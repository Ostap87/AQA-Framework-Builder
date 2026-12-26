// Plan 10i: the pure part of `build-times.mjs --language csharp`: parsed timings files in, the build-time.json object of
// the C# catalog out (no file access; the caller reads the files and the combos and writes the result).
import { applyRequiredDefaults, complexity, resolve, selectionLanguage, summarizeBuildTimes } from '../packages/engine/src/index.ts';

const COMMAND = 'dotnet restore + dotnet build + dotnet test (smoke tests)';

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * The C# build-time.json object from the `csharp` entries of every timings file (one file per harness run). A repeated
 * combo counts once, as its median. `dotnet` is the only tool, so there is no `packageManagers` part. Throws when no C#
 * combo is found, when the files come from more than one host, and when an entry has no compile time (a timings file of
 * an older harness): restore and test alone would look much faster than the build a user waits for.
 */
export function csharpBuildTime({ catalog, files, selectionOf, measuredAt }) {
  const runs = new Map();
  for (const file of files) {
    for (const [name, t] of Object.entries(file.csharp ?? {})) {
      const selection = selectionOf(name);
      if (selectionLanguage(selection) !== 'csharp') continue;
      if (!Number.isFinite(t.buildSeconds)) throw new Error(`the timings of ${name} have no buildSeconds: run the combo with the current harness/run-harness.mjs`);
      const { level } = complexity(resolve(catalog, applyRequiredDefaults(catalog, selection)));
      const run = runs.get(name) ?? { level, seconds: [] };
      run.seconds.push(t.restoreSeconds + t.buildSeconds + t.smokeSeconds);
      runs.set(name, run);
    }
  }
  if (runs.size === 0) throw new Error('the timings have no C# combos (run the cs-* combos first)');
  const hosts = [...new Set(files.map((f) => `${f.host.os}, ${f.host.cpus} CPUs, Node.js ${f.host.node}`))];
  if (hosts.length !== 1) throw new Error(`the timings come from ${hosts.length} hosts: ${hosts.join('; ')}`);
  const repeated = [...runs.values()].filter((run) => run.seconds.length > 1).length;
  return {
    measuredAt,
    command: COMMAND,
    host: hosts[0],
    basis: {
      en:
        `Duration of the package restore, the build and the first smoke run (${COMMAND}) of ${runs.size} C# harness combos, ` +
        'grouped by complexity level, on one shared developer machine under background load, with a warm NuGet cache. ' +
        (repeated > 0 ? `The median of the repeated runs for ${repeated} of them. ` : '') +
        'Excludes dotnet format, Docker images and browsers; a first restore on a new machine takes longer.',
      uk:
        `Тривалість відновлення пакетів, збірки й першого smoke-запуску (${COMMAND}) ${runs.size} контрольних C#-комбінацій, ` +
        'згрупована за рівнем складності, на одній спільній машині розробника під фоновим навантаженням, з прогрітим кешем NuGet. ' +
        (repeated > 0 ? `Повторно виміряно комбінацій: ${repeated}; для них узято медіану. ` : '') +
        'Не враховує dotnet format, Docker-образи й браузери; перше відновлення на новій машині триває довше.',
    },
    levels: summarizeBuildTimes([...runs.values()].map((run) => ({ level: run.level, seconds: median(run.seconds) }))),
  };
}
