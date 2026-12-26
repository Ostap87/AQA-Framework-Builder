/**
 * Reads single files of a NuGet package (a ZIP archive) in memory (plan 10i): nothing is extracted to disk, so an entry
 * name can never name a file outside; the sizes the archive claims are never trusted.
 */
import { crc32, inflateRawSync } from 'node:zlib';

/** The most entries read from one archive. */
const MAX_ENTRIES = 50_000;
/** The largest file read from an archive: a licence text. */
export const MAX_ENTRY_BYTES = 2 * 1024 * 1024;

export interface NupkgReader {
  /** The text (UTF-8) of the entry `path` (forward or back slashes, exact case); undefined when missing. */
  readText(path: string): string | undefined;
  /** The files under `runtimes/<rid>/native/`, sorted. */
  nativeFiles(): string[];
}

interface Entry {
  method: number;
  flags: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
}

/** Percent-encoded entry names (`my%20licence.txt`), as NuGet writes them. */
function entryName(raw: string): string {
  const name = raw.replace(/\\/g, '/');
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** Opens a package; throws when it is no plain ZIP archive (ZIP64, truncated, two entries of one name). */
export function openNupkg(bytes: Uint8Array): NupkgReader {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bad = (why: string): Error => new Error(`the package archive cannot be read: ${why}`);
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw bad('no end of central directory');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw bad('ZIP64');
  if (count > MAX_ENTRIES) throw bad(`${count} entries`);
  const entries = new Map<string, Entry>();
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || buffer.readUInt32LE(at) !== 0x02014b50) throw bad('a broken central directory');
    const [nameLength, extraLength, commentLength] = [buffer.readUInt16LE(at + 28), buffer.readUInt16LE(at + 30), buffer.readUInt16LE(at + 32)];
    if (at + 46 + nameLength > end) throw bad('a broken central directory');
    const name = entryName(buffer.toString('utf8', at + 46, at + 46 + nameLength));
    // On Windows two names that differ in case are one file: which one a restore keeps is unknown.
    if (names.has(name.toLowerCase())) throw bad(`two entries named ${name}`);
    names.add(name.toLowerCase());
    entries.set(name, {
      flags: buffer.readUInt16LE(at + 8),
      method: buffer.readUInt16LE(at + 10),
      crc: buffer.readUInt32LE(at + 16),
      compressed: buffer.readUInt32LE(at + 20),
      size: buffer.readUInt32LE(at + 24),
      offset: buffer.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + extraLength + commentLength;
  }

  return {
    readText(path) {
      const name = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      const entry = entries.get(name);
      if (entry === undefined) return undefined;
      if ((entry.flags & 1) !== 0) throw bad(`${name} is encrypted`);
      if (entry.size > MAX_ENTRY_BYTES || entry.compressed > MAX_ENTRY_BYTES) throw bad(`${name} is larger than ${MAX_ENTRY_BYTES} bytes`);
      if (entry.offset + 30 > buffer.length || buffer.readUInt32LE(entry.offset) !== 0x04034b50) throw bad(`no data of ${name}`);
      const start = entry.offset + 30 + buffer.readUInt16LE(entry.offset + 26) + buffer.readUInt16LE(entry.offset + 28);
      if (start + entry.compressed > buffer.length) throw bad(`${name} is truncated`);
      const data = buffer.subarray(start, start + entry.compressed);
      let content: Buffer;
      if (entry.method === 0) content = data;
      else if (entry.method === 8) {
        try {
          content = inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
        } catch (error) {
          throw bad(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else throw bad(`${name} uses compression method ${entry.method}`);
      if (content.length !== entry.size || crc32(content) !== entry.crc) throw bad(`${name} does not match its checksum`);
      return content.toString('utf8');
    },
    nativeFiles() {
      return [...entries.keys()].filter((name) => /^runtimes\/[^/]+\/native\/.*[^/]$/.test(name)).sort();
    },
  };
}
