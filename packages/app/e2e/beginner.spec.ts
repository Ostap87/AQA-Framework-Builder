import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  buildButton,
  cliZip,
  CS_STEP_TITLES,
  download,
  downloadBytes,
  exportSelection,
  navButton,
  nextButton,
  nextToProject,
  openApp,
  PY_STEP_TITLES,
  STEP_TITLES,
  stepHeading,
  stepNav,
  TS_STEP_TITLES,
  zipTexts,
} from './helpers.ts';

// Plan y4a (audit P2-3, P2-8): what a first-time visitor gets, and the step statuses.

const learningToggle = (page: Page) => page.getByRole('button', { name: 'Learning mode' });
const tutorialPanel = (page: Page) => page.getByRole('region', { name: 'Tutorial', exact: true });
const starters = (page: Page) => page.getByRole('region', { name: 'Start from a preset' });
const step = (page: Page, name: string) => stepNav(page).getByRole('button', { name, exact: true });

test('a first visit has learning mode on and the tutorial before the domain and the presets; both survive a reload', async ({ page }) => {
  await openApp(page);
  await expect(learningToggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.step-learn')).toContainText('What is this step for: The tests are Java code');
  await expect(page.locator('details.card-details[open]')).toHaveCount(0);
  await expect(page.locator('.tutorial + .domain + .starters')).toBeVisible();
  await expect(tutorialPanel(page).getByRole('radio')).toHaveCount(3);
  await expect(tutorialPanel(page).getByRole('radio', { name: 'None' })).toBeChecked();

  await tutorialPanel(page).getByText('Tutorial in English', { exact: true }).click();
  await page.reload();
  await expect(learningToggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(tutorialPanel(page).getByRole('radio', { name: 'Tutorial in English' })).toBeChecked();
});

test('learning mode switched off on the first visit stays off after a reload', async ({ page }) => {
  await openApp(page);
  await learningToggle(page).click();
  await expect(learningToggle(page)).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(stepHeading(page)).toHaveText(STEP_TITLES[0]!);
  await expect(learningToggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.step-learn')).toHaveCount(0);
});

test('a share link on an empty browser opens in the learning mode of the sender (off) and with only the Project step opened', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await learningToggle(page).click();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The link to this selection was copied.' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await browser.newContext({ locale: 'en-US' });
  try {
    const shared = await other.newPage();
    await shared.goto(link);
    await expect(stepHeading(shared)).toHaveText('Project');
    await expect(learningToggle(shared)).toHaveAttribute('aria-pressed', 'false');
    await expect(step(shared, 'Project Current step')).toBeVisible();
    await expect(stepNav(shared).getByRole('button', { name: /Visited$/ })).toHaveCount(0);
    await shared.reload();
    await expect(learningToggle(shared)).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await other.close();
  }
});

test('the tutorial is one choice on the first screen and on the Tutorial step, and a starter keeps it', async ({ page }) => {
  await openApp(page);
  await tutorialPanel(page).getByText('Tutorial in Ukrainian', { exact: true }).click();
  await navButton(page, 'Tutorial').click();
  await expect(stepHeading(page)).toHaveText('Tutorial');
  await expect(page.locator('main .step-hint')).toHaveText('Choose one or none. The same choice is on the first step.');
  await expect(page.getByRole('radio', { name: /^Tutorial in Ukrainian/ })).toBeChecked();
  await page.locator('label.card-label', { hasText: 'Tutorial in English' }).click();

  await navButton(page, STEP_TITLES[0]!).click();
  const english = tutorialPanel(page).getByRole('radio', { name: 'Tutorial in English' });
  await expect(english).toBeChecked();
  await starters(page).getByRole('button', { name: 'Use API only' }).click();
  await expect(starters(page).locator('.starter.is-current')).toContainText('API only');
  await expect(english).toBeChecked();

  // Keyboard: the arrow key moves inside the group; back at None the starter still matches.
  await english.focus();
  await page.keyboard.press('ArrowUp');
  await expect(tutorialPanel(page).getByRole('radio', { name: 'None' })).toBeFocused();
  await expect(tutorialPanel(page).getByRole('radio', { name: 'None' })).toBeChecked();
  await expect(starters(page).locator('.starter.is-current')).toContainText('API only');
});

test('step statuses: current, visited, skipped and not visited are in the accessible names and survive a reload', async ({ page }) => {
  await openApp(page);
  await expect(step(page, 'Java version Current step')).toHaveAttribute('aria-current', 'step');
  await expect(stepNav(page).getByRole('button', { name: /Not visited$/ })).toHaveCount(STEP_TITLES.length);

  // Mobile is optional and has no default: opened and left without a choice, it is skipped.
  await navButton(page, 'Mobile').click();
  await expect(step(page, 'Mobile Current step')).toHaveAttribute('aria-current', 'step');
  await nextButton(page).click();
  const expectStatuses = async () => {
    await expect(step(page, 'Java version Visited')).toBeVisible();
    await expect(step(page, 'Mobile Skipped')).toBeVisible();
    // Passed without being opened: Web UI holds a default the user has not looked at.
    await expect(step(page, 'Web UI Not visited')).toBeVisible();
    // Nothing chosen, but the project uses Maven (plan y4b), so it is not skipped.
    await expect(step(page, 'Build tool Not visited')).toBeVisible();
    await expect(step(page, 'Project Not visited')).toBeVisible();
    await expect(stepNav(page).locator('[aria-current="step"]')).toHaveAccessibleName(/ Current step$/);
  };
  await expectStatuses();
  await page.reload();
  await expectStatuses();

  await step(page, 'Mobile Skipped').click();
  await page.locator('label.card-label', { hasText: 'Appium — Android' }).click();
  await navButton(page, 'Project').click();
  await expect(step(page, 'Mobile Visited')).toBeVisible();

  await step(page, 'Build tool Not visited').click();
  await navButton(page, 'Project').click();
  await expect(step(page, 'Build tool Visited')).toBeVisible();
});

test('on a narrow screen the toggle names the step and adds a status only for a problem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const total = STEP_TITLES.length + 1;
  const toggle = page.getByRole('button', { name: `Step 1 of ${total}: Java version`, exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(step(page, 'Java version Current step')).toBeVisible();
  await navButton(page, 'Project').click();
  await page.getByRole('textbox', { name: 'Environments' }).fill('');
  await expect(page.getByRole('button', { name: `Step ${total} of ${total}: Project Needs attention`, exact: true })).toBeVisible();
});

for (const { language, titles } of [
  { language: 'Java', titles: STEP_TITLES },
  { language: 'TypeScript', titles: TS_STEP_TITLES },
  { language: 'Python', titles: PY_STEP_TITLES },
  { language: 'C#', titles: CS_STEP_TITLES },
]) {
  test(`${language}: the tutorial chosen on the first screen is in the ZIP, byte-identical to the CLI output; the statuses work`, async ({ page }) => {
    await openApp(page);
    await page.getByRole('group', { name: 'Programming language' }).getByText(language, { exact: true }).click();
    await expect(stepHeading(page)).toHaveText(titles[0]!);
    await expect(learningToggle(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(step(page, `${titles[0]!} Current step`)).toBeVisible();
    await tutorialPanel(page).getByText('Tutorial in English', { exact: true }).click();
    await nextToProject(page, titles);
    // Every step was opened: each is visited, or skipped when it is optional and empty; the Tutorial step has a choice.
    await expect(stepNav(page).getByRole('button', { name: /Not visited$/ })).toHaveCount(0);
    await expect(step(page, 'Tutorial Visited')).toBeVisible();
    await expect(step(page, 'Project Current step')).toBeVisible();

    await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
    const uiBytes = await downloadBytes(await download(page, buildButton(page)));
    const exported = await exportSelection(page);
    expect((exported.selection as { choices: Record<string, string[]> }).choices['learning']).toEqual(['tutorial-en']);
    expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
    expect(zipTexts(uiBytes, 'TUTORIAL.md').length).toBeGreaterThan(1000);
    expect(zipTexts(uiBytes, 'framework-builder.json')).not.toContain('visited');
  });
}
