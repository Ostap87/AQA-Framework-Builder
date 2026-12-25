import { useRef } from 'react';
import type { Catalog, I18n, Selection } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import { downloadBytes } from '../model/download.ts';
import type { CatalogUpdate } from '../model/catalog-update.ts';
import { toShareHash } from '../model/share.ts';
import { exportJson, importJson } from '../model/transfer.ts';

/** What the app's notice shows: a lead message, an error, dropped ids and, if copying failed, the link. */
export interface NoticeData {
  lead?: UiKey;
  /** Catalog text shown right after the lead (e.g. the name of the applied starter). */
  detail?: I18n;
  error?: I18n;
  dropped?: string[];
  /** An imported file was made with an older catalog: what changed since (plan 5b). */
  catalogUpdate?: CatalogUpdate;
  link?: string;
  /** The state could not be saved in this browser (shown once). */
  unsaved?: boolean;
}

export interface TransferBarProps {
  /** The catalog of the current language (its version goes into the export). */
  catalog: Catalog;
  /**
   * Every catalog the wizard offers (plan 7a); an imported selection is read against the catalog of its own language
   * (default: `catalog` only).
   */
  catalogs?: readonly Catalog[];
  selection: Selection;
  onReplace: (selection: Selection) => void;
  onNotice: (notice: NoticeData) => void;
  /** Learning mode is on: the link opens a new browser in it (plan w1, R-U208). */
  learning?: boolean;
  /** Back to the default selection and the first step (plan w1, R-U205). */
  onStartOver?: () => void;
}

/** The share link for `selection` on the current page (origin + path, no query). */
export function shareUrl(selection: Selection, learning = false): string {
  return `${location.origin}${location.pathname}${toShareHash(selection, learning)}`;
}

/** Header actions: export the selection as JSON, import it from a file, copy a share link, and start over. */
export function TransferBar({ catalog, catalogs = [catalog], selection, onReplace, onNotice, learning = false, onStartOver }: TransferBarProps) {
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);

  const onExport = () => {
    const text = exportJson(selection, catalog.catalogVersion);
    const base = selection.project.artifactId !== '' ? selection.project.artifactId : 'framework';
    downloadBytes(new TextEncoder().encode(text), `${base}-selection.json`, 'application/json');
  };

  const onFile = async (file: File | undefined) => {
    if (file === undefined) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      text = '';
    }
    const result = importJson(text, catalogs);
    if (result.ok) {
      onReplace(result.selection);
      onNotice({
        lead: 'transfer.imported',
        dropped: result.dropped,
        ...(result.catalogUpdate === undefined ? {} : { catalogUpdate: result.catalogUpdate }),
      });
    } else {
      onNotice({ lead: 'transfer.importFailed', error: result.error });
    }
  };

  const onCopy = async () => {
    const link = shareUrl(selection, learning);
    try {
      if (navigator.clipboard?.writeText === undefined) throw new Error('Clipboard is not available.');
      await navigator.clipboard.writeText(link);
      onNotice({ lead: 'transfer.copied' });
    } catch {
      onNotice({ lead: 'transfer.copyFailed', link });
    }
  };

  return (
    <div className="transfer-bar" role="group" aria-label={t('transfer.label')}>
      <button type="button" onClick={onExport}>
        {t('action.export')}
      </button>
      <button type="button" onClick={() => fileInput.current?.click()}>
        {t('action.import')}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        tabIndex={-1}
        aria-label={t('transfer.importFile')}
        onChange={(event) => {
          const input = event.currentTarget;
          void onFile(input.files?.[0]).finally(() => {
            input.value = ''; // choosing the same file again fires change again
          });
        }}
      />
      <button type="button" onClick={() => void onCopy()}>
        {t('action.copyLink')}
      </button>
      {onStartOver !== undefined && (
        <button type="button" onClick={onStartOver}>
          {t('action.startOver')}
        </button>
      )}
    </div>
  );
}
