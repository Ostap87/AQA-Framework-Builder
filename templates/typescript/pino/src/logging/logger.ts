import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import pino from 'pino';
import type { Logger } from 'pino';
import { env } from '../config/env.ts';

// Every log line is JSON, written to the console and to test-results/logs/<process>.log (one file per Playwright worker
// process; Playwright empties test-results/ at the start of a run). LOG_LEVEL sets the level (default info).
const logDir = resolve(import.meta.dirname, '..', '..', 'test-results', 'logs');
mkdirSync(logDir, { recursive: true });

/** The project's root logger; use `logger.child({ ... })` to add fields such as the component or the test. */
export const logger: Logger = pino(
  { level: env.logLevel, base: { env: env.name } },
  pino.multistream([
    // The streams take every level; the logger's level (LOG_LEVEL) decides what is written.
    { level: 'trace', stream: process.stdout },
    { level: 'trace', stream: pino.destination({ dest: resolve(logDir, `${process.pid}.log`), sync: true }) },
  ]),
);

/** A logger whose every line carries `component` (a page object or API client name). */
export function componentLogger(component: string): Logger {
  return logger.child({ component });
}
