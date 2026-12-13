/** Text/binary detection and line-ending handling for upgrades. Pure: no Node.js APIs. */

export type Content = string | Uint8Array;

export interface TextStyle {
  bom: boolean;
  eol: '\n' | '\r\n';
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();

/** The content as text, or null when it is binary (not valid UTF-8, or containing a NUL character). */
export function decodeText(content: Content): string | null {
  let text: string;
  if (typeof content === 'string') text = content;
  else {
    try {
      text = decoder.decode(content);
    } catch {
      return null;
    }
  }
  return text.includes('\u0000') ? null : text;
}

export function toBytes(content: Content): Uint8Array {
  return typeof content === 'string' ? encoder.encode(content) : content;
}

/** Text without a BOM and with every CRLF or lone CR turned into LF. */
export function normalizeText(text: string): string {
  return (text.startsWith('\uFEFF') ? text.slice(1) : text).replace(/\r\n?/g, '\n');
}

/** The BOM and the dominant line ending of a text (LF when there are no line breaks or as many LF as CRLF). */
export function textStyle(text: string): TextStyle {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  return { bom: text.startsWith('\uFEFF'), eol: crlf > lf ? '\r\n' : '\n' };
}

/** Normalised (LF, no BOM) text written in a style. */
export function applyStyle(normalized: string, style: TextStyle): string {
  const body = style.eol === '\r\n' ? normalized.replace(/\n/g, '\r\n') : normalized;
  return style.bom ? `\uFEFF${body}` : body;
}

function sameBytes(x: Uint8Array, y: Uint8Array): boolean {
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** Whether two contents are the same file: equal text apart from line endings and BOM, or equal bytes. */
export function equivalent(x: Content, y: Content): boolean {
  const tx = decodeText(x);
  const ty = decodeText(y);
  if (tx !== null && ty !== null) return normalizeText(tx) === normalizeText(ty);
  if (tx !== null || ty !== null) return false;
  return sameBytes(toBytes(x), toBytes(y));
}
