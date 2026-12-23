import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { navButton, nextButton, openApp, STEP_TITLES, stepHeading, stepNav } from './helpers.ts';

// Plan y4a (R-U109): on wide screens the step list scrolls on its own inside the window.

// Playwright hides scrollbars in headless runs; here they are part of what is checked.
test.use({ viewport: { width: 1280, height: 720 }, launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

/** How far the 3px focus outline with its 2px offset reaches outside a step button. */
const OUTLINE = 5;

/** Where the step button (the current or the focused one) is: inside the list with its outline, and inside the window. */
const position = (page: Page, selector: '[aria-current="step"]' | ':focus') =>
  page.evaluate(
    ([css, outline]) => {
      const list = document.querySelector('.step-nav')!;
      const item = list.querySelector(css)!.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      const left = box.left + list.clientLeft;
      return {
        inList: item.top >= box.top - 0.5 && item.bottom <= box.bottom + 0.5,
        outlineInList:
          item.top - outline >= box.top - 0.5 &&
          item.bottom + outline <= box.bottom + 0.5 &&
          item.left - outline >= left - 0.5 &&
          item.right + outline <= left + list.clientWidth + 0.5,
        inWindow: item.top >= 0 && item.bottom <= innerHeight,
      };
    },
    [selector, OUTLINE] as const,
  );

const expectCurrentVisible = async (page: Page) => {
  await expect.poll(() => position(page, '[aria-current="step"]')).toMatchObject({ inList: true, inWindow: true });
};

test('the whole list is reachable from the top of the page: it scrolls, the page does not', async ({ page }) => {
  await openApp(page);
  const list = stepNav(page);
  const box = (await list.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(720);
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  const project = navButton(page, 'Project');
  await expect(project).not.toBeInViewport();
  await list.hover();
  await page.mouse.wheel(0, (await list.evaluate((el) => el.scrollHeight - el.clientHeight)) + 1);
  await expect(project).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('Tab brings every step fully into view, with its focus outline', async ({ page }) => {
  await openApp(page);
  await navButton(page, STEP_TITLES[0]!).focus();
  for (const title of [...STEP_TITLES, 'Project']) {
    await expect(navButton(page, title)).toBeFocused();
    await expect.poll(() => position(page, ':focus'), title).toEqual({ inList: true, outlineInList: true, inWindow: true });
    await page.keyboard.press('Tab');
  }
});

test('Next and a reload keep the current step visible in the list; focus stays on the heading', async ({ page }) => {
  await openApp(page);
  for (const title of [...STEP_TITLES.slice(1), 'Project']) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    await expect(stepHeading(page)).toBeFocused();
    await expectCurrentVisible(page);
  }

  // The list shows the last step without moving the page or taking the focus.
  await page.evaluate(() => scrollTo(0, 0));
  await page.reload();
  await expect(stepHeading(page)).toHaveText('Project');
  await expectCurrentVisible(page);
  expect(await page.evaluate(() => [scrollY, document.activeElement === document.body])).toEqual([0, true]);
});

test('Back keeps the current step visible in the list; focus stays on the heading', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  for (const title of [...STEP_TITLES].reverse()) {
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(stepHeading(page)).toHaveText(title);
    await expect(stepHeading(page)).toBeFocused();
    await expectCurrentVisible(page);
  }
});

test('a lower window keeps the current step visible', async ({ page }) => {
  await openApp(page);
  await navButton(page, STEP_TITLES[6]!).click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.setViewportSize({ width: 1280, height: 480 });
  await expectCurrentVisible(page);
});

test('a lower window keeps the focused step visible rather than the current one', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  await page.evaluate(() => scrollTo(0, 0));
  await navButton(page, STEP_TITLES[2]!).focus();
  const height = () => stepNav(page).evaluate((el) => el.clientHeight);
  const before = await height();
  await page.setViewportSize({ width: 1280, height: 480 });
  await expect.poll(height).toBeLessThan(before);
  // Two frames: the resize observer has run by then.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(navButton(page, STEP_TITLES[2]!)).toBeFocused();
  expect(await position(page, ':focus')).toMatchObject({ inList: true, inWindow: true });
});

test('print shows the whole list', async ({ page }) => {
  await openApp(page);
  await page.emulateMedia({ media: 'print' });
  expect(await stepNav(page).evaluate((el) => [el.scrollHeight - el.clientHeight, getComputedStyle(el).maxHeight])).toEqual([0, 'none']);
});

test('on a narrow screen the open list has its full height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: /^Step 1 of / }).click();
  await expect(navButton(page, 'Project')).toBeVisible();
  expect(await stepNav(page).evaluate((el) => [el.scrollHeight - el.clientHeight, getComputedStyle(el).maxHeight])).toEqual([0, 'none']);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('the scrolled list (en and uk) has no axe violations and no horizontal scrollbar', async ({ page }) => {
      await openApp(page);
      await navButton(page, 'Project').click();
      for (const switchTo of [/Українська/, /English/]) {
        await page.getByRole('button', { name: switchTo }).click();
        await expectCurrentVisible(page);
        const list = page.locator('.step-nav');
        expect(await list.evaluate((el) => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth)).toBe(true);
        expect(await list.evaluate((el) => el.clientWidth < el.getBoundingClientRect().width - 1), 'the vertical scrollbar takes space').toBe(true);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
      }
    });
  });
}
