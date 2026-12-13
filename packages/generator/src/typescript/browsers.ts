/**
 * The browsers of a generated TypeScript project (plan 7b): the options of the `browsers` step, as the same ids as the
 * Java catalog (chrome, edge, firefox, webkit). How Playwright runs and installs a browser is a property of the browser,
 * not of a catalog option, so it lives here, keyed by the option id; the templates read `browsers.*` and never branch on
 * a browser.
 *
 * With no browser chosen the project keeps the plan 7a setup: one `chromium` project that runs every test, and
 * PW_CHANNEL may swap Playwright's Chromium for an installed Edge or Chrome. With browsers chosen, the web tests run once
 * per browser and the tests without a browser (API, configuration) run once, in the `no-browser` project.
 */
import type { ResolvedProject } from '@fb/engine';

export const BROWSERS_STEP = 'browsers';

/** A Playwright project of playwright.config.ts. */
export interface BrowserProject {
  /** The project name (`--project=firefox`). */
  name: string;
  /** The entry of Playwright's `devices`. */
  device: string;
  /** The TypeScript expression of the `channel` setting; empty for none. */
  channel: string;
}

/** What the templates know about the browsers (`{{browsers.install}}`). */
export interface Browsers {
  /** The browser projects of playwright.config.ts in catalog order; empty when no browser is chosen. */
  projects: BrowserProject[];
  /** The `playwright install` arguments where system packages may be installed (a root image, sudo): `chromium msedge`. */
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
  /** A project honours PW_CHANNEL (`msedge`, `chrome`): Chromium is chosen. */
  channelEnv: boolean;
}

interface Browser extends BrowserProject {
  install: string;
  title: string;
}

const BROWSERS: Record<string, Browser> = {
  chrome: { name: 'chromium', device: 'Desktop Chrome', channel: 'env.browserChannel', install: 'chromium', title: 'Chromium' },
  edge: { name: 'edge', device: 'Desktop Edge', channel: "'msedge'", install: 'msedge', title: 'Microsoft Edge' },
  firefox: { name: 'firefox', device: 'Desktop Firefox', channel: '', install: 'firefox', title: 'Firefox' },
  webkit: { name: 'webkit', device: 'Desktop Safari', channel: '', install: 'webkit', title: 'WebKit' },
};

const prose = (titles: string[]): string =>
  titles.length < 2 ? titles.join('') : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;

/** The browsers of the resolved project (see the module comment); throws on an option of the step it does not know. */
export function browsersOf(resolved: ResolvedProject): Browsers {
  const chosen: Browser[] = [];
  for (const { option } of resolved.options) {
    if (option.step !== BROWSERS_STEP) continue;
    const browser = BROWSERS[option.id];
    if (browser === undefined) throw new Error(`The browsers step has an option "${option.id}" the TypeScript generator does not know.`);
    chosen.push(browser);
  }
  if (chosen.length === 0) return { projects: [], install: 'chromium', download: 'chromium', edge: false, title: 'Chromium', downloadTitle: 'Chromium', titles: ['Chromium'], channelEnv: true };
  const downloaded = chosen.filter((b) => b.install !== 'msedge');
  const edge = chosen.length > downloaded.length;
  return {
    projects: chosen.map(({ name, device, channel }) => ({ name, device, channel })),
    // msedge goes last: when Edge is already installed and CI is unset, `playwright install` stops at it and skips the
    // browsers after it.
    install: [...downloaded.map((b) => b.install), ...(edge ? ['msedge'] : [])].join(' '),
    download: downloaded.map((b) => b.install).join(' '),
    edge,
    title: prose(chosen.map((b) => b.title)),
    downloadTitle: prose(downloaded.map((b) => b.title)),
    titles: chosen.map((b) => b.title),
    channelEnv: chosen.some((b) => b.channel === 'env.browserChannel'),
  };
}
