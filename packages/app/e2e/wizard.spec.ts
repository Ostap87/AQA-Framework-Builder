import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  buildButton,
  download,
  downloadBytes,
  exportSelection,
  navButton,
  nextButton,
  nextToProject,
  openApp,
  stepHeading,
  stepNav,
} from './helpers.ts';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');
const CLI = join(REPO_ROOT, 'packages', 'cli', 'src', 'main.ts');
const STORAGE_KEY = 'fb.state.v1';

/** The ZIP the CLI writes for the selection file `fileBytes` (passed on unchanged), in a fresh temporary directory. */
async function cliZip(fileBytes: Buffer, artifactId: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'fb-e2e-'));
  try {
    const selectionFile = join(dir, 'selection.json');
    await writeFile(selectionFile, fileBytes);
    const out = join(dir, 'out');
    execFileSync(process.execPath, [CLI, 'generate', '--selection', selectionFile, '--out', out, '--zip'], {
      cwd: REPO_ROOT,
      stdio: 'pipe',
    });
    return await readFile(join(out, `${artifactId}.zip`));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Clicks an option card (the label covers the whole card) and checks that its input is now checked. */
async function chooseOption(page: Page, name: string): Promise<void> {
  await page.locator('label.card-label', { hasText: name }).click();
  await expect(page.getByRole('radio', { name: new RegExp(name) })).toBeChecked();
}

/** The Summary row of an option on the Project step. */
const summaryRow = (page: Page, option: string) =>
  page.locator('table.summary tr', { has: page.getByRole('rowheader', { name: option, exact: true }) });

test('the default flow builds a ZIP that is byte-identical to the CLI output', async ({ page }) => {
  await openApp(page);
  await nextToProject(page);

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const zip = await download(page, buildButton(page));
  expect(zip.suggestedFilename()).toBe('my-test-framework.zip');
  const uiBytes = await downloadBytes(zip);

  // The exported file goes to the CLI exactly as downloaded (export envelope, no unwrapping).
  const exported = await exportSelection(page);
  expect(exported.fileName).toBe('my-test-framework-selection.json');
  const cliBytes = await cliZip(exported.bytes, 'my-test-framework');

  expect(uiBytes.length).toBeGreaterThan(0);
  expect(uiBytes.equals(cliBytes)).toBe(true);
});

test('clearing a required step disables Build, lists the issue and links to the step', async ({ page }) => {
  await openApp(page);
  // A single-select required step keeps its choice in the UI, so the empty runner comes from an
  // imported selection file (the same path a hand-edited export takes).
  const { selection } = await exportSelection(page);
  const edited = structuredClone(selection) as { choices: Record<string, string[]> };
  delete edited.choices['runner'];
  await page.locator('input[type="file"]').setInputFiles({
    name: 'no-runner.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(edited)),
  });
  await expect(page.getByRole('status').filter({ hasText: 'The selection was imported.' })).toBeVisible();
  await expect(navButton(page, 'Test runner')).toContainText('Required, not chosen');

  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Build is unavailable until the problems listed above are fixed.')).toBeVisible();

  const issues = page.getByRole('region', { name: /^Fix before building/ });
  const runnerIssue = issues.getByRole('listitem').filter({ hasText: 'Nothing is chosen, but this step is required.' });
  await expect(runnerIssue).toContainText('Test runner:');

  // aria-disabled keeps the button focusable (and its reason readable); Playwright reports it as
  // disabled. A forced click still reaches the handler, which must not start a download.
  await expect(buildButton(page)).toBeDisabled();
  const noDownload = page.waitForEvent('download', { timeout: 2_000 });
  await buildButton(page).click({ force: true });
  await expect(noDownload).rejects.toThrow(/Timeout/);

  await runnerIssue.getByRole('button', { name: 'Go to step Test runner' }).click();
  await expect(stepHeading(page)).toHaveText('Test runner');
  await expect(stepHeading(page)).toBeFocused();
  await expect(page.getByRole('radio', { name: /JUnit 6/ })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: /TestNG/ })).not.toBeChecked();
});

test('switching the runner to TestNG switches the Allure adapter in the Summary', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  const allure = summaryRow(page, 'Allure Report');
  await expect(allure).toContainText('io.qameta.allure:allure-jupiter:3.1.1');
  await expect(allure).not.toContainText('allure-testng');

  await navButton(page, 'Test runner').click();
  await chooseOption(page, 'TestNG');
  await navButton(page, 'Project').click();
  await expect(allure).toContainText('io.qameta.allure:allure-testng:3.1.1');
  await expect(allure).not.toContainText('allure-jupiter');
});

test('the Ukrainian switch translates the step navigation', async ({ page }) => {
  await openApp(page);
  await expect(navButton(page, 'Test runner')).toBeVisible();

  await page.getByRole('button', { name: /Українська/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  const nav = stepNav(page, 'Кроки майстра');
  await expect(nav).toBeVisible();
  await expect(navButton(page, 'Тест-раннер', 'Кроки майстра')).toBeVisible();
  await expect(navButton(page, 'Проєкт', 'Кроки майстра')).toBeVisible();
  await expect(nav).not.toContainText('Test runner');
  await expect(page.getByRole('button', { name: 'Далі', exact: true })).toBeVisible();
});

test('a copied link opens the same selection, and a reload restores saved progress', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await navButton(page, 'Test runner').click();
  await chooseOption(page, 'TestNG');
  await navButton(page, 'Project').click();
  await page.getByLabel('Project name', { exact: true }).fill('Shop Checks');
  await expect(page.getByLabel('Artifact ID', { exact: true })).toHaveValue('shop-checks');

  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The link to this selection was copied.' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/^http:\/\/localhost:4173\/AQA-Framework-Builder\/#cfg=/);
  const original = await exportSelection(page);

  // A separate context has empty storage, so only the link can carry the selection.
  const other = await browser.newContext();
  try {
    const shared = await other.newPage();
    await shared.goto(link);
    await expect(stepHeading(shared)).toHaveText('Project');
    await expect(shared.getByRole('status').filter({ hasText: 'The selection from the link was opened.' })).toBeVisible();
    await expect(shared).toHaveURL('http://localhost:4173/AQA-Framework-Builder/');
    await expect(shared.getByLabel('Project name', { exact: true })).toHaveValue('Shop Checks');
    const opened = await exportSelection(shared);
    expect(opened.fileName).toBe('shop-checks-selection.json');
    expect(opened.selection).toEqual(original.selection);
  } finally {
    await other.close();
  }

  const stored = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  expect(stored).not.toBeNull();
  await page.reload();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue('Shop Checks');
  expect((await exportSelection(page)).selection).toEqual(original.selection);
});

test('keyboard only: Tab reaches a radio, Space selects it, Enter on Next moves on', async ({ page }) => {
  await openApp(page);
  // Start on the Test runner step with nothing chosen (saved progress), so the radio group has no
  // checked radio and Tab lands on its first radio.
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key) ?? '{}') as {
      stepIndex: number;
      selection: { choices: Record<string, string[]> };
    };
    delete state.selection.choices['runner'];
    state.stepIndex = 1;
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await expect(stepHeading(page)).toHaveText('Test runner');

  const junit = page.getByRole('radio', { name: /JUnit 6/ });
  await expect(junit).not.toBeChecked();
  const isFocused = (locator: typeof junit) => locator.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 40 && !(await isFocused(junit)); i++) await page.keyboard.press('Tab');
  await expect(junit).toBeFocused();

  await page.keyboard.press('Space');
  await expect(junit).toBeChecked();
  await expect(navButton(page, 'Test runner')).toContainText('Complete');

  const next = nextButton(page);
  for (let i = 0; i < 40 && !(await isFocused(next)); i++) await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stepHeading(page)).toHaveText('Web UI');
  await expect(stepHeading(page)).toBeFocused();
});
