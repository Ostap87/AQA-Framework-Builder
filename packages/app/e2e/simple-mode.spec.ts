import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { CS_STEP_TITLES, navButton, nextButton, openApp, stepHeading, stepNav } from './helpers.ts';

// Plan v5: simple mode, the filter of a long step and the most popular option, in a real browser.

const KEY_STEPS = ['Java version', 'Test runner', 'Web UI', 'API client', 'Assertions', 'Test data', 'Reports', 'CI/CD', 'Tutorial', 'Project'];

test('simple mode leads through the ten key steps to a project, survives a reload and gives all steps back', async ({ page }) => {
  await openApp(page);
  const toggle = page.getByRole('button', { name: 'Simple mode' });
  const all = await stepNav(page).locator('ol > li').count();
  await toggle.click();
  const titles = stepNav(page).locator('ol > li .step-title');
  await expect(titles).toHaveText(KEY_STEPS);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  for (const title of KEY_STEPS.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
  }
  await expect(stepHeading(page)).toHaveText('Project');
  await page.getByRole('button', { name: 'Show all steps' }).click();
  await expect(stepNav(page).locator('ol > li')).toHaveCount(all);
});

test('C# has simple mode too: ten key steps, Project the last (plan 10i)', async ({ page }) => {
  await openApp(page);
  await page.getByRole('group', { name: 'Programming language' }).getByText('C#', { exact: true }).click();
  await page.getByRole('button', { name: 'Simple mode' }).click();
  const titles = stepNav(page).locator('ol > li .step-title');
  await expect(titles).toHaveCount(KEY_STEPS.length);
  await expect(titles.first()).toHaveText(CS_STEP_TITLES[0]!);
  await expect(titles.last()).toHaveText('Project');
});

test('the filter of a long step narrows the options; the step, the badge and the short list have no axe violations', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('img', { name: /^Most GitHub stars: / })).toHaveCount(1);
  await navButton(page, 'Utilities').click();
  await page.getByRole('button', { name: 'Simple mode' }).click();
  const cards = page.locator('.step .card');
  const before = await cards.count();
  await page.getByRole('searchbox', { name: 'Find an option' }).fill('awaitility');
  await expect(page.getByText(/^Shown: \d+ of \d+\./)).toBeVisible();
  expect(await cards.count()).toBeLessThan(before);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('at 360 px the switch is in the step list, not in the header, and the short list opens from the step button', async ({ page }) => {
  await openApp(page);
  await page.setViewportSize({ width: 360, height: 740 });
  const toggle = page.getByRole('button', { name: 'Simple mode' });
  await expect(toggle).toBeHidden();
  await page.getByRole('button', { name: /^Step 1 of/ }).click();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(stepNav(page).locator('ol > li')).toHaveCount(KEY_STEPS.length);
  await expect(page.getByRole('button', { name: `Step 1 of ${KEY_STEPS.length}: Java version` })).toBeVisible();
});
