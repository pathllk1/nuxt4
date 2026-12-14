import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  ExtractedPageImage,
  PageGeometryInput,
  RichTextToken,
  VectorFillRect,
  VectorLineSegment,
} from '~~/shared/utils/pdf-layout-engine';
import { extractScannedPageGeometry } from '~/utils/pdf-ocr';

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
 * same-origin worker (zero external CDN dependency).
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

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix6, m2: number[]): Matrix6 {
  const a2 = Number(m2[0] ?? 1);
  const b2 = Number(m2[1] ?? 0);
  const c2 = Number(m2[2] ?? 0);
  const d2 = Number(m2[3] ?? 1);
  const e2 = Number(m2[4] ?? 0);
  const f2 = Number(m2[5] ?? 0);

  return [
    m1[0] * a2 + m1[2] * b2,
    m1[1] * a2 + m1[3] * b2,
    m1[0] * c2 + m1[2] * d2,
    m1[1] * c2 + m1[3] * d2,
    m1[0] * e2 + m1[2] * f2 + m1[4],
    m1[1] * e2 + m1[3] * f2 + m1[5],
  ];
}

function toUprightPoint(vp: { transform: number[]; height: number }, pdfX: number, pdfY: number): { x: number; y: number } {
  const m = vp.transform;
  const sx = m[0]! * pdfX + m[2]! * pdfY + m[4]!;
  const sy = m[1]! * pdfX + m[3]! * pdfY + m[5]!;
  return { x: sx, y: vp.height - sy };
}

function applyMatrix(m: Matrix6, x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function grayToHex(g: number): string {
  const v = Math.max(0, Math.min(255, Math.round(g * 255))).toString(16).padStart(2, '0');
  return `#${v}${v}${v}`;
}

async function resolvePageObject(page: PDFPageProxy, objId: string): Promise<any | null> {
  const trySync = (store: any) => {
    try {
      return store?.has?.(objId) ? store.get(objId) : null;
    } catch {
      return null;
    }
  };

  const immediate = trySync((page as any).objs) || trySync((page as any).commonObjs);
  if (immediate) return immediate;

  return await new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 350);

    try {
      (page as any).objs?.get?.(objId, (val: any) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val || null);
        }
      });
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function encodePdfImageToPngBytes(imgObj: any, ImageKind: any): Promise<Uint8Array | null> {
  if (!imgObj || !imgObj.width || !imgObj.height) return null;
  const srcW = Number(imgObj.width);
  const srcH = Number(imgObj.height);
  if (srcW < 8 || srcH < 8) return null;

  const maxSide = 1200;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let tmpCanvas: HTMLCanvasElement | null = null;
  try {
    if (imgObj.bitmap) {
      ctx.drawImage(imgObj.bitmap, 0, 0, outW, outH);
    } else if (imgObj.data) {
      tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = srcW;
      tmpCanvas.height = srcH;
      const tCtx = tmpCanvas.getContext('2d');
      if (!tCtx) return null;

      const raw = imgObj.data as Uint8ClampedArray | Uint8Array;
      const rgba = new Uint8ClampedArray(srcW * srcH * 4);
      if (imgObj.kind === ImageKind.RGBA_32BPP || raw.length === srcW * srcH * 4) {
        rgba.set(raw);
      } else if (imgObj.kind === ImageKind.RGB_24BPP || raw.length === srcW * srcH * 3) {
        for (let i = 0, j = 0; i < raw.length; i += 3, j += 4) {
          rgba[j] = raw[i]!;
          rgba[j + 1] = raw[i + 1]!;
          rgba[j + 2] = raw[i + 2]!;
          rgba[j + 3] = 255;
        }
      } else if (imgObj.kind === ImageKind.GRAYSCALE_1BPP) {
        const stride = (srcW + 7) >> 3;
        for (let y = 0; y < srcH; y++) {
          for (let x = 0; x < srcW; x++) {
            const bit = (raw[y * stride + (x >> 3)]! >> (7 - (x & 7))) & 1;
            const c = bit ? 255 : 0;
            const idx = (y * srcW + x) * 4;
            rgba[idx] = c;
            rgba[idx + 1] = c;
            rgba[idx + 2] = c;
            rgba[idx + 3] = 255;
          }
        }
      } else {
        return null;
      }

      tCtx.putImageData(new ImageData(rgba, srcW, srcH), 0, 0);
      ctx.drawImage(tmpCanvas, 0, 0, outW, outH);
    } else {
      return null;
    }

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  } finally {
    if (tmpCanvas) {
      tmpCanvas.width = 0;
      tmpCanvas.height = 0;
    }
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Extract rich digital page geometry (`RichTextToken` styles + `VectorLineSegment` /
 * `VectorFillRect` paths via PDF.js v6 `OPS.constructPath` + `DrawOPS` + embedded
 * `ExtractedPageImage`), with automatic `tesseract.js` OCR + scanned pixel line projection
 * fallback when pages contain raster scans instead of vector text.
 */
export async function extractPageGeometries(
  buffer: Uint8Array,
  options?: {
    ocrMode?: 'auto' | 'always' | 'never';
    extractImages?: boolean;
    ocrLang?: string;
    selectedPages?: number[];
    onProgress?: (percent: number, message: string) => void;
    signal?: AbortSignal;
  }
): Promise<{ pages: PageGeometryInput[]; ocrPagesCount: number; imagesCount: number }> {
  const pdfjsLib = await getPdfJsLib();
  const { OPS, ImageKind } = pdfjsLib;
  const DrawOPS = (pdfjsLib as any).DrawOPS || {
    moveTo: 0,
    lineTo: 1,
    curveTo: 2,
    quadraticCurveTo: 3,
    closePath: 4,
  };
  const proxy = await getDocumentProxy(buffer);
  const totalPages = proxy.numPages;
  const targetPages = options?.selectedPages && options.selectedPages.length > 0
    ? options.selectedPages.filter(p => p >= 1 && p <= totalPages)
    : Array.from({ length: totalPages }, (_, i) => i + 1);

  const ocrMode = options?.ocrMode || 'auto';
  const wantImages = options?.extractImages !== false;
  const pages: PageGeometryInput[] = [];
  let ocrPagesCount = 0;
  let imagesCount = 0;

  try {
    for (let idx = 0; idx < targetPages.length; idx++) {
      const p = targetPages[idx]!;
      if (options?.signal?.aborted) {
        throw new DOMException('Extraction cancelled', 'AbortError');
      }

      options?.onProgress?.(
        Math.round(5 + (idx / Math.max(1, targetPages.length)) * 60),
        `Inspecting vectors & text on page ${p} (${idx + 1}/${targetPages.length})...`
      );
      if (idx > 0 && idx % 2 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      const page = await proxy.getPage(p);
      try {
        const vp = page.getViewport({ scale: 1.0 });
        const textContent = await page.getTextContent();
        const stylesMap = (textContent.styles || {}) as Record<string, { fontFamily?: string; ascent?: number; descent?: number }>;

        const digitalTokens: RichTextToken[] = [];
        for (const item of textContent.items as any[]) {
          if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
          const tr = Array.isArray(item.transform) ? item.transform : [10, 0, 0, 10, 0, 0];
          const sx = Math.hypot(Number(tr[0]) || 0, Number(tr[1]) || 0);
          const sy = Math.hypot(Number(tr[2]) || 0, Number(tr[3]) || 0);
          const fontSize = Math.max(4, Math.round((sy || sx || item.height || 10) * 10) / 10);

          const styleInfo = stylesMap[item.fontName || ''];
          const fontHint = `${item.fontName || ''} ${styleInfo?.fontFamily || ''}`.toLowerCase();
          const upright = toUprightPoint(vp, Number(tr[4]) || 0, Number(tr[5]) || 0);

          digitalTokens.push({
            str: item.str,
            x: upright.x,
            y: upright.y,
            width: Number(item.width) || 0,
            height: Number(item.height) || fontSize,
            fontSize,
            bold: /bold|black|heavy|semibold|demi|700|800|900/.test(fontHint),
            italic: /italic|oblique|slant/.test(fontHint),
            monospace: /mono|courier|consolas/.test(fontHint),
          });
        }

        const operatorList = await page.getOperatorList();
        const lines: VectorLineSegment[] = [];
        const rects: VectorFillRect[] = [];
        const extractedImages: ExtractedPageImage[] = [];

        interface GState {
          ctm: Matrix6;
          fillColor: string;
          strokeColor: string;
          lineWidth: number;
        }

        let state: GState = {
          ctm: [1, 0, 0, 1, 0, 0],
          fillColor: '#000000',
          strokeColor: '#000000',
          lineWidth: 1,
        };
        const stack: GState[] = [];
        const seenImageAreas: { areaFraction: number }[] = [];

        const strokeOps = new Set<number>([
          OPS.stroke,
          OPS.closeStroke,
          OPS.fillStroke,
          OPS.eoFillStroke,
          OPS.closeFillStroke,
          OPS.closeEOFillStroke,
        ]);
        const fillOps = new Set<number>([
          OPS.fill,
          OPS.eoFill,
          OPS.fillStroke,
          OPS.eoFillStroke,
          OPS.closeFillStroke,
          OPS.closeEOFillStroke,
          OPS.rawFillPath,
        ]);

        const fnArray = operatorList.fnArray || [];
        const argsArray = operatorList.argsArray || [];

        for (let i = 0; i < fnArray.length; i++) {
          const fn = fnArray[i]!;
          const args = (argsArray[i] || []) as any[];

          if (fn === OPS.save) {
            stack.push({ ...state, ctm: [...state.ctm] as Matrix6 });
          } else if (fn === OPS.restore) {
            if (stack.length > 0) state = stack.pop()!;
          } else if (fn === OPS.transform) {
            state.ctm = multiplyMatrix(state.ctm, args);
          } else if (fn === OPS.paintFormXObjectBegin) {
            stack.push({ ...state, ctm: [...state.ctm] as Matrix6 });
            if (Array.isArray(args[0])) {
              state.ctm = multiplyMatrix(state.ctm, args[0]);
            }
          } else if (fn === OPS.paintFormXObjectEnd) {
            if (stack.length > 0) state = stack.pop()!;
          } else if (fn === OPS.setLineWidth) {
            state.lineWidth = Number(args[0]) || 1;
          } else if (fn === OPS.setFillRGBColor && typeof args[0] === 'string') {
            state.fillColor = args[0];
          } else if (fn === OPS.setStrokeRGBColor && typeof args[0] === 'string') {
            state.strokeColor = args[0];
          } else if (fn === OPS.setFillGray) {
            state.fillColor = grayToHex(Number(args[0]) || 0);
          } else if (fn === OPS.setStrokeGray) {
            state.strokeColor = grayToHex(Number(args[0]) || 0);
          } else if (fn === OPS.setFillTransparent) {
            state.fillColor = 'transparent';
          } else if (fn === OPS.setStrokeTransparent) {
            state.strokeColor = 'transparent';
          } else if (fn === OPS.constructPath) {
            const pathOp = Number(args[0]);
            const rawDataContainer = args[1];
            const data = Array.isArray(rawDataContainer) ? rawDataContainer[0] : rawDataContainer;
            if (!data || typeof data.length !== 'number') continue;

            const isStroked = strokeOps.has(pathOp) && state.strokeColor !== 'transparent';
            const isFilled = fillOps.has(pathOp) && state.fillColor !== 'transparent';
            if (!isStroked && !isFilled) continue;

            let curX = 0;
            let curY = 0;
            let subStartX = 0;
            let subStartY = 0;
            let subpathSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];

            const flushSubpath = () => {
              if (subpathSegments.length === 0) return;

              // Detect closed axis-aligned 4-segment rectangle -> emit FillRect +/or LineSegments
              if (isFilled && subpathSegments.length >= 3 && subpathSegments.length <= 5) {
                const xs = subpathSegments.flatMap(s => [s.x1, s.x2]);
                const ys = subpathSegments.flatMap(s => [s.y1, s.y2]);
                const minX = Math.min(...xs);
                const maxX = Math.max(...xs);
                const minY = Math.min(...ys);
                const maxY = Math.max(...ys);
                const allAxisAligned = subpathSegments.every(
                  s => Math.abs(s.x1 - s.x2) < 1.5 || Math.abs(s.y1 - s.y2) < 1.5
                );
                if (
                  allAxisAligned
                  && ((maxX - minX >= 4 && maxY - minY >= 0.25) || (maxY - minY >= 4 && maxX - minX >= 0.25))
                ) {
                  rects.push({
                    x: minX,
                    y: minY,
                    width: maxX - minX,
                    height: maxY - minY,
                    colorHex: state.fillColor,
                  });
                }
              }

              if (isStroked) {
                for (const s of subpathSegments) {
                  lines.push({
                    x1: s.x1,
                    y1: s.y1,
                    x2: s.x2,
                    y2: s.y2,
                    thickness: state.lineWidth,
                    colorHex: state.strokeColor,
                  });
                }
              }
              subpathSegments = [];
            };

            for (let k = 0; k < data.length;) {
              const drawOp = data[k++];
              if (drawOp === DrawOPS.moveTo) {
                flushSubpath();
                curX = Number(data[k++]) || 0;
                curY = Number(data[k++]) || 0;
                subStartX = curX;
                subStartY = curY;
              } else if (drawOp === DrawOPS.lineTo) {
                const nx = Number(data[k++]) || 0;
                const ny = Number(data[k++]) || 0;
                const raw1 = applyMatrix(state.ctm, curX, curY);
                const raw2 = applyMatrix(state.ctm, nx, ny);
                const p1 = toUprightPoint(vp, raw1.x, raw1.y);
                const p2 = toUprightPoint(vp, raw2.x, raw2.y);
                subpathSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
                curX = nx;
                curY = ny;
              } else if (drawOp === DrawOPS.curveTo) {
                k += 4;
                curX = Number(data[k++]) || 0;
                curY = Number(data[k++]) || 0;
              } else if (drawOp === DrawOPS.quadraticCurveTo) {
                k += 2;
                curX = Number(data[k++]) || 0;
                curY = Number(data[k++]) || 0;
              } else if (drawOp === DrawOPS.closePath) {
                if (Math.hypot(curX - subStartX, curY - subStartY) > 0.5) {
                  const raw1 = applyMatrix(state.ctm, curX, curY);
                  const raw2 = applyMatrix(state.ctm, subStartX, subStartY);
                  const p1 = toUprightPoint(vp, raw1.x, raw1.y);
                  const p2 = toUprightPoint(vp, raw2.x, raw2.y);
                  subpathSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
                }
                curX = subStartX;
                curY = subStartY;
                flushSubpath();
              } else {
                break;
              }
            }
            flushSubpath();
          } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
            const drawW = Math.hypot(state.ctm[0], state.ctm[1]);
            const drawH = Math.hypot(state.ctm[2], state.ctm[3]);
            const areaFraction = (drawW * drawH) / Math.max(1, vp.width * vp.height);
            seenImageAreas.push({ areaFraction });

            // Extract embedded logo/photo for Word export (skip tiny icons & giant full-page scans)
            if (wantImages && drawW >= 18 && drawH >= 18 && areaFraction < 0.72 && extractedImages.length < 12) {
              const imgObj = fn === OPS.paintInlineImageXObject
                ? args[0]
                : await resolvePageObject(page, String(args[0] || ''));
              const pngBytes = imgObj ? await encodePdfImageToPngBytes(imgObj, ImageKind) : null;
              if (pngBytes) {
                const corner1 = applyMatrix(state.ctm, 0, 0);
                const corner2 = applyMatrix(state.ctm, 1, 1);
                const u1 = toUprightPoint(vp, corner1.x, corner1.y);
                const u2 = toUprightPoint(vp, corner2.x, corner2.y);
                const uW = Math.max(drawW, Math.abs(u2.x - u1.x));
                const uH = Math.max(drawH, Math.abs(u2.y - u1.y));
                imagesCount++;
                extractedImages.push({
                  id: `p${p}_img_${extractedImages.length + 1}`,
                  x: Math.min(u1.x, u2.x),
                  y: Math.min(u1.y, u2.y),
                  width: uW,
                  height: uH,
                  pixelWidth: imgObj.width,
                  pixelHeight: imgObj.height,
                  pngBytes,
                });
              }
            }
          }
        }

        // Determine if OCR fallback should run for scanned pages
        const hasBigScanImage = seenImageAreas.some(a => a.areaFraction >= 0.35);
        const shouldOcr = ocrMode === 'always' || (ocrMode === 'auto' && digitalTokens.length < 5 && (hasBigScanImage || digitalTokens.length === 0));

        let finalTokens = digitalTokens;
        let finalLines = lines;

        if (shouldOcr) {
          options?.onProgress?.(
            Math.round(5 + ((idx + 1) / Math.max(1, targetPages.length)) * 60),
            `Running browser OCR & line scan on page ${p} (${idx + 1}/${targetPages.length})...`
          );
          const ocrResult = await extractScannedPageGeometry(page, options?.signal, options?.ocrLang || 'eng');
          if (ocrResult.tokens.length > 0) {
            finalTokens = ocrMode === 'always' ? ocrResult.tokens : [...digitalTokens, ...ocrResult.tokens];
            finalLines = [...lines, ...ocrResult.lines];
            ocrPagesCount++;
          }
        }

        pages.push({
          pageNumber: p,
          pageWidth: vp.width,
          pageHeight: vp.height,
          tokens: finalTokens,
          lines: finalLines,
          rects,
          images: extractedImages,
        });
      } finally {
        (page as any).cleanup?.();
      }
    }

    return { pages, ocrPagesCount, imagesCount };
  } finally {
    await (proxy as any).cleanup?.().catch(() => {});
    await (proxy as any).destroy?.().catch(() => {});
  }
}
