import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * The text of every page of a PDF, one string per page, with pdf.js (pdfjs-dist, the legacy build for Node.js). Lines
 * end with a line break; the order is the order of the text in the file, which is the reading order for most reports.
 */
export async function pdfText(data: Uint8Array): Promise<string[]> {
  // pdf.js takes ownership of the buffer it reads, so it gets a copy.
  const loading = getDocument({ data: new Uint8Array(data), verbosity: VerbosityLevel.ERRORS });
  try {
    const document = await loading.promise;
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const content = await (await document.getPage(number)).getTextContent();
      let text = '';
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
      }
      pages.push(text);
    }
    return pages;
  } finally {
    await loading.destroy();
  }
}
