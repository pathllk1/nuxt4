import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface PdfTextToken {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

let cachedPdfJs: typeof import('pdfjs-dist') | null = null;

/**
 * Lazily initialize the locally bundled `pdfjs-dist` engine with its Vite-bundled
 * same-origin worker (zero external CDN dependency, `isEvalSupported: false`).
 */
export async function getPdfJsLib() {
  if (typeof window === 'undefined') {
    throw new Error('PDF Studio rendering can only run in the browser.');
  }
  if (!cachedPdfJs) {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    cachedPdfJs = pdfjsLib;
  }
  return cachedPdfJs;
}

export async function getDocumentProxy(buffer: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjsLib = await getPdfJsLib();
  const task = pdfjsLib.getDocument({
    data: buffer.slice(),
    useSystemFonts: false,
  });
  return await task.promise;
}

/**
 * Extract positioned 2D text runs across all pages using `pdfjs-dist`,
 * checking abort signals between pages to prevent leaked work on navigation/reset.
 */
export async function extractTextItems(
  buffer: Uint8Array,
  signal?: AbortSignal
): Promise<{ totalPages: number; items: PdfTextToken[][] }> {
  const proxy = await getDocumentProxy(buffer);
  const totalPages = proxy.numPages;
  const pagesItems: PdfTextToken[][] = [];

  try {
    for (let p = 1; p <= totalPages; p++) {
      if (signal?.aborted) {
        throw new DOMException('PDF extraction cancelled', 'AbortError');
      }
      const page = await proxy.getPage(p);
      try {
        const content = await page.getTextContent();
        const pageTokens: PdfTextToken[] = [];

        for (const item of content.items as any[]) {
          if (!item || typeof item.str !== 'string') continue;
          const tr = Array.isArray(item.transform) ? item.transform : [10, 0, 0, 10, 0, 0];
          const scaleX = Math.hypot(Number(tr[0]) || 0, Number(tr[1]) || 0);
          const scaleY = Math.hypot(Number(tr[2]) || 0, Number(tr[3]) || 0);
          const fontSize = Math.max(4, Math.round((scaleY || scaleX || item.height || 10) * 10) / 10);

          pageTokens.push({
            str: item.str,
            x: Number(tr[4]) || 0,
            y: Number(tr[5]) || 0,
            width: Number(item.width) || 0,
            height: Number(item.height) || fontSize,
            fontSize,
          });
        }
        pagesItems.push(pageTokens);
      } finally {
        (page as any).cleanup?.();
      }
    }

    return { totalPages, items: pagesItems };
  } finally {
    await (proxy as any).cleanup?.().catch(() => {});
    await (proxy as any).destroy?.().catch(() => {});
  }
}
