/**
 * The browsers of a generated Python project (plan 9b, R-P37): the options of the `browsers` step, with the Java and
 * TypeScript ids (chrome, edge, firefox, webkit). How pytest-playwright runs and installs a browser is a property of the
 * browser, not of a catalog option, so it lives here, keyed by the option id; the templates read `py.browsers.*` and
 * never branch on a browser.
 *
 * With no browser chosen the project keeps the plan 9a setup: pytest-playwright's default Chromium, and PW_CHANNEL may
 * swap it for an installed Edge or Chrome. With browsers chosen, tests/conftest.py gets a `BROWSERS` table (the id of
 * the test → the Playwright browser type and channel) and hands its keys to pytest-playwright as the `--browser` list,
 * so every web test runs once per browser (`test_login[chromium]`, `test_login[edge]`) and the tests without a browser
 * (API, configuration) run once. pytest-playwright 0.10.0 takes several `--browser` values but one `--browser-channel`,
 * so Chrome and Edge, both Chromium, cannot be told apart by its options: conftest.py overrides its `browser_type` and
 * `browser_type_launch_args` fixtures to read the type and the channel from `BROWSERS` instead.
 */
import type { ResolvedProject } from '@fb/engine';

export const BROWSERS_STEP = 'browsers';
const WEB_STEP = 'web';

/** An entry of the `BROWSERS` table of tests/conftest.py. */
export interface PyBrowserTarget {
  /** The key: the value of pytest-playwright's `browser_name`, the id suffix of a test (`[edge]`). */
  name: string;
  /** The Playwright browser type (`chromium`, `firefox`, `webkit`). */
  engine: string;
  /** The Python expression of the launch channel: `"msedge"`, `settings.browser_channel` (PW_CHANNEL) or `None`. */
  channel: string;
}

/** What the templates know about the browsers (`{{py.browsers.install}}`). */
export interface PyBrowsers {
  /** At least one browser is chosen (the `BROWSERS` table exists). */
  chosen: boolean;
  /** The web tests run in one browser (the prose is singular, QI3). */
  single: boolean;
  /** The entries of `BROWSERS` in catalog order; empty when no browser is chosen. */
  targets: PyBrowserTarget[];
  /**
   * The `playwright install` arguments where system packages may be installed (a root container image, or a hosted
   * runner where Playwright uses sudo): `chromium msedge`.
   */
  install: string;
  /**
   * The browsers Playwright downloads into its cache, without system packages (a developer machine, an agent without
   * root): `install` without Microsoft Edge, which is installed system-wide. Empty when Edge is the only browser.
   */
  download: string;
  /** Microsoft Edge is chosen: it must be installed on the machine (`playwright install msedge` needs admin rights). */
  edge: boolean;
  /** The browsers in prose: `Chromium`, `Chromium, Firefox and WebKit`. */
  title: string;
  /** The browsers of `download` in prose. */
  downloadTitle: string;
  /** The browser names, for prose in another language (`Chromium`, `Firefox`). */
  titles: string[];
  /**
   * A target honours PW_CHANNEL (`msedge`, `chrome`): Chromium is chosen, or no browser is and a web tool and Playwright
   * are.
   */
  channelEnv: boolean;
  /** The name of that target (an explicit `--browser-channel` wins over PW_CHANNEL for it); empty without one. */
  channelEnvName: string;
  /**
   * Plan 9g (L1): a WebDriver engine (the `selenium` PyPI package) drives the installed browser BROWSER names (chrome,
   * edge, firefox): env.py reads BROWSER and the CI images without a browser install Google Chrome.
   */
  webDriver: boolean;
  /** Plan 9g (L1): a web-step option brings Playwright, so the CI installs Playwright's browsers (not only the API client). */
  playwrightWeb: boolean;
}

/** The PyPI packages that make a project a Playwright one (PW_CHANNEL) or a WebDriver one (BROWSER). */
const PLAYWRIGHT_PACKAGE = 'playwright';
const WEBDRIVER_PACKAGE = 'selenium';

interface Browser extends PyBrowserTarget {
  install: string;
  title: string;
}

const CHANNEL_ENV = 'settings.browser_channel';

const BROWSERS: Record<string, Browser> = {
  chrome: { name: 'chromium', engine: 'chromium', channel: CHANNEL_ENV, install: 'chromium', title: 'Chromium' },
  edge: { name: 'edge', engine: 'chromium', channel: '"msedge"', install: 'msedge', title: 'Microsoft Edge' },
  firefox: { name: 'firefox', engine: 'firefox', channel: 'None', install: 'firefox', title: 'Firefox' },
  webkit: { name: 'webkit', engine: 'webkit', channel: 'None', install: 'webkit', title: 'WebKit' },
};

const prose = (titles: string[]): string =>
  titles.length < 2 ? titles.join('') : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;

/** The browsers of the resolved project (see the module comment); throws on an option of the step it does not know. */
export function browsersOf(resolved: ResolvedProject): PyBrowsers {
  const chosen: Browser[] = [];
  for (const { option } of resolved.options) {
    if (option.step !== BROWSERS_STEP) continue;
    const browser = BROWSERS[option.id];
    if (browser === undefined) throw new Error(`The browsers step has an option "${option.id}" the Python generator does not know.`);
    chosen.push(browser);
  }
  const packages = new Set(resolved.options.flatMap(({ variant }) => (variant.packages ?? []).map((p) => p.name)));
  const webDriver = packages.has(WEBDRIVER_PACKAGE);
  const playwrightWeb = resolved.options.some(
    ({ option, variant }) => option.step === WEB_STEP && (variant.packages ?? []).some((p) => p.name === PLAYWRIGHT_PACKAGE),
  );
  if (chosen.length === 0) {
    // PW_CHANNEL swaps the browser of the web tests: without a web tool (an API-only project) or without Playwright (a
    // WebDriver-only project) nothing reads it.
    const web = resolved.options.some(({ option }) => option.step === WEB_STEP);
    const playwright = web && packages.has(PLAYWRIGHT_PACKAGE);
    return {
      chosen: false,
      single: true,
      targets: [],
      install: 'chromium',
      download: 'chromium',
      edge: false,
      title: 'Chromium',
      downloadTitle: 'Chromium',
      titles: ['Chromium'],
      channelEnv: playwright,
      channelEnvName: playwright ? 'chromium' : '',
      webDriver,
      playwrightWeb,
    };
  }
  const downloaded = chosen.filter((b) => b.install !== 'msedge');
  const edge = chosen.length > downloaded.length;
  return {
    chosen: true,
    single: chosen.length === 1,
    targets: chosen.map(({ name, engine, channel }) => ({ name, engine, channel })),
    // msedge goes last: when Edge is already installed and CI is unset, `playwright install` stops at it and skips the
    // browsers after it (the TypeScript rule, plan 7b).
    install: [...downloaded.map((b) => b.install), ...(edge ? ['msedge'] : [])].join(' '),
    download: downloaded.map((b) => b.install).join(' '),
    edge,
    title: prose(chosen.map((b) => b.title)),
    downloadTitle: prose(downloaded.map((b) => b.title)),
    titles: chosen.map((b) => b.title),
    channelEnv: chosen.some((b) => b.channel === CHANNEL_ENV),
    channelEnvName: chosen.find((b) => b.channel === CHANNEL_ENV)?.name ?? '',
    webDriver,
    playwrightWeb,
  };
}

/**
 * Plan 9g (L1, QL1-7): the CI summaries of the catalog name Playwright's Chromium as the default browser; a project with a
 * WebDriver engine gets Google Chrome for those tests as well (or instead, without a Playwright web option).
 */
export function browserPhrases(browsers: PyBrowsers): [RegExp, string][] {
  if (!browsers.webDriver) return [];
  return browsers.playwrightWeb
    ? [
        [/\(Playwright's Chromium by default\)/g, "(Playwright's Chromium by default, Google Chrome for the WebDriver tests)"],
        [/\(типово Chromium від Playwright\)/g, '(типово Chromium від Playwright, Google Chrome для WebDriver-тестів)'],
      ]
    : [
        [/\(Playwright's Chromium by default\)/g, '(Google Chrome for the WebDriver tests)'],
        [/\(типово Chromium від Playwright\)/g, '(Google Chrome для WebDriver-тестів)'],
      ];
}
