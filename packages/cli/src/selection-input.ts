import { readFile } from 'node:fs/promises';
import { parseSelectionDocument, selectionShapeProblems } from '@fb/engine';
import type { Selection } from '@fb/engine';

/** A selection that can be read but not generated: `run` prints the message and exits with 2. */
export class InvalidSelectionError extends Error {}

const ADVICE = 'Correct the file, or export the selection from the wizard again.';

function parseError(text: string): string | undefined {
  try {
    JSON.parse(text);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

/** Where `JSON.parse` stopped in `text`, as a sentence; the end of the text when it was cut off. */
function jsonErrorPlace(text: string): string {
  const message = parseError(text);
  if (message === undefined) return '';
  const given = /at position (\d+)/.exec(message)?.[1];
  let position = given === undefined ? text.length : Number(given);
  if (given === undefined && message.startsWith('Unexpected token')) {
    // Node names this token without its place: it ends the shortest beginning of the text that fails the same way.
    let low = 0;
    while (low < position) {
      const middle = (low + position) >> 1;
      if (parseError(text.slice(0, middle + 1))?.startsWith('Unexpected token')) position = middle;
      else low = middle + 1;
    }
  }
  const lines = text.slice(0, position).split('\n');
  return ` The error is at line ${lines.length}, column ${lines.at(-1)!.length + 1}.`;
}

/** Throws an `InvalidSelectionError` that lists every field of `selection` with a wrong JSON type. */
export function checkSelectionShape(selection: Selection, where: string, language?: string): void {
  const problems = selectionShapeProblems(selection, language);
  if (problems.length === 0) return;
  throw new InvalidSelectionError([`${where} has wrong fields:`, ...problems.map((p) => `  - ${p.en}`), ADVICE].join('\n'));
}

/**
 * The selection in the file `path`, read as the wizard's import does (export envelope, bare selection or
 * framework-builder.json; BOM ignored). `language` is the one of `--language`, when given. Errors name the file, what is wrong with it and what to do.
 */
export async function readSelectionFile(path: string, language?: string): Promise<Selection> {
  const where = `Selection file "${path}"`;
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') throw new Error(`${where} does not exist. Check the path given to --selection.`);
    if (code === 'EISDIR') throw new Error(`${where} is a folder. Give the path of the JSON file in it.`);
    throw new Error(`${where} cannot be read: ${(error as Error).message}`);
  }
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    throw new Error(`${where}: The file is saved as UTF-16 (Windows PowerShell 5.1 does so with ">"). Save it as UTF-8.`);
  }
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  if (text.trim() === '') throw new Error(`${where}: The file is empty. ${ADVICE}`);
  const parsed = parseSelectionDocument(text);
  if (!parsed.ok) {
    const place = parsed.code === 'INVALID_JSON' ? jsonErrorPlace(text) : '';
    throw new Error(`${where}: ${parsed.error.en}${place} ${ADVICE}`);
  }
  checkSelectionShape(parsed.selection, where, language);
  return parsed.selection;
}
