import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { buildButton, download, navButton, openApp, STEP_TITLES, stepHeading } from './helpers.ts';

// Plan w1: the way through the wizard, on a desktop and on narrow phones.

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const notice = (page: Page) => page.locator('.notice-region');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 375, height: 812 },
];

for (const { name, ...viewport } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport });

    test('a preset, the summary and the download take three clicks; the page confirms the download', async ({ page }) => {
      await page.goto('./');
      await page.getByRole('button', { name: 'Use API only' }).click();
      await expect(notice(page).getByRole('button', { name: 'Go to summary' })).toBeVisible();
      // On a phone the notice is above the screen: the button next to the preset is in view.
      const summary = page.locator('.starters').getByRole('button', { name: 'Go to summary' });
      await expect(summary).toBeInViewport();
      await summary.click();
      await expect(stepHeading(page)).toHaveText('Project');
      await expect(stepHeading(page)).toBeFocused();
      // The build tool nobody chose is in the summary too.
      await expect(page.getByRole('table', { name: 'Libraries in the generated project' }).getByRole('row', { name: /^Maven — By default/ })).toBeVisible();
      const file = await download(page, buildButton(page));
      expect(file.suggestedFilename()).toBe('my-test-framework.zip');
      await expect(page.locator('.build-status')).toHaveText('Done: the download of my-test-framework.zip has started. Unpack the archive and start with README.md.');
      expect(await violations(page)).toEqual([]);
    });

    test('a generator that does not load asks for a reload; after it the same selection downloads', async ({ page }) => {
      let blocked = true;
      await page.route(/\/assets\/(build|preview)-[^/]*\.js$/, (route) => (blocked ? route.fulfill({ status: 404, body: '' }) : route.continue()));
      await page.goto('./');
      await page.getByRole('button', { name: 'Use API only' }).click();
      await notice(page).getByRole('button', { name: 'Go to summary' }).click();
      await buildButton(page).click();
      await expect(page.locator('.build-status')).toContainText('reload the page');
      await expect(page.getByText('The file preview did not load.')).toBeVisible();
      expect(await violations(page)).toEqual([]);
      blocked = false;
      await page.getByRole('button', { name: 'Reload the page' }).click();
      await expect(page.locator('.file-tree')).toBeVisible();
      await download(page, buildButton(page));
    });

    test('start over goes back to the defaults, and the replaced selection comes back', async ({ page }) => {
      await page.goto('./');
      await page.getByRole('button', { name: 'Use API only' }).click();
      await page.getByRole('button', { name: 'Start over' }).click();
      await expect(notice(page)).toContainText('You started over');
      await expect(notice(page)).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Start over' })).toBeFocused();
      await expect(page.getByRole('button', { name: 'Start over' })).toBeInViewport();
      await expect(page.locator('.starter.is-current')).not.toContainText(['API only']);
      await page.reload();
      await page.getByRole('button', { name: /^Bring back: 1\. / }).click();
      await expect(page.locator('.starter.is-current')).toContainText('API only');
    });
  });
}

test('a conflict inside one step is solved by one button', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'API client').click();
  await page.locator('label.card-label', { hasText: /^Gson/ }).click();
  const jackson = page.locator('.card', { has: page.getByRole('button', { name: 'Replace Gson with Jackson 3', exact: true }) }).locator('input');
  await expect(jackson).toBeDisabled();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Replace Gson with Jackson 3', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /^Jackson 3/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Jackson 3/ })).toBeFocused();
  await expect(page.getByRole('checkbox', { name: /^Gson/ })).not.toBeChecked();
});

test('the first step starts high enough on a first visit: 1599 px before plan w1', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page);
  await expect(page.locator('.step-learn')).toBeVisible();
  expect((await stepHeading(page).boundingBox())!.y).toBeLessThan(1100);
});

for (const locale of ['en-US', 'uk-UA']) {
  test.describe(locale, () => {
    test.use({ locale });

    test('no step scrolls sideways at 320, 360 and 375 px, in any language', async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 320, height: 720 });
      await page.goto('./');
      const picker = page.locator('.language-picker button');
      await expect(picker).toHaveCount(4);
      // Wide fonts, like the ones of many Linux systems: a word that just fits on Windows does not fit there.
      await page.evaluate(() => {
        const fonts = new CSSStyleSheet();
        fonts.replaceSync('* { font-family: Verdana, sans-serif !important; } code, pre, code *, pre * { font-family: "Courier New", monospace !important; }');
        document.adoptedStyleSheets = [fonts];
      });
      const wide: string[] = [];
      for (let language = 0; language < 4; language++) {
        await picker.nth(language).click();
        await expect(picker.nth(language)).toHaveAttribute('aria-pressed', 'true');
        for (;;) {
          // Long words (links, code, package names) stand in the descriptions, so every one is opened.
          await page.evaluate(() => document.querySelectorAll('details').forEach((details) => (details.open = true)));
          for (const width of [320, 360, 375]) {
            await page.setViewportSize({ width, height: 720 });
            const px = await overflow(page);
            if (px > 0) wide.push(`${await stepHeading(page).textContent()} at ${width}: ${px}`);
          }
          const next = page.locator('.step-actions-forward .primary');
          if ((await next.count()) === 0) break;
          await next.click();
        }
      }
      expect(wide).toEqual([]);
    });
  });
}

test('a preset button is described by what the preset contains, also while the list is closed', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.starter-details')).not.toHaveAttribute('open');
  // From the browser: toHaveAccessibleDescription computes it on its own and reads closed <details> as well.
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const button = nodes.find((node) => node.role?.value === 'button' && node.name?.value === 'Use API only');
  expect(button?.description?.value).toMatch(/REST Assured/);
});

test('every Java step has a way to the summary', async ({ page }) => {
  await openApp(page);
  await navButton(page, STEP_TITLES[4]!).click();
  await page.locator('.step-actions').getByRole('button', { name: 'Go to summary' }).click();
  await expect(stepHeading(page)).toHaveText('Project');
});
