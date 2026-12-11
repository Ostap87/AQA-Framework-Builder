import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { navButton, openApp, STEP_TITLES, stepHeading } from './helpers.ts';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // Only the fields that identify a violation, so a failure prints a readable diff.
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));
}

for (const [index, title] of [...STEP_TITLES, 'Project'].entries()) {
  test(`step ${index + 1} "${title}" (en) has no axe violations`, async ({ page }) => {
    await openApp(page);
    await navButton(page, title).click();
    await expect(stepHeading(page)).toHaveText(title);
    // The Project step's file tree loads on demand; check the page once it is there.
    if (title === 'Project') await expect(page.locator('.file-tree')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test('the Project step (uk) has no axe violations', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: /Українська/ }).click();
  await navButton(page, 'Проєкт', 'Кроки майстра').click();
  await expect(stepHeading(page)).toHaveText('Проєкт');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.locator('.file-tree')).toBeVisible();
  // The catalog's "What's new" section is checked open (plan 5b).
  await page.locator('.whats-new summary').click();
  await expect(page.locator('.whats-new')).toHaveAttribute('open', '');
  expect(await violations(page)).toEqual([]);
});

test('the Utilities step shows its group headings (en and uk) and has no axe violations', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Utilities').click();
  await expect(stepHeading(page)).toHaveText('Utilities');
  await expect(page.locator('main section[aria-labelledby] h3')).not.toHaveCount(0);
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(stepHeading(page)).toHaveText('Утиліти');
  await expect(page.locator('main section[aria-labelledby] h3').first()).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('the starters (uk) and an open option comparison have no axe violations', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.locator('.starter-list button')).toHaveCount(11);
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: 'English' }).click();
  await navButton(page, 'Web UI').click();
  await page.getByRole('button', { name: 'Compare options' }).click();
  await expect(page.getByRole('table', { name: 'Options of the step Web UI' })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('freshness badges and the stale catalog note have no axe violations', async ({ page }) => {
  await page.clock.setFixedTime(new Date(Date.now() + 365 * 86_400_000));
  await openApp(page);
  await expect(page.getByRole('img', { name: /^Check freshness/ }).first()).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await navButton(page, 'Project').click();
  await expect(page.locator('.file-tree')).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('learning mode (en and uk): the step explanation and the open option details have no axe violations', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Learning mode' }).click();
  await expect(page.locator('.step-learn')).toBeVisible();
  await expect(page.locator('details.card-details').first()).toHaveAttribute('open', '');
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.getByRole('button', { name: 'Режим навчання' })).toHaveAttribute('aria-pressed', 'true');
  expect(await violations(page)).toEqual([]);
});
