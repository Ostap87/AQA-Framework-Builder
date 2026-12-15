import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { navButton, openApp, stepHeading, TS_STEP_TITLES } from './helpers.ts';

// Plan 7g: with Vitest or Jest the Playwright-only options are unavailable, each with its reason and a way back to
// the Test runner step; the WebDriver engines stay available.

const picker = (page: Page) => page.getByRole('group', { name: 'Programming language' });
const card = (page: Page, name: RegExp) => page.locator('.card', { has: page.locator('label.card-label', { hasText: name }) });

async function openStep(page: Page, title: string): Promise<void> {
  await navButton(page, title).click();
  await expect(stepHeading(page)).toHaveText(title);
}

for (const runner of ['Vitest', 'Jest']) {
  test(`TypeScript with ${runner}: Playwright browser tests are unavailable with the reason; WebdriverIO is available`, async ({ page }) => {
    await openApp(page);
    await picker(page).getByText('TypeScript', { exact: true }).click();
    await expect(stepHeading(page)).toHaveText(TS_STEP_TITLES[0]!);

    await openStep(page, 'Test runner');
    await page.locator('label.card-label', { hasText: new RegExp(`^${runner}`) }).click();
    await expect(page.getByRole('radio', { name: new RegExp(`^${runner}`) })).toBeChecked();

    await openStep(page, 'Web UI');
    const playwright = card(page, /^Playwright browser tests/);
    await expect(playwright).toHaveClass(/is-unavailable/);
    await expect(playwright.locator('.card-reasons')).toContainText('choose Playwright Test in the Test runner step');
    // The engines that run in any runner stay available.
    for (const engine of [/^WebdriverIO/, /^Selenium WebDriver/, /^Stagehand/]) {
      await expect(card(page, engine)).not.toHaveClass(/is-unavailable/);
    }

    // Playwright was chosen by default: it stays operable, so the user can untick it; then WebdriverIO builds.
    const checkbox = page.getByRole('checkbox', { name: /^Playwright browser tests/ });
    if (await checkbox.isChecked()) await page.locator('label.card-label', { hasText: /^Playwright browser tests/ }).click();
    await expect(checkbox).not.toBeChecked();
    await page.locator('label.card-label', { hasText: /^WebdriverIO/ }).click();
    await expect(page.getByRole('checkbox', { name: /^WebdriverIO/ })).toBeChecked();

    // "Go to step" leads back to the runner, where Playwright Test makes the option available again.
    await playwright.getByRole('button', { name: 'Go to step Test runner' }).first().click();
    await expect(stepHeading(page)).toHaveText('Test runner');
  });
}
