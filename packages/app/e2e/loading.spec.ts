import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { buildButton, download, languageButton, openApp, PY_STEP_TITLES, stepHeading } from './helpers.ts';

// Plan w1: the catalog of a language is loaded when it is needed, and the page has a Content-Security-Policy.

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CATALOG = /\/assets\/catalog-(\w+)-[^/]+\.json$/;
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => v.id);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The languages whose catalogs the page asked for, in order. */
function requested(page: Page): string[] {
  const languages: string[] = [];
  page.on('request', (request) => {
    const language = CATALOG.exec(request.url())?.[1];
    if (language !== undefined) languages.push(language);
  });
  return languages;
}

test('only the chosen language is loaded: Java at first, another one on a switch, the saved one after a reload', async ({ page }) => {
  const languages = requested(page);
  await openApp(page);
  expect(languages).toEqual(['java']);
  await languageButton(page, 'Python').click();
  await expect(stepHeading(page)).toHaveText(PY_STEP_TITLES[0]!);
  expect(languages).toEqual(['java', 'python']);
  await page.reload();
  await expect(stepHeading(page)).toHaveText(PY_STEP_TITLES[0]!);
  expect(languages).toEqual(['java', 'python', 'python']);
});

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 320, height: 640 }]] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('no connection at the start: the page says so and Try again opens the wizard', async ({ page }) => {
      let offline = true;
      await page.route(CATALOG, (route) => (offline ? route.abort('internetdisconnected') : route.continue()));
      await page.goto('./');
      await expect(page.getByRole('alert')).toContainText('The wizard did not load.');
      expect(await violations(page)).toEqual([]);
      expect(await overflow(page)).toBe(0);
      offline = false;
      await page.getByRole('button', { name: 'Try again' }).press('Enter');
      await expect(stepHeading(page)).toHaveText('Java version');
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      expect(await page.evaluate(() => scrollY)).toBe(0);
    });

    test('no connection on a switch: the wizard stays as it is, Try again switches', async ({ page, context }) => {
      // Not openApp: the step list is folded on a phone.
      await page.goto('./');
      await expect(stepHeading(page)).toHaveText('Java version');
      await context.setOffline(true);
      await languageButton(page, 'TypeScript').click();
      const notice = page.locator('.notice-region');
      await expect(notice).toContainText('Could not load: TypeScript.');
      await expect(stepHeading(page)).toHaveText('Java version');
      expect(await violations(page)).toEqual([]);
      expect(await overflow(page)).toBe(0);
      await context.setOffline(false);
      await notice.getByRole('button', { name: 'Try again' }).press('Enter');
      await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
      await expect(notice).toBeFocused();
      await expect(notice).toContainText('The wizard now builds a framework in: TypeScript');
    });
  });
}

test('the policy lets a whole session through, the ZIP of every language included, and blocks what is not the app', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = [];
    Object.assign(window, { blocked });
    document.addEventListener('securitypolicyviolation', (event) => blocked.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  const blocked = () => page.evaluate(() => (window as unknown as { blocked: string[] }).blocked);
  await openApp(page);
  for (const language of ['Java', 'TypeScript', 'Python', 'C#']) {
    if (language !== 'Java') await languageButton(page, language).click();
    await expect(languageButton(page, language)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Go to summary' }).last().click();
    await expect(page.locator('.file-tree')).toBeVisible();
    await download(page, buildButton(page));
  }
  expect(await blocked()).toEqual([]);
  // An inline script, a script and a request of another site.
  await page.evaluate(() => {
    const inline = document.createElement('script');
    inline.textContent = 'window.injected = true';
    const foreign = document.createElement('script');
    foreign.src = 'https://example.com/x.js';
    document.head.append(inline, foreign);
    return fetch('https://example.com/').catch(() => {});
  });
  await expect.poll(async () => (await blocked()).map((entry) => entry.split(' ')[0]).sort()).toEqual(['connect-src', 'script-src-elem', 'script-src-elem']);
  expect(await page.evaluate(() => 'injected' in window)).toBe(false);
});
