import { ref } from 'vue';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import ExcelJS from 'exceljs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import {
  MAX_PDF_STUDIO_PAGES,
  computeSafeRenderScale,
  formatBytes,
  isWinAnsiEncodable,
  parseEveryNPagesRanges,
  parsePageRange,
  sanitizeCsvCell,
  sanitizeFilename,
} from '~~/shared/utils/pdf-studio';
import { extractTextItems, getDocumentProxy } from '~/utils/pdfjs-client';

export interface PdfMetadataSummary {
  numPages: number;
  title: string;
  author: string;
  subject: string;
  creator: string;
  producer: string;
  keywords: string;
  creationDate: string;
  modDate: string;
  isEncrypted: boolean;
}

export interface CompressionStats {
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercentage: number;
}

export interface PageImageOutput {
  pageNumber: number;
  filename: string;
  dataUrl: string;
  blob: Blob;
  sizeFormatted: string;
}

export interface PdfToImageResult {
  images: PageImageOutput[];
  zipBlob?: Blob;
  zipFilename?: string;
}

export interface PdfToExcelResult {
  data: Uint8Array | string;
  filename: string;
  rowCount: number;
  colCount: number;
  tableCount: number;
  previewRows: (string | number)[][];
}

export interface PdfToWordResult {
  blob: Blob;
  filename: string;
  paragraphsCount: number;
  tablesCount: number;
  headingsCount: number;
}

export interface SplitPdfResult {
  blob: Blob;
  filename: string;
  outputCount: number;
  pageCount: number;
  isZip: boolean;
}

export interface FlattenSecurityResult {
  blob: Blob;
  filename: string;
  beforeMeta: PdfMetadataSummary;
  afterMeta: PdfMetadataSummary;
  fieldsFlattened: number;
  pagesProcessed: number;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Operation cancelled', 'AbortError');
  }
}

function parseHexColor(hex?: string): { r: number; g: number; b: number } {
  const clean = String(hex || '#4f46e5').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 79 / 255, g: 70 / 255, b: 229 / 255 };
  }
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) / 255,
    g: Number.parseInt(clean.slice(2, 4), 16) / 255,
    b: Number.parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Canvas encoding returned empty blob.'))),
      mimeType,
      quality
    );
  });
}

async function canvasToArrayBuffer(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<ArrayBuffer> {
  const blob = await canvasToBlob(canvas, mimeType, quality);
  return await blob.arrayBuffer();
}

/** Render arbitrary Unicode strings (e.g. `₹`, Hindi/Bengali scripts) to a crisp 3x PNG overlay. */
async function renderUnicodeTextPng(
  text: string,
  fontSize: number,
  colorHex: string,
  bold = true
): Promise<{ pngBytes: Uint8Array; width: number; height: number }> {
  const scale = 3;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not allocate canvas for Unicode text rendering.');

  const fontSpec = `${bold ? 'bold ' : ''}${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.font = fontSpec;
  const metrics = ctx.measureText(text);
  const padX = Math.max(8, Math.ceil(fontSize * 0.25));
  const padY = Math.max(6, Math.ceil(fontSize * 0.25));
  const logicalW = Math.max(20, Math.ceil(metrics.width) + padX * 2);
  const logicalH = Math.max(16, Math.ceil(fontSize * 1.35) + padY * 2);

  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;

  try {
    const drawCtx = canvas.getContext('2d')!;
    drawCtx.scale(scale, scale);
    drawCtx.font = fontSpec;
    drawCtx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#4f46e5';
    drawCtx.textBaseline = 'middle';
    drawCtx.textAlign = 'center';
    drawCtx.fillText(text, logicalW / 2, logicalH / 2);

    const pngBuf = await canvasToArrayBuffer(canvas, 'image/png', 1);
    return {
      pngBytes: new Uint8Array(pngBuf),
      width: logicalW,
      height: logicalH,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function readImageFileAsPngOrJpg(file: File): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg' }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const lowerMime = (file.type || '').toLowerCase();
  if (lowerMime === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
    return { bytes, kind: 'jpg' };
  }
  if (lowerMime === 'image/png' || /\.png$/i.test(file.name)) {
    return { bytes, kind: 'png' };
  }
  // Transcode WebP safely via Canvas -> PNG
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable for WebP conversion.');
    ctx.drawImage(bitmap, 0, 0);
    const pngBuf = await canvasToArrayBuffer(canvas, 'image/png', 1);
    return { bytes: new Uint8Array(pngBuf), kind: 'png' };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function usePdfEngine() {
  const isProcessing = ref(false);
  const progressPercent = ref(0);
  const statusMessage = ref('');
  const errorMessage = ref<string | null>(null);

  function downloadBlob(blob: Blob, filename: string) {
    const safeExtMatch = filename.match(/\.[a-z0-9]+$/i);
    const ext = safeExtMatch ? safeExtMatch[0] : '.pdf';
    const safeName = `${sanitizeFilename(filename)}${ext}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function inspectPdf(file: File): Promise<PdfMetadataSummary> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return {
      numPages: doc.getPageCount(),
      title: doc.getTitle() || '',
      author: doc.getAuthor() || '',
      subject: doc.getSubject() || '',
      creator: doc.getCreator() || '',
      producer: doc.getProducer() || '',
      keywords: doc.getKeywords() || '',
      creationDate: doc.getCreationDate() ? doc.getCreationDate()!.toISOString() : '',
      modDate: doc.getModificationDate() ? doc.getModificationDate()!.toISOString() : '',
      isEncrypted: doc.isEncrypted,
    };
  }

  /** Render one PDF page into a crisp JPEG data URL thumbnail (used lazily by IntersectionObserver). */
  async function renderPageThumbnail(
    file: File,
    pageNumber: number,
    scale = 0.38,
    signal?: AbortSignal
  ): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    throwIfAborted(signal);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const proxy = await getDocumentProxy(bytes);
    try {
      if (pageNumber < 1 || pageNumber > proxy.numPages) return null;
      throwIfAborted(signal);
      const page = await proxy.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const safeScale = computeSafeRenderScale(baseViewport.width, baseViewport.height, scale, 1800);
      const viewport = page.getViewport({ scale: safeScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      try {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await (page as any).render({ canvas, canvasContext: ctx, viewport }).promise;
        return canvas.toDataURL('image/jpeg', 0.84);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        (page as any).cleanup?.();
      }
    } finally {
      await (proxy as any).cleanup?.().catch(() => {});
      await (proxy as any).destroy?.().catch(() => {});
    }
  }

  /** Batch helper using one shared PDF proxy for a slice of page numbers (e.g. visible viewport batch). */
  async function renderThumbnailBatch(
    file: File,
    pageNumbers: number[],
    onPageRendered: (pageNumber: number, url: string) => void,
    scale = 0.36,
    signal?: AbortSignal
  ): Promise<void> {
    if (typeof window === 'undefined' || pageNumbers.length === 0) return;
    throwIfAborted(signal);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const proxy = await getDocumentProxy(bytes);
    try {
      for (const pageNum of pageNumbers) {
        throwIfAborted(signal);
        if (pageNum < 1 || pageNum > proxy.numPages) continue;
        const page = await proxy.getPage(pageNum);
        const baseVp = page.getViewport({ scale: 1 });
        const safeScale = computeSafeRenderScale(baseVp.width, baseVp.height, scale, 1600);
        const vp = page.getViewport({ scale: safeScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        try {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await (page as any).render({ canvas, canvasContext: ctx, viewport: vp }).promise;
          onPageRendered(pageNum, canvas.toDataURL('image/jpeg', 0.82));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          (page as any).cleanup?.();
        }
      }
    } finally {
      await (proxy as any).cleanup?.().catch(() => {});
      await (proxy as any).destroy?.().catch(() => {});
    }
  }

  // 1. Merge PDF
  async function mergePdfs(items: { file: File; rotation?: number }[], signal?: AbortSignal): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 5;
    statusMessage.value = 'Initializing merge engine...';

    try {
      const mergedDoc = await PDFDocument.create();
      for (let i = 0; i < items.length; i++) {
        throwIfAborted(signal);
        const item = items[i]!;
        statusMessage.value = `Merging ${item.file.name} (${i + 1}/${items.length})...`;
        const srcDoc = await PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: true });
        if (srcDoc.isEncrypted) {
          throw new Error(`"${item.file.name}" is password-protected and cannot be merged directly.`);
        }
        const pages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const p of pages) {
          if (item.rotation) {
            const cur = p.getRotation().angle || 0;
            p.setRotation(degrees((cur + item.rotation) % 360));
          }
          mergedDoc.addPage(p);
        }
        progressPercent.value = Math.round(10 + ((i + 1) / items.length) * 80);
      }

      statusMessage.value = 'Finalizing merged PDF...';
      const outBytes = await mergedDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Merge failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 2. Organize PDF (Reorder, Rotate, Delete)
  async function organizePdf(
    file: File,
    pageOps: { origPageIndex: number; rotation: number }[],
    signal?: AbortSignal
  ): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 15;
    statusMessage.value = 'Applying visual page order...';

    try {
      const srcDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (srcDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be modified directly.');

      const outDoc = await PDFDocument.create();
      const totalOrig = srcDoc.getPageCount();
      const validOps = pageOps.filter(op => op.origPageIndex >= 0 && op.origPageIndex < totalOrig);
      if (validOps.length === 0) throw new Error('Select at least one page to keep.');

      const copied = await outDoc.copyPages(
        srcDoc,
        validOps.map(op => op.origPageIndex)
      );
      for (let i = 0; i < copied.length; i++) {
        throwIfAborted(signal);
        const page = copied[i]!;
        const rot = validOps[i]!.rotation || 0;
        if (rot !== 0) {
          const cur = page.getRotation().angle || 0;
          page.setRotation(degrees((cur + rot) % 360));
        }
        outDoc.addPage(page);
      }

      progressPercent.value = 90;
      const outBytes = await outDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Organize failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 3. Split PDF (Ranges -> Single PDF, Selected Visual -> Single or ZIP, or Every N Pages -> ZIP)
  async function splitPdf(
    file: File,
    options: {
      mode: 'ranges_single' | 'visual_single' | 'every_n_zip';
      rangeStr?: string;
      selectedPages?: number[]; // 1-based page numbers
      everyN?: number;
    },
    signal?: AbortSignal
  ): Promise<SplitPdfResult> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Inspecting document pages...';

    const baseName = sanitizeFilename(file.name);

    try {
      const srcDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (srcDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be split.');
      const totalPages = srcDoc.getPageCount();

      if (options.mode === 'every_n_zip') {
        const chunks = parseEveryNPagesRanges(totalPages, options.everyN || 1);
        if (chunks.length === 0) throw new Error('Document has no pages to split.');

        if (chunks.length === 1) {
          const single = await PDFDocument.create();
          const copied = await single.copyPages(srcDoc, chunks[0]!);
          copied.forEach(p => single.addPage(p));
          const bytes = await single.save({ useObjectStreams: true });
          progressPercent.value = 100;
          return {
            blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
            filename: `${baseName}_part_1.pdf`,
            outputCount: 1,
            pageCount: chunks[0]!.length,
            isZip: false,
          };
        }

        const zip = new JSZip();
        for (let i = 0; i < chunks.length; i++) {
          throwIfAborted(signal);
          const group = chunks[i]!;
          statusMessage.value = `Creating split file ${i + 1} of ${chunks.length}...`;
          const partDoc = await PDFDocument.create();
          const copied = await partDoc.copyPages(srcDoc, group);
          copied.forEach(p => partDoc.addPage(p));
          const bytes = await partDoc.save({ useObjectStreams: true });
          const startPg = group[0]! + 1;
          const endPg = group[group.length - 1]! + 1;
          const partLabel = startPg === endPg ? `page_${String(startPg).padStart(3, '0')}` : `pages_${startPg}-${endPg}`;
          zip.file(`${baseName}_${partLabel}.pdf`, bytes);
          progressPercent.value = Math.round(15 + ((i + 1) / chunks.length) * 70);
        }

        statusMessage.value = 'Bundling split PDFs into ZIP...';
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        progressPercent.value = 100;
        return {
          blob: zipBlob,
          filename: `${baseName}_split_${chunks.length}_files.zip`,
          outputCount: chunks.length,
          pageCount: totalPages,
          isZip: true,
        };
      }

      // Single extracted PDF from either custom range or visual page selection
      const indices = options.mode === 'visual_single'
        ? Array.from(new Set((options.selectedPages || []).map(p => p - 1))).filter(i => i >= 0 && i < totalPages).sort((a, b) => a - b)
        : parsePageRange(options.rangeStr || '', totalPages);

      if (indices.length === 0) {
        throw new Error('No valid pages matched your selection.');
      }

      statusMessage.value = `Extracting ${indices.length} page(s)...`;
      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(srcDoc, indices);
      copied.forEach(p => outDoc.addPage(p));
      const bytes = await outDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;

      return {
        blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
        filename: `${baseName}_extracted_${indices.length}pg.pdf`,
        outputCount: 1,
        pageCount: indices.length,
        isZip: false,
      };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Split failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 4. Rotate PDF
  async function rotatePdf(file: File, pageRotations: Record<number, number>, signal?: AbortSignal): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 20;
    statusMessage.value = 'Applying page rotations...';

    try {
      const pdfDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (pdfDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be rotated.');
      const pages = pdfDoc.getPages();
      for (let i = 0; i < pages.length; i++) {
        throwIfAborted(signal);
        const delta = pageRotations[i + 1] || 0;
        if (delta !== 0) {
          const cur = pages[i]!.getRotation().angle || 0;
          pages[i]!.setRotation(degrees((cur + delta) % 360));
        }
      }
      progressPercent.value = 90;
      const bytes = await pdfDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Rotation failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 5. Remove Pages
  async function removePages(file: File, pagesToRemoveOneBased: number[], signal?: AbortSignal): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 20;
    statusMessage.value = 'Removing selected pages...';

    try {
      const srcDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (srcDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be modified.');
      const total = srcDoc.getPageCount();
      const removeSet = new Set(pagesToRemoveOneBased);
      const keepIndices: number[] = [];
      for (let i = 0; i < total; i++) {
        if (!removeSet.has(i + 1)) keepIndices.push(i);
      }
      if (keepIndices.length === 0) {
        throw new Error('Cannot remove all pages — at least 1 page must remain.');
      }

      throwIfAborted(signal);
      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(srcDoc, keepIndices);
      copied.forEach(p => outDoc.addPage(p));
      const bytes = await outDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Remove pages failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 6. Watermark PDF (Unicode & Currency `₹` Safe)
  async function watermarkPdf(
    file: File,
    options: {
      text: string;
      opacity: number;
      fontSize: number;
      rotationDeg: number;
      colorHex: string;
      position: 'center' | 'tiled' | 'bottom-right';
    },
    signal?: AbortSignal
  ): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Applying watermark overlay...';

    try {
      const text = (options.text || 'CONFIDENTIAL').trim().slice(0, 140);
      if (!text) throw new Error('Enter watermark text first.');

      const pdfDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (pdfDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be watermarked.');

      const pages = pdfDoc.getPages();
      const colorParsed = parseHexColor(options.colorHex);
      const colorRgb = rgb(colorParsed.r, colorParsed.g, colorParsed.b);
      const opacity = Math.max(0.05, Math.min(1, options.opacity ?? 0.25));
      const fontSize = Math.max(10, Math.min(120, options.fontSize || 42));
      const angleDeg = options.position === 'bottom-right' ? 0 : (options.rotationDeg ?? -35);

      const useVectorFont = isWinAnsiEncodable(text);
      const vectorFont = useVectorFont ? await pdfDoc.embedFont(StandardFonts.HelveticaBold) : null;
      const unicodeStamp = !useVectorFont
        ? await (async () => {
            const rendered = await renderUnicodeTextPng(text, fontSize, options.colorHex, true);
            const img = await pdfDoc.embedPng(rendered.pngBytes);
            return { img, width: rendered.width, height: rendered.height };
          })()
        : null;

      for (let i = 0; i < pages.length; i++) {
        throwIfAborted(signal);
        const page = pages[i]!;
        const { width, height } = page.getSize();

        const drawStampAt = (cx: number, cy: number, localScale = 1) => {
          if (vectorFont) {
            const fs = fontSize * localScale;
            const textW = vectorFont.widthOfTextAtSize(text, fs);
            const textH = vectorFont.heightAtSize(fs);
            page.drawText(text, {
              x: cx - textW / 2,
              y: cy - textH / 2,
              size: fs,
              font: vectorFont,
              color: colorRgb,
              opacity,
              rotate: degrees(angleDeg),
            });
          } else if (unicodeStamp) {
            const w = unicodeStamp.width * localScale;
            const h = unicodeStamp.height * localScale;
            page.drawImage(unicodeStamp.img, {
              x: cx - w / 2,
              y: cy - h / 2,
              width: w,
              height: h,
              opacity,
              rotate: degrees(angleDeg),
            });
          }
        };

        if (options.position === 'tiled') {
          const cols = 2;
          const rows = 3;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              drawStampAt(((c + 0.5) / cols) * width, ((r + 0.5) / rows) * height, 0.72);
            }
          }
        } else if (options.position === 'bottom-right') {
          drawStampAt(Math.max(80, width - 135), 34, 0.55);
        } else {
          drawStampAt(width / 2, height / 2, 1);
        }

        progressPercent.value = Math.round(15 + ((i + 1) / pages.length) * 80);
      }

      const bytes = await pdfDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Watermark failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 7. Page Numbers (Unicode-Safe)
  async function addPageNumbers(
    file: File,
    options: {
      prefix: string;
      alignment: 'left' | 'center' | 'right';
      fontSize: number;
      marginBottom: number;
      skipFirstPage?: boolean;
    },
    signal?: AbortSignal
  ): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 15;
    statusMessage.value = 'Stamping page numbers...';

    try {
      const pdfDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (pdfDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be numbered.');

      const pages = pdfDoc.getPages();
      const total = pages.length;
      const fontSize = Math.max(8, Math.min(28, options.fontSize || 10));
      const marginY = Math.max(10, Math.min(80, options.marginBottom || 22));
      const prefix = (options.prefix ?? 'Page ').slice(0, 60);

      let helvetica: Awaited<ReturnType<PDFDocument['embedFont']>> | null = null;

      for (let i = 0; i < total; i++) {
        throwIfAborted(signal);
        if (options.skipFirstPage && i === 0) continue;

        const page = pages[i]!;
        const { width } = page.getSize();
        const label = prefix.includes('{n}')
          ? prefix.replace(/\{n\}/g, String(i + 1)).replace(/\{total\}/g, String(total))
          : `${prefix}${i + 1} of ${total}`;

        if (isWinAnsiEncodable(label)) {
          if (!helvetica) helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
          const textW = helvetica.widthOfTextAtSize(label, fontSize);
          const x = options.alignment === 'left'
            ? 28
            : options.alignment === 'right'
              ? Math.max(20, width - textW - 28)
              : (width - textW) / 2;
          page.drawText(label, {
            x,
            y: marginY,
            size: fontSize,
            font: helvetica,
            color: rgb(0.28, 0.33, 0.41),
          });
        } else {
          const rendered = await renderUnicodeTextPng(label, fontSize, '#475569', false);
          const img = await pdfDoc.embedPng(rendered.pngBytes);
          const x = options.alignment === 'left'
            ? 28
            : options.alignment === 'right'
              ? Math.max(20, width - rendered.width - 28)
              : (width - rendered.width) / 2;
          page.drawImage(img, { x, y: marginY - 4, width: rendered.width, height: rendered.height });
        }

        progressPercent.value = Math.round(20 + ((i + 1) / total) * 75);
      }

      const bytes = await pdfDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Page numbering failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 8. NEW ERP Tool: Sign / Firm Seal Stamp Overlay
  async function stampPdf(
    file: File,
    stampFile: File,
    options: {
      targetMode: 'last' | 'all' | 'custom';
      rangeStr?: string;
      position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center';
      widthPercent: number;
      opacity: number;
    },
    signal?: AbortSignal
  ): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Embedding firm seal / signature image...';

    try {
      const pdfDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      if (pdfDoc.isEncrypted) throw new Error('Password-protected PDFs cannot be stamped.');

      const { bytes: stampBytes, kind } = await readImageFileAsPngOrJpg(stampFile);
      const embeddedStamp = kind === 'jpg'
        ? await pdfDoc.embedJpg(stampBytes)
        : await pdfDoc.embedPng(stampBytes);

      const total = pdfDoc.getPageCount();
      let targetIndices: number[] = [];
      if (options.targetMode === 'last') {
        targetIndices = total > 0 ? [total - 1] : [];
      } else if (options.targetMode === 'all') {
        targetIndices = Array.from({ length: total }, (_, idx) => idx);
      } else {
        targetIndices = parsePageRange(options.rangeStr || '', total);
      }
      if (targetIndices.length === 0) throw new Error('No target pages matched for stamping.');

      const pages = pdfDoc.getPages();
      const widthFrac = Math.max(0.08, Math.min(0.65, (options.widthPercent || 22) / 100));
      const opacity = Math.max(0.15, Math.min(1, options.opacity ?? 0.95));
      const aspect = embeddedStamp.height / Math.max(1, embeddedStamp.width);
      const margin = 28;

      for (let i = 0; i < targetIndices.length; i++) {
        throwIfAborted(signal);
        const page = pages[targetIndices[i]!]!;
        const { width, height } = page.getSize();
        const drawW = width * widthFrac;
        const drawH = drawW * aspect;

        let x = width - drawW - margin;
        let y = margin;
        if (options.position === 'bottom-left') {
          x = margin;
          y = margin;
        } else if (options.position === 'top-right') {
          x = width - drawW - margin;
          y = height - drawH - margin;
        } else if (options.position === 'top-left') {
          x = margin;
          y = height - drawH - margin;
        } else if (options.position === 'center') {
          x = (width - drawW) / 2;
          y = (height - drawH) / 2;
        }

        page.drawImage(embeddedStamp, { x, y, width: drawW, height: drawH, opacity });
        progressPercent.value = Math.round(25 + ((i + 1) / targetIndices.length) * 65);
      }

      const outBytes = await pdfDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'PDF stamping failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 9. NEW Security Tool: Flatten Forms & Scrub Metadata / Active Content
  async function flattenAndCleanPdf(
    file: File,
    options: { stripMetadata: boolean; flattenForms: boolean },
    signal?: AbortSignal
  ): Promise<FlattenSecurityResult> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Auditing document metadata & active fields...';

    const baseName = sanitizeFilename(file.name);

    try {
      const beforeMeta = await inspectPdf(file);
      if (beforeMeta.isEncrypted) {
        throw new Error('Password-protected PDFs must be unlocked before scrubbing.');
      }

      throwIfAborted(signal);
      const srcDoc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });

      let fieldsFlattened = 0;
      if (options.flattenForms) {
        try {
          const form = srcDoc.getForm();
          fieldsFlattened = form.getFields().length;
          if (fieldsFlattened > 0) {
            form.flatten();
          }
        } catch {
          fieldsFlattened = 0;
        }
      }

      throwIfAborted(signal);
      progressPercent.value = 50;
      statusMessage.value = 'Rebuilding clean PDF container without hidden catalog scripts...';

      // Rebuild pages into a fresh PDFDocument catalog — strips document-level /OpenAction,
      // /Names/JavaScript, /StructTreeRoot, /PieceInfo, and embedded XML XMP Metadata streams.
      const cleanDoc = await PDFDocument.create();
      const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      copied.forEach(p => cleanDoc.addPage(p));

      if (options.stripMetadata) {
        cleanDoc.setTitle('');
        cleanDoc.setAuthor('');
        cleanDoc.setSubject('');
        cleanDoc.setCreator('');
        cleanDoc.setProducer('');
        cleanDoc.setKeywords([]);
      } else {
        if (beforeMeta.title) cleanDoc.setTitle(beforeMeta.title);
        if (beforeMeta.author) cleanDoc.setAuthor(beforeMeta.author);
        if (beforeMeta.subject) cleanDoc.setSubject(beforeMeta.subject);
      }

      const cleanBytes = await cleanDoc.save({ useObjectStreams: true });
      const verifyDoc = await PDFDocument.load(cleanBytes, { ignoreEncryption: true });
      const afterMeta: PdfMetadataSummary = {
        numPages: verifyDoc.getPageCount(),
        title: verifyDoc.getTitle() || '',
        author: verifyDoc.getAuthor() || '',
        subject: verifyDoc.getSubject() || '',
        creator: verifyDoc.getCreator() || '',
        producer: verifyDoc.getProducer() || '',
        keywords: verifyDoc.getKeywords() || '',
        creationDate: verifyDoc.getCreationDate() ? verifyDoc.getCreationDate()!.toISOString() : '',
        modDate: verifyDoc.getModificationDate() ? verifyDoc.getModificationDate()!.toISOString() : '',
        isEncrypted: verifyDoc.isEncrypted,
      };

      progressPercent.value = 100;
      return {
        blob: new Blob([new Uint8Array(cleanBytes)], { type: 'application/pdf' }),
        filename: `${baseName}_scrubbed.pdf`,
        beforeMeta,
        afterMeta,
        fieldsFlattened,
        pagesProcessed: afterMeta.numPages,
      };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Privacy scrub failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 10. Images to PDF (with A4 / Letter / Original Presets & Margins)
  async function imagesToPdf(
    items: { file: File; rotation?: number }[],
    options?: {
      pagePreset?: 'a4-portrait' | 'a4-landscape' | 'letter' | 'original';
      margin?: 'none' | 'compact' | 'standard';
    },
    signal?: AbortSignal
  ): Promise<Blob> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Packing images into PDF pages...';

    const preset = options?.pagePreset || 'a4-portrait';
    const marginPt = options?.margin === 'none' ? 0 : options?.margin === 'standard' ? 36 : 16;

    try {
      const pdfDoc = await PDFDocument.create();

      for (let i = 0; i < items.length; i++) {
        throwIfAborted(signal);
        const item = items[i]!;
        statusMessage.value = `Embedding image ${i + 1} of ${items.length}...`;

        const { bytes, kind } = await readImageFileAsPngOrJpg(item.file);
        const embedded = kind === 'jpg'
          ? await pdfDoc.embedJpg(bytes)
          : await pdfDoc.embedPng(bytes);

        const imgW = embedded.width;
        const imgH = embedded.height;

        let pageW = imgW;
        let pageH = imgH;
        if (preset === 'a4-portrait') {
          pageW = 595.28;
          pageH = 841.89;
        } else if (preset === 'a4-landscape') {
          pageW = 841.89;
          pageH = 595.28;
        } else if (preset === 'letter') {
          pageW = 612;
          pageH = 792;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const usableW = Math.max(40, pageW - (preset === 'original' ? 0 : marginPt * 2));
        const usableH = Math.max(40, pageH - (preset === 'original' ? 0 : marginPt * 2));
        const fitScale = preset === 'original' ? 1 : Math.min(usableW / imgW, usableH / imgH);
        const drawW = imgW * fitScale;
        const drawH = imgH * fitScale;

        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        if (item.rotation) {
          page.setRotation(degrees(item.rotation % 360));
        }

        progressPercent.value = Math.round(15 + ((i + 1) / items.length) * 80);
      }

      const bytes = await pdfDoc.save({ useObjectStreams: true });
      progressPercent.value = 100;
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Images to PDF failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // --- Compression internals ---
  async function transformStreamBytes(bytes: Uint8Array, mode: 'deflate' | 'inflate'): Promise<Uint8Array | null> {
    try {
      if (mode === 'deflate' && typeof CompressionStream === 'undefined') return null;
      if (mode === 'inflate' && typeof DecompressionStream === 'undefined') return null;
      const stream = mode === 'deflate' ? new CompressionStream('deflate') : new DecompressionStream('deflate');
      const writer = stream.writable.getWriter();
      const reader = stream.readable.getReader();

      const readPromise = (async () => {
        const chunks: Uint8Array[] = [];
        let totalLen = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            totalLen += value.byteLength;
          }
        }
        const merged = new Uint8Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        return merged;
      })();

      await writer.write(bytes.slice());
      await writer.close();
      return await readPromise;
    } catch {
      return null;
    }
  }

  function getSingleFilterName(dict: PDFRawStream['dict'], context: PDFDocument['context']): PDFName | null {
    const rawFilter = context.lookup(dict.get(PDFName.of('Filter')));
    if (rawFilter instanceof PDFName) return rawFilter;
    if (rawFilter instanceof PDFArray && rawFilter.size() === 1) {
      const first = context.lookup(rawFilter.get(0));
      return first instanceof PDFName ? first : null;
    }
    return null;
  }

  function getColorSpaceChannels(dict: PDFRawStream['dict'], context: PDFDocument['context']): 1 | 3 | null {
    const cs = context.lookup(dict.get(PDFName.of('ColorSpace')));
    if (cs === PDFName.of('DeviceRGB')) return 3;
    if (cs === PDFName.of('DeviceGray')) return 1;
    if (cs instanceof PDFArray && cs.size() >= 2 && context.lookup(cs.get(0)) === PDFName.of('ICCBased')) {
      const iccStream = context.lookup(cs.get(1));
      if (iccStream instanceof PDFRawStream) {
        const nObj = iccStream.dict.get(PDFName.of('N'));
        if (nObj instanceof PDFNumber && (nObj.asNumber() === 1 || nObj.asNumber() === 3)) {
          return nObj.asNumber() as 1 | 3;
        }
      }
    }
    return null;
  }

  async function recompressImageStream(
    obj: PDFRawStream,
    context: PDFDocument['context'],
    maxDim: number,
    quality: number
  ): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
    if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return null;

    const dict = obj.dict;
    if (
      dict.has(PDFName.of('SMask'))
      || dict.has(PDFName.of('Mask'))
      || dict.get(PDFName.of('ImageMask')) === context.obj(true)
      || dict.has(PDFName.of('Decode'))
    ) {
      return null;
    }

    const filterName = getSingleFilterName(dict, context);
    const channels = getColorSpaceChannels(dict, context);
    if (!channels) return null;

    const widthObj = context.lookup(dict.get(PDFName.of('Width')));
    const heightObj = context.lookup(dict.get(PDFName.of('Height')));
    const origW = widthObj instanceof PDFNumber ? widthObj.asNumber() : 0;
    const origH = heightObj instanceof PDFNumber ? heightObj.asNumber() : 0;
    if (origW <= 0 || origH <= 0 || obj.contents.byteLength < 4096) return null;

    let bitmap: ImageBitmap | null = null;
    try {
      if (filterName === PDFName.of('DCTDecode')) {
        bitmap = await createImageBitmap(new Blob([obj.contents.slice()], { type: 'image/jpeg' }));
      } else if (filterName === PDFName.of('FlateDecode') && !dict.has(PDFName.of('DecodeParms'))) {
        const bpcObj = context.lookup(dict.get(PDFName.of('BitsPerComponent')));
        const bpc = bpcObj instanceof PDFNumber ? bpcObj.asNumber() : 8;
        if (bpc !== 8) return null;

        const rawPixels = await transformStreamBytes(obj.contents, 'inflate');
        if (!rawPixels || rawPixels.byteLength !== origW * origH * channels) return null;

        const rgba = new Uint8ClampedArray(origW * origH * 4);
        if (channels === 3) {
          for (let i = 0, j = 0; i < rawPixels.byteLength; i += 3, j += 4) {
            rgba[j] = rawPixels[i]!;
            rgba[j + 1] = rawPixels[i + 1]!;
            rgba[j + 2] = rawPixels[i + 2]!;
            rgba[j + 3] = 255;
          }
        } else {
          for (let i = 0, j = 0; i < rawPixels.byteLength; i++, j += 4) {
            const g = rawPixels[i]!;
            rgba[j] = g;
            rgba[j + 1] = g;
            rgba[j + 2] = g;
            rgba[j + 3] = 255;
          }
        }
        bitmap = await createImageBitmap(new ImageData(rgba, origW, origH));
      } else {
        return null;
      }

      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      try {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(bitmap, 0, 0, targetW, targetH);
        const jpegBytes = new Uint8Array(await canvasToArrayBuffer(canvas, 'image/jpeg', quality));
        if (jpegBytes.byteLength === 0 || jpegBytes.byteLength >= obj.contents.byteLength * 0.92) {
          return null;
        }
        return { bytes: jpegBytes, width: targetW, height: targetH };
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    } catch {
      return null;
    } finally {
      bitmap?.close();
    }
  }

  // 11. Smart 3-Tier Compress PDF
  async function compressPdf(
    file: File,
    level: 'lossless' | 'balanced' | 'extreme',
    signal?: AbortSignal
  ): Promise<{ blob: Blob; stats: CompressionStats }> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Analyzing internal PDF streams...';

    const originalBuffer = new Uint8Array(await file.arrayBuffer());
    const originalSize = originalBuffer.byteLength;

    try {
      const loadedDoc = await PDFDocument.load(originalBuffer.slice(), { ignoreEncryption: true });
      if (loadedDoc.isEncrypted) {
        throw new Error('Password-protected PDFs cannot be compressed safely.');
      }

      let workDoc: PDFDocument = loadedDoc;
      try {
        const cleanDoc = await PDFDocument.create();
        const copied = await cleanDoc.copyPages(loadedDoc, loadedDoc.getPageIndices());
        copied.forEach(p => cleanDoc.addPage(p));
        workDoc = cleanDoc;
      } catch {
        workDoc = loadedDoc;
      }

      const recompressImages = level !== 'lossless';
      const maxImgDim = level === 'extreme' ? 880 : 1320;
      const imageQuality = level === 'extreme' ? 0.44 : 0.68;

      progressPercent.value = 35;
      statusMessage.value = recompressImages ? 'Optimizing & re-encoding images...' : 'Deflating structural streams...';

      let processed = 0;
      for (const [ref, obj] of workDoc.context.enumerateIndirectObjects()) {
        throwIfAborted(signal);
        if (obj instanceof PDFRawStream) {
          const dict = obj.dict;
          const objType = workDoc.context.lookup(dict.get(PDFName.of('Type')));
          if (objType === PDFName.of('ObjStm') || objType === PDFName.of('XRef')) continue;

          const subtype = workDoc.context.lookup(dict.get(PDFName.of('Subtype')));
          if (recompressImages && subtype === PDFName.of('Image')) {
            const recompressed = await recompressImageStream(obj, workDoc.context, maxImgDim, imageQuality);
            if (recompressed) {
              const newDict = dict.clone(workDoc.context);
              newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
              newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
              newDict.set(PDFName.of('BitsPerComponent'), workDoc.context.obj(8));
              newDict.set(PDFName.of('Width'), workDoc.context.obj(recompressed.width));
              newDict.set(PDFName.of('Height'), workDoc.context.obj(recompressed.height));
              newDict.set(PDFName.of('Length'), workDoc.context.obj(recompressed.bytes.byteLength));
              newDict.delete(PDFName.of('DecodeParms'));
              newDict.delete(PDFName.of('Decode'));
              workDoc.context.assign(ref, PDFRawStream.of(newDict, recompressed.bytes));
            }
          } else if (!dict.has(PDFName.of('Filter')) && !dict.has(PDFName.of('DecodeParms')) && obj.contents.byteLength > 64) {
            const deflated = await transformStreamBytes(obj.contents, 'deflate');
            if (deflated && deflated.byteLength > 0 && deflated.byteLength < obj.contents.byteLength) {
              const newDict = dict.clone(workDoc.context);
              newDict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
              newDict.set(PDFName.of('Length'), workDoc.context.obj(deflated.byteLength));
              workDoc.context.assign(ref, PDFRawStream.of(newDict, deflated));
            }
          }
        }
        processed++;
        if (processed % 60 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }

      progressPercent.value = 82;
      statusMessage.value = 'Packing optimized PDF structure...';
      const candidateBytes = new Uint8Array(await workDoc.save({ useObjectStreams: true }));
      const finalBytes = candidateBytes.byteLength > 0 && candidateBytes.byteLength < originalSize
        ? candidateBytes
        : originalBuffer;

      const compressedSize = finalBytes.byteLength;
      const savedBytes = Math.max(0, originalSize - compressedSize);
      const savedPercentage = originalSize > 0 ? Math.round((savedBytes / originalSize) * 100) : 0;

      progressPercent.value = 100;
      return {
        blob: new Blob([finalBytes], { type: 'application/pdf' }),
        stats: { originalSize, compressedSize, savedBytes, savedPercentage },
      };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'Compression failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 12. PDF to Images
  async function pdfToImages(
    file: File,
    options: { format: 'png' | 'jpeg' | 'webp'; dpiScale: number; selectedPages?: number[] },
    signal?: AbortSignal
  ): Promise<PdfToImageResult> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 5;
    statusMessage.value = 'Preparing page rasterizer...';

    const baseName = sanitizeFilename(file.name);
    const format = options.format || 'png';
    const requestedScale = options.dpiScale || 2;
    const ext = format === 'jpeg' ? 'jpg' : format;

    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const proxy = await getDocumentProxy(buffer);
      const totalPages = Math.min(proxy.numPages, MAX_PDF_STUDIO_PAGES);
      const targetPages = options.selectedPages && options.selectedPages.length > 0
        ? options.selectedPages.filter(p => p >= 1 && p <= totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);

      const outputImages: PageImageOutput[] = [];
      try {
        for (let i = 0; i < targetPages.length; i++) {
          throwIfAborted(signal);
          const pageNum = targetPages[i]!;
          statusMessage.value = `Rendering page ${pageNum} (${i + 1}/${targetPages.length})...`;
          const page = await proxy.getPage(pageNum);
          const baseVp = page.getViewport({ scale: 1 });
          const scale = computeSafeRenderScale(baseVp.width, baseVp.height, requestedScale);
          const vp = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error(`Canvas 2D failed on page ${pageNum}.`);

          try {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await (page as any).render({ canvas, canvasContext: ctx, viewport: vp }).promise;
            const mimeType = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
            const blob = await canvasToBlob(canvas, mimeType, 0.92);
            const dataUrl = canvas.toDataURL(mimeType, 0.92);
            outputImages.push({
              pageNumber: pageNum,
              filename: `${baseName}_page_${String(pageNum).padStart(2, '0')}.${ext}`,
              dataUrl,
              blob,
              sizeFormatted: formatBytes(blob.size),
            });
          } finally {
            canvas.width = 0;
            canvas.height = 0;
            (page as any).cleanup?.();
          }
          progressPercent.value = Math.round(10 + ((i + 1) / targetPages.length) * 75);
        }
      } finally {
        await (proxy as any).cleanup?.().catch(() => {});
        await (proxy as any).destroy?.().catch(() => {});
      }

      let zipBlob: Blob | undefined;
      let zipFilename: string | undefined;
      if (outputImages.length > 1) {
        statusMessage.value = `Packaging ${outputImages.length} images into ZIP...`;
        const zip = new JSZip();
        outputImages.forEach(img => zip.file(img.filename, img.blob));
        zipBlob = await zip.generateAsync({ type: 'blob' });
        zipFilename = `${baseName}_images_${format.toUpperCase()}.zip`;
      }

      progressPercent.value = 100;
      return { images: outputImages, zipBlob, zipFilename };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'PDF to images failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // --- Shared 2D Spatial Layout Parser ---
  interface LayoutToken {
    str: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
  }

  interface VisualLine {
    y: number;
    fontSize: number;
    tokens: { str: string; x: number; width: number; fontSize: number }[];
    fullText: string;
  }

  interface LayoutBlock {
    type: 'heading' | 'paragraph' | 'table';
    level?: 1 | 2;
    text?: string;
    rows?: (string | number)[][];
    columnWidthRatios?: number[];
  }

  function buildVisualLine(rawTokens: LayoutToken[]): VisualLine {
    rawTokens.sort((a, b) => a.x - b.x);
    const merged: { str: string; x: number; width: number; fontSize: number }[] = [];
    let current: { str: string; x: number; width: number; fontSize: number } | null = null;

    for (const tok of rawTokens) {
      if (!current) {
        current = { str: tok.str, x: tok.x, width: tok.width, fontSize: tok.fontSize || 10 };
      } else {
        const gap = tok.x - (current.x + current.width);
        const mergeThreshold = Math.max(current.fontSize, tok.fontSize || 10) * 0.65;
        if (gap <= mergeThreshold) {
          current.str += (gap > 0.5 ? ' ' : '') + tok.str;
          current.width = tok.x + tok.width - current.x;
        } else {
          merged.push(current);
          current = { str: tok.str, x: tok.x, width: tok.width, fontSize: tok.fontSize || 10 };
        }
      }
    }
    if (current) merged.push(current);

    return {
      y: rawTokens.reduce((sum, t) => sum + t.y, 0) / rawTokens.length,
      fontSize: Math.max(...merged.map(m => m.fontSize), 10),
      tokens: merged,
      fullText: merged.map(m => m.str).join(' '),
    };
  }

  function inferTableGrid(lines: VisualLine[]): { rows: (string | number)[][]; columnWidthRatios: number[] } {
    const starts = lines.flatMap(l => l.tokens.map(t => t.x)).sort((a, b) => a - b);
    const clusters: { center: number; items: number[] }[] = [];
    for (const x of starts) {
      const match = clusters.find(c => Math.abs(c.center - x) < 24);
      if (match) {
        match.items.push(x);
        match.center = match.items.reduce((s, v) => s + v, 0) / match.items.length;
      } else {
        clusters.push({ center: x, items: [x] });
      }
    }
    clusters.sort((a, b) => a.center - b.center);

    const boundaries: number[] = [];
    for (let i = 0; i < clusters.length - 1; i++) {
      boundaries.push((clusters[i]!.center + clusters[i + 1]!.center) / 2);
    }
    const getColIndex = (x: number) => {
      for (let b = 0; b < boundaries.length; b++) {
        if (x < boundaries[b]!) return b;
      }
      return boundaries.length;
    };

    const numCols = Math.max(1, clusters.length);
    const rawWidths: number[] = [];
    let prevBound = (clusters[0]?.center || 50) - 10;
    for (let i = 0; i < numCols; i++) {
      const nextBound = i < boundaries.length ? boundaries[i]! : (clusters[numCols - 1]?.center || 500) + 60;
      rawWidths.push(Math.max(30, nextBound - prevBound));
      prevBound = nextBound;
    }
    const totalW = rawWidths.reduce((s, v) => s + v, 0) || 1;
    const columnWidthRatios = rawWidths.map(w => Math.max(8, Math.round((w / totalW) * 100)));

    const rows: (string | number)[][] = [];
    for (const line of lines) {
      const cells = new Array<string>(numCols).fill('');
      for (const tok of line.tokens) {
        const idx = getColIndex(tok.x);
        cells[idx] = cells[idx] ? `${cells[idx]} ${tok.str}` : tok.str;
      }
      rows.push(
        cells.map((raw) => {
          const str = String(raw).trim();
          const cleanNum = str.replace(/^(INR|Rs\.?|[₹$€£])\s*/i, '').replace(/^\((.+)\)$/, '-$1').replace(/,/g, '');
          if (/^[-+]?\d+(\.\d+)?$/.test(cleanNum) && !Number.isNaN(Number(cleanNum))) {
            return Number(cleanNum);
          }
          return str;
        })
      );
    }

    return { rows, columnWidthRatios };
  }

  function parseLayoutPage(rawItems: LayoutToken[]): LayoutBlock[] {
    const items = rawItems.filter(it => it.str && it.str.trim());
    if (items.length === 0) return [];

    const fontSizes = items.map(it => it.fontSize || 10).sort((a, b) => a - b);
    const medianFont = fontSizes[Math.floor(fontSizes.length / 2)] || 10;
    items.sort((a, b) => b.y - a.y || a.x - b.x);

    const lines: VisualLine[] = [];
    let curLine: LayoutToken[] = [];
    let curY: number | null = null;
    for (const item of items) {
      const thresh = Math.max(3.5, (item.fontSize || 10) * 0.45);
      if (curY === null || Math.abs(item.y - curY) > thresh) {
        if (curLine.length > 0) lines.push(buildVisualLine(curLine));
        curLine = [item];
        curY = item.y;
      } else {
        curLine.push(item);
      }
    }
    if (curLine.length > 0) lines.push(buildVisualLine(curLine));

    const blocks: LayoutBlock[] = [];
    let tableBuf: VisualLine[] = [];
    const flushTable = () => {
      if (tableBuf.length === 0) return;
      if (tableBuf.length === 1 && tableBuf[0]!.tokens.length === 1) {
        blocks.push({ type: 'paragraph', text: tableBuf[0]!.fullText });
      } else {
        const { rows, columnWidthRatios } = inferTableGrid(tableBuf);
        blocks.push({ type: 'table', rows, columnWidthRatios });
      }
      tableBuf = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const isH1 = line.fontSize >= medianFont * 1.35;
      const isH2 = line.fontSize >= medianFont * 1.18 && line.fontSize < medianFont * 1.35;
      if (isH1 || isH2) {
        flushTable();
        blocks.push({ type: 'heading', level: isH1 ? 1 : 2, text: line.fullText });
        continue;
      }
      if (line.tokens.length >= 2) {
        tableBuf.push(line);
        continue;
      }
      if (tableBuf.length >= 2 && lines[i + 1] && lines[i + 1]!.tokens.length >= 2) {
        tableBuf.push(line);
        continue;
      }
      flushTable();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'paragraph' && prev.text) {
        prev.text += ` ${line.fullText}`;
      } else {
        blocks.push({ type: 'paragraph', text: line.fullText });
      }
    }
    flushTable();
    return blocks;
  }

  // 13. PDF to Excel / CSV
  async function pdfToExcel(
    file: File,
    options?: { format?: 'xlsx' | 'csv'; sheetMode?: 'multi_sheet' | 'single_sheet'; tableOnly?: boolean },
    signal?: AbortSignal
  ): Promise<PdfToExcelResult> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Extracting 2D spatial text coordinates...';

    const baseName = sanitizeFilename(file.name);
    const format = options?.format || 'xlsx';
    const sheetMode = options?.sheetMode || 'multi_sheet';

    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const extracted = await extractTextItems(buffer, signal);

      let totalRows = 0;
      let maxCols = 0;
      let totalTables = 0;
      const previewRows: (string | number)[][] = [];
      const allRows: (string | number)[][] = [];

      const workbook = format === 'xlsx' ? new ExcelJS.Workbook() : null;
      if (workbook) {
        workbook.creator = 'BusinessPro PDF Studio';
        workbook.created = new Date();
      }
      let singleSheet: ExcelJS.Worksheet | null = null;

      for (let p = 0; p < extracted.totalPages; p++) {
        throwIfAborted(signal);
        const blocks = parseLayoutPage(extracted.items[p] || []);
        const sheet = workbook
          ? sheetMode === 'single_sheet'
            ? (singleSheet || (singleSheet = workbook.addWorksheet('Extracted Data')))
            : workbook.addWorksheet(extracted.totalPages === 1 ? 'Extracted Data' : `Page ${p + 1}`)
          : null;

        if (sheet && p > 0 && sheetMode === 'single_sheet') {
          sheet.addRow([]);
          const marker = sheet.addRow([`--- Page ${p + 1} ---`]);
          marker.font = { bold: true, italic: true, color: { argb: 'FF64748B' } };
          sheet.addRow([]);
        }

        for (const block of blocks) {
          if ((block.type === 'heading' || block.type === 'paragraph') && !options?.tableOnly) {
            allRows.push([block.text || '']);
            if (sheet) {
              const r = sheet.addRow([block.text]);
              r.font = block.type === 'heading'
                ? { bold: true, size: block.level === 1 ? 14 : 12, color: { argb: 'FF1E293B' } }
                : { italic: true, size: 9.5, color: { argb: 'FF475569' } };
            }
          } else if (block.type === 'table' && block.rows && block.rows.length > 0) {
            totalTables++;
            maxCols = Math.max(maxCols, block.rows[0]?.length || 0);
            totalRows += block.rows.length;
            if (sheet) sheet.addRow([]);

            block.rows.forEach((row, rIdx) => {
              allRows.push(row);
              if (previewRows.length < 10) previewRows.push(row);
              if (sheet) {
                const added = sheet.addRow(row);
                const isHeader = rIdx === 0;
                added.height = isHeader ? 22 : 19;
                added.font = isHeader
                  ? { bold: true, color: { argb: 'FF1E293B' } }
                  : { color: { argb: 'FF0F172A' } };
                added.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: isHeader ? 'FFE0E7FF' : rIdx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF' },
                };
                added.eachCell({ includeEmpty: true }, (cell) => {
                  cell.border = {
                    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                    right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                  };
                  if (typeof cell.value === 'number') {
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    cell.numFmt = Number.isInteger(cell.value) ? '#,##0' : '#,##0.00';
                  }
                });
              }
            });
            if (sheet) sheet.addRow([]);
          }
        }

        if (sheet) {
          const colCount = sheet.actualColumnCount || sheet.columnCount || 1;
          for (let c = 1; c <= colCount; c++) {
            const col = sheet.getColumn(c);
            let maxLen = 12;
            col.eachCell({ includeEmpty: false }, (cell) => {
              const s = cell.value ? String(cell.value) : '';
              maxLen = Math.max(maxLen, Math.min(s.length, 55));
            });
            col.width = maxLen + 4;
          }
        }
        progressPercent.value = Math.round(15 + ((p + 1) / Math.max(1, extracted.totalPages)) * 75);
      }

      if (format === 'csv') {
        statusMessage.value = 'Generating UTF-8 CSV with formula safety...';
        const csv = `\uFEFF${allRows.map(r => r.map(sanitizeCsvCell).join(',')).join('\n')}`;
        progressPercent.value = 100;
        return {
          data: csv,
          filename: `${baseName}.csv`,
          rowCount: totalRows,
          colCount: maxCols,
          tableCount: totalTables,
          previewRows,
        };
      }

      statusMessage.value = 'Compiling Excel workbook...';
      const xlsxBuf = await workbook!.xlsx.writeBuffer();
      progressPercent.value = 100;
      return {
        data: new Uint8Array(xlsxBuf),
        filename: `${baseName}.xlsx`,
        rowCount: totalRows,
        colCount: maxCols,
        tableCount: totalTables,
        previewRows,
      };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'PDF to Excel failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  // 14. PDF to Word (.docx)
  async function pdfToWord(
    file: File,
    options?: { preservePageBreaks?: boolean },
    signal?: AbortSignal
  ): Promise<PdfToWordResult> {
    isProcessing.value = true;
    errorMessage.value = null;
    progressPercent.value = 10;
    statusMessage.value = 'Extracting document typography & tables...';

    const baseName = sanitizeFilename(file.name);

    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const extracted = await extractTextItems(buffer, signal);
      const docElements: (Paragraph | Table)[] = [];
      let totalParagraphs = 0;
      let totalTables = 0;
      let totalHeadings = 0;

      for (let p = 0; p < extracted.totalPages; p++) {
        throwIfAborted(signal);
        const blocks = parseLayoutPage(extracted.items[p] || []);
        if (blocks.length === 0) continue;

        if (docElements.length > 0 && options?.preservePageBreaks !== false) {
          docElements.push(new Paragraph({ children: [new PageBreak()] }));
        }

        for (const block of blocks) {
          if (block.type === 'heading') {
            totalHeadings++;
            docElements.push(
              new Paragraph({
                text: block.text || '',
                heading: block.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
                spacing: { before: 240, after: 120 },
              })
            );
          } else if (block.type === 'paragraph') {
            totalParagraphs++;
            docElements.push(
              new Paragraph({
                children: [new TextRun({ text: block.text || '', size: 22 })],
                spacing: { before: 80, after: 140, line: 276 },
              })
            );
          } else if (block.type === 'table' && block.rows && block.rows.length > 0) {
            totalTables++;
            const numCols = Math.max(1, block.rows[0]?.length || 1);
            const widths = block.columnWidthRatios || new Array(numCols).fill(Math.round(100 / numCols));
            const tableRows = block.rows.map((row, rIdx) => {
              const isHeader = rIdx === 0;
              return new TableRow({
                tableHeader: isHeader,
                children: row.map((val, cIdx) => new TableCell({
                  width: { size: widths[cIdx] || Math.round(100 / numCols), type: WidthType.PERCENTAGE },
                  shading: isHeader
                    ? { fill: 'E0E7FF' }
                    : rIdx % 2 === 1
                      ? { fill: 'F8FAFC' }
                      : undefined,
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      alignment: typeof val === 'number' ? AlignmentType.RIGHT : AlignmentType.LEFT,
                      children: [
                        new TextRun({
                          text: String(val ?? ''),
                          bold: isHeader,
                          color: '1E293B',
                          size: 20,
                        }),
                      ],
                    }),
                  ],
                })),
              });
            });

            docElements.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: tableRows,
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  bottom: { style: 'single' as any, size: 4, color: 'CBD5E1' },
                  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                  insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                },
              })
            );
          }
        }
        progressPercent.value = Math.round(15 + ((p + 1) / Math.max(1, extracted.totalPages)) * 75);
      }

      statusMessage.value = 'Building Word DOCX file...';
      const wordDoc = new Document({
        creator: 'BusinessPro PDF Studio',
        title: baseName,
        sections: [{
          properties: {},
          children: docElements.length > 0
            ? docElements
            : [new Paragraph({ text: 'No extractable text found (PDF may contain scanned images).' })],
        }],
      });
      const blob = await Packer.toBlob(wordDoc);
      progressPercent.value = 100;
      return {
        blob,
        filename: `${baseName}.docx`,
        paragraphsCount: totalParagraphs,
        tablesCount: totalTables,
        headingsCount: totalHeadings,
      };
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : 'PDF to Word failed';
      throw err;
    } finally {
      isProcessing.value = false;
    }
  }

  return {
    isProcessing,
    progressPercent,
    statusMessage,
    errorMessage,
    downloadBlob,
    formatBytes,
    parsePageRange,
    inspectPdf,
    renderPageThumbnail,
    renderThumbnailBatch,
    mergePdfs,
    organizePdf,
    splitPdf,
    rotatePdf,
    removePages,
    watermarkPdf,
    addPageNumbers,
    stampPdf,
    flattenAndCleanPdf,
    imagesToPdf,
    compressPdf,
    pdfToImages,
    pdfToExcel,
    pdfToWord,
  };
}
