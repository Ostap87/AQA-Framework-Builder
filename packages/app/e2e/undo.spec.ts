import AxeBuilder from '@axe-core/playwright';
import lzString from 'lz-string';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { languageButton, navButton, openApp, STEP_TITLES, stepHeading } from './helpers.ts';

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
/** The button of the row `n` (1: the newest). */
const bringBack = (page: Page, n = 1) => bar(page).getByRole('button', { name: new RegExp(`^Bring back: ${n}\\. `) });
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
    await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');

    await bringBack(page).click();
    await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
    await expect(projectName(page)).toHaveValue('My Java');
    await language(page, 'TypeScript').click();
    await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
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

test('two links with work in between: both replaced selections survive a reload and come back one after the other', async ({ page }) => {
  await openApp(page);
  await language(page, 'TypeScript').click();
  await ownWork(page, 'My TypeScript');
  await language(page, 'Java').click();
  await ownWork(page, 'My Java');
  await visitLink(page, TS_LINK_SELECTION);
  await projectName(page).fill('From Link, edited');
  await visitLink(page, LINK_SELECTION);
  await page.reload();
  await expect(bar(page)).toContainText('Only the last 5 replaced selections are kept.');
  await expect(bar(page).getByRole('button', { name: 'Discard all replaced selections (2)' })).toBeVisible();

  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('From Link, edited');
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Java');
  // The entry the first link overwrote is back, and the edited link is still offered.
  await language(page, 'TypeScript').click();
  await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
  await navButton(page, 'Project').click();
  await expect(projectName(page)).toHaveValue('My TypeScript');
  await page.reload();
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('From Link, edited');
});

test('work done after a link is kept by bringing back; doing it twice returns to that work', async ({ page }) => {
  await openApp(page);
  await ownWork(page, 'My Own Work');
  await visitLink(page, LINK_SELECTION);
  await projectName(page).fill('Days of work');
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await page.reload();
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('Days of work');
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
});

test('two links, each edited: the oldest replaced selection comes back too, also after a reload', async ({ page }) => {
  await openApp(page);
  await ownWork(page, 'My Own Work');
  await visitLink(page, LINK_SELECTION);
  await projectName(page).fill('Link one, edited');
  await visitLink(page, TS_LINK_SELECTION);
  await projectName(page).fill('Link two, edited');
  await page.reload();
  await expect(bar(page).locator('.undo-name')).toHaveText(['1. Link one, edited (Java)', '2. My Own Work (Java)']);

  await bar(page).getByRole('button', { name: 'Bring back: 2. My Own Work (Java)', exact: true }).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await expect(stepHeading(page)).toBeFocused();
  await expect(bar(page).locator('.undo-name')).toHaveText(['1. Link two, edited (TypeScript) · also your Java choices', '2. Link one, edited (Java)']);
  await bringBack(page, 2).click();
  await expect(projectName(page)).toHaveValue('Link one, edited');
});

test('long project names at 360 px: every row stays low, the button and the title have the full name', async ({ page }) => {
  const long = (name: string) => `${name} ${'and a very long name '.repeat(9)}`.trim();
  await openApp(page);
  await ownWork(page, long('First'));
  await visitLink(page, TS_LINK_SELECTION);
  await projectName(page).fill(long('Second'));
  await visitLink(page, LINK_SELECTION);
  await page.setViewportSize({ width: 360, height: 740 });
  const full = `1. ${long('Second')} (TypeScript) · also your Java choices`;
  await expect(bar(page).getByRole('button', { name: `Bring back: ${full}`, exact: true })).toBeVisible();
  await expect(bar(page).locator('.undo-name').first()).toHaveAttribute('title', full);
  for (const row of await bar(page).getByRole('listitem').all()) expect((await row.boundingBox())!.height).toBeLessThan(140);
  await expect(bar(page).getByText('(TypeScript) · also your Java choices', { exact: true })).toBeInViewport();
  // The bar itself: at this width the language picker of the header is wider than the page.
  expect(await bar(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await bar(page).evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
});

test('two tabs: a discard in one removes the bar in the other', async ({ page, context }) => {
  await openApp(page);
  await ownWork(page, 'My Own Work');
  const other = await context.newPage();
  await other.goto('./');
  await expect(stepHeading(other)).toHaveText('Project');
  await expect(bar(other)).toHaveCount(0);
  await visitLink(page, LINK_SELECTION);
  await expect(bar(other)).toBeVisible();
  await bar(other).getByRole('button', { name: 'Discard the replaced selection' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(projectName(page)).toHaveValue('From Link');
});

test('blocked localStorage: the app warns once, keeps every language and brings the replaced selection back from memory', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const warning = 'not everything you do here will survive a reload';
  await openApp(page);
  await expect(page.locator('.notice-region')).toContainText(warning);
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await ownWork(page, 'My Own Work');
  await expect(page.locator('.notice-region')).toHaveText('');
  await navButton(page, 'Build tool').click();
  await page.locator('label.card-label', { hasText: /^Gradle/ }).click();
  await language(page, 'TypeScript').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Switch to TypeScript' }).click();
  await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
  await language(page, 'Java').click();
  await navButton(page, 'Build tool').click();
  await expect(page.getByRole('radio', { name: /^Gradle/ })).toBeChecked();

  await navButton(page, 'Project').click();
  await page.evaluate((hash) => void (location.hash = hash), hashOf(TS_LINK_SELECTION));
  await expect(projectName(page)).toHaveValue('From Link');
  await expect(bar(page)).toContainText(warning);
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await bringBack(page).click();
  await expect(projectName(page)).toHaveValue('My Own Work');
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('the bar with several rows next to a notice (en and uk) has no axe violations', async ({ page }) => {
      await openApp(page);
      await ownWork(page, 'My Own Work');
      await importFile(page, LINK_SELECTION);
      await ownWork(page, 'From Link, edited');
      await importFile(page, TS_LINK_SELECTION);
      await ownWork(page, 'A much longer project name '.repeat(6).trim());
      await importFile(page, LINK_SELECTION);
      await expect(bar(page).getByRole('listitem')).toHaveCount(3);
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
