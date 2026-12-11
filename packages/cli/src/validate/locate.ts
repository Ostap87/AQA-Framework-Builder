import { isMap, isScalar, isSeq, LineCounter, parseDocument } from 'yaml';
import type { Document } from 'yaml';

/** A 1-based position in a file. */
export interface Position {
  line: number;
  col: number;
}

/** A catalog, schema or combo file parsed with positions; `error` is its first syntax error. */
export interface ParsedFile {
  text: string;
  doc: Document;
  lines: LineCounter;
  data: unknown;
  error?: { message: string } & Position;
}

type Ranged = { range?: [number, number, number] | null } | null | undefined;

/**
 * Parses YAML, or JSON when `json` (the loaders read those with `JSON.parse`, which is stricter than YAML), keeping the
 * document so that JSON pointers can be turned into lines.
 */
export function parseFile(text: string, json: boolean): ParsedFile {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines });
  const parsed: ParsedFile = { text, doc, lines, data: undefined };
  const yamlError = doc.errors[0];
  if (json) {
    try {
      parsed.data = JSON.parse(text);
    } catch (error) {
      const message = (error as Error).message;
      const at = /\(line (\d+) column (\d+)\)/.exec(message);
      const offset = /at position (\d+)/.exec(message);
      const position = at
        ? { line: Number(at[1]), col: Number(at[2]) }
        : offset
          ? lines.linePos(Number(offset[1]))
          : yamlError
            ? lines.linePos(yamlError.pos[0])
            : { line: 1, col: 1 };
      parsed.error = { message: message.replace(/ in JSON at position \d+.*$/, ''), ...position };
    }
  } else if (yamlError) {
    const message = yamlError.message.replace(/ at line \d+, column \d+:[\s\S]*$/, '').split('\n')[0]!;
    parsed.error = { message, ...lines.linePos(yamlError.pos[0]) };
  } else {
    parsed.data = doc.toJS();
  }
  return parsed;
}

function unescape(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

/**
 * The position of the value a JSON pointer names: the key of a mapping entry, the start of a sequence item; when part
 * of the path does not exist (a missing required field), the deepest part that does.
 */
export function locate(file: ParsedFile, pointer: string): Position {
  let node: unknown = file.doc.contents;
  let offset = (node as Ranged)?.range?.[0] ?? 0;
  const segments = pointer === '' ? [] : pointer.slice(1).split('/').map(unescape);
  for (const segment of segments) {
    if (isMap(node)) {
      const pair = node.items.find((p) => isScalar(p.key) && String(p.key.value) === segment);
      if (pair === undefined) break;
      offset = (pair.key as Ranged)?.range?.[0] ?? offset;
      node = pair.value;
    } else if (isSeq(node)) {
      const item = /^\d+$/.test(segment) ? node.items[Number(segment)] : undefined;
      if (item === undefined) break;
      offset = (item as Ranged)?.range?.[0] ?? offset;
      node = item;
    } else {
      break;
    }
  }
  return file.lines.linePos(offset);
}
