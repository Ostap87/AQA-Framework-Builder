import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { Catalog, Selection } from '@fb/engine';
import { uiMessage } from '../i18n/ui.ts';
import { selectionFromValue } from './transfer.ts';
import type { ImportResult } from './transfer.ts';

const PREFIX = 'cfg=';

export function toShareHash(selection: Selection): string {
  return '#' + PREFIX + compressToEncodedURIComponent(JSON.stringify(selection));
}

/** Reads a `#cfg=...` hash (the `#` is optional). Never throws. */
export function fromShareHash(hash: string, catalog: Catalog): ImportResult {
  const body = hash.replace(/^#/, '');
  if (!body.startsWith(PREFIX) || body.length === PREFIX.length) {
    return { ok: false, error: uiMessage('error.share.noConfig') };
  }
  try {
    const json = decompressFromEncodedURIComponent(body.slice(PREFIX.length));
    if (typeof json !== 'string' || json === '') return { ok: false, error: uiMessage('error.share.invalid') };
    return selectionFromValue(JSON.parse(json), catalog);
  } catch {
    return { ok: false, error: uiMessage('error.share.invalid') };
  }
}
