import type { PDFPageProxy } from 'pdfjs-dist';
import { computeSafeRenderScale } from '~~/shared/utils/pdf-studio';
import type { RichTextToken, VectorLineSegment } from '~~/shared/utils/pdf-layout-engine';

/**
 * Scan grayscale luminance buffer for long contiguous horizontal & vertical ink lines
 * so scanned paper forms & bordered invoices recover real Lattice table borders.
 */
function detectScannedPixelLines(
  imageData: ImageData,
  scale: number,
  pageHeight: number
): VectorLineSegment[] {
  const { width, height, data } = imageData;
  const lines: VectorLineSegment[] = [];
  const lumaThreshold = 168;
  const minHorizPx = Math.max(70, Math.floor(width * 0.16));
  const minVertPx = Math.max(55, Math.floor(height * 0.11));

  // 1. Horizontal ruling lines (sample every row, convert runs to PDF coords)
  for (let y = 0; y < height; y++) {
    let runStart = -1;
    let gapCount = 0;
    const rowOffset = y * width * 4;

    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const luma = 0.299 * data[idx]! + 0.587 * data[idx + 1]! + 0.114 * data[idx + 2]!;
      if (luma < lumaThreshold) {
        if (runStart === -1) runStart = x;
        gapCount = 0;
      } else if (runStart !== -1) {
        gapCount++;
        if (gapCount > 2) {
          const runEnd = x - gapCount;
          if (runEnd - runStart >= minHorizPx) {
            const pdfY = pageHeight - y / scale;
            lines.push({
              x1: runStart / scale,
              y1: pdfY,
              x2: runEnd / scale,
              y2: pdfY,
              thickness: 1,
            });
          }
          runStart = -1;
          gapCount = 0;
        }
      }
    }
    if (runStart !== -1 && width - runStart >= minHorizPx) {
      const pdfY = pageHeight - y / scale;
      lines.push({ x1: runStart / scale, y1: pdfY, x2: width / scale, y2: pdfY, thickness: 1 });
    }
  }

  // 2. Vertical ruling lines (sample columns)
  for (let x = 0; x < width; x++) {
    let runStart = -1;
    let gapCount = 0;

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      const luma = 0.299 * data[idx]! + 0.587 * data[idx + 1]! + 0.114 * data[idx + 2]!;
      if (luma < lumaThreshold) {
        if (runStart === -1) runStart = y;
        gapCount = 0;
      } else if (runStart !== -1) {
        gapCount++;
        if (gapCount > 2) {
          const runEnd = y - gapCount;
          if (runEnd - runStart >= minVertPx) {
            const pdfX = x / scale;
            lines.push({
              x1: pdfX,
              y1: pageHeight - runEnd / scale,
              x2: pdfX,
              y2: pageHeight - runStart / scale,
              thickness: 1,
            });
          }
          runStart = -1;
          gapCount = 0;
        }
      }
    }
    if (runStart !== -1 && height - runStart >= minVertPx) {
      const pdfX = x / scale;
      lines.push({ x1: pdfX, y1: 0, x2: pdfX, y2: pageHeight - runStart / scale, thickness: 1 });
    }
  }

  return lines;
}

/**
 * Lazy-loaded Web Worker OCR extractor powered by Apache-2.0 `tesseract.js`.
 * Renders scanned PDF pages to canvas, detects pixel ruling lines, and maps
 * OCR word bounding boxes back into PDF user-space coordinates.
 */
export async function extractScannedPageGeometry(
  page: PDFPageProxy,
  signal?: AbortSignal,
  lang = 'eng'
): Promise<{ tokens: RichTextToken[]; lines: VectorLineSegment[] }> {
  if (typeof window === 'undefined') {
    return { tokens: [], lines: [] };
  }
  if (signal?.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  const baseVp = page.getViewport({ scale: 1 });
  const scale = computeSafeRenderScale(baseVp.width, baseVp.height, 2.2, 2600);
  const vp = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { tokens: [], lines: [] };
  }

  let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | null = null;

  try {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await (page as any).render({ canvas, canvasContext: ctx, viewport: vp }).promise;

    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const detectedLines = detectScannedPixelLines(imgData, scale, baseVp.height);

    const { createWorker } = await import('tesseract.js');
    worker = await createWorker(lang);

    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    const res = await worker.recognize(canvas, undefined, { blocks: true, text: true });
    const tokens: RichTextToken[] = [];

    for (const block of res.data.blocks || []) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          for (const word of line.words || []) {
            const text = String(word.text || '').trim();
            if (!text || word.confidence < 25) continue;

            const { x0, y0, x1, y1 } = word.bbox;
            const pdfX = x0 / scale;
            const pdfW = Math.max(2, (x1 - x0) / scale);
            const pdfH = Math.max(6, (y1 - y0) / scale);
            // Convert top-down canvas Y to PDF bottom-up baseline Y
            const pdfY = baseVp.height - y1 / scale;
            const fontSize = Math.max(6, Math.min(48, Math.round(pdfH * 0.85 * 10) / 10));
            const fontHint = String(word.font_name || '').toLowerCase();

            tokens.push({
              str: text,
              x: pdfX,
              y: pdfY,
              width: pdfW,
              height: pdfH,
              fontSize,
              bold: fontHint.includes('bold') || fontHint.includes('black'),
              italic: fontHint.includes('italic'),
            });
          }
        }
      }
    }

    return { tokens, lines: detectedLines };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
