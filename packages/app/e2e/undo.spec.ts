import AxeBuilder from '@axe-core/playwright';
import lzString from 'lz-string';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { navButton, openApp, STEP_TITLES, stepHeading } from './helpers.ts';

// lz-string is CommonJS: Node (the test runner) gives it as the default export only.
const { compressToEncodedURIComponent } = lzString;

// Plan z2a: a share link and an import replace the current selection; the replaced one can be brought back later.
const LINK_SELECTION = {
  project: {
    name: 'From Link',
    artifactId: 'from-link',
    groupId: 'com.example',
    basePackage: 'com.example.fromlink',
    version: '0.1.0-SNAPSHOT',
    description: 'Shared by a colleague',
    environments: ['dev', 'stage'],
    includeExamples: true,
  },
  structure: 'single',
  choices: { build: ['java-21'], runner: ['junit6'] },
};
const TS_LINK_SELECTION = { ...LINK_SELECTION, language: 'typescript', choices: { build: ['node-22'] } };

const hashOf = (selection: object) => `#cfg=${compressToEncodedURIComponent(JSON.stringify(selection))}`;
const projectName = (page: Page) => page.getByLabel('Project name', { exact: true });
const bar = (page: Page) => page.getByRole('group', { name: 'Replaced selection' });
const bringBack = (page: Page) => bar(page).getByRole('button', { name: 'Bring back the replaced selection' });
const language = (page: Page, name: string) => page.getByRole('group', { name: 'Programming language' }).getByText(name, { exact: true });

/** The user's own work: a project name typed on the Project step, which stays open. */
async function ownWork(page: Page, name: string): Promise<void> {
  await navButton(page, 'Project').click();
  await projectName(page).fill(name);
}

/** Opens a link in a new visit of the page (not only a changed hash). */
async function visitLink(page: Page, selection: object): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`./${hashOf(selection)}`);
  await expect(page.locator('.notice-region')).toContainText('The selection from the link was opened.');
}

async function importFile(page: Page, selection: object): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'selection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(selection)),
  });
  await expect(page.locator('.notice-region')).toContainText('The selection was imported.');
}

test('a link over saved work: the work comes back after a dismissed notice and a reload', async ({ page }) => {
  await openApp(page);
  await ownWork(page, 'My Own Work');
  await visitLink(page, LINK_SELECTION);
  await expect(projectName(page)).toHaveValue('From Link');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(bar(page)).toBeVisible();
  await page.reload();
  await expect(projectName(page)).toHaveValue('From Link');
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await expect(bar(page)).toHaveCount(0);
  await expect(stepHeading(page)).toBeFocused();
  await page.reload();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await expect(bar(page)).toHaveCount(0);
});

for (const how of ['a new visit', 'the open tab'] as const) {
  test(`a link in another language (${how}): the current work and that language's own selection both come back`, async ({ page }) => {
    await openApp(page);
    await language(page, 'TypeScript').click();
    await ownWork(page, 'My TypeScript');
    await language(page, 'Java').click();
    await expect(stepHeading(page)).toHaveText(STEP_TITLES[0]!);
    await ownWork(page, 'My Java');

    if (how === 'a new visit') await visitLink(page, TS_LINK_SELECTION);
    else await page.evaluate((hash) => void (location.hash = hash), hashOf(TS_LINK_SELECTION));
    await expect(projectName(page)).toHaveValue('From Link');
    await expect(page.getByRole('radio', { name: 'TypeScript' })).toBeChecked();

    await bringBack(page).click();
    await expect(page.getByRole('radio', { name: 'Java' })).toBeChecked();
    await expect(projectName(page)).toHaveValue('My Java');
    await language(page, 'TypeScript').click();
    await expect(page.getByRole('radio', { name: 'TypeScript' })).toBeChecked();
    await navButton(page, 'Project').click();
    await expect(projectName(page)).toHaveValue('My TypeScript');
  });
}

test('an import is undone after another notice; discarding a second one keeps the imported selection', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await ownWork(page, 'My Own Work');
  await importFile(page, LINK_SELECTION);
  await expect(projectName(page)).toHaveValue('From Link');
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.locator('.notice-region')).toContainText('The link to this selection was copied.');
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');

  await importFile(page, LINK_SELECTION);
  await bar(page).getByRole('button', { name: 'Discard the replaced selection' }).click();
  await expect(bar(page)).toHaveCount(0);
  await page.reload();
  await expect(projectName(page)).toHaveValue('From Link');
  await expect(bar(page)).toHaveCount(0);
});

test('blocked localStorage: the app works and the replaced selection comes back from memory', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await openApp(page);
  await ownWork(page, 'My Own Work');
  await page.evaluate((hash) => void (location.hash = hash), hashOf(TS_LINK_SELECTION));
  await expect(projectName(page)).toHaveValue('From Link');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('the bar next to a notice (en and uk) has no axe violations', async ({ page }) => {
      await openApp(page);
      await ownWork(page, 'My Own Work');
      await importFile(page, LINK_SELECTION);
      const violations = async () => {
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        return results.violations.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.map((n) => n.target.join(' ')) }));
      };
      await expect(bar(page)).toBeVisible();
      expect(await violations()).toEqual([]);
      await page.getByRole('button', { name: /Українська/ }).click();
      await expect(page.getByRole('group', { name: 'Замінений вибір' })).toBeVisible();
      expect(await violations()).toEqual([]);
    });
  });
}
