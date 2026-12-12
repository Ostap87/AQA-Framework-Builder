import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { Selection } from '@fb/engine';
import { uiMessage } from '../i18n/ui.ts';
import { selectionFromValue } from './transfer.ts';
import type { Catalogs } from './languages.ts';
import type { ImportResult } from './transfer.ts';

const PREFIX = 'cfg=';
/**
 * Upper bound for the compressed body; longer input is rejected before decompressing. Real links are
 * about 500 characters, so this leaves ample room while keeping hostile input small.
 */
export const MAX_SHARE_BODY_LENGTH = 10_000;

/** The share hash; a Java selection has no `language`, so its links stay exactly as before plan 7a. */
export function toShareHash(selection: Selection): string {
  return '#' + PREFIX + compressToEncodedURIComponent(JSON.stringify(selection));
}

/** Reads a `#cfg=...` hash (the `#` is optional) against the catalog of its language (absent: Java). Never throws. */
export function fromShareHash(hash: string, catalogs: Catalogs): ImportResult {
  const body = hash.replace(/^#/, '');
  if (!body.startsWith(PREFIX) || body.length === PREFIX.length) {
    return { ok: false, error: uiMessage('error.share.noConfig') };
  }
  if (body.length - PREFIX.length > MAX_SHARE_BODY_LENGTH) return { ok: false, error: uiMessage('error.share.invalid') };
  try {
    const json = decompressFromEncodedURIComponent(body.slice(PREFIX.length));
    if (typeof json !== 'string' || json === '') return { ok: false, error: uiMessage('error.share.invalid') };
    return selectionFromValue(JSON.parse(json), catalogs);
  } catch {
    return { ok: false, error: uiMessage('error.share.invalid') };
  }
}
