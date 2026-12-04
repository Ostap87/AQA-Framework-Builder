import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBytes } from '../../src/model/download.ts';

describe('downloadBytes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('clicks a temporary <a download> for an object URL and revokes the URL afterwards', async () => {
    vi.useFakeTimers();
    // jsdom has no object URLs; stand-ins record the Blob and the revocation.
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:test/1');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    const clicked: { href: string; download: string; attached: boolean }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, attached: this.isConnected });
    });

    downloadBytes(new Uint8Array([1, 2, 3]), 'demo.zip', 'application/zip');

    expect(clicked).toEqual([{ href: 'blob:test/1', download: 'demo.zip', attached: true }]);
    const blob = createObjectURL.mock.calls[0]![0];
    expect(blob.type).toBe('application/zip');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
});
