// Pure helpers of the harness for combos of a Node.js language (plan 7a: TypeScript + Playwright Test), used by
// run-harness.mjs (`runNodeCombo`) and tested in packages/cli/test/node-combo.test.ts. No file system, no processes.

/**
 * `expect` keys a TypeScript combo may use: test counts of the smoke run and of the full run (R-T13), `docker` (plan
 * 7c3: the project has tests tagged @docker, run by `test:docker`), `cloud` (plan 7h: tests tagged @cloud, run by
 * `test:cloud`), `container` (plan 7h: a Dockerfile and a compose file), `taggedRuns` (plan 7f2: the exact test count
 * of every other `test:<tag>` script, `{ "a11y": 2 }`), `scripts` (plan 7f2: the tool scripts that
 * HARNESS_NONFUNCTIONAL=1 runs, `["perf:k6", "audit"]`), `gitHook` (plan 7f1d1: the project has the gitleaks
 * pre-commit hook, and init-git must enable it, checked as for Java) and `husky` (plan 7f1d2: the project has the Husky
 * pre-commit hook with lint-staged; init-git must enable it, and a commit through it must format the staged files).
 */
export const NODE_EXPECT_KEYS = [
  'smokeTestsMin',
  'smokeTestsMax',
  'fullTestsMin',
  'fullTestsMax',
  'fullRunExceedsSmoke',
  'docker',
  'cloud',
  'container',
  'taggedRuns',
  'scripts',
  'gitHook',
  'husky',
];
const BOOLEAN_KEYS = ['fullRunExceedsSmoke', 'docker', 'cloud', 'container', 'gitHook', 'husky'];
const COUNT_KEYS = ['smokeTestsMin', 'smokeTestsMax', 'fullTestsMin', 'fullTestsMax'];

/** Problems with the `expect` block of a TypeScript combo; empty when it is absent or valid. */
export function nodeExpectProblems(expect) {
  if (expect === undefined) return [];
  if (typeof expect !== 'object' || expect === null || Array.isArray(expect)) return ['"expect" must be an object'];
  const problems = Object.keys(expect)
    .filter((k) => !NODE_EXPECT_KEYS.includes(k))
    .map((k) => `"expect" key "${k}" is not supported for TypeScript combos (allowed: ${NODE_EXPECT_KEYS.join(', ')})`);
  for (const key of COUNT_KEYS) {
    if (key in expect && !(Number.isInteger(expect[key]) && expect[key] >= 0)) {
      problems.push(`"expect.${key}" must be a non-negative integer`);
    }
  }
  for (const key of BOOLEAN_KEYS) {
    if (key in expect && typeof expect[key] !== 'boolean') problems.push(`"expect.${key}" must be true or false`);
  }
  const runs = expect.taggedRuns;
  if (runs !== undefined) {
    const valid =
      typeof runs === 'object' && runs !== null && !Array.isArray(runs) &&
      Object.values(runs).every((n) => Number.isInteger(n) && n >= 0);
    if (!valid) problems.push('"expect.taggedRuns" must map each tag to a non-negative integer');
    else if ('docker' in runs || 'smoke' in runs) problems.push('"expect.taggedRuns" must not list docker or smoke (they have keys of their own)');
  }
  const scripts = expect.scripts;
  if (scripts !== undefined && !(Array.isArray(scripts) && scripts.length > 0 && scripts.every((s) => typeof s === 'string' && s !== ''))) {
    problems.push('"expect.scripts" must be a non-empty list of script names');
  }
  return problems;
}

/**
 * Tags of `test:<tag>` scripts that the harness handles itself, or never runs: smoke, docker (plan 7c3), cloud (plan
 * 7h: `expect.cloud`) and ai (plan 7g: the @ai tests of Stagehand need a model API key and run only through test:ai).
 */
const OWN_RUNS = new Set(['smoke', 'docker', 'cloud', 'ai']);

/**
 * The tags of the `test:<tag>` scripts of a generated package.json that run only the tests tagged @<tag> (plan 7f2:
 * a11y, visual), without the runs of OWN_RUNS, which have checks of their own; sorted.
 */
export function nodeTaggedRuns(packageJson) {
  return Object.entries(packageJson.scripts ?? {})
    .map(([name, command]) => [/^test:(.+)$/.exec(name)?.[1], command])
    .filter(([tag, command]) => tag !== undefined && !OWN_RUNS.has(tag) && String(command).includes(`--grep @${tag} `))
    .map(([tag]) => tag)
    .sort();
}

/**
 * The first problem of `expect.taggedRuns` and `expect.scripts` against a generated package.json, or undefined: every
 * tagged run needs its count, no count without its script, and every listed script must exist.
 */
export function nodeRunsProblem(expect, packageJson) {
  const tags = nodeTaggedRuns(packageJson);
  const expected = Object.keys(expect?.taggedRuns ?? {}).sort();
  const missing = tags.filter((t) => !expected.includes(t));
  if (missing.length > 0) return `package.json has ${missing.map((t) => `test:${t}`).join(', ')}: set its count in "expect.taggedRuns"`;
  const extra = expected.filter((t) => !tags.includes(t));
  if (extra.length > 0) return `"expect.taggedRuns" lists ${extra.join(', ')}, but package.json has no such test:<tag> script`;
  const absent = (expect?.scripts ?? []).filter((s) => typeof packageJson.scripts?.[s] !== 'string');
  if (absent.length > 0) return `"expect.scripts" lists ${absent.join(', ')}, not in package.json`;
  return undefined;
}

/**
 * The folder of the Gatling simulations (review F3): the folder of the `perf:gatling` launcher (`node
 * <folder>/run.ts`, which passes its own folder to the Gatling CLI as `--sources-folder`), or undefined without one.
 */
export function gatlingSourcesFolder(packageJson) {
  const command = packageJson.scripts?.['perf:gatling'];
  return typeof command === 'string' ? /^node (\S+)\/run\.ts$/.exec(command)?.[1] : undefined;
}

/**
 * The `node -e` program of the Gatling dry build (review F3), run in the project with the arguments `<sources folder>
 * <output folder>`: it finds the simulations and bundles them with the project's own @gatling.io/cli, as `gatling build`
 * does, but without the Gatling bundle (the CLI's build first downloads it, about 200 MB with a JVM). It fails when the
 * folder has no `*.gatling.ts` simulation, when esbuild cannot bundle one, or when the bundle does not export each one.
 * `target/bundle` and `target/simulations` are internal modules of the CLI (checked with 3.16.102): after a bump of
 * @gatling.io/cli, check that they still export `bundle` and `findSimulations` (QA QT-3).
 */
export const GATLING_DRY_BUILD = `
const { readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { bundle } = require('@gatling.io/cli/target/bundle');
const { findSimulations } = require('@gatling.io/cli/target/simulations');
(async () => {
  const [sourcesFolder, outDir] = process.argv.slice(1);
  const simulations = await findSimulations(sourcesFolder);
  if (simulations.length === 0) throw new Error('no *.gatling.ts or *.gatling.js simulation in ' + sourcesFolder);
  const bundleFile = join(outDir, 'bundle.js');
  await bundle({
    sourcesFolder, simulations, bundleFile,
    protoFolder: join(outDir, 'protobuf'), protoTargetFolder: join(outDir, 'protobuf-target'),
  });
  const text = readFileSync(bundleFile, 'utf8');
  const exported = (name) => text.includes(' ' + name + ': () =>') || text.includes(JSON.stringify(name) + ': () =>');
  const missing = simulations.filter((s) => !exported(s.name));
  if (missing.length > 0) throw new Error('the bundle lacks ' + missing.map((s) => s.name).join(', '));
  console.log('gatling dry build: ' + simulations.map((s) => s.name).join(', ') + ' (' + statSync(bundleFile).size + ' bytes)');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
`;

/**
 * Tests a Playwright run executed according to its JSON report (`--reporter=json`): passed, failed and flaky tests;
 * skipped tests do not count. Throws when `report` has no `stats` block of counts.
 */
export function playwrightExecutedTests(report) {
  const stats = report?.stats;
  const keys = ['expected', 'unexpected', 'flaky'];
  if (!stats || !keys.every((k) => Number.isInteger(stats[k]))) {
    throw new Error('the Playwright JSON report has no stats.expected/unexpected/flaky counts');
  }
  return keys.reduce((sum, k) => sum + stats[k], 0);
}

/**
 * Tests of a Playwright JSON report tagged `tag` (with or without its @; the report lists the tags of a spec without
 * it), whatever their status, skipped ones too (plan 7c3). Throws when `report` has no `suites` list.
 */
export function playwrightTaggedTests(report, tag) {
  if (!Array.isArray(report?.suites)) throw new Error('the Playwright JSON report has no suites list');
  const bare = tag.replace(/^@/, '');
  const count = (suite) =>
    (suite.specs ?? []).reduce((sum, spec) => sum + ((spec.tags ?? []).includes(bare) ? (spec.tests ?? []).length : 0), 0) +
    (suite.suites ?? []).reduce((sum, child) => sum + count(child), 0);
  return report.suites.reduce((sum, suite) => sum + count(suite), 0);
}

/**
 * The runner of a generated project's test scripts (plan 7g), read from its `test` script (package.json data, never an
 * option id): `playwright` (`playwright test …`), `vitest` (`vitest run …`) or `jest` (`node … jest/bin/jest.js …`).
 * Throws on another command.
 */
export function nodeTestRunner(packageJson) {
  const test = packageJson?.scripts?.test;
  if (typeof test === 'string') {
    if (/^playwright test\b/.test(test)) return 'playwright';
    if (/^vitest\b/.test(test)) return 'vitest';
    if (/(^|[\s/])jest(\.js)?(\s|$)/.test(test)) return 'jest';
  }
  throw new Error(`the harness cannot tell the test runner from the test script of package.json: ${JSON.stringify(test)}`);
}

/**
 * The extra arguments of a counted run and its environment (plan 7g): the runner writes a JSON report to `reportPath`.
 * Playwright: the list and JSON reporters, the path in PLAYWRIGHT_JSON_OUTPUT_NAME; Vitest: the default and JSON
 * reporters, `--outputFile.json`; Jest: `--json --outputFile`. The arguments replace the configured reporters.
 */
export function nodeReportArguments(runner, reportPath) {
  switch (runner) {
    case 'playwright':
      return { args: ['--reporter=list,json'], env: { PLAYWRIGHT_JSON_OUTPUT_NAME: reportPath } };
    case 'vitest':
      return { args: ['--reporter=default', '--reporter=json', `--outputFile.json=${reportPath}`], env: {} };
    case 'jest':
      return { args: ['--json', `--outputFile=${reportPath}`], env: {} };
    default:
      throw new Error(`unknown test runner "${runner}"`);
  }
}

/**
 * Tests a Vitest or Jest run executed according to its Jest-format JSON report: passed and failed tests. Tests a tag
 * filter left out are reported as skipped (Vitest) or pending (Jest) and do not count. Throws without the counts.
 */
export function jestFormatExecutedTests(report) {
  const keys = ['numPassedTests', 'numFailedTests'];
  if (!keys.every((k) => Number.isInteger(report?.[k]))) {
    throw new Error('the JSON report has no numPassedTests/numFailedTests counts');
  }
  return report.numPassedTests + report.numFailedTests;
}

/**
 * Executed (passed or failed) tests of a Jest-format JSON report tagged `tag` (with or without its @): a Vitest tag
 * (`tags` of the result) or the tag as a word of a Jest title (`fullName`). Throws without a `testResults` list.
 */
export function jestFormatTaggedExecuted(report, tag) {
  if (!Array.isArray(report?.testResults)) throw new Error('the JSON report has no testResults list');
  const bare = tag.replace(/^@/, '');
  const inTitle = new RegExp(`(^|\\s)@${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
  return report.testResults
    .flatMap((file) => file.assertionResults ?? [])
    .filter((t) => (t.status === 'passed' || t.status === 'failed') && ((t.tags ?? []).includes(bare) || inTitle.test(t.fullName ?? '')))
    .length;
}

/**
 * The first problem of the counts of a TypeScript combo, or undefined. Without `expect` (or with a smoke maximum
 * above 0) the smoke run must execute at least one test, as for Java; `smokeTestsMax: 0` allows an empty run (a
 * project without examples). `full` is the count of the full run (`npm test`).
 */
export function nodeCountProblem(expect, smoke, full) {
  if (smoke === 0 && expect?.smokeTestsMax !== 0) return 'the smoke run executed no tests';
  if (expect === undefined) return undefined;
  if (expect.smokeTestsMin !== undefined && smoke < expect.smokeTestsMin) {
    return `the smoke run executed ${smoke} tests, expected at least ${expect.smokeTestsMin}`;
  }
  if (expect.smokeTestsMax !== undefined && smoke > expect.smokeTestsMax) {
    return `the smoke run executed ${smoke} tests, expected at most ${expect.smokeTestsMax}`;
  }
  if (expect.fullTestsMin !== undefined && full < expect.fullTestsMin) {
    return `the full run executed ${full} tests, expected at least ${expect.fullTestsMin}`;
  }
  if (expect.fullTestsMax !== undefined && full > expect.fullTestsMax) {
    return `the full run executed ${full} tests, expected at most ${expect.fullTestsMax}`;
  }
  if (expect.fullRunExceedsSmoke && full <= smoke) {
    return `the full run executed ${full} tests, not more than the smoke run (${smoke})`;
  }
  return undefined;
}

/** The browser channel of the harness when PW_CHANNEL is not set (R-T8): Edge on Windows, Chrome elsewhere. */
export function defaultBrowserChannel(platform) {
  return platform === 'win32' ? 'msedge' : 'chrome';
}

/** First demo app port of the harness; the generated default (4310) stays free for a server started by hand. */
export const DEMO_SUT_BASE_PORT = 4311;

/**
 * The DEMO_SUT_PORT of combo `name`: its position among `names` (every TypeScript combo, sorted) after
 * DEMO_SUT_BASE_PORT, so two combos never share a demo server, whatever subset runs.
 */
export function demoSutPort(name, names) {
  const sorted = [...names].sort();
  const index = sorted.indexOf(name);
  if (index < 0) throw new Error(`combo "${name}" is not among the TypeScript combos`);
  return DEMO_SUT_BASE_PORT + index;
}

/**
 * The npm scripts the harness runs as static checks of a generated project, in order: `typecheck` always (every
 * project has it; a missing script fails the combo), `lint`, `format:check`, `knip` (plan 7f1d2) and `api:types:check`
 * (plan 7c: the generated OpenAPI types match the spec) when package.json defines them.
 */
export function nodeCheckScripts(packageJson) {
  const scripts = packageJson?.scripts ?? {};
  return ['typecheck', ...['lint', 'format:check', 'knip', 'api:types:check'].filter((s) => typeof scripts[s] === 'string')];
}

/** The Node.js major of a TypeScript combo's build option (`node-24` -> 24), or undefined for another value. */
export function nodeMajorOf(buildOption) {
  const match = /^node-(\d+)$/.exec(buildOption ?? '');
  return match ? Number(match[1]) : undefined;
}

/** The environment variable that names the directory of a Node.js `major` binary for the harness (plan 7b). */
export function nodeHomeVar(major) {
  return `HARNESS_NODE_${major}`;
}

/**
 * How the harness runs the package manager of a generated project (plan 7b), from the `packageManager` field of its
 * package.json: npm without one; pnpm and Yarn through Corepack (`corepack: true`), which runs the pinned version.
 * `install` creates the lockfile (none is generated, and CI servers would otherwise demand a frozen one); `run` runs a
 * script with extra arguments for Playwright (npm needs `--` before them, pnpm and Yarn pass them on as they are); `exec`
 * runs a binary of an installed package (`playwright install`). `projectRootFile` (Yarn: `yarn.lock`) is created empty
 * before the install when missing: Yarn otherwise treats a project generated below another package.json (CI writes to
 * harness/.out inside this repository) as an unlisted workspace of that project and refuses to install. Throws on
 * another package manager.
 */
export function harnessPackageManager(packageJson) {
  const spec = packageJson?.packageManager;
  if (spec === undefined) {
    return {
      name: 'npm',
      corepack: false,
      install: ['install', '--no-audit', '--no-fund'],
      run: (script, extra = []) => ['run', script, ...(extra.length > 0 ? ['--', ...extra] : [])],
      exec: (args) => ['exec', '--', ...args],
    };
  }
  const name = /^(pnpm|yarn)@\d+\.\d+\.\d+$/.exec(String(spec))?.[1];
  if (name === undefined) throw new Error(`package.json names a package manager the harness cannot run: "${spec}"`);
  return {
    name,
    corepack: true,
    install: name === 'pnpm' ? ['install', '--no-frozen-lockfile'] : ['install', '--no-immutable'],
    projectRootFile: name === 'yarn' ? 'yarn.lock' : undefined,
    run: (script, extra = []) => ['run', script, ...extra],
    exec: (args) => (name === 'pnpm' ? ['exec', ...args] : ['run', ...args]),
  };
}

/**
 * The Playwright browsers the harness downloads for a combo (plan 7b): Firefox and WebKit when chosen. Chromium runs as
 * the installed browser of PW_CHANNEL, and Microsoft Edge is installed on the machine (both preinstalled on the CI
 * runners), so neither is downloaded.
 */
export function harnessBrowserDownloads(choices) {
  return (choices?.browsers ?? []).filter((id) => id === 'firefox' || id === 'webkit');
}

/**
 * Review R-7 (R-P670): `produce` run once and its result shared by every caller (one Corepack install per harness
 * run), except that a failure (undefined, or an error) is not kept: the next call runs `produce` once more, and only a second
 * failure stays for the rest of the run.
 */
export function retryingOnce(produce) {
  let pending;
  let failures = 0;
  return (...args) => {
    if (pending === undefined && failures < 2) {
      const attempt = Promise.resolve().then(() => produce(...args));
      const failed = () => {
        if (++failures < 2) pending = undefined;
      };
      pending = attempt.then(
        (value) => {
          if (value === undefined) failed();
          return value;
        },
        (error) => {
          failed();
          throw error;
        },
      );
    }
    return pending;
  };
}
