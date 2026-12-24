import lzString from 'lz-string';
import { expect, test } from '@playwright/test';
import { buildButton, download, downloadBytes, exportSelection, navButton, nextToProject, openApp } from './helpers.ts';

// lz-string is CommonJS: Node (the test runner) gives it as the default export only.
const { decompressFromEncodedURIComponent } = lzString;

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

  // Plan y4a: what stays in this browser (three localStorage entries, nothing else), and what leaves it on request (the
  // link and the export): the selection only, without the visited steps and the learning-mode preference.
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['fb.languages.v1', 'fb.learning.v1', 'fb.state.v1']);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);
  const saved = await page.evaluate(() => localStorage.getItem('fb.state.v1'));
  expect((JSON.parse(saved!) as { visited: string[] }).visited).toContain('project');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const shared = JSON.parse(decompressFromEncodedURIComponent(link.slice(link.indexOf('#cfg=') + '#cfg='.length))) as object;
  expect(Object.keys(shared).sort()).toEqual(['choices', 'project', 'structure']);
  expect(shared).toEqual(exported.selection);
  const envelope = JSON.parse(exported.bytes.toString('utf8')) as object;
  expect(Object.keys(envelope).sort()).toEqual(['catalogVersion', 'format', 'formatVersion', 'selection']);
  for (const text of [JSON.stringify(shared), exported.bytes.toString('utf8')]) expect(text).not.toMatch(/visited|"learning"|fb\.learning/);

  const local = (url: string) => url.startsWith('data:') || url.startsWith('blob:');
  const network = requests.filter((url) => !local(url));
  // The app itself, its script and style chunks, and the lazily loaded generator chunk.
  expect(network.length).toBeGreaterThan(2);
  expect(network.filter((url) => new URL(url).origin !== appOrigin)).toEqual([]);
  // Explicitly allowed: the downloads are blob: URLs created in the page.
  expect(requests.filter(local).every((url) => url.startsWith(`blob:${appOrigin}/`) || url.startsWith('data:'))).toBe(true);
});

/** Plan z2a: the replaced selection is one more localStorage entry while it can be brought back, and never leaves the browser. */
test('the undo record stays in this browser: a fourth key only while it exists, nothing of it in links, exports, ZIPs or requests', async ({ page, context, baseURL }) => {
  const appOrigin = new URL(baseURL ?? '').origin;
  const requests: string[] = [];
  page.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
  const keys = () => page.evaluate(() => Object.keys(localStorage).sort());
  const threeKeys = ['fb.languages.v1', 'fb.learning.v1', 'fb.state.v1'];

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await navButton(page, 'Project').click();
  const imported = (await exportSelection(page)).bytes;
  const projectName = page.getByLabel('Project name', { exact: true });
  await projectName.fill('Replaced Secret');
  expect(await keys()).toEqual(threeKeys);
  await page.locator('input[type="file"]').setInputFiles({ name: 'selection.json', mimeType: 'application/json', buffer: imported });
  await expect(projectName).toHaveValue('My Test Framework');
  const bringBack = page.getByRole('button', { name: 'Bring back the replaced selection' });
  await expect(bringBack).toBeVisible();
  expect(await keys()).toEqual([...threeKeys, 'fb.undo.v1']);
  expect(await page.evaluate(() => localStorage.getItem('fb.undo.v1'))).toContain('Replaced Secret');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);

  // Everything that leaves on request is the same as without the record.
  expect((await exportSelection(page)).bytes.equals(imported)).toBe(true);
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The link to this selection was copied.' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const shared = JSON.parse(decompressFromEncodedURIComponent(link.slice(link.indexOf('#cfg=') + '#cfg='.length))) as unknown;
  expect(shared).toEqual((JSON.parse(imported.toString('utf8')) as { selection: unknown }).selection);
  const zipWith = await downloadBytes(await download(page, buildButton(page)));
  await page.getByRole('button', { name: 'Discard the replaced selection' }).click();
  await expect(bringBack).toHaveCount(0);
  expect(await keys()).toEqual(threeKeys);
  const zipWithout = await downloadBytes(await download(page, buildButton(page)));
  expect(zipWith.equals(zipWithout)).toBe(true);
  expect(requests.filter((r) => !/^(data|blob):/.test(r) && !r.startsWith(`${appOrigin}/`))).toEqual([]);
  expect(requests.filter((r) => /Replaced|fb\.undo/.test(r))).toEqual([]);
});
