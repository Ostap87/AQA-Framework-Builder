import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { navButton, openApp, STEP_TITLES, stepHeading } from './helpers.ts';

// Tiles and highlights in both colour schemes (the a11y spec runs in the default light scheme only).
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.map((n) => n.target.join(' ')) }));
}

/** Computed colours of the page, an unselected tile and a selected tile. */
async function tileColours(page: Page) {
  return page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    const root = getComputedStyle(document.documentElement);
    return {
      root: root.backgroundColor,
      tile: style('.card:not(.is-selected)').backgroundColor,
      tileBorder: style('.card:not(.is-selected)').borderTopColor,
      selected: style('.card.is-selected').backgroundColor,
      selectedBorder: style('.card.is-selected').borderTopColor,
      selectedStripe: style('.card.is-selected').boxShadow,
      selectedVar: root.getPropertyValue('--selected-bg').trim(),
      cardVar: root.getPropertyValue('--card-bg').trim(),
    };
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    for (const title of [STEP_TITLES[0]!, 'Project']) {
      test(`step "${title}" has no axe violations`, async ({ page }) => {
        await openApp(page);
        await navButton(page, title).click();
        await expect(stepHeading(page)).toHaveText(title);
        if (title === 'Project') await expect(page.locator('.file-tree')).toBeVisible();
        expect(await violations(page)).toEqual([]);
      });
    }

    test('every step status and the tutorial panel have no axe violations', async ({ page }) => {
      await openApp(page);
      await navButton(page, 'Project').click();
      // An empty environment list is a problem of the Project step.
      await page.getByRole('textbox', { name: 'Environments' }).fill('');
      await navButton(page, STEP_TITLES[1]!).click();
      await navButton(page, STEP_TITLES[2]!).click();
      await navButton(page, STEP_TITLES[0]!).click();
      for (const status of ['current', 'visited', 'skipped', 'notVisited', 'issue']) {
        await expect(page.locator(`.step-link.status-${status}`).first()).toBeVisible();
      }
      await expect(page.locator('.tutorial')).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('a tile stands out from the page and a selected tile from an unselected one', async ({ page }) => {
      await openApp(page);
      await expect(page.locator('.card.is-selected').first()).toBeVisible();
      await expect(page.locator('.card:not(.is-selected)').first()).toBeVisible();
      const c = await tileColours(page);
      expect(c.tile).not.toBe(c.root);
      expect(c.selected).not.toBe(c.tile);
      expect(c.tileBorder).not.toBe(c.tile);
      expect(c.selectedBorder).not.toBe(c.tileBorder);
      expect(c.selectedStripe).toContain('inset');
      expect(c.cardVar).not.toBe(c.selectedVar);
    });
  });
}
