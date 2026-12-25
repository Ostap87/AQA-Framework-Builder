import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import type { Download, Locator, Page } from '@playwright/test';
import { STALE_AFTER_DAYS } from '@fb/engine';
import type { Language } from '@fb/engine';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');
const CLI = join(REPO_ROOT, 'packages', 'cli', 'src', 'main.ts');

/**
 * Catalog step titles (`en`) of a language in wizard order, read from catalog/<language>/steps/*.yaml (sorted by
 * `order`), so that adding or renumbering a step needs no change here. The Project step comes after them.
 */
export function stepTitles(language: Language): readonly string[] {
  const dir = join(REPO_ROOT, 'catalog', language, 'steps');
  return readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => parse(readFileSync(join(dir, file), 'utf8')) as { order: number; title: { en: string } })
    .sort((a, b) => a.order - b.order)
    .map((step) => step.title.en);
}

/** The Java steps (the default language). */
export const STEP_TITLES: readonly string[] = stepTitles('java');
/** The TypeScript steps (plan 7a). */
export const TS_STEP_TITLES: readonly string[] = stepTitles('typescript');
/** The Python steps (plan 9a). */
export const PY_STEP_TITLES: readonly string[] = stepTitles('python');
/** The C# steps (plan 10a). */
export const CS_STEP_TITLES: readonly string[] = stepTitles('csharp');

/** The top-level `verifiedAt` (`YYYY-MM-DD`) of every option of the Java catalog (the default language), sorted. */
const JAVA_VERIFIED_AT: readonly string[] = readdirSync(join(REPO_ROOT, 'catalog', 'java', 'options'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.yaml'))
  .map((file) => (parse(readFileSync(join(REPO_ROOT, 'catalog', 'java', 'options', file), 'utf8')) as { verifiedAt: string }).verifiedAt)
  .sort();

/** Noon, local time, `days` after the calendar day `day`: the wizard dates its freshness badges with the local date. */
function localNoon(day: string, days: number): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date + days, 12);
}

/**
 * Clocks for `page.clock.setFixedTime`, derived from the catalog so that the freshness tests do not depend on the day they run (Z3-11):
 * the last day on which the oldest Java fact is still fresh, and the first day on which every Java fact is stale.
 */
export const FRESH_CATALOG_CLOCK: Date = localNoon(JAVA_VERIFIED_AT[0]!, STALE_AFTER_DAYS);
export const STALE_CATALOG_CLOCK: Date = localNoon(JAVA_VERIFIED_AT[JAVA_VERIFIED_AT.length - 1]!, STALE_AFTER_DAYS + 1);

/** The heading of the current step (focusable, tabindex -1); the first step also has the starters heading. */
export const stepHeading = (page: Page): Locator => page.locator('main h2[tabindex="-1"]');
export const nextButton = (page: Page): Locator => page.getByRole('button', { name: 'Next', exact: true });
export const buildButton = (page: Page): Locator => page.getByRole('button', { name: 'Download project (.zip)', exact: true });
/** The button of a programming language in the header's picker: "<name> <count> options". */
export const languageButton = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: 'Programming language' }).getByRole('button', { name: new RegExp(`^${name} \\d+ options$`) });
/** Chooses a programming language that needs no confirmation, and waits: its catalog may have to load first. */
export async function switchTo(page: Page, name: string): Promise<void> {
  await languageButton(page, name).click();
  await expect(languageButton(page, name)).toHaveAttribute('aria-pressed', 'true');
}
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
export async function nextToProject(page: Page, titles: readonly string[] = STEP_TITLES): Promise<void> {
  for (const title of titles.slice(1)) {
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

/** The ZIP the CLI writes for the selection file `fileBytes` (passed on unchanged), in a fresh temporary directory. */
export async function cliZip(fileBytes: Buffer, artifactId: string): Promise<Buffer> {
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
export function zipTexts(zip: Buffer, suffix: string): string {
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
