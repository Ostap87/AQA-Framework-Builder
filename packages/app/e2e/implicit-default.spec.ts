import AxeBuilder from '@axe-core/playwright';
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
  openApp,
  PY_STEP_TITLES,
  STEP_TITLES,
  stepHeading,
  stepNav,
  TS_STEP_TITLES,
  zipTexts,
} from './helpers.ts';

// Plan y4b: the tool an empty build tool / package manager step means is its first radio card, checked by default.

const CASES = [
  { language: 'Java', titles: STEP_TITLES, step: 'Build tool', tool: 'Maven', other: 'Gradle (Kotlin DSL)', file: '/pom.xml', gone: '/gradlew' },
  { language: 'TypeScript', titles: TS_STEP_TITLES, step: 'Package manager', tool: 'npm', other: 'pnpm', file: '/package.json', gone: '"packageManager"' },
  { language: 'Python', titles: PY_STEP_TITLES, step: 'Package manager', tool: 'uv', other: 'Poetry', file: '/pyproject.toml', gone: '[tool.poetry]' },
];

const card = (page: Page, name: string) => page.locator('.card', { has: page.locator('.card-name').getByText(name, { exact: true }) });
/** Chooses a card by its label, as a user does, and checks its radio. */
const choose = async (page: Page, name: string): Promise<void> => {
  await card(page, name).locator('.card-label').click();
  await expect(card(page, name).getByRole('radio')).toBeChecked();
};

async function pickLanguage(page: Page, language: string, titles: readonly string[]): Promise<void> {
  await openApp(page);
  await page.getByRole('group', { name: 'Programming language' }).getByText(language, { exact: true }).click();
  await expect(stepNav(page).locator('ol > li .step-title')).toHaveText([...titles, 'Project']);
}

/** The ZIP of the current selection from the Project step, checked against the CLI. */
async function build(page: Page): Promise<{ zip: Buffer; choices: Record<string, string[]> }> {
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const zip = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(zip.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  return { zip, choices: (exported.selection as { choices: Record<string, string[]> }).choices };
}

for (const { language, titles, step, tool, other, file, gone } of CASES) {
  test(`${language}: ${tool} is the checked default card; ${other} and back gives the ZIP of an untouched selection, as the CLI builds it`, async ({ page }) => {
    test.slow(); // three ZIPs, each also built by the CLI
    await pickLanguage(page, language, titles);
    const untouched = await build(page);
    expect(untouched.choices).not.toHaveProperty('buildtool');

    await navButton(page, step).click();
    await expect(stepHeading(page)).toHaveText(step);
    const group = page.getByRole('radiogroup', { name: step });
    await expect(group.getByRole('radio').first()).toHaveAccessibleName(new RegExp(`^${tool}\\s*Default$`));
    await expect(group.getByRole('radio').first()).toBeChecked();
    await expect(group.getByRole('radio', { name: 'None' })).toHaveCount(0);
    await expect(page.getByText('Always included')).toHaveCount(0);
    await expect(page.getByText('Choose one', { exact: true })).toBeVisible();
    await expect(card(page, tool)).toContainText('License: ');
    // The link is lifted above the stretched label, so a click on it opens the page instead of choosing the card.
    const link = card(page, tool).getByRole('link', { name: /^Documentation/ });
    await expect(link).toHaveAttribute('href', /^https:\/\//);
    await link.click({ trial: true });

    await choose(page, other);
    await expect(card(page, tool).getByRole('radio')).not.toBeChecked();
    const switched = await build(page);
    expect(switched.choices['buildtool']).toHaveLength(1);
    expect(switched.zip.equals(untouched.zip)).toBe(false);

    await navButton(page, step).click();
    await choose(page, tool);
    await expect(card(page, other).getByRole('radio')).not.toBeChecked();
    const back = await build(page);
    expect(back.choices).toEqual(untouched.choices);
    expect(back.zip.equals(untouched.zip)).toBe(true);
    expect(zipTexts(back.zip, file)).not.toBe('');
    expect(gone.startsWith('/') ? back.zip.toString('latin1') : zipTexts(back.zip, file)).not.toContain(gone);
  });
}

test('keyboard only: the arrow keys move between the default card and the option', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Build tool').click();
  const maven = card(page, 'Maven').getByRole('radio');
  const gradle = card(page, 'Gradle (Kotlin DSL)').getByRole('radio');
  await maven.focus();
  await page.keyboard.press('ArrowDown');
  await expect(gradle).toBeChecked();
  await expect(gradle).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(maven).toBeChecked();
  await expect(maven).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('the default card (uk), chosen and not chosen, has no axe violations', async ({ page }) => {
      await openApp(page);
      await navButton(page, 'Build tool').click();
      await page.getByRole('button', { name: /Українська/ }).click();
      await expect(card(page, 'Maven').getByRole('radio')).toHaveAccessibleName(/^Maven\s*За замовчуванням$/);
      const violations = async () => {
        const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        return found.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }));
      };
      expect(await violations()).toEqual([]);
      await choose(page, 'Gradle (Kotlin DSL)');
      expect(await violations()).toEqual([]);
    });
  });
}

test('C# has no implicit default: the wizard opens, and its optional steps look as before, without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await pickLanguage(page, 'C#', CS_STEP_TITLES);
  for (const title of CS_STEP_TITLES) {
    await navButton(page, title).click();
    await expect(stepHeading(page)).toHaveText(title);
    await expect(page.locator('.card-facts')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
