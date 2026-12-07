import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import type { Download, Locator, Page } from '@playwright/test';

const STEPS_DIR = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java', 'steps');

/**
 * Catalog step titles (`en`) in wizard order, read from catalog/java/steps/*.yaml (sorted by `order`),
 * so that adding or renumbering a step needs no change here. The Project step comes after them.
 */
export const STEP_TITLES: readonly string[] = readdirSync(STEPS_DIR)
  .filter((file) => file.endsWith('.yaml'))
  .map((file) => parse(readFileSync(join(STEPS_DIR, file), 'utf8')) as { order: number; title: { en: string } })
  .sort((a, b) => a.order - b.order)
  .map((step) => step.title.en);

/** The heading of the current step (focusable, tabindex -1); the first step also has the starters heading. */
export const stepHeading = (page: Page): Locator => page.locator('main h2[tabindex="-1"]');
export const nextButton = (page: Page): Locator => page.getByRole('button', { name: 'Next', exact: true });
export const buildButton = (page: Page): Locator => page.getByRole('button', { name: 'Build', exact: true });
export const stepNav = (page: Page, name = 'Wizard steps'): Locator => page.getByRole('navigation', { name });

/** The step-nav button of a step; its name also carries the status text, so match the title at the start. */
export const navButton = (page: Page, title: string, navName?: string): Locator =>
  stepNav(page, navName).getByRole('button', { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(\\s|$)`) });

/**
 * Opens the app on a fresh profile (each test has its own browser context). The step count is checked so
 * that the loops over `STEP_TITLES` (e.g. the a11y scan) cover every step the wizard shows.
 */
export async function openApp(page: Page): Promise<void> {
  await page.goto('./');
  await expect(stepHeading(page)).toHaveText(STEP_TITLES[0]!);
  // The UI lists exactly the catalog steps, in the catalog order, then Project.
  await expect(stepNav(page).locator('ol > li .step-title')).toHaveText([...STEP_TITLES, 'Project']);
}

/** Walks from the first step to the Project step with Next, checking each heading on the way. */
export async function nextToProject(page: Page): Promise<void> {
  for (const title of STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
}

/** Clicks `trigger` and returns the download it starts. */
export async function download(page: Page, trigger: Locator): Promise<Download> {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  return file;
}

export async function downloadBytes(file: Download): Promise<Buffer> {
  return readFile(await file.path());
}

/** An exported `<artifactId>-selection.json`: the file as downloaded, and the selection inside its envelope. */
export async function exportSelection(page: Page): Promise<{ bytes: Buffer; selection: unknown; fileName: string }> {
  const file = await download(page, page.getByRole('button', { name: 'Export', exact: true }));
  const bytes = await downloadBytes(file);
  const envelope = JSON.parse(bytes.toString('utf8')) as { selection: unknown };
  return { bytes, selection: envelope.selection, fileName: file.suggestedFilename() };
}
