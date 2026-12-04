import { expect, test } from '@playwright/test';
import { buildButton, download, exportSelection, nextToProject, openApp } from './helpers.ts';

/**
 * D2: the app runs entirely in the browser. Every request made during a full session must go to the
 * origin that serves the app; in-page `data:` and `blob:` URLs (the downloads) never leave the browser.
 */
test('a full session makes no request outside the app origin', async ({ page, context, baseURL }) => {
  const appOrigin = new URL(baseURL ?? '').origin;
  const requests: string[] = [];
  // Every request the app's page makes. (Recorded on the page, not the context: Edge loads its own
  // edge://downloads-hub UI into the context when a download starts, which is browser chrome, not the app.)
  page.on('request', (request) => requests.push(request.url()));

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await nextToProject(page);
  await expect(page.locator('.file-tree')).toBeVisible();
  await page.getByLabel('Project name', { exact: true }).fill('Privacy Check');
  await page.getByRole('button', { name: /Українська/ }).click();
  await page.getByRole('button', { name: /English/ }).click();

  const zip = await download(page, buildButton(page));
  expect(zip.suggestedFilename()).toBe('privacy-check.zip');
  expect(zip.url()).toMatch(/^blob:/);
  const exported = await exportSelection(page);
  expect(exported.fileName).toBe('privacy-check-selection.json');
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The link to this selection was copied.' })).toBeVisible();

  const local = (url: string) => url.startsWith('data:') || url.startsWith('blob:');
  const network = requests.filter((url) => !local(url));
  // The app itself, its script and style chunks, and the lazily loaded generator chunk.
  expect(network.length).toBeGreaterThan(2);
  expect(network.filter((url) => new URL(url).origin !== appOrigin)).toEqual([]);
  // Explicitly allowed: the downloads are blob: URLs created in the page.
  expect(requests.filter(local).every((url) => url.startsWith(`blob:${appOrigin}/`) || url.startsWith('data:'))).toBe(true);
});
