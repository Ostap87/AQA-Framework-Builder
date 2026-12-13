import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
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
  STEP_TITLES,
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

/** The text of every entry whose path ends with `suffix` (all pom.xml of a multi-module project), read from the central directory. */
function zipTexts(zip: Buffer, suffix: string): string {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  expect(end, 'ZIP end-of-central-directory record').toBeGreaterThanOrEqual(0);
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const texts: string[] = [];
  for (let i = 0; i < count; i++) {
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name.endsWith(suffix)) {
      const method = zip.readUInt16LE(offset + 10);
      const size = zip.readUInt32LE(offset + 20);
      const local = zip.readUInt32LE(offset + 42);
      const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(dataStart, dataStart + size);
      texts.push((method === 0 ? data : inflateRawSync(data)).toString('utf8'));
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  expect(texts.length, `ZIP entries ${suffix}`).toBeGreaterThan(0);
  return texts.join('\n');
}

/** A case-sensitive match of `text` at the start of an accessible name. */
const startsWith = (text: string): RegExp => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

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

test('an imported selection without a runner falls back to the default runner, with no issue', async ({ page }) => {
  await openApp(page);
  // A single-select required step keeps its choice in the UI, so the missing runner comes from an
  // imported selection file (the same path a hand-edited or older export takes).
  const { selection } = await exportSelection(page);
  const edited = structuredClone(selection) as { choices: Record<string, string[]> };
  delete edited.choices['runner'];
  await page.locator('input[type="file"]').setInputFiles({
    name: 'no-runner.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(edited)),
  });
  await expect(page.getByRole('status').filter({ hasText: 'The selection was imported.' })).toBeVisible();
  await expect(navButton(page, 'Test runner')).not.toContainText('Required, not chosen');

  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(page.getByRole('region', { name: /^Fix before building/ })).toHaveCount(0);
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');

  await navButton(page, 'Test runner').click();
  await expect(page.getByRole('radio', { name: /JUnit 6/ })).toBeChecked();
});

test('a blocking problem disables Build, lists the issue and links to its field', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  // With no environment the project cannot be built. (Required catalog steps cannot be emptied
  // any more: the real catalog has only single-select required steps, which fall back to a default.)
  const environments = page.getByRole('textbox', { name: 'Environments' });
  await environments.fill('');

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Build is unavailable until the problems listed above are fixed.')).toBeVisible();
  const issues = page.getByRole('region', { name: /^Fix before building/ });
  const issue = issues.getByRole('listitem').filter({ hasText: 'At least one environment is required' });
  await expect(issue).toContainText('Environments:');

  // aria-disabled keeps the button focusable (and its reason readable); Playwright reports it as
  // disabled. A forced click still reaches the handler, which must not start a download.
  await expect(buildButton(page)).toBeDisabled();
  const noDownload = page.waitForEvent('download', { timeout: 2_000 });
  await buildButton(page).click({ force: true });
  await expect(noDownload).rejects.toThrow(/Timeout/);

  await page.getByRole('textbox', { name: 'Project name' }).focus();
  await issue.getByRole('button', { name: 'Go to field Environments' }).click();
  await expect(environments).toBeFocused();

  await environments.fill('dev, stage');
  await expect(issues).toHaveCount(0);
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('switching the runner to TestNG switches the Allure adapter in the Summary', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  const allure = summaryRow(page, 'Allure Report 2');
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

test('keyboard only: Tab reaches the checked radio, an arrow key changes it, Enter on Next moves on', async ({ page }) => {
  await openApp(page);
  // Start on the Test runner step with TestNG chosen (saved progress). A radio group has one tab stop,
  // the checked radio, so Tab lands on TestNG.
  await page.evaluate(({ key, index }) => {
    const state = JSON.parse(localStorage.getItem(key) ?? '{}') as {
      stepIndex: number;
      selection: { choices: Record<string, string[]> };
    };
    state.selection.choices['runner'] = ['testng'];
    state.stepIndex = index;
    localStorage.setItem(key, JSON.stringify(state));
  }, { key: STORAGE_KEY, index: STEP_TITLES.indexOf('Test runner') });
  await page.reload();
  await expect(stepHeading(page)).toHaveText('Test runner');

  const testng = page.getByRole('radio', { name: /TestNG/ });
  await expect(testng).toBeChecked();
  const isFocused = (locator: typeof testng) => locator.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 40 && !(await isFocused(testng)); i++) await page.keyboard.press('Tab');
  await expect(testng).toBeFocused();

  // The runner radios are JUnit 5, JUnit 6, TestNG: ArrowUp from TestNG moves to JUnit 6 and selects it.
  const junit6 = page.getByRole('radio', { name: /JUnit 6/ });
  await page.keyboard.press('ArrowUp');
  await expect(testng).not.toBeChecked();
  await expect(junit6).toBeChecked();
  await expect(junit6).toBeFocused();
  await expect(navButton(page, 'Test runner')).toContainText('Complete');

  const next = nextButton(page);
  for (let i = 0; i < 40 && !(await isFocused(next)); i++) await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stepHeading(page)).toHaveText('Test approach');
  await expect(stepHeading(page)).toBeFocused();
});

test('Approach = Cucumber builds a ZIP with features/ that is byte-identical to the CLI output', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Test approach').click();
  await expect(stepHeading(page)).toHaveText('Test approach');
  await expect(page.getByRole('radio', { name: /Classic tests/ })).toBeChecked();
  await chooseOption(page, 'Cucumber');
  await expect(navButton(page, 'Test approach')).toContainText('Complete');

  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(summaryRow(page, 'Cucumber (BDD)')).toContainText('io.cucumber:cucumber-java:8.1.0');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));

  // Entry names are stored uncompressed in the ZIP headers.
  const text = uiBytes.toString('latin1');
  expect(text).toContain('src/test/resources/features/');
  expect(text).toContain('.feature');

  const exported = await exportSelection(page);
  const cliBytes = await cliZip(exported.bytes, 'my-test-framework');
  expect(uiBytes.equals(cliBytes)).toBe(true);
});

test('TestNG with Cucumber shows the deprecation warning on the card and in the Summary, and stays buildable', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Test runner').click();
  await chooseOption(page, 'TestNG');
  await navButton(page, 'Test approach').click();
  await chooseOption(page, 'Cucumber');
  const warning = page.getByRole('img', { name: /^Caveat: .*cucumber-testng module is deprecated for removal/ });
  await expect(warning).toBeVisible();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Cucumber (BDD)').getByRole('img', { name: /cucumber-testng module is deprecated/ })).toBeVisible();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the web step takes several engines; both show in the Summary dependency table', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('checkbox', { name: /Playwright for Java/ })).toBeChecked();
  await page.locator('label.card-label', { hasText: 'Selenium WebDriver 4' }).click();
  await expect(page.getByRole('checkbox', { name: /Selenium WebDriver 4/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Playwright for Java/ })).toBeChecked();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Playwright for Java')).toContainText('com.microsoft.playwright:playwright:');
  await expect(summaryRow(page, 'Selenium WebDriver 4')).toContainText('org.seleniumhq.selenium:selenium-java:');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the Utilities step offers three retry options; with JUnit 6 only Surefire re-run can be ticked, and Pioneer says why', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Utilities').click();
  await expect(stepHeading(page)).toHaveText('Utilities');
  await expect(page.locator('main .step-hint')).toHaveText('Choose any');
  await expect(page.locator('main .cards .card')).toHaveCount(26);
  // Only the groups that have visible options get a heading.
  await expect(page.locator('main h3')).toHaveText(['Code generation', 'Core helpers', 'Waiting and retries', 'Classpath scanning', 'Documents and HTML', 'Cloud storage SDKs', 'Security and tokens', 'Mail, validation, mocks, SSH']);

  const card = (name: string) => page.locator('main .cards .card', { has: page.locator('.card-name', { hasText: name }) });
  // JUnit 6 is the default runner: Pioneer and the TestNG analyzer are not available, with the reason and the way out.
  await expect(page.getByRole('checkbox', { name: /JUnit Pioneer/ })).toBeDisabled();
  await expect(card('JUnit Pioneer')).toContainText('3.0.0-RC1');
  await expect(card('JUnit Pioneer')).toContainText('TestNG is not supported');
  await expect(card('JUnit Pioneer')).toContainText('Surefire re-run of failed tests');
  await expect(page.getByRole('checkbox', { name: /TestNG retry analyzer/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Surefire re-run/ })).toBeEnabled();

  // Ticking Surefire re-run disables the other two retry options as well (one mechanism per project).
  await page.locator('label.card-label', { hasText: 'Surefire re-run' }).click();
  await expect(page.getByRole('checkbox', { name: /Surefire re-run/ })).toBeChecked();
  await expect(card('JUnit Pioneer')).toContainText('one retry mechanism');

  // With JUnit 5 Pioneer is available again.
  await navButton(page, 'Test runner').click();
  await chooseOption(page, 'JUnit 5');
  await navButton(page, 'Utilities').click();
  await page.locator('label.card-label', { hasText: 'Surefire re-run' }).click();
  await expect(page.getByRole('checkbox', { name: /Surefire re-run/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /JUnit Pioneer/ })).toBeEnabled();
});

test('Test management is off by default; Patterns ticks AGENTS.md, and Page Factory needs Selenium', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Test management').click();
  await expect(stepHeading(page)).toHaveText('Test management');
  await expect(page.locator('main .cards .card')).toHaveCount(7);
  await expect(page.getByRole('radio', { name: 'None' })).toBeChecked();
  for (const name of ['Qase', 'Xray', 'Zephyr Scale', 'TestRail', 'Allure TestOps']) {
    await expect(page.getByRole('radio', { name: new RegExp(name) })).not.toBeChecked();
  }
  // Plan 3e2 (R-P2): Azure Test Plans needs Azure Pipelines, which the default selection does not have.
  await expect(page.getByRole('radio', { name: /Azure Test Plans/ })).toBeDisabled();
  await chooseOption(page, 'Qase');
  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Qase')).toContainText('io.qase:qase-junit5-reporter:');

  await navButton(page, 'Patterns & architecture').click();
  await expect(stepHeading(page)).toHaveText('Patterns & architecture');
  await expect(page.getByRole('checkbox', { name: /AGENTS\.md for coding agents/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Object Mother/ })).not.toBeChecked();
  // Plan 3d4 (R-P4): the patterns every project gets are listed read-only, with no inputs.
  const defaults = page.getByRole('region', { name: 'Always included' });
  await expect(defaults.getByRole('listitem')).toHaveCount(12);
  await expect(defaults).toContainText('Page Component');
  await expect(defaults.getByRole('checkbox')).toHaveCount(0);
  // Playwright is the default engine: Page Factory says why it is unavailable.
  await expect(page.getByRole('checkbox', { name: /Page Factory/ })).toBeDisabled();
  await navButton(page, 'Web UI').click();
  await page.locator('label.card-label', { hasText: 'Selenium WebDriver 4' }).click();
  await navButton(page, 'Patterns & architecture').click();
  await expect(page.getByRole('checkbox', { name: /Page Factory/ })).toBeEnabled();
});

test('GitHub is the default host; with GitLab, GitHub Actions and Dependabot say why they do not fit, Jenkins works', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Version control').click();
  await expect(stepHeading(page)).toHaveText('Version control');
  await expect(page.locator('main .cards .card')).toHaveCount(4);
  await expect(page.getByRole('radio', { name: /^GitHub/ })).toBeChecked();

  await navButton(page, 'Code quality').click();
  await expect(stepHeading(page)).toHaveText('Code quality');
  await expect(page.getByRole('checkbox', { name: /Spotless/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Dependabot/ })).toBeEnabled();
  await page.locator('label.card-label', { hasText: 'Checkstyle' }).click();
  await expect(page.getByRole('checkbox', { name: /Checkstyle/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Checkstyle')).toContainText('build plugin');

  await navButton(page, 'Version control').click();
  await chooseOption(page, 'GitLab');
  const card = (name: string) => page.locator('main .cards .card', { has: page.locator('.card-name', { hasText: name }) });
  await navButton(page, 'CI/CD').click();
  await expect(stepHeading(page)).toHaveText('CI/CD');
  // GitHub Actions stays ticked (so it can be unticked) and says why it no longer fits; the Project step blocks the build.
  await expect(page.getByRole('checkbox', { name: /GitHub Actions/ })).toBeChecked();
  await expect(card('GitHub Actions')).toContainText('only for repositories hosted on GitHub');
  await navButton(page, 'Project').click();
  await expect(page.getByRole('region', { name: /^Fix before building/ })).toContainText('GitHub Actions');
  await navButton(page, 'CI/CD').click();
  await page.locator('label.card-label', { hasText: 'GitHub Actions' }).click();
  await expect(page.getByRole('checkbox', { name: /GitHub Actions/ })).toBeDisabled();
  await page.locator('label.card-label', { hasText: 'Jenkins' }).click();
  await expect(page.getByRole('checkbox', { name: /Jenkins/ })).toBeChecked();
  // Plan 3e2 (R-P2): GitLab CI/CD fits GitLab; Azure Pipelines and Bitbucket Pipelines do not.
  await expect(page.getByRole('checkbox', { name: /GitLab CI\/CD/ })).toBeEnabled();
  await expect(page.getByRole('checkbox', { name: /Azure Pipelines/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Bitbucket Pipelines/ })).toBeDisabled();
  await navButton(page, 'Code quality').click();
  await expect(page.getByRole('checkbox', { name: /Dependabot/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Renovate/ })).toBeEnabled();
  await expect(page.getByRole('checkbox', { name: /SonarQube Server/ })).toBeEnabled();

  await navButton(page, 'Project').click();
  await expect(page.getByRole('region', { name: /^Fix before building/ })).toHaveCount(0);
  await expect(buildButton(page)).toBeEnabled();
});

test('the Reports step offers Allure Report 2 and Allure Report 3; Allure Report 3 needs Allure Report 2', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Reports').click();
  await expect(stepHeading(page)).toHaveText('Reports');
  const allure2 = page.getByRole('checkbox', { name: /Allure Report 2/ });
  const allure3 = page.getByRole('checkbox', { name: /Allure Report 3/ });
  await expect(allure2).toBeChecked();
  await expect(allure3).toBeEnabled();
  await expect(allure3).not.toBeChecked();

  await page.locator('label.card-label', { hasText: 'Allure Report 3' }).click();
  await expect(allure3).toBeChecked();

  // Without Allure Report 2 (the adapters) the option is disabled and says why.
  await page.locator('label.card-label', { hasText: 'Allure Report 3' }).click();
  await expect(allure3).not.toBeChecked();
  await page.locator('label.card-label', { hasText: 'Allure Report 2' }).click();
  await expect(allure2).not.toBeChecked();
  await expect(allure3).toBeDisabled();
});

test('ReportPortal shows the JUnit 6 warning, hides its logger appenders, and is disabled with Cucumber', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Reports').click();
  const card = (name: string) => page.locator('main .cards .card', { has: page.locator('.card-name', { hasText: name }) });
  await expect(page.getByRole('checkbox', { name: /ReportPortal/ })).toBeEnabled();
  await expect(page.locator('main .cards .card', { hasText: 'ReportPortal appender' })).toHaveCount(0);

  // JUnit 6 is the default runner: ticking ReportPortal shows the warning on its card.
  await page.locator('label.card-label', { hasText: 'ReportPortal' }).click();
  await expect(page.getByRole('checkbox', { name: /ReportPortal/ })).toBeChecked();
  await expect(card('ReportPortal')).toContainText('JUnit 6 support is not documented by ReportPortal');

  // With Cucumber the option is disabled, and the card names Allure as the alternative.
  await page.locator('label.card-label', { hasText: 'ReportPortal' }).click();
  await navButton(page, 'Test approach').click();
  await chooseOption(page, 'Cucumber');
  await navButton(page, 'Reports').click();
  await expect(page.getByRole('checkbox', { name: /ReportPortal/ })).toBeDisabled();
  await expect(card('ReportPortal')).toContainText('Cucumber');
});

test('ticking Gson on the API step replaces the automatic Jackson 2 row in the Summary', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Jackson 2')).toBeVisible();

  await navButton(page, 'API client').click();
  await page.locator('label.card-label', { hasText: 'Gson' }).click();
  await expect(page.getByRole('checkbox', { name: /Gson/ })).toBeChecked();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Jackson 2')).toHaveCount(0);
  await expect(summaryRow(page, 'Gson')).toContainText('com.google.code.gson:gson:2.15.0');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('ChainTest carries the deprecation warning, is disabled with JUnit 6 and enabled with JUnit 5', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Reports').click();
  const card = (name: string) => page.locator('main .cards .card', { has: page.locator('.card-name', { hasText: name }) });

  // JUnit 6 is the default runner: ChainTest has no JUnit 6 module, so it is disabled and says why.
  await expect(page.getByRole('checkbox', { name: /^ChainTest/ })).toBeDisabled();
  await expect(card('ChainTest')).toContainText('No release or commit since 2025-03-28');
  await expect(card('ChainTest')).toContainText('JUnit 6');

  // With JUnit 5 it can be ticked.
  await navButton(page, 'Test runner').click();
  await chooseOption(page, 'JUnit 5');
  await navButton(page, 'Reports').click();
  await expect(page.getByRole('checkbox', { name: /^ChainTest/ })).toBeEnabled();
});

test('every compatible utility can be ticked together; the Summary lists them and the ZIP pom.xml carries their artifacts', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Utilities').click();
  await expect(stepHeading(page)).toHaveText('Utilities');

  // The JUnit 6 set: one cloud SDK (AWS), one mail library (Angus Mail), one retry mechanism (Surefire re-run).
  // Lombok, Apache Commons Lang3 and Awaitility are ticked by default.
  const chosen = [
    { name: 'Guava', artifact: 'guava' },
    { name: 'Apache Commons IO', artifact: 'commons-io' },
    { name: 'Apache Commons Text', artifact: 'commons-text' },
    { name: 'Mockito', artifact: 'mockito-core' },
    { name: 'jsoup', artifact: 'jsoup' },
    { name: 'Apache PDFBox', artifact: 'pdfbox' },
    { name: 'ClassGraph', artifact: 'classgraph' },
    { name: 'Reflections', artifact: 'reflections' },
    { name: 'Manifold', artifact: 'manifold-ext-rt' },
    { name: 'MapStruct', artifact: 'mapstruct' },
    { name: 'Bouncy Castle', artifact: 'bcprov-jdk18on' },
    { name: 'Nimbus JOSE + JWT', artifact: 'nimbus-jose-jwt' },
    { name: 'JSch', artifact: 'jsch' },
    { name: 'Hibernate Validator', artifact: 'hibernate-validator' },
    { name: 'MinIO Java SDK', artifact: 'minio' },
    { name: 'AWS SDK for Java 2 (S3)', artifact: 's3' },
    { name: 'Angus Mail', artifact: 'angus-mail' },
    { name: 'Surefire re-run', artifact: '' },
  ];
  const cardLabel = (name: string) => page.locator('label.card-label', { has: page.locator('.card-name', { hasText: name }) }).first();
  for (const { name } of chosen) {
    await cardLabel(name).click();
    await expect(page.getByRole('checkbox', { name: startsWith(name) })).toBeChecked();
  }
  await expect(page.getByRole('checkbox', { name: /Lombok/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Awaitility/ })).toBeChecked();
  // The JUnit-only retry options and the other clouds stay unticked (one per project).
  await expect(page.getByRole('checkbox', { name: /Azure SDK/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Google Cloud Storage/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /GreenMail/ })).toBeDisabled();

  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  for (const { name, artifact } of chosen) {
    const row = page.locator('table.summary tr', { has: page.getByRole('rowheader', { name: startsWith(name) }) });
    await expect(row.first(), name).toBeVisible();
    if (artifact !== '') await expect(row.first(), name).toContainText(artifact);
  }
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');

  // Download the ZIP and read the root pom.xml (every pom.xml in the project).
  const zipBytes = await downloadBytes(await download(page, buildButton(page)));
  const pom = zipTexts(zipBytes, 'pom.xml');
  for (const artifactId of ['guava', 'commons-io', 'commons-text', 'commons-lang3', 'awaitility', 'lombok', 'mockito-core', 'jsoup', 'pdfbox', 'classgraph', 'reflections', 'manifold-ext-rt', 'mapstruct', 'bcprov-jdk18on', 'bcpkix-jdk18on', 'nimbus-jose-jwt', 'jsch', 'hibernate-validator', 'minio', 's3', 'angus-mail']) {
    expect(pom, artifactId).toContain(`<artifactId>${artifactId}</artifactId>`);
  }
  expect(pom).toContain('<rerunFailingTestsCount>2</rerunFailingTestsCount>');
  expect(pom).not.toContain('<artifactId>azure-storage-blob</artifactId>');
  expect(pom).not.toContain('<artifactId>google-cloud-storage</artifactId>');
});

test('a starter fills every step with a restorable notice, and its ZIP (with ADRs) is byte-identical to the CLI output', async ({ page }) => {
  await openApp(page);
  const starters = page.getByRole('region', { name: 'Start from a preset' });
  await expect(starters.getByRole('button')).toHaveCount(11);
  await starters.getByRole('button', { name: 'Use API only' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: API only');
  await expect(starters.locator('.starter.is-current')).toContainText('API only');

  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('checkbox', { name: /Playwright/ })).not.toBeChecked();
  // Restoring brings the whole previous state back, the first step included.
  await page.getByRole('button', { name: 'Restore my previous selection' }).click();
  await expect(stepHeading(page)).toHaveText(STEP_TITLES[0]!);
  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('checkbox', { name: /Playwright/ })).toBeChecked();

  await navButton(page, STEP_TITLES[0]!).click();
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use API only' }).click();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'docs/adr/README.md')).toContain('# Architecture decision records');
  expect(zipTexts(uiBytes, '-api.md')).toContain('REST Assured');
});

test('the Mobile step: a device cloud needs a platform, the two clouds exclude each other, and the Summary lists java-client', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Mobile').click();
  await expect(stepHeading(page)).toHaveText('Mobile');
  await expect(page.locator('main .cards .card')).toHaveCount(4);
  await expect(page.locator('main h3')).toHaveText(['Platforms (Appium)', 'Device clouds (capability presets)']);
  for (const name of ['Android', 'iOS']) await expect(page.getByRole('checkbox', { name: new RegExp(`Appium — ${name}`) })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /BrowserStack/ })).toBeDisabled();

  await page.locator('label.card-label', { hasText: 'Appium — Android' }).click();
  await expect(page.getByRole('checkbox', { name: /Appium — Android/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /BrowserStack/ })).toBeEnabled();
  await page.locator('label.card-label', { hasText: 'BrowserStack' }).click();
  await expect(page.getByRole('checkbox', { name: /BrowserStack/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Sauce Labs/ })).toBeDisabled();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Appium — Android (UiAutomator2)')).toContainText('io.appium:java-client:11.1.0');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the Mobile + API starter builds a ZIP that is byte-identical to the CLI output, with the Appium module', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use Mobile + API' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: Mobile + API');
  await navButton(page, 'Mobile').click();
  await expect(page.getByRole('checkbox', { name: /Appium — Android/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'framework-mobile/pom.xml')).toContain('<artifactId>java-client</artifactId>');
  expect(zipTexts(uiBytes, 'MobileSetupSmokeTest.java')).toContain('@Tag("smoke")');
});

test('the Hardware / QAT step: six protocol options, MQTT excludes the AWS SDK, and the Summary lists the HiveMQ client', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Hardware / QAT').click();
  await expect(stepHeading(page)).toHaveText('Hardware / QAT');
  await expect(page.locator('main .cards .card')).toHaveCount(6);
  await expect(page.locator('main h3')).toHaveText(['Device and field protocols', 'Instrument links']);
  await expect(page.getByRole('checkbox', { name: /MQTT \(HiveMQ MQTT Client\)/ })).not.toBeChecked();

  await page.locator('label.card-label', { hasText: 'MQTT (HiveMQ MQTT Client)' }).click();
  await expect(page.getByRole('checkbox', { name: /MQTT \(HiveMQ MQTT Client\)/ })).toBeChecked();
  await navButton(page, 'Utilities').click();
  await expect(page.getByRole('checkbox', { name: /AWS SDK for Java 2/ })).toBeDisabled();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'MQTT (HiveMQ MQTT Client)')).toContainText('com.hivemq:hivemq-mqtt-client:1.4.2');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the Hardware QAT starter builds a ZIP that is byte-identical to the CLI output, with the hardware module and simulators', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use Hardware QAT' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: Hardware QAT');
  await navButton(page, 'Hardware / QAT').click();
  await expect(page.getByRole('checkbox', { name: /SCPI over TCP/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'framework-hardware/pom.xml')).toContain('<artifactId>j2mod</artifactId>');
  expect(zipTexts(uiBytes, 'ModbusSimulatorTest.java')).toContain('@Tag("smoke")');
});

test('the Other protocols step: thirteen options in seven groups, gRPC brings Protobuf and excludes Google Cloud, the Summary lists Kafka', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Other protocols').click();
  await expect(stepHeading(page)).toHaveText('Other protocols');
  await expect(page.locator('main .cards .card')).toHaveCount(13);
  await expect(page.locator('main h3')).toHaveText(['GraphQL', 'gRPC', 'Message formats', 'SOAP', 'WebSocket', 'Message brokers', 'Industry standards']);
  await expect(page.getByRole('checkbox', { name: /gRPC \(grpc-java\)/ })).not.toBeChecked();

  await page.locator('label.card-label', { hasText: 'gRPC (grpc-java)' }).click();
  await page.locator('label.card-label', { hasText: 'Apache Kafka (kafka-clients)' }).click();
  await expect(page.getByRole('checkbox', { name: /gRPC \(grpc-java\)/ })).toBeChecked();
  await navButton(page, 'Utilities').click();
  await expect(page.getByRole('checkbox', { name: /Google Cloud Storage/ })).toBeDisabled();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Apache Kafka (kafka-clients)')).toContainText('org.apache.kafka:kafka-clients:4.4.0');
  await expect(summaryRow(page, 'Protocol Buffers (protobuf-java)')).toBeVisible();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the API and protocols starter builds a ZIP that is byte-identical to the CLI output, with the protocols module and .proto files', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use API and protocols' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: API and protocols');
  await navButton(page, 'Other protocols').click();
  await expect(page.getByRole('checkbox', { name: /SOAP over REST Assured/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'framework-protocols/pom.xml')).toContain('<artifactId>kafka-clients</artifactId>');
  expect(zipTexts(uiBytes, 'greeter.proto')).toContain('service Greeter');
  expect(zipTexts(uiBytes, 'GrpcProtocolTest.java')).toContain('@Tag("smoke")');
});

test('the Non-functional testing step: seven options in five groups, off by default, axe-core follows the web engine, the Summary lists Gatling', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Non-functional testing').click();
  await expect(stepHeading(page)).toHaveText('Non-functional testing');
  await expect(page.locator('main .cards .card')).toHaveCount(7);
  await expect(page.locator('main h3')).toHaveText(['Accessibility', 'Visual comparison', 'Performance', 'Security', 'Resilience']);
  for (const name of ['axe-core for Playwright', 'Own VisualComparator', 'Gatling', 'ZAP', 'OWASP Dependency-Check', 'Toxiproxy']) {
    await expect(page.getByRole('checkbox', { name: new RegExp(name) })).not.toBeChecked();
  }
  // Playwright is the default engine: axe-core for Selenium says why it is unavailable.
  await expect(page.getByRole('checkbox', { name: /axe-core for Selenium/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /axe-core for Playwright/ })).toBeEnabled();

  await page.locator('label.card-label', { hasText: 'axe-core for Playwright' }).click();
  await page.locator('label.card-label', { hasText: 'Gatling' }).click();
  await expect(page.getByRole('checkbox', { name: /axe-core for Playwright/ })).toBeChecked();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Gatling')).toContainText('io.gatling.highcharts:gatling-charts-highcharts:3.16.1');
  await expect(summaryRow(page, 'axe-core for Playwright')).toBeVisible();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the Web with non-functional checks starter builds a ZIP that is byte-identical to the CLI output, with the a11y, visual and perf profiles', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use Web with non-functional checks' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: Web with non-functional checks');
  await navButton(page, 'Non-functional testing').click();
  await expect(page.getByRole('checkbox', { name: /axe-core for Selenium/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  const pom = zipTexts(uiBytes, 'pom.xml');
  for (const profile of ['a11y', 'visual', 'perf']) expect(pom).toContain(`<id>${profile}</id>`);
  expect(pom).toContain('<artifactId>gatling-maven-plugin</artifactId>');
  expect(zipTexts(uiBytes, 'AccessibilityTest.java')).toContain('AccessibilityChecker');
  expect(zipTexts(uiBytes, 'DemoSutSimulation.java')).toContain('extends Simulation');
});

test('the Infrastructure step: fourteen options in five groups, Docker preselected, the grid and the farms need Selenium, one auth provider', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Infrastructure').click();
  await expect(stepHeading(page)).toHaveText('Infrastructure');
  await expect(page.locator('main .cards .card')).toHaveCount(14);
  await expect(page.locator('main h3')).toContainText([
    'Containers', 'Remote browsers', 'Cloud browser farms', 'Authentication (OIDC tokens)', 'Secret store',
  ]);
  const defaults = page.locator('.step-defaults');
  for (const name of ['Local browsers', 'Local Appium', 'WireMock']) await expect(defaults).toContainText(name);
  await expect(page.getByRole('checkbox', { name: /Docker \(Dockerfile/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Podman/ })).toBeDisabled();
  // Playwright is the default engine: the Selenium Grid and the browser farms say why they are unavailable.
  await expect(page.getByRole('checkbox', { name: /Selenium Grid/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /BrowserStack Automate/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Playwright server/ })).toBeEnabled();

  await page.locator('label.card-label', { hasText: 'Playwright server' }).click();
  await page.locator('label.card-label', { hasText: 'Keycloak' }).click();
  await expect(page.getByRole('checkbox', { name: /Keycloak/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Okta/ })).toBeDisabled();

  await navButton(page, 'Project').click();
  await expect(summaryRow(page, 'Playwright server (Docker)')).toContainText('org.testcontainers:testcontainers:2.0.5');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
});

test('the Web with containers and infrastructure starter builds a ZIP that is byte-identical to the CLI output, with Docker files, the grid, Keycloak and Vault', async ({ page }) => {
  await openApp(page);
  await page.getByRole('region', { name: 'Start from a preset' }).getByRole('button', { name: 'Use Web with containers and infrastructure' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: Web with containers and infrastructure');
  await navButton(page, 'Infrastructure').click();
  await expect(page.getByRole('checkbox', { name: /Selenium Grid/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  const compose = zipTexts(uiBytes, 'docker-compose.yml');
  for (const service of ['selenium-hub:', 'keycloak:', 'vault:']) expect(compose).toContain(service);
  expect(zipTexts(uiBytes, 'Dockerfile')).toContain('FROM selenium/standalone-chrome:');
  expect(zipTexts(uiBytes, 'AuthClient.java')).toContain('class AuthClient');
});

test('a domain pre-selects its recommendations with a 💡 badge, adds Domain notes to the README, and Generic withdraws them', async ({ page }) => {
  await openApp(page);
  const domain = page.getByRole('region', { name: 'Domain' });
  const select = domain.getByRole('combobox', { name: 'Domain of the system under test' });
  await expect(select).toHaveValue('');
  await select.selectOption({ label: 'Finance / Banking / FinTech' });
  await expect(page.getByRole('status').first()).toContainText('Domain set: Finance / Banking / FinTech');
  await expect(page.getByRole('status').first()).toContainText('Prowide Core (SWIFT MT)');
  await expect(domain).toContainText('SWIFT');

  await navButton(page, 'Other protocols').click();
  await expect(page.getByRole('checkbox', { name: /Prowide Core \(SWIFT MT\)/ })).toBeChecked();
  await expect(page.getByRole('img', { name: 'Recommended for Finance / Banking / FinTech' })).toHaveCount(1);
  await navButton(page, 'Project').click();
  await expect(page.locator('.summary-domain')).toContainText('Finance / Banking / FinTech');
  await expect(summaryRow(page, 'Prowide Core (SWIFT MT)')).toContainText('com.prowidesoftware:pw-swift-core:SRU2025-10.3.20');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect((exported.selection as { preset?: string }).preset).toBe('finance');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'README.md')).toContain('## Domain notes: Finance / Banking / FinTech');
  expect(zipTexts(uiBytes, 'SwiftProtocolTest.java')).toContain('@Tag("smoke")');

  await navButton(page, STEP_TITLES[0]!).click();
  await select.selectOption({ value: '' });
  await expect(page.getByRole('status').first()).toContainText('Generic: no domain.');
  await navButton(page, 'Other protocols').click();
  await expect(page.getByRole('checkbox', { name: /Prowide Core \(SWIFT MT\)/ })).not.toBeChecked();
  await expect(page.getByRole('img', { name: /^Recommended for/ })).toHaveCount(0);
});

test('the Media / Streaming domain (plan 3m) pre-selects Streaming manifests and builds a ZIP that is byte-identical to the CLI output', async ({ page }) => {
  await openApp(page);
  const domain = page.getByRole('region', { name: 'Domain' });
  await domain.getByRole('combobox', { name: 'Domain of the system under test' }).selectOption({ label: 'Media / Streaming' });
  await expect(page.getByRole('status').first()).toContainText('Domain set: Media / Streaming');
  await expect(page.getByRole('status').first()).toContainText('Streaming manifests (HLS, DASH)');
  await expect(domain).toContainText('Widevine');

  await navButton(page, 'Other protocols').click();
  await expect(page.getByRole('checkbox', { name: /Streaming manifests \(HLS, DASH\)/ })).toBeChecked();
  await expect(page.getByRole('img', { name: 'Recommended for Media / Streaming' })).toHaveCount(1);
  await navButton(page, 'Project').click();
  await expect(page.locator('.summary-domain')).toContainText('Media / Streaming');
  await expect(summaryRow(page, 'Streaming manifests (HLS, DASH)')).toContainText('io.lindstrom:m3u8-parser:0.30');
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect((exported.selection as { preset?: string }).preset).toBe('media');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'README.md')).toContain('## Domain notes: Media / Streaming');
  expect(zipTexts(uiBytes, 'StreamingProtocolTest.java')).toContain('@Tag("smoke")');
  expect(zipTexts(uiBytes, 'multivariant.m3u8')).toContain('#EXTM3U');
});

test('Compare options opens a table of the step options and closes it again', async ({ page }) => {  await openApp(page);
  await navButton(page, 'Web UI').click();
  const toggle = page.getByRole('button', { name: 'Compare options' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const table = page.getByRole('table', { name: 'Options of the step Web UI' });
  await expect(table.getByRole('rowheader', { name: 'Playwright for Java', exact: true })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Selenium WebDriver 4', exact: true })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'Built-in auto-waiting' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /^GitHub \(as of \d{4}-\d{2}-\d{2}\)$/ })).toBeVisible();
  const playwright = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Playwright for Java', exact: true }) });
  await expect(playwright).toContainText(/[\d,]+ stars/);
  await expect(playwright.getByRole('link', { name: /^Source Playwright for Java, Built-in auto-waiting/ })).toHaveAttribute('href', /^https:\/\//);
  await toggle.click();
  await expect(table).toBeHidden();
});

test('the Project step shows the complexity and the catalog freshness; old facts get a freshness badge', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Project').click();
  await expect(page.getByRole('region', { name: 'Complexity' })).toContainText(/Complexity: (Lean|Moderate|Heavy) \(score \d+/);
  await expect(page.getByRole('region', { name: 'Complexity' })).toContainText(/Approximate build time: about \d+ s/);
  await expect(page.getByRole('region', { name: 'Catalog' })).toContainText('Every chosen option was verified in the last 90 days.');

  // A year later every fact is past the 90-day cadence.
  await page.clock.setFixedTime(new Date(Date.now() + 365 * 86_400_000));
  await page.reload();
  await expect(page.getByRole('region', { name: 'Catalog' })).toContainText('of the chosen options were verified more than 90 days ago');
  await navButton(page, STEP_TITLES[0]!).click();
  await expect(page.getByRole('img', { name: /^Check freshness: verified on \d{4}-\d{2}-\d{2}, \d+ days ago$/ }).first()).toBeVisible();
});

test("the Catalog panel tells what's new, and importing an older export says how many catalog releases came since", async ({ page }) => {
  await openApp(page);
  const exported = await exportSelection(page);
  await navButton(page, 'Project').click();
  const catalog = page.getByRole('region', { name: 'Catalog' });
  const whatsNew = catalog.getByText(/^What's new in catalog \d+(\.\d+)+ \(\d{4}-\d{2}-\d{2}\)$/);
  await whatsNew.click();
  await expect(catalog.locator('details')).toHaveAttribute('open', '');
  await expect(catalog.locator('details')).toContainText(/New options|Changed options|No options, steps or presets changed in this release\./);

  const older = { ...(JSON.parse(exported.bytes.toString('utf8')) as object), catalogVersion: '2026.12.19' };
  await page.locator('input[type="file"]').setInputFiles({
    name: 'older.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(older)),
  });
  await expect(page.getByRole('status').filter({ hasText: 'The selection was imported.' })).toContainText(
    /The file was made with catalog 2026\.12\.19; this is catalog \d+(\.\d+)+, \d+ release\(s\) later\./,
  );
});

test('learning mode explains each step and opens the option details, survives a reload, and the Tutorial step adds TUTORIAL.md byte-identical to the CLI', async ({ page }) => {
  await openApp(page);
  const learning = page.getByRole('button', { name: 'Learning mode' });
  await expect(learning).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.step-learn')).toHaveCount(0);
  await learning.click();
  await expect(learning).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.step-learn')).toContainText('What is this step for: The tests are Java code');
  const details = page.locator('details.card-details');
  expect(await details.count()).toBeGreaterThan(0);
  for (const d of await details.all()) await expect(d).toHaveAttribute('open', '');

  await page.reload();
  await expect(learning).toHaveAttribute('aria-pressed', 'true');
  await navButton(page, 'Tutorial').click();
  await expect(stepHeading(page)).toHaveText('Tutorial');
  await expect(page.locator('.step-learn')).toContainText('A tutorial adds TUTORIAL.md to the project');
  await chooseOption(page, 'Tutorial in English');
  await navButton(page, 'Project').click();
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  expect(zipTexts(uiBytes, 'TUTORIAL.md')).toContain('./mvnw');
  expect(zipTexts(uiBytes, 'README.md')).toContain('TUTORIAL.md');

  await learning.click();
  await expect(page.locator('details.card-details[open]')).toHaveCount(0);
});

test('the Build tool step: Maven by default; Gradle keeps every option (plan 6b) and builds a ZIP with the Gradle Wrapper, byte-identical to the CLI', async ({ page }) => {
  await openApp(page);
  await navButton(page, 'Build tool').click();
  await expect(stepHeading(page)).toHaveText('Build tool');
  await expect(page.locator('main')).toContainText('Maven Wrapper (pom.xml, mvnw)');
  await expect(page.getByRole('radio', { name: /Gradle \(Kotlin DSL\)/ })).not.toBeChecked();

  // Gatling, ticked with Maven, stays ticked and enabled when Gradle is chosen; the Gradle build applies its plugin.
  await navButton(page, 'Non-functional testing').click();
  await page.locator('label.card-label', { hasText: 'Gatling' }).click();
  await expect(page.getByRole('checkbox', { name: /Gatling/ })).toBeChecked();
  await navButton(page, 'Build tool').click();
  await chooseOption(page, 'Gradle');
  await navButton(page, 'Non-functional testing').click();
  await expect(page.getByRole('checkbox', { name: /Gatling/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Gatling/ })).toBeEnabled();
  await navButton(page, 'Code quality').click();
  await expect(page.getByRole('checkbox', { name: /SonarQube Server/ })).toBeEnabled();
  await expect(page.getByRole('checkbox', { name: /Spotless/ })).toBeChecked();
  // Plan 6c: with Gradle the cards describe the Gradle setup.
  await expect(page.locator('main')).toContainText('Adds the SonarScanner for Gradle to the build');
  await expect(page.locator('main')).not.toContainText('SonarScanner for Maven');

  await navButton(page, 'Project').click();
  await expect(page.getByRole('region', { name: /^Fix before building/ })).toHaveCount(0);
  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
  const names = uiBytes.toString('latin1');
  for (const path of ['gradlew', 'gradlew.bat', 'gradle/wrapper/gradle-wrapper.jar', 'settings.gradle.kts', 'gradle/libs.versions.toml']) {
    expect(names).toContain(`my-test-framework/${path}`);
  }
  expect(names).not.toContain('pom.xml');
  expect(zipTexts(uiBytes, 'README.md')).toContain('./gradlew test -Psmoke -Denv=dev');
  expect(zipTexts(uiBytes, 'gradle/libs.versions.toml')).toContain('io.gatling.gradle');
});
