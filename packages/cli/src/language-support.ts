import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Languages that `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` do not support yet (plan 9a, R-P14). */
const UNSUPPORTED: Record<string, string> = { python: 'Python' };

/**
 * These commands know Maven Central, npm and the Java and TypeScript generators only: with a Python catalog they
 * would check nothing, and a Python project would be upgraded without its uv.lock, yet both exited 0.
 */
export function rejectUnsupportedLanguage(command: string, language: string, subject: string, hint: string): void {
  const name = UNSUPPORTED[language];
  if (name === undefined) return;
  throw new Error(`fb ${command} does not support ${name} ${subject} yet (plan 9a, R-P14): ${hint}`);
}

/** The `language` of `catalog.json` in `dir`; without the file or the field the catalog is Java. */
export async function catalogLanguageOf(dir: string): Promise<string> {
  let text: string;
  try {
    text = await readFile(join(dir, 'catalog.json'), 'utf8');
  } catch {
    return 'java';
  }
  const language = (JSON.parse(text) as { language?: unknown }).language;
  return typeof language === 'string' ? language : 'java';
}