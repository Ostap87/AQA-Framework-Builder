/**
 * Device names Windows reserves in every folder: a file or folder of that name cannot be created, also with an extension
 * (`nul.txt`), in another case, or with trailing dots and spaces. The superscript digits count as 1 to 3.
 */
const RESERVED = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])$/i;

export function isReservedWindowsName(name: string): boolean {
  return RESERVED.test((name.trim().split('.')[0] ?? '').trimEnd());
}
