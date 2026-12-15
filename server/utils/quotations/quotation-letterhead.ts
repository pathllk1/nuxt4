import { deflateSync } from 'node:zlib';

export interface FirmStatutoryBadge {
  label: string;
  value: string;
  tone: 'cobalt' | 'amber' | 'cyan';
}

export interface FirmLogoAsset {
  dataUri: string;
  base64: string;
  ext: 'png' | 'jpg' | 'gif' | 'svg';
}

export interface FirmLetterheadProfile {
  firmName: string;
  tagline: string;
  initials: string;
  fullAddress: string;
  phone: string;
  email: string;
  website: string;
  gstin: string;
  pan: string;
  logo: FirmLogoAsset | null;
  statutoryBadges: FirmStatutoryBadge[];
}

export interface LetterheadTheme {
  title: string;
  subtitle: string;
  accent: string;
  deepAccent: string;
  highlight: string;
  warmAccent: string;
  warmSoft: string;
  warmBorder: string;
  warmInk: string;
  softBg: string;
  subtleBg: string;
  border: string;
  strongBorder: string;
  iconColors: {
    pin: string;
    phone: string;
    mail: string;
    globe: string;
    shield: string;
  };
}

export function normalizeHex6(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `${trimmed[0]}${trimmed[0]}${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{4}$/.test(trimmed)) {
    return `${trimmed[0]}${trimmed[0]}${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed) || /^[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 6).toUpperCase();
  }
  return undefined;
}

export function isDarkHexColor(raw: unknown): boolean {
  const hex6 = normalizeHex6(raw);
  if (!hex6) return false;
  const r = Number.parseInt(hex6.slice(0, 2), 16);
  const g = Number.parseInt(hex6.slice(2, 4), 16);
  const b = Number.parseInt(hex6.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 145;
}

export function extractSafeSvgLogoMarkup(base64Svg: string): string | null {
  try {
    const raw = Buffer.from(base64Svg, 'base64').toString('utf8').trim();
    if (!/<svg\b/i.test(raw) || !/<\/svg>/i.test(raw)) return null;
    if (/<script\b|javascript:/i.test(raw)) return null;
    const svgTag = raw.match(/<svg\b([^>]*)>/i)?.[1] || '';
    const hasViewBox = /\bviewBox\s*=/i.test(svgTag);
    const hasDims = /\bwidth\s*=/i.test(svgTag) && /\bheight\s*=/i.test(svgTag);
    if (!hasViewBox && !hasDims) return null;
    return raw;
  } catch {
    return null;
  }
}

function parseLogoDataUri(raw: unknown): FirmLogoAsset | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|gif|svg\+xml);base64,([a-zA-Z0-9+/=\s]+)$/i);
  if (!match || !match[1] || !match[2]) return null;
  const mime = match[1].toLowerCase();
  const ext: FirmLogoAsset['ext'] =
    mime === 'jpeg' || mime === 'jpg'
      ? 'jpg'
      : mime === 'svg+xml'
        ? 'svg'
        : (mime as 'png' | 'gif');
  const cleanBase64 = match[2].replace(/\s+/g, '');
  return {
    dataUri: `data:image/${mime};base64,${cleanBase64}`,
    base64: cleanBase64,
    ext,
  };
}

function truncateClean(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function extractFirmLetterheadProfile(quotation: any, firm: any): FirmLetterheadProfile {
  const firmName = String(firm?.name || firm?.legal_name || 'Company').trim();
  const words = firmName.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0]![0]}${words[1]![0]}`.toUpperCase()
      : (words[0]?.slice(0, 2) || 'CO').toUpperCase();

  const activeLoc =
    firm?.locations?.find((l: any) => l.gst_number && l.gst_number === quotation.firm_gstin) ||
    firm?.locations?.find((l: any) => l.is_default) ||
    firm?.locations?.[0];

  const street = String(activeLoc?.address || firm?.address || '').trim();
  const cityState = [activeLoc?.city || firm?.city, activeLoc?.state || firm?.state, activeLoc?.pincode || firm?.pincode]
    .map(v => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
  const fullAddress = [street, cityState].filter(Boolean).join(', ');

  const phones = [firm?.phone_number, firm?.secondary_phone]
    .map(v => String(v || '').trim())
    .filter(Boolean);

  const taglineRaw = String(firm?.tagline || firm?.industry_type || firm?.description || '').trim();
  const tagline = taglineRaw ? truncateClean(taglineRaw, 84) : '';

  const gstin = String(quotation.firm_gstin || activeLoc?.gst_number || firm?.gst_number || '').trim();
  const pan = String(firm?.pan_number || '').trim();
  const msme = String(firm?.msme_number || firm?.udyam_number || firm?.udyam_reg_no || '').trim();
  const cin = String(firm?.cin || firm?.cin_number || '').trim();
  const iso = String(firm?.iso_certification || firm?.iso || '').trim();

  const statutoryBadges: FirmStatutoryBadge[] = [];
  if (gstin) statutoryBadges.push({ label: 'GSTIN', value: gstin, tone: 'cobalt' });
  if (pan) statutoryBadges.push({ label: 'PAN', value: pan, tone: 'amber' });
  if (msme) statutoryBadges.push({ label: 'MSME', value: msme, tone: 'cyan' });
  if (cin) statutoryBadges.push({ label: 'CIN', value: cin, tone: 'cobalt' });
  if (iso) statutoryBadges.push({ label: 'CERT', value: truncateClean(iso, 28), tone: 'amber' });

  const logo = parseLogoDataUri(firm?.logo || firm?.logo_data_uri || firm?.logo_url);

  return {
    firmName,
    tagline,
    initials,
    fullAddress,
    phone: phones.join(' / '),
    email: String(firm?.email || '').trim(),
    website: String(firm?.website || '').trim(),
    gstin,
    pan,
    logo,
    statutoryBadges,
  };
}

/**
 * Option A: Executive Tri-Tone Corporate Palette (Vibrant Cobalt + Bright Cyan + Warm Amber on Soft Sky).
 * Adapts document title/subtitle by kind while maintaining unified, print-safe corporate branding.
 */
export function getKindTheme(kind?: string): LetterheadTheme {
  const k = String(kind || 'QUOTATION').toUpperCase();

  let title = 'QUOTATION';
  let subtitle = 'COMMERCIAL OFFER';
  if (k === 'ESTIMATE') {
    title = 'ESTIMATE';
    subtitle = 'COST & WORK ESTIMATE';
  } else if (k === 'RATE_SCHEDULE') {
    title = 'RATE SCHEDULE';
    subtitle = 'STANDARD RATE MATRIX';
  } else if (k === 'PROPOSAL') {
    title = 'PROPOSAL';
    subtitle = 'TECHNICAL & COMMERCIAL OFFER';
  }

  return {
    title,
    subtitle,
    accent: '#2563EB',       // Vibrant Corporate Cobalt
    deepAccent: '#1E40AF',   // Crisp Deep Cobalt for headers/totals
    highlight: '#06B6D4',    // Bright Cyan secondary accent
    warmAccent: '#F59E0B',   // Warm Amber/Gold tertiary accent
    warmSoft: '#FFFBEB',     // Pastel Amber tint
    warmBorder: '#FDE68A',   // Crisp Amber border
    warmInk: '#B45309',      // Readable Amber ink
    softBg: '#F0F7FF',       // Airy Soft Sky letterhead wash
    subtleBg: '#F8FBFF',     // Feather-light zebra/row tint
    border: '#BFDBFE',       // Clean Sky border
    strongBorder: '#93C5FD', // Emphasized Sky rule
    iconColors: {
      pin: '#2563EB',        // Cobalt
      phone: '#059669',      // Emerald
      mail: '#0284C7',       // Sky Blue
      globe: '#D97706',      // Warm Amber
      shield: '#2563EB',     // Cobalt
    },
  };
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Vibrant Light-Mode Duotone Corporate Monogram (Cobalt + Cyan + Warm Amber).
 */
export function buildBrandMonogramSvg(
  initials: string,
  accent = '#2563EB',
  highlight = '#06B6D4',
  warmAccent = '#F59E0B'
): string {
  const safeInit = escapeXml((initials || 'CO').slice(0, 2).toUpperCase());
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44" width="44" height="44">
  <rect x="1.5" y="1.5" width="41" height="41" rx="9" fill="#FFFFFF" stroke="#BFDBFE" stroke-width="1.4"/>
  <rect x="4" y="4" width="36" height="36" rx="7" fill="#EFF6FF"/>
  <path d="M2 13V9a7 7 0 0 1 7-7h10" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M42 31v4a7 7 0 0 1-7 7H25" fill="none" stroke="${highlight}" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="35.5" cy="8.5" r="3" fill="${warmAccent}"/>
  <text x="22" y="27.5" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15.5" font-weight="bold" letter-spacing="1" fill="#1E3A8A">${safeInit}</text>
</svg>`;
}

/**
 * Crisp Light Tri-Tone Geometric Corner Ribbon for Page 1 top-right bleed.
 */
export function buildCornerWatermarkSvg(
  accent = '#2563EB',
  highlight = '#06B6D4',
  warmAccent = '#F59E0B'
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 84" width="170" height="84">
  <polygon points="62,0 170,0 170,84 122,84" fill="#EFF6FF"/>
  <polygon points="108,0 170,0 170,62" fill="#E0F2FE" fill-opacity="0.8"/>
  <line x1="68" y1="0" x2="124" y2="84" stroke="${accent}" stroke-opacity="0.24" stroke-width="1.4"/>
  <line x1="92" y1="0" x2="148" y2="84" stroke="${highlight}" stroke-opacity="0.34" stroke-width="1.2"/>
  <line x1="116" y1="0" x2="168" y2="78" stroke="${warmAccent}" stroke-opacity="0.45" stroke-width="1.1"/>
</svg>`;
}

export type LetterheadIconName =
  | 'pin'
  | 'phone'
  | 'mail'
  | 'globe'
  | 'shield'
  | 'calendar'
  | 'hash'
  | 'clock'
  | 'doc'
  | 'user';

const ICON_PATHS: Record<LetterheadIconName, string> = {
  pin: '<path d="M12 21s-6-5.3-6-10.5a6 6 0 1 1 12 0C18 15.7 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M2 7l10 6.5L22 7"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  shield: '<path d="M12 2l8 3.5V11c0 5.3-3.4 9.8-8 11-4.6-1.2-8-5.7-8-11V5.5L12 2z"/><path d="M9 12l2 2 4-4"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  hash: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3L8 21"/><path d="M16 3l-2 18"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3.5 2"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
};

export function buildVectorIconSvg(name: LetterheadIconName, color = '#2563EB'): string {
  const paths = ICON_PATHS[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

/**
 * Pure-Node RGBA PNG fallback generator for DOCX SVG media embeds.
 */
const pngCache = new Map<string, Buffer>();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = normalizeHex6(hex) || '2563EB';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 37,
    Number.isFinite(g) ? g : 99,
    Number.isFinite(b) ? b : 235,
  ];
}

export function getColoredBadgePngFallback(hexColor = '#2563EB'): Buffer {
  const key = hexColor.toLowerCase();
  const cached = pngCache.get(key);
  if (cached) return cached;

  const size = 16;
  const [r, g, b] = parseHexRgb(key);
  const rawRows: Buffer[] = [];
  const center = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - center, y - center);
      const idx = 1 + x * 4;
      if (dist <= 6.2) {
        row[idx] = r;
        row[idx + 1] = g;
        row[idx + 2] = b;
        row[idx + 3] = 255;
      } else {
        row[idx] = 0;
        row[idx + 1] = 0;
        row[idx + 2] = 0;
        row[idx + 3] = 0;
      }
    }
    rawRows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(Buffer.concat(rawRows));
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  pngCache.set(key, png);
  return png;
}