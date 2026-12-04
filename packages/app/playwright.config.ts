import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/** GitHub Pages serves the app below the repository name; the E2E run uses the same base. */
const BASE_PATH = '/AQA-Framework-Builder/';
const PORT = 4173;
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

// Locally (Windows) the installed Microsoft Edge is used: PW_CHANNEL=msedge. CI leaves it unset and
// uses the Chromium that `npx playwright install` downloads there.
const channel = process.env['PW_CHANNEL'];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(channel !== undefined && channel !== '' ? { channel } : {}) },
    },
  ],
  webServer: {
    command: `npm run app:build && npm run app:preview -- --port ${PORT} --strictPort`,
    cwd: repoRoot,
    env: { FB_BASE: BASE_PATH },
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
  },
});
