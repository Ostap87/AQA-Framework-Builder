import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Plan 9a (R-P14) stopped `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` for Python. Plan 9i lifted it:
 * freshness, status and metrics check the Python catalog on PyPI (N3) and `fb upgrade` upgrades Python projects (N5),
 * so only `catalogLanguageOf` is left: freshness, status and metrics pick the package registry by it.
 */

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