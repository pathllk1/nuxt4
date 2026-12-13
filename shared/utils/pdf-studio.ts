export type PdfToolCategory = 'organize' | 'optimize' | 'convert' | 'security';

export interface PdfStudioToolMeta {
  id: string;
  title: string;
  tagline: string;
  description: string;
  icon: string;
  category: PdfToolCategory;
  badge: string;
  accept: string;
  allowMultiple: boolean;
  actionLabel: string;
  /** Light enterprise accent scheme — avoids heavy dark headers */
  accentBg: string;
  accentText: string;
  accentBorder: string;
}

export const MAX_PDF_STUDIO_FILES = 50;
export const MAX_PDF_STUDIO_FILE_BYTES = 150 * 1024 * 1024; // 150 MB guard against browser OOM
export const MAX_PDF_STUDIO_PAGES = 1000;

export const PDF_STUDIO_TOOLS: PdfStudioToolMeta[] = [
  {
    id: 'merge',
    title: 'Merge PDF',
    tagline: 'Combine bills & documents in seconds',
    description: 'Join multiple PDFs into one clean file. Drag cards to reorder or rotate files before merging.',
    icon: 'i-lucide-combine',
    category: 'organize',
    badge: 'Popular',
    accept: '.pdf,application/pdf',
    allowMultiple: true,
    actionLabel: 'Merge & Download PDF',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
    accentBorder: 'border-indigo-200',
  },
  {
    id: 'organize',
    title: 'Organize PDF',
    tagline: 'Sort, rotate, and delete pages',
    description: 'Visual page organizer to rearrange page order, rotate crooked scans, and drop unwanted sheets.',
    icon: 'i-lucide-layout-grid',
    category: 'organize',
    badge: 'Visual',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Apply Order & Save PDF',
    accentBg: 'bg-sky-50',
    accentText: 'text-sky-700',
    accentBorder: 'border-sky-200',
  },
  {
    id: 'split',
    title: 'Split PDF',
    tagline: 'Extract ranges or burst into ZIP',
    description: 'Extract custom page ranges, pick visual pages, or split every N pages into a ZIP archive.',
    icon: 'i-lucide-scissors',
    category: 'organize',
    badge: 'Multi-Mode',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Split & Download',
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-700',
    accentBorder: 'border-rose-200',
  },
  {
    id: 'compress',
    title: 'Compress PDF',
    tagline: 'Shrink attachments for email & portals',
    description: 'Deduplicate streams and optimize embedded images with Lossless, Balanced, or Extreme tiers.',
    icon: 'i-lucide-minimize-2',
    category: 'optimize',
    badge: 'Smart Engine',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Compress PDF Now',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200',
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF to Excel / CSV',
    tagline: 'Extract invoices & ledger tables',
    description: '2D spatial table detection reconstructs columns and numbers into formatted .xlsx or safe .csv.',
    icon: 'i-lucide-file-spreadsheet',
    category: 'convert',
    badge: 'Live Preview',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Convert & Download',
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-700',
    accentBorder: 'border-teal-200',
  },
  {
    id: 'pdf-to-word',
    title: 'PDF to Word',
    tagline: 'Reflow into editable .docx files',
    description: 'Reconstructs headings, flowing paragraphs, and tables into an editable Microsoft Word document.',
    icon: 'i-lucide-file-type-2',
    category: 'convert',
    badge: 'DOCX',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Export Word (.docx)',
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
    accentBorder: 'border-blue-200',
  },
  {
    id: 'pdf-to-image',
    title: 'PDF to Images',
    tagline: 'Export pages as PNG, JPG, or WebP',
    description: 'High-DPI page rasterization with gallery preview, clipboard copy, and automatic ZIP bundle.',
    icon: 'i-lucide-image',
    category: 'convert',
    badge: 'Hi-DPI',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Render Page Images',
    accentBg: 'bg-violet-50',
    accentText: 'text-violet-700',
    accentBorder: 'border-violet-200',
  },
  {
    id: 'images-to-pdf',
    title: 'Images to PDF',
    tagline: 'Pack scans & photos into one PDF',
    description: 'Convert PNG, JPG, or WebP images into a neat A4, Letter, or original-size multi-page PDF.',
    icon: 'i-lucide-images',
    category: 'convert',
    badge: 'A4 / Fit',
    accept: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp',
    allowMultiple: true,
    actionLabel: 'Build PDF from Images',
    accentBg: 'bg-purple-50',
    accentText: 'text-purple-700',
    accentBorder: 'border-purple-200',
  },
  {
    id: 'rotate',
    title: 'Rotate PDF',
    tagline: 'Fix sideways or upside-down scans',
    description: 'Rotate individual pages or apply batch +90° / -90° rotations across the entire document.',
    icon: 'i-lucide-rotate-cw',
    category: 'organize',
    badge: 'Batch Ready',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Save Rotated PDF',
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-700',
    accentBorder: 'border-amber-200',
  },
  {
    id: 'remove-pages',
    title: 'Remove Pages',
    tagline: 'Delete blank or extra pages fast',
    description: 'Click unwanted pages or type ranges (e.g. 2, 5-8) or Odd/Even presets to strip them out.',
    icon: 'i-lucide-file-minus',
    category: 'organize',
    badge: 'Clean Up',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Delete Selected Pages',
    accentBg: 'bg-orange-50',
    accentText: 'text-orange-700',
    accentBorder: 'border-orange-200',
  },
  {
    id: 'page-numbers',
    title: 'Page Numbers',
    tagline: 'Add Bates / Page X of Y footers',
    description: 'Stamp customizable page numbers with prefix support, cover-page skip, and alignment control.',
    icon: 'i-lucide-hash',
    category: 'organize',
    badge: 'Bates',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Add Page Numbers',
    accentBg: 'bg-cyan-50',
    accentText: 'text-cyan-700',
    accentBorder: 'border-cyan-200',
  },
  {
    id: 'watermark',
    title: 'Watermark PDF',
    tagline: 'Stamp PAID, COPY, or confidential text',
    description: 'Apply diagonal, tiled, or corner text watermarks — supports ₹ currency and Unicode scripts.',
    icon: 'i-lucide-stamp',
    category: 'security',
    badge: 'Unicode Safe',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Apply Watermark',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
    accentBorder: 'border-indigo-200',
  },
  {
    id: 'stamp',
    title: 'Firm Seal & Sign Overlay',
    tagline: 'Overlay PNG seal or authorized sign',
    description: 'Place a transparent PNG company seal or signature on chosen pages with adjustable scale & corner.',
    icon: 'i-lucide-pen-tool',
    category: 'security',
    badge: 'ERP Tool',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Stamp & Download PDF',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200',
  },
  {
    id: 'security-clean',
    title: 'Flatten & Scrub Metadata',
    tagline: 'Strip hidden metadata & lock forms',
    description: 'Inspect and wipe Author/Producer/Creator/XMP metadata and optionally flatten forms & annotations.',
    icon: 'i-lucide-shield-check',
    category: 'security',
    badge: 'Privacy',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    actionLabel: 'Scrub & Save Clean PDF',
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-700',
    accentBorder: 'border-rose-200',
  },
];

export function getPdfStudioTool(id: string): PdfStudioToolMeta | undefined {
  return PDF_STUDIO_TOOLS.find(t => t.id === id);
}

/** Format byte size into human-readable units. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

/** Compute canvas scale capped safely within browser max pixel dimensions. */
export function computeSafeRenderScale(
  pageWidth: number,
  pageHeight: number,
  requestedScale: number,
  maxCanvasDimension = 4096
): number {
  const safeReq = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
  const maxSide = Math.max(pageWidth || 1, pageHeight || 1);
  if (maxSide * safeReq > maxCanvasDimension) {
    return Math.max(0.1, maxCanvasDimension / maxSide);
  }
  return safeReq;
}

/**
 * Parse 1-based user page range string (e.g. "1-3, 5, 10-8") into deduplicated
 * 0-based page indices clamped cleanly to `[0, totalPages - 1]`.
 */
export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const safeTotal = Math.max(0, Math.min(totalPages, MAX_PDF_STUDIO_PAGES));
  if (!rangeStr || safeTotal <= 0) return [];

  const result: number[] = [];
  const seen = new Set<number>();
  const parts = rangeStr.split(',');

  for (const rawPart of parts) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;

    if (trimmed.includes('-')) {
      const segs = trimmed.split('-').map(s => Number.parseInt(s.trim(), 10));
      const a = segs[0];
      const b = segs[1];
      if (!Number.isFinite(a) || !Number.isFinite(b) || a === undefined || b === undefined) continue;
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(safeTotal, Math.max(a, b));
      for (let p = start; p <= end; p++) {
        const idx = p - 1;
        if (!seen.has(idx)) {
          seen.add(idx);
          result.push(idx);
        }
      }
    } else {
      const num = Number.parseInt(trimmed, 10);
      if (Number.isFinite(num) && num >= 1 && num <= safeTotal) {
        const idx = num - 1;
        if (!seen.has(idx)) {
          seen.add(idx);
          result.push(idx);
        }
      }
    }
  }

  return result;
}

/**
 * Partition `totalPages` pages into fixed chunks of `chunkSize` 0-based indices
 * for splitting PDFs into separate documents or ZIP bundles.
 */
export function parseEveryNPagesRanges(totalPages: number, chunkSize: number): number[][] {
  const safeTotal = Math.max(0, Math.min(totalPages, MAX_PDF_STUDIO_PAGES));
  const safeStep = Math.max(1, Math.floor(chunkSize || 1));
  const groups: number[][] = [];
  for (let start = 0; start < safeTotal; start += safeStep) {
    const end = Math.min(safeTotal, start + safeStep);
    const group: number[] = [];
    for (let i = start; i < end; i++) {
      group.push(i);
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Sanitize filename base/output against path traversal (`../`, `..\\`),
 * control chars, and OS-forbidden filename characters.
 */
export function sanitizeFilename(name: string, fallback = 'document'): string {
  const base = String(name || '')
    .split(/[\\/]/)
    .pop() || '';
  const cleaned = base
    .replace(/\.[^/.]+$/, '')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/\.\.+/g, '.')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

/**
 * Escape a CSV cell per RFC 4180 while preventing spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, `\t`, `\r`) unless the value is a finite number.
 */
export function sanitizeCsvCell(val: unknown): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '';
  }
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim())) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Returns true if all characters in `text` can be encoded safely by `pdf-lib`
 * StandardFonts (WinAnsi / ISO-8859-1 basic subset). Characters like `₹`, `•`,
 * Hindi/Bengali scripts, or emojis return false so callers use raster/Unicode path.
 */
export function isWinAnsiEncodable(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const isAsciiPrintable = code >= 0x20 && code <= 0x7e;
    const isLatin1Safe = code >= 0xa0 && code <= 0xff;
    if (!isAsciiPrintable && !isLatin1Safe) {
      return false;
    }
  }
  return true;
}
