import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { I18n, Language, Selection } from '@fb/engine';
import { uiMessage } from '../i18n/ui.ts';
import { selectionFromValue, valueLanguage } from './transfer.ts';
import type { Catalogs } from './languages.ts';
import type { ImportResult } from './transfer.ts';

const PREFIX = 'cfg=';
/** Follows the compressed body, whose alphabet has no `&`; absent when the mode is off (plan w1, R-U208). */
const LEARNING_SUFFIX = '&learning=on';
/**
 * Upper bound for the compressed body; longer input is rejected before decompressing. Real links are
 * about 500 characters, so this leaves ample room while keeping hostile input small.
 */
export const MAX_SHARE_BODY_LENGTH = 10_000;

/**
 * The share hash; a Java selection has no `language`, so its links stay exactly as before plan 7a. `learning`: the
 * sender uses learning mode.
 */
export function toShareHash(selection: Selection, learning = false): string {
  return '#' + PREFIX + compressToEncodedURIComponent(JSON.stringify(selection)) + (learning ? LEARNING_SUFFIX : '');
}

/** Whether the link was copied in learning mode. */
export function shareLearning(hash: string): boolean {
  return hash.endsWith(LEARNING_SUFFIX);
}

/** The value a `#cfg=...` hash carries (the `#` is optional), not checked yet. Never throws. */
function shareValue(hash: string): { ok: true; value: unknown } | { ok: false; error: I18n } {
  const body = hash.replace(/^#/, '').replace(/&.*$/s, '');
  if (!body.startsWith(PREFIX) || body.length === PREFIX.length) {
    return { ok: false, error: uiMessage('error.share.noConfig') };
  }
  if (body.length - PREFIX.length > MAX_SHARE_BODY_LENGTH) return { ok: false, error: uiMessage('error.share.invalid') };
  try {
    const json = decompressFromEncodedURIComponent(body.slice(PREFIX.length));
    if (typeof json !== 'string' || json === '') return { ok: false, error: uiMessage('error.share.invalid') };
    return { ok: true, value: JSON.parse(json) as unknown };
  } catch {
    return { ok: false, error: uiMessage('error.share.invalid') };
  }
}

/** Reads a `#cfg=...` hash against the catalog of its language (absent: Java). Never throws. */
export function fromShareHash(hash: string, catalogs: Catalogs): ImportResult {
  const read = shareValue(hash);
  return read.ok ? selectionFromValue(read.value, catalogs) : read;
}

/** The language a share link is for, known before its catalog is loaded; `null` when it is no usable link (plan w1). */
export function shareLanguage(hash: string): Language | null {
  const read = shareValue(hash);
  return read.ok ? valueLanguage(read.value) : null;
}
