/**
 * The shell commands the CI templates other than GitHub Actions share (plan 10b, 3.24): GitLab CI, Azure Pipelines,
 * Bitbucket Pipelines, CircleCI, Jenkins and TeamCity build the solution, install the browsers and run the suite the
 * same way, so the commands are written once here. GitHub Actions runs the browsers as a matrix of jobs and keeps its own
 * template.
 */
import type { CsBrowsers } from './generate-cs.ts';

export interface CsCi {
  /** Restores and builds the solution; the analyzers are errors with dotnet format. */
  build: string[];
  /** The format check (dotnet format), or empty without it. */
  format: string;
  /**
   * The Playwright browsers and their system libraries (root in a container, sudo on a hosted agent), or empty without
   * Playwright's browsers.
   */
  install: string;
  /**
   * The browsers an agent without root downloads (Jenkins, TeamCity): no system libraries and no Microsoft Edge, which
   * the admin installs once; empty without Playwright or with Edge as the only browser.
   */
  agentInstall: string;
  /**
   * Azure Pipelines (R-6): {@link install} without Microsoft Edge, which {@link hostedEdge} installs; empty with Edge as
   * the only browser.
   */
  hostedInstall: string;
  /**
   * Playwright's own ffmpeg, which records the videos, for a hosted agent with Edge as the only browser: every browser
   * Playwright downloads brings it, the installed Edge does not. Empty otherwise.
   */
  hostedFfmpeg: string;
  /**
   * The Microsoft Edge install of a hosted agent, only where Edge is missing (the Microsoft-hosted image has it, and
   * `install msedge` over it reinstalls it with CI set or stops with a notice without), or empty without Edge.
   */
  hostedEdge: string;
  /** `bash` lines that run $SUITE (smoke or full) in every chosen browser: on an agent that has the browsers. */
  run: string[];
  /** {@link run} in a Kotlin string (TeamCity): every dollar sign written `${'$'}`. */
  kotlinRun: string[];
  /**
   * The same in a container job: with Selenium in the Google Chrome the job installs ({@link chrome}), whatever the
   * chosen browsers; with Playwright in every chosen browser.
   */
  containerRun: string[];
  /** The command that installs Google Chrome in a Debian or Ubuntu container (Selenium only), or empty. */
  chrome: string;
  /**
   * The folder names of the reports the CI keeps: the test results, Allure's results, the evidence of the failed web
   * tests (Playwright traces, Selenium screenshots), the reports of the non-functional checks and the logs.
   */
  reportDirs: string[];
  /** {@link reportDirs} as globs relative to the repository. */
  reports: string[];
  /** The JUnit XML files of the runs. */
  junit: string;
}

const CHROME_DEB =
  'curl -fsSLo /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && apt-get update && apt-get install -y /tmp/chrome.deb';

/** The template folder of `Nonfunctional/NonfunctionalReports.cs`: an option that lists it writes `nonfunctional-reports/`. */
export const CS_REPORTS_FOLDER = 'nf-reports';

export interface CsCiInput {
  testsDir: string;
  tfm: string;
  smokeFilter: string;
  /** The filter of the full run (the Docker category left out with Testcontainers, R-C265), or empty. */
  fullFilter: string;
  browsers: CsBrowsers;
  /** Playwright drives the web tests (its browsers need installing). */
  playwrightWeb: boolean;
  selenium: boolean;
  /** The `BROWSER` variable picks the browser of a run (Selenium, or Playwright under Reqnroll). */
  browserEnv: boolean;
  /** Playwright's test adapter takes the browser from the run settings after `--` (Playwright without Reqnroll). */
  runSettings: boolean;
  dotnetFormat: boolean;
  allure: boolean;
  /** The non-functional checks write to `nonfunctional-reports/` (the template folder {@link CS_REPORTS_FOLDER}). */
  nonfunctionalReports: boolean;
}

export function csCiOf(input: CsCiInput): CsCi {
  const test = 'dotnet test --no-build --blame-hang-timeout 5m --blame-hang-dump-type none';
  const full = input.fullFilter ? ` --filter ${input.fullFilter}` : '';
  const suite = `if [ "$SUITE" = full ]; then set --${full}; else set -- --filter ${input.smokeFilter}; fi`;
  const runs = (targets: { id: string; prefix: string; settings: string }[]): string[] =>
    targets.length === 1
      ? [suite, `${targets[0]!.prefix}${test} "$@"${targets[0]!.settings}`]
      : [
          suite,
          'status=0',
          ...targets.map(({ id, prefix, settings }) => `${prefix}${test} --results-directory TestResults/${id} "$@"${settings} || status=1`),
          'exit "$status"',
        ];
  const web = input.playwrightWeb || input.selenium;
  const targets = web
    ? input.browsers.targets.map((t) => ({
        id: t.id,
        prefix: input.browserEnv && input.browsers.matrix ? `BROWSER=${t.id} ` : '',
        settings: input.runSettings && input.browsers.matrix ? ` -- ${t.runSettings}` : '',
      }))
    : [{ id: '', prefix: '', settings: '' }];
  const script = `pwsh ${input.testsDir}/bin/Debug/${input.tfm}/playwright.ps1 install`;
  const run = runs(targets);
  const reportDirs = [
    'TestResults',
    ...(input.allure ? ['allure-results'] : []),
    ...(input.playwrightWeb ? ['playwright-traces'] : []),
    ...(input.selenium ? ['screenshots'] : []),
    ...(input.nonfunctionalReports ? ['nonfunctional-reports'] : []),
    'logs',
  ];
  return {
    build: ['dotnet restore', `dotnet build --no-restore${input.dotnetFormat ? ' -warnaserror' : ''}`],
    format: input.dotnetFormat ? 'dotnet format --verify-no-changes --no-restore' : '',
    install: input.playwrightWeb ? `${script} --with-deps ${input.browsers.install}` : '',
    agentInstall: input.playwrightWeb && input.browsers.download ? `${script} ${input.browsers.download}` : '',
    hostedInstall:
      input.playwrightWeb && (!input.browsers.edge || input.browsers.download)
        ? `${script} --with-deps ${input.browsers.edge ? input.browsers.download : input.browsers.install}`
        : '',
    hostedFfmpeg: input.playwrightWeb && input.browsers.edge && !input.browsers.download ? `${script} ffmpeg` : '',
    hostedEdge: input.playwrightWeb && input.browsers.edge ? `command -v microsoft-edge-stable >/dev/null || ${script} --with-deps msedge` : '',
    run,
    kotlinRun: run.map((line) => line.replaceAll('$', () => "${'$'}")),
    containerRun: input.selenium ? runs([{ id: 'chrome', prefix: 'BROWSER=chrome ', settings: '' }]) : run,
    chrome: input.selenium ? CHROME_DEB : '',
    reportDirs,
    reports: reportDirs.map((dir) => `**/${dir}/`),
    junit: '**/TestResults/**/*.junit.xml',
  };
}
