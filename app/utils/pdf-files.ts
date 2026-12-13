import { MAX_PDF_STUDIO_FILE_BYTES, formatBytes } from '~~/shared/utils/pdf-studio';

export function isImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') {
    return true;
  }
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function isPdfFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'application/pdf') return true;
  return file.name.toLowerCase().endsWith('.pdf');
}

/**
 * Validate uploaded file magic bytes against strict PDF or raster-image allow-lists
 * (SVG intentionally disallowed to prevent active-script XSS payloads).
 */
export async function verifyFileMagicSignature(
  file: File,
  expectedKind: 'pdf' | 'image'
): Promise<{ valid: boolean; detectedType?: string; reason?: string }> {
  if (file.size <= 0) {
    return { valid: false, reason: `"${file.name}" is empty (0 bytes).` };
  }
  if (file.size > MAX_PDF_STUDIO_FILE_BYTES) {
    return {
      valid: false,
      reason: `"${file.name}" exceeds the ${formatBytes(MAX_PDF_STUDIO_FILE_BYTES)} safety limit.`,
    };
  }

  const headSlice = await file.slice(0, 16).arrayBuffer();
  const bytes = new Uint8Array(headSlice);

  if (expectedKind === 'pdf') {
    // Allow leading whitespace / UTF-8 BOM before %PDF- (per PDF spec tolerance up to first 16 bytes)
    let offset = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      offset = 3;
    }
    while (offset < bytes.length && (bytes[offset] === 0x20 || bytes[offset] === 0x09 || bytes[offset] === 0x0a || bytes[offset] === 0x0d)) {
      offset++;
    }
    const isPdfSig =
      offset + 5 <= bytes.length
      && bytes[offset] === 0x25 // %
      && bytes[offset + 1] === 0x50 // P
      && bytes[offset + 2] === 0x44 // D
      && bytes[offset + 3] === 0x46 // F
      && bytes[offset + 4] === 0x2d; // -
    return isPdfSig
      ? { valid: true, detectedType: 'application/pdf' }
      : { valid: false, reason: `"${file.name}" does not have a valid %PDF- file header.` };
  }

  // Image allow-list: PNG, JPEG, WebP
  const isPng =
    bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (isPng) return { valid: true, detectedType: 'image/png' };

  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (isJpeg) return { valid: true, detectedType: 'image/jpeg' };

  const isWebp =
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 // RIFF
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50; // WEBP
  if (isWebp) return { valid: true, detectedType: 'image/webp' };

  return {
    valid: false,
    reason: `"${file.name}" is not a supported PNG, JPEG, or WebP image.`,
  };
}

export function isExternalFileDragEvent(e: DragEvent): boolean {
  if (!e.dataTransfer) return false;
  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) return true;
  if (e.dataTransfer.types) {
    const types = Array.from(e.dataTransfer.types);
    return types.includes('Files');
  }
  return false;
}

export function filterAcceptedFiles(
  rawFiles: FileList | File[],
  accept: string
): { accepted: File[]; rejected: File[] } {
  const list = Array.from(rawFiles || []);
  const acceptStr = (accept || '.pdf,application/pdf').toLowerCase();
  const wantsPdf = acceptStr.includes('pdf');
  const wantsImages = acceptStr.includes('image') || acceptStr.includes('png') || acceptStr.includes('jpg') || acceptStr.includes('jpeg');

  const accepted: File[] = [];
  const rejected: File[] = [];

  for (const file of list) {
    if (file.size <= 0 || file.size > MAX_PDF_STUDIO_FILE_BYTES) {
      rejected.push(file);
      continue;
    }
    const ok = (wantsPdf && isPdfFile(file)) || (wantsImages && isImageFile(file));
    if (ok) {
      accepted.push(file);
    } else {
      rejected.push(file);
    }
  }

  return { accepted, rejected };
}
