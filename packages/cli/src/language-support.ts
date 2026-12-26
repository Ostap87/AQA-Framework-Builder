import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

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