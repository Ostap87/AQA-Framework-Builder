import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Plan 9a (R-P14) stopped `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` for Python. Plan 9i lifted it:
 * freshness, status and metrics check the Python catalog on PyPI (N3) and `fb upgrade` upgrades Python projects (N5);
 * freshness, status and metrics pick the package registry by `catalogLanguageOf`. Plan 10a stops the four commands
 * for C# the same way until plan 10i teaches them NuGet.
 */

/** Languages that `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` do not support yet (plan 10a). */
const UNSUPPORTED: Record<string, string> = { csharp: 'C#' };

/**
 * These commands know Maven Central, npm and PyPI only: with a C# catalog they would check its packages on npm, and a
 * C# project would be upgraded without its Directory.Packages.props, so they stop with an error instead.
 */
export function rejectUnsupportedLanguage(command: string, language: string, subject: string, hint: string): void {
  const name = UNSUPPORTED[language];
  if (name === undefined) return;
  throw new Error(`fb ${command} does not support ${name} ${subject} yet (plan 10a; NuGet support comes in plan 10i): ${hint}`);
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