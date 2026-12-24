import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CS_STEP_TITLES, navButton, openApp, PY_STEP_TITLES, STALE_CATALOG_CLOCK, STEP_TITLES, stepHeading, TS_STEP_TITLES } from './helpers.ts';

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

test('the expanded "Always included" list of the patterns step (en and uk) has no axe violations', async ({ page }) => {
  await openApp(page);
  // Learning mode (on for a first visit) opens the list by itself; this test is about opening it by keyboard.
  await page.getByRole('button', { name: 'Learning mode' }).click();
  await navButton(page, 'Patterns & architecture').click();
  const summary = page.locator('.step-defaults summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.step-defaults details')).toHaveAttribute('open', '');
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.getByRole('region', { name: /^Завжди включено \(\d+\)$/ })).toBeVisible();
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
  await page.clock.setFixedTime(STALE_CATALOG_CLOCK);
  await openApp(page);
  await expect(page.getByRole('img', { name: /^Check freshness/ }).first()).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await navButton(page, 'Project').click();
  await expect(page.locator('.file-tree')).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('learning mode (en and uk): the step explanation and the open option details have no axe violations', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('button', { name: 'Learning mode' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.step-learn')).toBeVisible();
  await expect(page.locator('details.card-details').first()).toHaveAttribute('open', '');
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.getByRole('button', { name: 'Режим навчання' })).toHaveAttribute('aria-pressed', 'true');
  expect(await violations(page)).toEqual([]);
});

test('the tutorial on the first screen and every step status (en and uk) have no axe violations', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Tutorial', exact: true }).getByText('Tutorial in English', { exact: true }).click();
  await navButton(page, 'Mobile').click();
  await navButton(page, STEP_TITLES[0]!).click();
  for (const status of ['current', 'skipped', 'notVisited']) await expect(page.locator(`.step-link.status-${status}`).first()).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.getByRole('region', { name: 'Навчальний посібник', exact: true })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('the language picker and the switch confirmation (en and uk) have no axe violations', async ({ page }) => {
  await openApp(page);
  const picker = page.getByRole('group', { name: 'Programming language' });
  await expect(picker.getByRole('radio')).toHaveCount(4);
  expect(await violations(page)).toEqual([]);
  // A changed selection makes the switch ask first: the inline alert dialog is checked too.
  await navButton(page, 'API client').click();
  await page.locator('label.card-label', { hasText: /^Gson/ }).click();
  await picker.getByText('TypeScript', { exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.getByRole('alertdialog', { name: 'Перейти на TypeScript?' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Мова програмування' })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

for (const [index, title] of [...TS_STEP_TITLES, 'Project'].entries()) {
  test(`TypeScript step ${index + 1} "${title}" (en) has no axe violations`, async ({ page }) => {
    await openApp(page);
    await page.getByRole('group', { name: 'Programming language' }).getByText('TypeScript', { exact: true }).click();
    await navButton(page, title).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title === 'Project') await expect(page.locator('.file-tree')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

for (const [index, title] of [...PY_STEP_TITLES, 'Project'].entries()) {
  test(`Python step ${index + 1} "${title}" (en) has no axe violations`, async ({ page }) => {
    await openApp(page);
    await page.getByRole('group', { name: 'Programming language' }).getByText('Python', { exact: true }).click();
    await navButton(page, title).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title === 'Project') await expect(page.locator('.file-tree')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

for (const [index, title] of [...CS_STEP_TITLES, 'Project'].entries()) {
  test(`C# step ${index + 1} "${title}" (en) has no axe violations`, async ({ page }) => {
    await openApp(page);
    await page.getByRole('group', { name: 'Programming language' }).getByText('C#', { exact: true }).click();
    await navButton(page, title).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title === 'Project') await expect(page.locator('.file-tree')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
